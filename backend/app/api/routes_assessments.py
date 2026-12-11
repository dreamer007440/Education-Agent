import json
import csv
import io
from datetime import datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from statistics import mean

from app.models import AssessmentAnswer, AssessmentBatch, AssessmentCorrection, AssessmentQuestion, LearningBehavior, StudentProfile, UserAccount
from app.schemas.assessment import (
    AssessmentAnswerRead,
    AssessmentAnswerSubmit,
    AssessmentBatchCreate,
    AssessmentBatchRead,
    AssessmentBatchSubmit,
    AssessmentCorrectionCreate,
    AssessmentCorrectionRead,
    AssessmentQualityRead,
    AssessmentQuestionRead,
)
from app.services.access_control import ensure_profile_access
from app.services.assessment_service import build_equivalent_question_set
from app.services.assessment_scoring_service import score_answer, update_question_quality
from app.services.learning_cycle_service import extract_profile_knowledge_points

router = APIRouter()


def normalize_question_type(value: str) -> str:
    normalized = (value or "").strip().lower()
    if normalized in {"单选", "单选题", "single", "single_choice", "choice"}:
        return "single_choice"
    if normalized in {"多选", "多选题", "multiple", "multiple_choice"}:
        return "multiple_choice"
    if normalized in {"判断", "判断题", "true_false", "tf"}:
        return "true_false"
    if normalized in {"简答", "简答题", "short", "short_answer"}:
        return "short_answer"
    return normalized or "single_choice"


def parse_uploaded_questions(content: str) -> list[dict[str, str]]:
    text_content = content.strip()
    if not text_content:
        return []
    if text_content.startswith("["):
        parsed = json.loads(text_content)
        if not isinstance(parsed, list):
            return []
        return [item for item in parsed if isinstance(item, dict)]
    if "," in text_content.splitlines()[0]:
        reader = csv.DictReader(io.StringIO(text_content))
        return [dict(row) for row in reader]
    blocks = [block.strip() for block in text_content.split("\n---") if block.strip()]
    questions: list[dict[str, str]] = []
    key_map = {
        "知识点": "knowledge_point",
        "knowledge_point": "knowledge_point",
        "难度": "difficulty",
        "difficulty": "difficulty",
        "题型": "question_type",
        "question_type": "question_type",
        "题干": "prompt",
        "prompt": "prompt",
        "答案": "standard_answer",
        "standard_answer": "standard_answer",
        "解析": "rubric",
        "rubric": "rubric",
        "等价组": "equivalent_group",
        "equivalent_group": "equivalent_group",
        "认知层级": "cognitive_level",
        "cognitive_level": "cognitive_level",
        "版本": "version",
        "version": "version",
    }
    for block in blocks:
        item: dict[str, str] = {}
        append_target: str | None = None
        for line in block.splitlines():
            if ":" in line:
                key, value = line.split(":", 1)
            elif "：" in line:
                key, value = line.split("：", 1)
            else:
                if append_target is not None and line.strip():
                    item[append_target] = f"{item.get(append_target, '')}\n{line.strip()}".strip()
                continue
            normalized_key = key.strip().lower()
            if normalized_key in {"a", "b", "c", "d", "正确", "错误"} and append_target == "prompt":
                item["prompt"] = f"{item.get('prompt', '')}\n{line.strip()}".strip()
                continue
            target_key = key_map.get(normalized_key, normalized_key)
            item[target_key] = value.strip()
            append_target = target_key if target_key in {"prompt", "rubric"} else None
        if item:
            questions.append(item)
    return questions


