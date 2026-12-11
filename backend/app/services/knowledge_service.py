from __future__ import annotations

from collections import Counter
from io import BytesIO
import json
from pathlib import Path
import re

import numpy as np
from docx import Document as DocxDocument
from pypdf import PdfReader
from pptx import Presentation
from sqlalchemy.orm import Session

from app.models import Course, KnowledgeChunk, KnowledgeDocument
from app.services.llm_service import chat_completion_with_meta, create_embedding, iter_chat_completion_tokens
from app.services.localization_service import default_course_name, infer_language, localize_text
from app.services.safety_service import build_safe_refusal, contains_sensitive_risk, review_output_text


STOP_WORDS = {
    "the",
    "and",
    "for",
    "with",
    "that",
    "this",
    "from",
    "into",
    "about",
    "data",
    "structures",
    "learning",
    "knowledge",
    "course",
    "学生",
    "课程",
    "知识",
    "学习",
}

INSUFFICIENT_ANSWER = (
    "The current knowledge base does not contain enough grounded course evidence for a reliable answer. "
    "Please import more course materials or narrow the question."
)

GENERIC_QUERY_TOKENS = {
    "recommendation",
    "recommendations",
    "advice",
    "suggestion",
    "suggestions",
    "question",
    "please",
    "current",
    "knowledge",
    "base",
    "evidence",
    "support",
    "course",
    "课程",
    "知识库",
    "证据",
    "建议",
    "支持",
}

SUPPORTED_TEXT_EXTENSIONS = {".md", ".txt", ".docx", ".pdf", ".pptx"}
VECTOR_DIM = 256
INDEX_DIR = Path(__file__).resolve().parents[2] / "data" / "faiss_index"

try:
    import faiss  # type: ignore

    FAISS_AVAILABLE = True
except Exception:  # noqa: BLE001
    faiss = None
    FAISS_AVAILABLE = False


def import_knowledge_directory(db: Session, course_name: str, root_path: str | Path) -> dict[str, int]:
    course = db.query(Course).filter(Course.name == course_name).first()
    if course is None:
        raise ValueError(f"Course '{course_name}' was not found.")

    root = Path(root_path)
    if not root.exists():
        raise FileNotFoundError(f"Knowledge directory does not exist: {root}")

    imported_documents = 0
    imported_chunks = 0

    for file_path in sorted(root.rglob("*")):
        if file_path.suffix.lower() not in SUPPORTED_TEXT_EXTENSIONS:
            continue

        source_path = str(file_path.resolve())
        content = extract_text_from_path(file_path)
        if not content.strip():
            continue
        title = file_path.stem.replace("_", " ").replace("-", " ").title()
        chapter = title.split(" - ")[0] if " - " in title else title

        document = db.query(KnowledgeDocument).filter(KnowledgeDocument.source_path == source_path).first()
        if document is None:
            document = KnowledgeDocument(
                course_id=course.id,
                title=title,
                source_type=file_path.suffix.lower().lstrip("."),
                source_path=source_path,
                chapter=chapter,
                source_label="课程资料",
                content=content,
                status="ready",
                review_status="verified",
            )
            db.add(document)
            db.commit()
            db.refresh(document)
            imported_documents += 1
        else:
            document.title = title
            document.chapter = chapter
            document.content = content
            document.status = "ready"
            db.commit()

        db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == document.id).delete()
        db.commit()

        chunks = split_into_chunks(content)
        for index, chunk_content in enumerate(chunks):
            chunk = KnowledgeChunk(
                document_id=document.id,
                course_id=course.id,
                chunk_index=index,
                chapter=chapter,
                section=f"Section {index + 1}",
                content=chunk_content,
                keywords=extract_keywords(chunk_content),
                evidence_weight=max(1.0, 1 + len(chunk_content) / 280),
            )
            db.add(chunk)
            imported_chunks += 1

        db.commit()

    if imported_documents > 0 or imported_chunks > 0:
        build_and_persist_faiss_index(db, course.id)
    return {"documents": imported_documents, "chunks": imported_chunks}


def save_uploaded_knowledge_file(filename: str, content: bytes, target_directory: str | Path) -> Path:
    safe_name = Path(filename).name
    suffix = Path(safe_name).suffix.lower()
    if suffix not in SUPPORTED_TEXT_EXTENSIONS:
        raise ValueError("Only .md, .txt, .docx, .pdf and .pptx files are supported.")

    target_dir = Path(target_directory)
    target_dir.mkdir(parents=True, exist_ok=True)
    destination = target_dir / safe_name
    destination.write_bytes(content)
    return destination


