from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import quote

from docx import Document
from docx.enum.text import WD_PARAGRAPH_ALIGNMENT
from docx.shared import Pt
from sqlalchemy.orm import Session

from app.models import LearningResource
from app.services.generation_service import GENERATED_ASSET_DIR

TEXT_EXPORT_TYPES = frozenset(
    {
        "lesson_note",
        "reading",
        "exercise",
        "quiz",
        "code_case",
        "ppt_outline",
        "practice_project",
    }
)

RESOURCE_TYPE_LABELS = {
    "lesson_note": "课程讲义",
    "reading": "拓展阅读",
    "exercise": "练习题",
    "quiz": "测验",
    "code_case": "代码案例",
    "ppt_outline": "演示文稿大纲",
    "practice_project": "实践项目",
}


def _load_meta(resource: LearningResource) -> dict:
    try:
        parsed = json.loads(resource.resource_meta_json or "{}")
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def _save_meta(resource: LearningResource, meta: dict) -> None:
    resource.resource_meta_json = json.dumps(meta, ensure_ascii=False)


def _safe_download_name(title: str, suffix: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|]', "-", title.strip()) or "resource"
    return f"{cleaned[:80]}{suffix}"


def _canonical_export_name(resource: LearningResource, extension: str) -> str:
    return f"resource_{resource.id}_{resource.resource_type}{extension}"


def _asset_file_name(resource: LearningResource, extension: str) -> str:
    return _canonical_export_name(resource, extension)


def build_content_disposition(filename: str, fallback_stem: str) -> str:
    """Build RFC 5987 Content-Disposition safe for non-ASCII filenames."""
    ext = Path(filename).suffix or ""
    ascii_fallback = re.sub(r"[^\w.-]+", "_", fallback_stem).strip("._") or "download"
    ascii_name = f"{ascii_fallback}{ext}"
    encoded = quote(filename, safe="")
    return f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{encoded}"


def _resolve_export_path(resource: LearningResource, extension: str, meta_url: str | None = None) -> Path | None:
    candidates: list[Path] = [GENERATED_ASSET_DIR / _canonical_export_name(resource, extension)]
    if meta_url:
        candidates.append(GENERATED_ASSET_DIR / Path(str(meta_url)).name)
    candidates.extend(sorted(GENERATED_ASSET_DIR.glob(f"resource_{resource.id}_{resource.resource_type}*{extension}")))
    seen: set[str] = set()
    for path in candidates:
        key = str(path)
        if key in seen:
            continue
        seen.add(key)
        if path.exists() and path.is_file():
            return path
    return None


def build_resource_markdown(resource: LearningResource) -> str:
    type_label = RESOURCE_TYPE_LABELS.get(resource.resource_type, resource.resource_type)
    return (
        f"# {resource.title}\n\n"
        f"> 资源类型：{type_label}\n"
        f"> 学习阶段：第 {resource.target_stage} 阶段\n"
        f"> 预计时长：{resource.estimated_minutes} 分钟\n"
        f"> 难度：{resource.difficulty_level}\n\n"
        f"## 摘要\n\n{resource.summary.strip()}\n\n"
        f"## 正文\n\n{resource.content.strip()}\n\n"
        f"## 来源引用\n\n{resource.source_refs.strip()}\n"
    )


def _append_markdown_block(document: Document, text: str) -> None:
    in_code = False
    code_lines: list[str] = []

    for raw_line in text.splitlines():
        line = raw_line.rstrip()
        stripped = line.strip()

        if stripped.startswith("```"):
            if in_code:
                paragraph = document.add_paragraph("\n".join(code_lines))
                for run in paragraph.runs:
                    run.font.name = "Consolas"
                    run.font.size = Pt(10)
                code_lines = []
                in_code = False
            else:
                in_code = True
            continue

        if in_code:
            code_lines.append(line)
            continue

        if not stripped:
            continue

        if stripped.startswith("### "):
            document.add_heading(stripped[4:].strip(), level=3)
        elif stripped.startswith("## "):
            document.add_heading(stripped[3:].strip(), level=2)
        elif stripped.startswith("# "):
            document.add_heading(stripped[2:].strip(), level=1)
        elif stripped.startswith("- ") or stripped.startswith("* "):
            document.add_paragraph(stripped[2:].strip(), style="List Bullet")
        elif re.match(r"^\d+\.\s+", stripped):
            document.add_paragraph(re.sub(r"^\d+\.\s+", "", stripped), style="List Number")
        else:
            document.add_paragraph(line)