@router.get("", response_model=list[AssessmentBatchRead])
def list_assessment_batches(
    profile_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(AssessmentBatch)
    if profile_id is not None:
        ensure_profile_access(db, profile_id, current_user)
        query = query.filter(AssessmentBatch.profile_id == profile_id)
    elif current_user is not None and current_user.role == "student":
        profile_ids = [
            profile.id
            for profile in db.query(StudentProfile)
            .filter((StudentProfile.user_id == current_user.id) | (StudentProfile.user_id.is_(None)))
            .all()
        ]
        query = query.filter(AssessmentBatch.profile_id.in_(profile_ids or [-1]))
    return query.order_by(AssessmentBatch.created_at.desc()).limit(100).all()


@router.get("/quality", response_model=AssessmentQualityRead)
def get_assessment_quality(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    from app.services.access_control import require_role

    require_role(current_user, {"admin", "teacher"})
    questions = db.query(AssessmentQuestion).all()
    answers = db.query(AssessmentAnswer).all()
    scores = [item.score for item in answers]
    durations = [item.duration_seconds for item in answers]
    hints = [item.hint_count for item in answers]
    difficulty_distribution: dict[str, int] = {}
    top_mistake_tags: dict[str, int] = {}
    quality_status_distribution: dict[str, int] = {}
    for question in questions:
        difficulty_distribution[question.difficulty] = difficulty_distribution.get(question.difficulty, 0) + 1
        quality_status_distribution[question.quality_status] = quality_status_distribution.get(question.quality_status, 0) + 1
    for answer in answers:
        if answer.mistake_tag:
            top_mistake_tags[answer.mistake_tag] = top_mistake_tags.get(answer.mistake_tag, 0) + 1
    answered_question_ids = {item.question_id for item in answers if item.question_id is not None}
    abnormal_question_count = len([item for item in questions if item.id not in answered_question_ids])
    return {
        "question_count": len(questions),
        "answer_count": len(answers),
        "average_score": round(mean(scores), 1) if scores else 0,
        "average_duration_seconds": round(mean(durations), 1) if durations else 0,
        "average_hint_count": round(mean(hints), 1) if hints else 0,
        "difficulty_distribution": difficulty_distribution,
        "abnormal_question_count": abnormal_question_count,
        "top_mistake_tags": dict(sorted(top_mistake_tags.items(), key=lambda item: item[1], reverse=True)[:8]),
        "discrimination_average": round(mean([item.discrimination_index for item in questions]), 3) if questions else 0,
        "reliability_average": round(mean([item.reliability_score for item in questions]), 3) if questions else 0,
        "cooling_question_count": len([item for item in questions if item.quality_status == "cooling"]),
        "quality_status_distribution": quality_status_distribution,
        "question_samples": [
            {
                "id": item.id,
                "knowledge_point": item.knowledge_point,
                "difficulty": item.difficulty,
                "question_type": item.question_type,
                "exposure_count": item.exposure_count,
                "discrimination_index": item.discrimination_index,
                "reliability_score": item.reliability_score,
                "quality_status": item.quality_status,
            }
            for item in sorted(questions, key=lambda question: (question.quality_status != "abnormal", question.id))[:12]
        ],
    }


@router.get("/questions", response_model=list[AssessmentQuestionRead])
def list_assessment_questions(
    course_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    from app.services.access_control import require_role

    require_role(current_user, {"admin", "teacher"})
    query = db.query(AssessmentQuestion)
    if course_id is not None:
        query = query.filter(AssessmentQuestion.course_id == course_id)
    return (
        query.order_by(
            AssessmentQuestion.knowledge_point.asc(),
            AssessmentQuestion.difficulty.asc(),
            AssessmentQuestion.id.asc(),
        )
        .limit(300)
        .all()
    )


@router.post("/questions/upload")
async def upload_assessment_questions(
    file: UploadFile = File(...),
    course_id: int = Form(default=1),
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    from app.services.access_control import require_role

    require_role(current_user, {"admin", "teacher"})
    raw = await file.read()
    try:
        content = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="题库文件必须使用 UTF-8 编码。") from exc
    try:
        items = parse_uploaded_questions(content)
    except (json.JSONDecodeError, csv.Error) as exc:
        raise HTTPException(status_code=400, detail=f"题库文件解析失败：{exc}") from exc
    imported = 0
    skipped = 0
    for index, item in enumerate(items, start=1):
        prompt = str(item.get("prompt") or item.get("题干") or "").strip()
        answer = str(item.get("standard_answer") or item.get("答案") or "").strip()
        if not prompt or not answer:
            skipped += 1
            continue
        knowledge_point = str(item.get("knowledge_point") or item.get("知识点") or "综合应用").strip()
        difficulty = str(item.get("difficulty") or item.get("难度") or "基础").strip()
        question_type = normalize_question_type(str(item.get("question_type") or item.get("题型") or "single_choice"))
        group = str(item.get("equivalent_group") or f"upload-{abs(hash(prompt)) % 100000000}").strip()
        exists = (
            db.query(AssessmentQuestion)
            .filter(AssessmentQuestion.course_id == course_id, AssessmentQuestion.equivalent_group == group)
            .first()
        )
        if exists is not None:
            skipped += 1
            continue
        db.add(
            AssessmentQuestion(
                course_id=course_id,
                knowledge_point=knowledge_point,
                difficulty=difficulty,
                cognitive_level=str(item.get("cognitive_level") or "理解"),
                question_type=question_type,
                equivalent_group=group,
                version=str(item.get("version") or "upload-v1"),
                prompt=prompt,
                standard_answer=answer,
                rubric=str(item.get("rubric") or item.get("解析") or "上传题库客观题，按标准答案自动判分。"),
                quality_status="normal",
                reliability_score=0.8,
                discrimination_index=0.3,
            )
        )
        imported += 1
    db.commit()
    return {
        "ok": True,
        "filename": file.filename or "uploaded-question-bank",
        "course_id": course_id,
        "parsed_count": len(items),
        "imported_count": imported,
        "skipped_count": skipped,
    }


@router.post("", response_model=AssessmentBatchRead)
def create_assessment_batch(
    payload: AssessmentBatchCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    profile = ensure_profile_access(db, payload.profile_id, current_user)
    points = payload.knowledge_points or extract_profile_knowledge_points(profile)
    questions = build_equivalent_question_set(
        db,
        course_id=profile.course_id,
        knowledge_points=points,
        batch_type=payload.batch_type,
        question_count=payload.question_count,
    )
    question_ids = [int(item["question_id"]) for item in questions if isinstance(item.get("question_id"), int)]
    if question_ids:
        exposed_questions = db.query(AssessmentQuestion).filter(AssessmentQuestion.id.in_(question_ids)).all()
        for question in exposed_questions:
            question.exposure_count = (question.exposure_count or 0) + 1
            question.last_exposed_at = datetime.utcnow()
            if question.exposure_count >= 30 and question.quality_status == "normal":
                question.quality_status = "cooling"
            db.add(question)
    batch = AssessmentBatch(
        profile_id=profile.id,
        course_id=profile.course_id,
        batch_type=payload.batch_type,
        stage=payload.stage,
        knowledge_points_json=json.dumps(points, ensure_ascii=False),
        question_set_json=json.dumps(questions, ensure_ascii=False),
        status="generated",
    )
    db.add(batch)
    db.commit()
    db.refresh(batch)
    return batch


@router.post("/{batch_id}/submit", response_model=AssessmentBatchRead)
def submit_assessment_batch(
    batch_id: int,
    payload: AssessmentBatchSubmit,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    batch = db.query(AssessmentBatch).filter(AssessmentBatch.id == batch_id).first()
    if batch is None:
        raise HTTPException(status_code=404, detail="测评批次不存在。")
    ensure_profile_access(db, batch.profile_id, current_user)
    batch.status = "completed"
    batch.score = payload.score
    batch.evidence_summary = payload.evidence_summary or f"{batch.batch_type} 测评得分 {payload.score}"
    batch.completed_at = datetime.utcnow()
    behavior = LearningBehavior(
        profile_id=batch.profile_id,
        path_id=None,
        event_type="quiz_submit",
        stage=batch.stage,
        duration_minutes=20,
        score=payload.score,
        engagement_level="high" if payload.score >= 80 else "medium" if payload.score >= 60 else "low",
        note=f"assessment_batch_id={batch.id};type={batch.batch_type};{batch.evidence_summary}",
        trigger_adjustment=True,
    )
    db.add(batch)
    db.add(behavior)
    db.commit()
    db.refresh(batch)
    return batch


@router.post("/{batch_id}/answers", response_model=AssessmentAnswerRead)
def submit_assessment_answer(
    batch_id: int,
    payload: AssessmentAnswerSubmit,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    batch = db.query(AssessmentBatch).filter(AssessmentBatch.id == batch_id).first()
    if batch is None:
        raise HTTPException(status_code=404, detail="测评批次不存在。")
    ensure_profile_access(db, batch.profile_id, current_user)
    question = None
    if payload.question_id is not None:
        question = db.query(AssessmentQuestion).filter(AssessmentQuestion.id == payload.question_id).first()
    computed_score, mistake_tag, scoring_feedback = score_answer(question, payload.answer_text, payload.score)
    answer = AssessmentAnswer(
        batch_id=batch.id,
        profile_id=batch.profile_id,
        question_id=payload.question_id,
        knowledge_point=payload.knowledge_point,
        difficulty=payload.difficulty,
        answer_text=payload.answer_text,
        score=computed_score,
        duration_seconds=payload.duration_seconds,
        hint_count=payload.hint_count,
        mistake_tag=payload.mistake_tag or mistake_tag,
        rubric_feedback=payload.rubric_feedback or scoring_feedback,
    )
    db.add(answer)
    if question is not None:
        related_answers = db.query(AssessmentAnswer).filter(AssessmentAnswer.question_id == question.id).all()
        update_question_quality(question, related_answers + [answer])
        db.add(question)
    db.commit()
    db.refresh(answer)
    return answer


@router.get("/{batch_id}/answers", response_model=list[AssessmentAnswerRead])
def list_assessment_answers(
    batch_id: int,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    batch = db.query(AssessmentBatch).filter(AssessmentBatch.id == batch_id).first()
    if batch is None:
        raise HTTPException(status_code=404, detail="测评批次不存在。")
    ensure_profile_access(db, batch.profile_id, current_user)
    return db.query(AssessmentAnswer).filter(AssessmentAnswer.batch_id == batch.id).order_by(AssessmentAnswer.id.asc()).all()


@router.get("/corrections", response_model=list[AssessmentCorrectionRead])
def list_assessment_corrections(
    profile_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(AssessmentCorrection)
    if profile_id is not None:
        ensure_profile_access(db, profile_id, current_user)
        query = query.filter(AssessmentCorrection.profile_id == profile_id)
    elif current_user is not None and current_user.role == "student":
        profile_ids = [
            profile.id
            for profile in db.query(StudentProfile)
            .filter((StudentProfile.user_id == current_user.id) | (StudentProfile.user_id.is_(None)))
            .all()
        ]
        query = query.filter(AssessmentCorrection.profile_id.in_(profile_ids or [-1]))
    elif current_user is not None and current_user.role == "teacher":
        from app.services.access_control import require_role

        require_role(current_user, {"teacher"})
    elif current_user is not None:
        from app.services.access_control import require_role

        require_role(current_user, {"admin"})
    return query.order_by(AssessmentCorrection.created_at.desc()).limit(200).all()


@router.post("/corrections", response_model=AssessmentCorrectionRead)
def create_assessment_correction(
    payload: AssessmentCorrectionCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    answer = db.query(AssessmentAnswer).filter(AssessmentAnswer.id == payload.answer_id).first()
    if answer is None:
        raise HTTPException(status_code=404, detail="作答记录不存在。")
    ensure_profile_access(db, answer.profile_id, current_user, allow_teacher=False)
    correction = AssessmentCorrection(
        answer_id=answer.id,
        batch_id=answer.batch_id,
        profile_id=answer.profile_id,
        question_id=answer.question_id,
        knowledge_point=answer.knowledge_point,
        mistake_tag=answer.mistake_tag,
        original_answer=answer.answer_text,
        correction_text=payload.correction_text,
        reflection_summary=payload.reflection_summary,
    )
    db.add(correction)
    db.commit()
    db.refresh(correction)
    return correction


@router.post("/questions/{question_id}/disable")
def disable_assessment_question(
    question_id: int,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    from app.services.access_control import require_role

    require_role(current_user, {"admin", "teacher"})
    question = db.query(AssessmentQuestion).filter(AssessmentQuestion.id == question_id).first()
    if question is None:
        raise HTTPException(status_code=404, detail="题目不存在。")
    question.status = "disabled"
    question.quality_status = "disabled"
    db.add(question)
    db.commit()
    return {"ok": True, "question_id": question.id, "status": question.status}


def build_question_set(points: list[str], batch_type: str, question_count: int) -> list[dict[str, str | int]]:
    usable_points = points or ["当前阶段核心知识点"]
    questions: list[dict[str, str | int]] = []
    for index in range(question_count):
        point = usable_points[index % len(usable_points)]
        difficulty = "基础" if index % 3 == 0 else "进阶" if index % 3 == 1 else "迁移"
        questions.append(
            {
                "id": index + 1,
                "knowledge_point": point,
                "difficulty": difficulty,
                "prompt": f"【{batch_type}】围绕“{point}”完成一道{difficulty}题，并说明关键思路。",
                "rubric": "答案正确 60%，过程解释 25%，易错点说明 15%。",
            }
        )
    return questions