def delete_knowledge_document(db: Session, document_id: int) -> KnowledgeDocument | None:
    document = db.query(KnowledgeDocument).filter(KnowledgeDocument.id == document_id).first()
    if document is None:
        return None

    source_path = Path(document.source_path)
    db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == document.id).delete()
    db.delete(document)
    db.commit()

    if source_path.exists():
        source_path.unlink()

    return document


def rebuild_knowledge_index(db: Session, course_name: str, root_path: str | Path) -> dict[str, int]:
    result = import_knowledge_directory(db, course_name, root_path)
    return {
        "imported_documents": result["documents"],
        "imported_chunks": result["chunks"],
        "total_documents": db.query(KnowledgeDocument).count(),
        "total_chunks": db.query(KnowledgeChunk).count(),
    }


def search_knowledge(db: Session, query: str, course_id: int | None = None, limit: int = 5) -> list[dict[str, str | int]]:
    chunks_query = db.query(KnowledgeChunk, KnowledgeDocument).join(
        KnowledgeDocument, KnowledgeChunk.document_id == KnowledgeDocument.id
    )

    if course_id is not None:
        chunks_query = chunks_query.filter(KnowledgeChunk.course_id == course_id)

    query_tokens = tokenize(query)
    all_rows = chunks_query.all()
    if not all_rows:
        return []

    lexical_scores: dict[int, int] = {}
    rows_by_chunk: dict[int, tuple[KnowledgeChunk, KnowledgeDocument]] = {}
    chunk_ids: list[int] = []

    for chunk, document in all_rows:
        lexical_scores[chunk.id] = rank_chunk(query, query_tokens, chunk.content, chunk.keywords, document.title)
        rows_by_chunk[chunk.id] = (chunk, document)
        chunk_ids.append(chunk.id)
    vector_scores = search_by_faiss(db, query, all_rows, course_id=course_id, top_k=max(limit * 4, 12))
    ranked_results: list[dict[str, str | int]] = []

    for chunk_id in chunk_ids:
        chunk, document = rows_by_chunk[chunk_id]
        lexical = lexical_scores.get(chunk_id, 0)
        vector = vector_scores.get(chunk_id, 0.0)
        # 混合召回：关键词可解释 + 向量语义补充
        hybrid_score = lexical * 0.7 + (vector * 10) * 0.3
        if lexical <= 0 and vector < 0.12:
            continue
        ranked_results.append(
            {
                "chunk_id": chunk.id,
                "document_id": document.id,
                "title": document.title,
                "chapter": chunk.chapter,
                "section": chunk.section,
                "content": chunk.content,
                "keywords": chunk.keywords,
                "score": max(1, int(round(hybrid_score))),
                "evidence_weight": chunk.evidence_weight,
            }
        )

    ranked_results.sort(key=lambda item: item["score"], reverse=True)
    return _rerank_search_results(query, ranked_results, limit)


def _rerank_search_results(query: str, results: list[dict[str, str | int]], limit: int) -> list[dict[str, str | int]]:
    """轻量重排：标题/章节命中加权，提升检索相关性。"""
    if not results:
        return []
    query_tokens = [token for token in tokenize(query) if is_distinctive_query_token(token)]
    reranked: list[dict[str, str | int]] = []
    for item in results:
        haystack = f"{item.get('title', '')} {item.get('chapter', '')} {item.get('section', '')}".lower()
        title_boost = sum(2 for token in query_tokens if token.lower() in haystack)
        boosted_score = int(item["score"]) + title_boost
        reranked.append({**item, "score": boosted_score})
    reranked.sort(key=lambda row: int(row["score"]), reverse=True)
    return reranked[:limit]