def build_resource_docx(resource: LearningResource, output_path: Path) -> None:
    document = Document()
    type_label = RESOURCE_TYPE_LABELS.get(resource.resource_type, resource.resource_type)

    title = document.add_heading(resource.title, level=0)
    title.alignment = WD_PARAGRAPH_ALIGNMENT.LEFT

    meta = document.add_paragraph()
    meta.add_run(f"资源类型：{type_label}    ").bold = True
    meta.add_run(f"第 {resource.target_stage} 阶段    ")
    meta.add_run(f"预计 {resource.estimated_minutes} 分钟    ")
    meta.add_run(f"难度：{resource.difficulty_level}")

    document.add_heading("摘要", level=1)
    document.add_paragraph(resource.summary.strip())

    document.add_heading("正文", level=1)
    _append_markdown_block(document, resource.content)

    if resource.source_refs.strip():
        document.add_heading("来源引用", level=1)
        document.add_paragraph(resource.source_refs.strip())

    output_path.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(output_path))


def ensure_resource_export_files(db: Session, resource: LearningResource) -> dict[str, str | bool | None]:
    meta = _load_meta(resource)
    markdown = build_resource_markdown(resource)
    md_name = _asset_file_name(resource, ".md")
    md_path = GENERATED_ASSET_DIR / md_name
    md_path.write_text(markdown, encoding="utf-8")
    meta["markdown_file_url"] = f"/assets/generated/{md_name}"
    meta["markdown_file_ready"] = True

    docx_ready = False
    docx_url: str | None = None
    docx_error: str | None = None

    if resource.resource_type in TEXT_EXPORT_TYPES:
        try:
            docx_name = _asset_file_name(resource, ".docx")
            docx_path = GENERATED_ASSET_DIR / docx_name
            build_resource_docx(resource, docx_path)
            docx_url = f"/assets/generated/{docx_name}"
            docx_ready = True
            meta["document_file_url"] = docx_url
            meta["document_file_ready"] = True
            meta["document_file_format"] = "docx"
            meta["document_file_error"] = None
        except Exception as exc:  # pragma: no cover - surfaced in meta for debugging
            docx_error = str(exc)
            meta["document_file_ready"] = False
            meta["document_file_error"] = docx_error

    _save_meta(resource, meta)
    db.add(resource)
    return {
        "ok": docx_ready or resource.resource_type not in TEXT_EXPORT_TYPES,
        "markdown_file_url": meta["markdown_file_url"],
        "document_file_url": docx_url,
        "document_file_ready": docx_ready,
        "error": docx_error,
    }


def ensure_resource_export_files_by_id(db: Session, resource_id: int) -> dict[str, str | bool | int | None]:
    resource = db.query(LearningResource).filter(LearningResource.id == resource_id).first()
    if resource is None:
        return {"ok": False, "error": "resource_not_found", "resource_id": resource_id}
    result = ensure_resource_export_files(db, resource)
    db.commit()
    db.refresh(resource)
    return {"resource_id": resource_id, **result}


def enrich_profile_documents(db: Session, profile_id: int) -> dict[str, int | bool]:
    resources = db.query(LearningResource).filter(LearningResource.profile_id == profile_id).all()
    ready_count = 0
    for resource in resources:
        result = ensure_resource_export_files(db, resource)
        if result.get("document_file_ready") or result.get("markdown_file_url"):
            ready_count += 1
    db.commit()
    return {"ok": True, "profile_id": profile_id, "processed": len(resources), "ready_count": ready_count}


def resolve_download_file(resource: LearningResource, file_format: str) -> tuple[Path, str, str] | tuple[None, str, None]:
    meta = _load_meta(resource)
    normalized = file_format.strip().lower()

    if normalized in {"docx", "word", "doc"}:
        if resource.resource_type not in TEXT_EXPORT_TYPES:
            return None, "unsupported_resource_type", None
        path = _resolve_export_path(resource, ".docx", meta.get("document_file_url"))
        if path is None:
            return None, "document_not_found", None
        filename = _safe_download_name(resource.title, ".docx")
        return path, filename, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

    if normalized in {"markdown", "md"}:
        path = _resolve_export_path(resource, ".md", meta.get("markdown_file_url"))
        if path is None:
            return None, "markdown_not_found", None
        filename = _safe_download_name(resource.title, ".md")
        return path, filename, "text/markdown; charset=utf-8"

    if normalized in {"asset", "image", "diagram"}:
        url = meta.get("asset_url")
        if not url:
            return None, "asset_not_ready", None
        path = GENERATED_ASSET_DIR / Path(str(url)).name
        if not path.exists():
            return None, "asset_not_found", None
        suffix = path.suffix.lower()
        media_types = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".svg": "image/svg+xml",
            ".webp": "image/webp",
        }
        filename = _safe_download_name(resource.title, suffix or ".bin")
        return path, filename, media_types.get(suffix, "application/octet-stream")

    if normalized in {"ppt", "pptx"}:
        if resource.resource_type != "ppt_outline":
            return None, "unsupported_resource_type", None
        path = _resolve_export_path(resource, ".pptx", meta.get("ppt_file_url"))
        if path is None:
            return None, "ppt_not_found", None
        filename = _safe_download_name(resource.title, ".pptx")
        return (
            path,
            filename,
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        )

    return None, "unsupported_format", None