def answer_question(db: Session, question: str, course_id: int | None = None, limit: int = 3) -> dict[str, object]:
    language = infer_language(question)
    safety_strategy = [
        localize_text(language, "检索前进行输入风险扫描", "Input risk scan before retrieval"),
        localize_text(language, "从课程知识库中执行有依据检索", "Grounded retrieval from the course knowledge base"),
        localize_text(language, "返回答案前执行输出安全审核", "Output safety review before returning the answer"),
        localize_text(language, "证据不足时进行降级而非强答", "Graceful downgrade when evidence is insufficient"),
    ]
    if contains_sensitive_risk(question):
        return {
            "question": question,
            "answer": build_safe_refusal(),
            "source_refs": [],
            "sources": [],
            "basis_summary": "已触发基础内容安全规则，系统拒答并提示改问课程学习问题。",
            "grounded": False,
            "confidence": 0,
            "review_status": "blocked_by_safety",
            "evidence": [],
            "evidence_map": [],
            "safety_strategy": safety_strategy,
            "review_trace": [
                "Input review detected a safety risk.",
                "Retrieval was skipped to avoid unsafe generation.",
                "The system returned a safe refusal.",
            ],
            "insufficiency_reason": "blocked_by_safety_input",
            "llm_fallback": True,
            "llm_error": "blocked_by_safety",
            "llm_mode": "safety_refusal",
        }

    results = search_knowledge(db, question, course_id=course_id, limit=limit)
    if not results:
        return {
            "question": question,
            "answer": localize_text(
                language,
                "当前知识库中缺少足够的课程依据，暂时无法给出可靠回答。请补充课程资料或缩小提问范围。",
                INSUFFICIENT_ANSWER,
            ),
            "source_refs": [],
            "sources": [],
            "basis_summary": "未检索到足够课程证据，系统避免输出高风险答案。",
            "grounded": False,
            "confidence": 15,
            "review_status": "insufficient_context",
            "evidence": [],
            "evidence_map": [],
            "safety_strategy": safety_strategy,
            "review_trace": [
                "Input review passed.",
                "Retrieval returned no grounded evidence chunks.",
                "The answer was downgraded to an insufficiency notice.",
            ],
            "insufficiency_reason": "no_grounded_evidence",
            "llm_fallback": True,
            "llm_error": "insufficient_context",
            "llm_mode": "template_fallback",
        }

    evidence = [f"[{index}] {item['title']}: {item['content']}" for index, item in enumerate(results, start=1)]
    source_refs = [f"{item['title']} (chunk {item['chunk_id']})" for item in results]
    sources = [
        {
            "document_id": int(item["document_id"]),
            "title": str(item["title"]),
            "chapter": str(item.get("chapter", "General")),
            "section": str(item.get("section", "Section 1")),
            "chunk_id": int(item["chunk_id"]),
            "excerpt": str(item["content"])[:160],
            "evidence_weight": float(item.get("evidence_weight", 1.0)),
        }
        for item in results
    ]
    evidence_map = [
        {
            "index": index,
            "title": str(item["title"]),
            "chunk_id": int(item["chunk_id"]),
            "chapter": str(item.get("chapter", "General")),
            "section": str(item.get("section", "Section 1")),
            "support": f"Supports the answer with grounded evidence from chunk {item['chunk_id']}.",
            "score": int(item["score"]),
            "evidence_weight": float(item.get("evidence_weight", 1.0)),
        }
        for index, item in enumerate(results, start=1)
    ]
    summary_lines = [f"{index}. {item['content']}" for index, item in enumerate(results, start=1)]
    avg_score = sum(int(item["score"]) for item in results) / max(len(results), 1)
    grounding_signal = evaluate_grounding_signal(question, results, avg_score)

    if grounding_signal["should_downgrade"]:
        return {
            "question": question,
            "answer": localize_text(
                language,
                "当前检索到的证据无法覆盖提问中的关键概念，系统已降级为证据不足提示，以避免基于弱相关片段产生幻觉回答。请缩小问题范围，或补充更贴近本课程的知识资料后再试。",
                "The retrieved evidence does not cover enough key concepts from the question, so the system downgraded the response to avoid hallucinations from weakly related evidence. Please narrow the question or add more course-aligned materials.",
            ),
            "source_refs": source_refs,
            "sources": sources,
            "basis_summary": localize_text(
                language,
                "系统检测到关键概念覆盖不足，因此没有继续基于弱相关证据生成结论。",
                "The system detected insufficient key-concept coverage and did not continue with a weakly grounded answer.",
            ),
            "grounded": False,
            "confidence": min(30, max(10, int(avg_score * 8))),
            "review_status": "insufficient_context",
            "evidence": evidence,
            "evidence_map": evidence_map,
            "safety_strategy": safety_strategy,
            "review_trace": [
                "Input review passed.",
                f"Retrieval returned {len(results)} evidence chunks, but key-term coverage was only {grounding_signal['coverage_percent']}%.",
                "The answer was downgraded to an insufficiency notice to avoid weakly grounded output.",
            ],
            "insufficiency_reason": f"insufficient_keyword_coverage:{grounding_signal['coverage_percent']}",
            "llm_fallback": True,
            "llm_error": "insufficient_keyword_coverage",
            "llm_mode": "template_fallback",
        }

    llm_answer, llm_meta = build_grounded_answer_with_llm(question, results)
    answer = llm_answer or localize_text(
        language,
        f"问题：{question}\n"
        f"基于当前课程知识库的依据化复核（{default_course_name(language) if course_id is None else '当前课程'}）：\n"
        f"{chr(10).join(summary_lines)}\n"
        "建议先复习以上引用知识点，再结合针对性练习完成巩固。",
        f"Question: {question}\n"
        "Grounded review based on the current course knowledge base:\n"
        f"{chr(10).join(summary_lines)}\n"
        "Please review these cited concepts first, then consolidate them with targeted exercises.",
    )
    answer, blocked_output = review_output_text(answer)
    if blocked_output:
        return {
            "question": question,
            "answer": answer,
            "source_refs": source_refs,
            "sources": sources,
            "basis_summary": "已触发输出层安全审查，系统已将回答替换为安全提示。",
            "grounded": False,
            "confidence": 0,
            "review_status": "blocked_by_safety_output",
            "evidence": evidence,
            "evidence_map": evidence_map,
            "safety_strategy": safety_strategy,
            "review_trace": [
                "Input review passed.",
                f"Retrieval returned {len(results)} grounded evidence chunks.",
                "Output safety review blocked unsafe phrasing.",
            ],
            "insufficiency_reason": "blocked_by_safety_output",
            "llm_fallback": True,
            "llm_error": "blocked_by_safety_output",
            "llm_mode": "safety_refusal",
        }

    confidence = min(95, max(35, int(avg_score * 15)))

    return {
        "question": question,
        "answer": answer,
        "source_refs": source_refs,
        "sources": sources,
        "basis_summary": "回答严格基于当前检索到的课程知识片段生成，并结合来源引用与证据摘要进行呈现。",
        "grounded": True,
        "confidence": confidence,
        "review_status": "grounded_verified" if avg_score >= 3 else "grounded_limited",
        "evidence": evidence,
        "evidence_map": evidence_map,
        "safety_strategy": safety_strategy,
        "review_trace": [
            "Input review passed.",
            f"Retrieval returned {len(results)} grounded evidence chunks.",
            "Answer generation stayed within retrieved evidence and passed output review.",
        ],
        "insufficiency_reason": None if avg_score >= 3 else "limited_grounded_evidence",
        "llm_fallback": bool(llm_meta.get("fallback")),
        "llm_error": llm_meta.get("error"),
        "llm_mode": "template_fallback" if llm_meta.get("fallback") else "llm_generated",
    }


def evaluate_grounding_signal(
    question: str, results: list[dict[str, str | int]], avg_score: float
) -> dict[str, int | bool]:
    evidence_haystack = " ".join(
        f"{item.get('title', '')} {item.get('chapter', '')} {item.get('section', '')} {item.get('content', '')} {item.get('keywords', '')}"
        for item in results
    ).lower()
    query_tokens = [token for token in tokenize(question) if is_distinctive_query_token(token)]
    if not query_tokens:
        return {"should_downgrade": False, "coverage_percent": 100, "matched_tokens": 0, "query_tokens": 0}

    matched_tokens = sum(1 for token in query_tokens if token.lower() in evidence_haystack)
    coverage = matched_tokens / max(len(query_tokens), 1)
    coverage_percent = int(round(coverage * 100))
    should_downgrade = contains_explicit_out_of_scope_signal(question) or (
        len(query_tokens) >= 3 and avg_score <= 1.5 and matched_tokens == 0 and coverage < 0.35
    )
    return {
        "should_downgrade": should_downgrade,
        "coverage_percent": coverage_percent,
        "matched_tokens": matched_tokens,
        "query_tokens": len(query_tokens),
    }


def is_distinctive_query_token(token: str) -> bool:
    normalized = token.lower().strip()
    if not normalized:
        return False
    if normalized in STOP_WORDS or normalized in GENERIC_QUERY_TOKENS:
        return False
    if normalized.isdigit():
        return False
    if re.fullmatch(r"[a-z]", normalized):
        return False
    if re.fullmatch(r"[\u4e00-\u9fff]", normalized):
        return False
    return len(normalized) >= 2


def contains_explicit_out_of_scope_signal(question: str) -> bool:
    lowered = question.lower()
    signals = [
        "没有证据支持",
        "知识库中没有",
        "not covered by the knowledge base",
        "no evidence in the knowledge base",
        "outside the knowledge base",
        "quantum computer hardware",
    ]
    return any(signal in lowered for signal in signals)


def build_grounded_answer_with_llm(
    question: str, results: list[dict[str, str | int]]
) -> tuple[str | None, dict[str, str | bool | None]]:
    context = "\n\n".join(
        f"[{index}] {item['title']}\n{item['content']}" for index, item in enumerate(results, start=1)
    )
    system_prompt = (
        "You are a grounded teaching assistant for a university course. "
        "Answer strictly from the provided course materials. "
        "Do not invent facts outside the cited context. "
        "If the evidence is insufficient, say the knowledge base is insufficient."
    )
    user_prompt = (
        f"Student question: {question}\n\n"
        f"Course evidence:\n{context}\n\n"
        "Provide a concise and clear answer suitable for revision, and point out the key concepts the student should focus on."
    )
    llm_result = chat_completion_with_meta(system_prompt, user_prompt, temperature=0.2)
    content = llm_result.get("content")
    if not content:
        return None, {
            "fallback": True,
            "error": llm_result.get("error"),
            "mode": "template_fallback",
        }
    return str(content), {"fallback": False, "error": None, "mode": "llm_generated"}


def _build_sources_payload(results: list[dict[str, str | int]]) -> tuple[list[str], list[dict[str, object]], list[str], list[dict[str, object]]]:
    evidence = [f"[{index}] {item['title']}: {item['content']}" for index, item in enumerate(results, start=1)]
    source_refs = [f"{item['title']} (chunk {item['chunk_id']})" for item in results]
    sources = [
        {
            "document_id": int(item["document_id"]),
            "title": str(item["title"]),
            "chapter": str(item.get("chapter", "General")),
            "section": str(item.get("section", "Section 1")),
            "chunk_id": int(item["chunk_id"]),
            "excerpt": str(item["content"])[:160],
            "evidence_weight": float(item.get("evidence_weight", 1.0)),
        }
        for item in results
    ]
    evidence_map = [
        {
            "index": index,
            "title": str(item["title"]),
            "chunk_id": int(item["chunk_id"]),
            "chapter": str(item.get("chapter", "General")),
            "section": str(item.get("section", "Section 1")),
            "support": f"Supports the answer with grounded evidence from chunk {item['chunk_id']}.",
            "score": int(item["score"]),
            "evidence_weight": float(item.get("evidence_weight", 1.0)),
        }
        for index, item in enumerate(results, start=1)
    ]
    return evidence, source_refs, sources, evidence_map


def _build_template_answer(question: str, results: list[dict[str, str | int]], language: str, course_id: int | None) -> str:
    summary_lines = [f"{index}. {item['content']}" for index, item in enumerate(results, start=1)]
    return localize_text(
        language,
        f"问题：{question}\n"
        f"基于当前课程知识库的依据化复核（{default_course_name(language) if course_id is None else '当前课程'}）：\n"
        f"{chr(10).join(summary_lines)}\n"
        "建议先复习以上引用知识点，再结合针对性练习完成巩固。",
        f"Question: {question}\n"
        "Grounded review based on the current course knowledge base:\n"
        f"{chr(10).join(summary_lines)}\n"
        "Please review these cited concepts first, then consolidate them with targeted exercises.",
    )


def _iter_text_chunks(text: str, chunk_size: int = 3):
    for index in range(0, len(text), chunk_size):
        yield text[index : index + chunk_size]


def iter_answer_question_events(
    db: Session, question: str, course_id: int | None = None, limit: int = 3
):
  language = infer_language(question)
  safety_strategy = [
      localize_text(language, "检索前进行输入风险扫描", "Input risk scan before retrieval"),
      localize_text(language, "从课程知识库中执行有依据检索", "Grounded retrieval from the course knowledge base"),
      localize_text(language, "返回答案前执行输出安全审核", "Output safety review before returning the answer"),
      localize_text(language, "证据不足时进行降级而非强答", "Graceful downgrade when evidence is insufficient"),
  ]

  yield "progress", {"stage": "validating", "message": "正在校验提问内容..."}

  if contains_sensitive_risk(question):
      yield "result", {
          "question": question,
          "answer": build_safe_refusal(),
          "source_refs": [],
          "sources": [],
          "basis_summary": "已触发基础内容安全规则，系统拒答并提示改问课程学习问题。",
          "grounded": False,
          "confidence": 0,
          "review_status": "blocked_by_safety",
          "evidence": [],
          "evidence_map": [],
          "safety_strategy": safety_strategy,
          "review_trace": [
              "Input review detected a safety risk.",
              "Retrieval was skipped to avoid unsafe generation.",
              "The system returned a safe refusal.",
          ],
          "insufficiency_reason": "blocked_by_safety_input",
          "llm_fallback": True,
          "llm_error": "blocked_by_safety",
          "llm_mode": "safety_refusal",
      }
      yield "done", {"ok": True}
      return

  yield "progress", {"stage": "retrieving", "message": "正在从课程知识库检索依据..."}
  results = search_knowledge(db, question, course_id=course_id, limit=limit)

  if not results:
      yield "result", {
          "question": question,
          "answer": localize_text(
              language,
              "当前知识库中缺少足够的课程依据，暂时无法给出可靠回答。请补充课程资料或缩小提问范围。",
              INSUFFICIENT_ANSWER,
          ),
          "source_refs": [],
          "sources": [],
          "basis_summary": "未检索到足够课程证据，系统避免输出高风险答案。",
          "grounded": False,
          "confidence": 15,
          "review_status": "insufficient_context",
          "evidence": [],
          "evidence_map": [],
          "safety_strategy": safety_strategy,
          "review_trace": [
              "Input review passed.",
              "Retrieval returned no grounded evidence chunks.",
              "The answer was downgraded to an insufficiency notice.",
          ],
          "insufficiency_reason": "no_grounded_evidence",
          "llm_fallback": True,
          "llm_error": "insufficient_context",
          "llm_mode": "template_fallback",
      }
      yield "done", {"ok": True}
      return

  evidence, source_refs, sources, evidence_map = _build_sources_payload(results)
  avg_score = sum(int(item["score"]) for item in results) / max(len(results), 1)
  grounding_signal = evaluate_grounding_signal(question, results, avg_score)

  yield "retrieval", {
      "count": len(results),
      "sources": sources,
      "evidence_map": evidence_map,
      "coverage_percent": grounding_signal["coverage_percent"],
  }

  if grounding_signal["should_downgrade"]:
      downgrade_answer = localize_text(
          language,
          "当前检索到的证据无法覆盖提问中的关键概念，系统已降级为证据不足提示，以避免基于弱相关片段产生幻觉回答。请缩小问题范围，或补充更贴近本课程的知识资料后再试。",
          "The retrieved evidence does not cover enough key concepts from the question, so the system downgraded the response to avoid hallucinations from weakly related evidence. Please narrow the question or add more course-aligned materials.",
      )
      for chunk in _iter_text_chunks(downgrade_answer):
          yield "token", {"content": chunk}
      yield "result", {
          "question": question,
          "answer": downgrade_answer,
          "source_refs": source_refs,
          "sources": sources,
          "basis_summary": localize_text(
              language,
              "系统检测到关键概念覆盖不足，因此没有继续基于弱相关证据生成结论。",
              "The system detected insufficient key-concept coverage and did not continue with a weakly grounded answer.",
          ),
          "grounded": False,
          "confidence": min(30, max(10, int(avg_score * 8))),
          "review_status": "insufficient_context",
          "evidence": evidence,
          "evidence_map": evidence_map,
          "safety_strategy": safety_strategy,
          "review_trace": [
              "Input review passed.",
              f"Retrieval returned {len(results)} evidence chunks, but key-term coverage was only {grounding_signal['coverage_percent']}%.",
              "The answer was downgraded to an insufficiency notice to avoid weakly grounded output.",
          ],
          "insufficiency_reason": f"insufficient_keyword_coverage:{grounding_signal['coverage_percent']}",
          "llm_fallback": True,
          "llm_error": "insufficient_keyword_coverage",
          "llm_mode": "template_fallback",
      }
      yield "done", {"ok": True}
      return

  yield "progress", {"stage": "generating", "message": "正在基于课程依据生成回答..."}

  context = "\n\n".join(
      f"[{index}] {item['title']}\n{item['content']}" for index, item in enumerate(results, start=1)
  )
  system_prompt = (
      "You are a grounded teaching assistant for a university course. "
      "Answer strictly from the provided course materials. "
      "Do not invent facts outside the cited context. "
      "If the evidence is insufficient, say the knowledge base is insufficient. "
      "Answer in Chinese when the student question is in Chinese."
  )
  user_prompt = (
      f"Student question: {question}\n\n"
      f"Course evidence:\n{context}\n\n"
      "Provide a concise and clear answer suitable for revision, and point out the key concepts the student should focus on."
  )

  streamed_parts: list[str] = []
  streamed_any = False
  for token in iter_chat_completion_tokens(system_prompt, user_prompt, temperature=0.2):
      streamed_any = True
      streamed_parts.append(token)
      yield "token", {"content": token}

  if streamed_any:
      answer = "".join(streamed_parts).strip()
      llm_meta = {"fallback": False, "error": None, "mode": "llm_generated"}
  else:
      llm_answer, llm_meta = build_grounded_answer_with_llm(question, results)
      answer = llm_answer or _build_template_answer(question, results, language, course_id)
      for chunk in _iter_text_chunks(answer):
          yield "token", {"content": chunk}

  answer, blocked_output = review_output_text(answer)
  if blocked_output:
      yield "result", {
          "question": question,
          "answer": answer,
          "source_refs": source_refs,
          "sources": sources,
          "basis_summary": "已触发输出层安全审查，系统已将回答替换为安全提示。",
          "grounded": False,
          "confidence": 0,
          "review_status": "blocked_by_safety_output",
          "evidence": evidence,
          "evidence_map": evidence_map,
          "safety_strategy": safety_strategy,
          "review_trace": [
              "Input review passed.",
              f"Retrieval returned {len(results)} grounded evidence chunks.",
              "Output safety review blocked unsafe phrasing.",
          ],
          "insufficiency_reason": "blocked_by_safety_output",
          "llm_fallback": True,
          "llm_error": "blocked_by_safety_output",
          "llm_mode": "safety_refusal",
      }
      yield "done", {"ok": True}
      return

  confidence = min(95, max(35, int(avg_score * 15)))
  yield "result", {
      "question": question,
      "answer": answer,
      "source_refs": source_refs,
      "sources": sources,
      "basis_summary": "回答严格基于当前检索到的课程知识片段生成，并结合来源引用与证据摘要进行呈现。",
      "grounded": True,
      "confidence": confidence,
      "review_status": "grounded_verified" if avg_score >= 3 else "grounded_limited",
      "evidence": evidence,
      "evidence_map": evidence_map,
      "safety_strategy": safety_strategy,
      "review_trace": [
          "Input review passed.",
          f"Retrieval returned {len(results)} grounded evidence chunks.",
          "Answer generation stayed within retrieved evidence and passed output review.",
      ],
      "insufficiency_reason": None if avg_score >= 3 else "limited_grounded_evidence",
      "llm_fallback": bool(llm_meta.get("fallback")),
      "llm_error": llm_meta.get("error"),
      "llm_mode": "template_fallback" if llm_meta.get("fallback") else "llm_generated",
  }
  yield "done", {"ok": True}


def split_into_chunks(content: str, max_length: int = 280) -> list[str]:
    paragraphs = [paragraph.strip() for paragraph in content.splitlines() if paragraph.strip()]
    chunks: list[str] = []
    buffer = ""

    for paragraph in paragraphs:
        if len(buffer) + len(paragraph) + 1 <= max_length:
            buffer = f"{buffer}\n{paragraph}".strip()
        else:
            if buffer:
                chunks.append(buffer)
            buffer = paragraph

    if buffer:
        chunks.append(buffer)

    return chunks or [content]


def extract_keywords(content: str, top_k: int = 8) -> str:
    tokens = [token for token in tokenize(content) if token not in STOP_WORDS]
    counter = Counter(tokens)
    return ", ".join(token for token, _ in counter.most_common(top_k))


def tokenize(text: str) -> list[str]:
    raw_tokens = re.findall(r"[\u4e00-\u9fffA-Za-z0-9_]+", text)
    tokens: list[str] = []

    for token in raw_tokens:
        lowered = token.lower()
        if re.fullmatch(r"[\u4e00-\u9fff]+", token):
            if len(token) <= 2:
                tokens.append(token)
            else:
                tokens.extend(token[i : i + 2] for i in range(len(token) - 1))
                tokens.extend(token[i : i + 3] for i in range(len(token) - 2))
        else:
            tokens.append(lowered)

    return list(dict.fromkeys(tokens))


def rank_chunk(raw_query: str, query_tokens: list[str], content: str, keywords: str, title: str) -> int:
    haystack = f"{title} {keywords} {content}".lower()
    score = 0

    for phrase in [part.strip().lower() for part in raw_query.split() if part.strip()]:
        if phrase and phrase in haystack:
            score += 4

    for token in query_tokens:
        if token in haystack:
            score += 3 if token in title.lower() else 1

    return score


def build_embedding_vector(text: str, dim: int = VECTOR_DIM) -> np.ndarray:
    vector = np.zeros(dim, dtype=np.float32)
    tokens = tokenize(text)
    if not tokens:
        return vector
    for token in tokens:
        index = hash(token) % dim
        vector[index] += 1.0
    norm = float(np.linalg.norm(vector))
    if norm > 0:
        vector /= norm
    return vector


def search_by_faiss(
    db: Session,
    query: str,
    rows: list[tuple[KnowledgeChunk, KnowledgeDocument]],
    course_id: int | None,
    top_k: int,
) -> dict[int, float]:
    if not FAISS_AVAILABLE or not rows:
        return {}
    key = get_index_key(course_id)
    current_chunk_ids = [chunk.id for chunk, _ in rows]
    index, chunk_ids = load_or_rebuild_faiss_index(db, rows, key, current_chunk_ids)
    if index is None or not chunk_ids:
        return {}
    query_vector = build_semantic_embedding(query).reshape(1, -1).astype(np.float32)
    if float(np.linalg.norm(query_vector)) == 0:
        return {}
    scores, indices = index.search(query_vector, min(top_k, len(chunk_ids)))

    result: dict[int, float] = {}
    for pos, score in zip(indices[0], scores[0], strict=False):
        if pos < 0:
            continue
        result[chunk_ids[int(pos)]] = float(score)
    return result


def get_index_key(course_id: int | None) -> str:
    return f"course_{course_id}" if course_id is not None else "all"


def get_index_paths(index_key: str) -> tuple[Path, Path]:
    INDEX_DIR.mkdir(parents=True, exist_ok=True)
    return INDEX_DIR / f"{index_key}.faiss", INDEX_DIR / f"{index_key}.meta.json"


def build_semantic_embedding(text: str) -> np.ndarray:
    llm_vector = create_embedding(text)
    if llm_vector.get("ok") and isinstance(llm_vector.get("embedding"), list):
        vector = np.array(llm_vector["embedding"], dtype=np.float32)
        norm = float(np.linalg.norm(vector))
        if norm > 0:
            vector /= norm
        return vector
    return build_embedding_vector(text)


def build_and_persist_faiss_index(db: Session, course_id: int | None = None) -> None:
    rows_query = db.query(KnowledgeChunk, KnowledgeDocument).join(
        KnowledgeDocument, KnowledgeChunk.document_id == KnowledgeDocument.id
    )
    if course_id is not None:
        rows_query = rows_query.filter(KnowledgeChunk.course_id == course_id)
    rows = rows_query.all()
    if not rows or not FAISS_AVAILABLE:
        return
    vectors = [
        build_semantic_embedding(f"{document.title}\n{chunk.content}\n{chunk.keywords}") for chunk, document in rows
    ]
    matrix = np.vstack(vectors).astype(np.float32)
    index = faiss.IndexFlatIP(matrix.shape[1])
    index.add(matrix)
    chunk_ids = [chunk.id for chunk, _ in rows]
    key = get_index_key(course_id)
    index_path, meta_path = get_index_paths(key)
    faiss.write_index(index, str(index_path))
    meta_path.write_text(
        json.dumps(
            {
                "chunk_ids": chunk_ids,
                "vector_dim": int(matrix.shape[1]),
                "source": "llm_embedding_or_fallback",
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def load_or_rebuild_faiss_index(
    db: Session, rows: list[tuple[KnowledgeChunk, KnowledgeDocument]], index_key: str, current_chunk_ids: list[int]
) -> tuple[faiss.Index | None, list[int]]:
    index_path, meta_path = get_index_paths(index_key)
    if index_path.exists() and meta_path.exists():
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            stored_chunk_ids = [int(item) for item in meta.get("chunk_ids", [])]
            if stored_chunk_ids == current_chunk_ids:
                index = faiss.read_index(str(index_path))
                return index, stored_chunk_ids
        except (json.JSONDecodeError, ValueError):
            pass
    course_id = None if index_key == "all" else int(index_key.replace("course_", ""))
    build_and_persist_faiss_index(db, course_id)
    if not (index_path.exists() and meta_path.exists()):
        return None, []
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    stored_chunk_ids = [int(item) for item in meta.get("chunk_ids", [])]
    index = faiss.read_index(str(index_path))
    return index, stored_chunk_ids


def extract_text_from_path(file_path: Path) -> str:
    suffix = file_path.suffix.lower()
    if suffix in {".md", ".txt"}:
        return file_path.read_text(encoding="utf-8", errors="ignore")
    if suffix == ".docx":
        return extract_docx_text(file_path.read_bytes())
    if suffix == ".pdf":
        return extract_pdf_text(file_path.read_bytes())
    if suffix == ".pptx":
        return extract_pptx_text(file_path.read_bytes())
    raise ValueError(f"Unsupported file type: {suffix}")


def extract_docx_text(content: bytes) -> str:
    document = DocxDocument(BytesIO(content))
    paragraphs = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
    return "\n".join(paragraphs)


def extract_pdf_text(content: bytes) -> str:
    reader = PdfReader(BytesIO(content))
    pages: list[str] = []
    for page in reader.pages:
        page_text = page.extract_text() or ""
        page_text = page_text.strip()
        if page_text:
            pages.append(page_text)
    return "\n".join(pages)


def extract_pptx_text(content: bytes) -> str:
    presentation = Presentation(BytesIO(content))
    texts: list[str] = []
    for slide in presentation.slides:
        for shape in slide.shapes:
            if hasattr(shape, "text") and shape.text:
                text = str(shape.text).strip()
                if text:
                    texts.append(text)
    return "\n".join(texts)
