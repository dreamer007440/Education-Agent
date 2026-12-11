from __future__ import annotations

import json

from sqlalchemy.orm import Session

from app.models import AssessmentQuestion


DIFFICULTY_PLAN = {
    "diagnostic": ["基础", "进阶", "迁移"],
    "stage": ["基础", "进阶", "进阶"],
    "delayed": ["基础", "进阶", "迁移"],
    "transfer": ["迁移", "进阶", "迁移"],
}


def build_equivalent_question_set(
    db: Session,
    *,
    course_id: int,
    knowledge_points: list[str],
    batch_type: str,
    question_count: int,
) -> list[dict[str, str | int | None]]:
    points = knowledge_points or ["当前阶段核心知识点"]
    difficulties = DIFFICULTY_PLAN.get(batch_type, DIFFICULTY_PLAN["stage"])
    questions: list[dict[str, str | int | None]] = []
    used_groups: set[str] = set()

    for index in range(question_count):
        point = points[index % len(points)]
        difficulty = difficulties[index % len(difficulties)]
        question = pick_question(db, course_id, point, difficulty, used_groups)
        if question is None:
            questions.append(build_fallback_question(index + 1, point, difficulty, batch_type))
            continue
        used_groups.add(question.equivalent_group)
        questions.append(
            {
                "id": index + 1,
                "question_id": question.id,
                "knowledge_point": question.knowledge_point,
                "difficulty": question.difficulty,
                "cognitive_level": question.cognitive_level,
                "question_type": question.question_type,
                "equivalent_group": question.equivalent_group,
                "version": question.version,
                "prompt": question.prompt,
                "standard_answer": question.standard_answer,
                "rubric": question.rubric,
                "source": "question_bank",
            }
        )
    return questions


def pick_question(
    db: Session,
    course_id: int,
    knowledge_point: str,
    difficulty: str,
    used_groups: set[str],
) -> AssessmentQuestion | None:
    filters = [
        (AssessmentQuestion.knowledge_point == knowledge_point, AssessmentQuestion.difficulty == difficulty),
        (AssessmentQuestion.knowledge_point == knowledge_point,),
        (AssessmentQuestion.difficulty == difficulty,),
        tuple(),
    ]
    for extra_filters in filters:
        query = (
            db.query(AssessmentQuestion)
            .filter(
                AssessmentQuestion.course_id == course_id,
                AssessmentQuestion.status == "active",
                *extra_filters,
            )
            .order_by(AssessmentQuestion.exposure_count.asc(), AssessmentQuestion.id.asc())
        )
        candidates = query.all()
        for question in candidates:
            if question.equivalent_group not in used_groups:
                return question
        if candidates:
            return candidates[0]
    return None


def build_fallback_question(index: int, point: str, difficulty: str, batch_type: str) -> dict[str, str | int | None]:
    return {
        "id": index,
        "question_id": None,
        "knowledge_point": point,
        "difficulty": difficulty,
        "cognitive_level": "应用" if difficulty != "基础" else "理解",
        "question_type": "short_answer",
        "equivalent_group": f"fallback-{batch_type}-{point}-{difficulty}-{index}",
        "version": "fallback-v1",
        "prompt": f"【{batch_type}】围绕“{point}”完成一道{difficulty}题，并说明关键思路。",
        "standard_answer": "应覆盖核心概念、推理步骤和典型边界条件。",
        "rubric": "答案正确 60%；过程解释 25%；易错点说明 15%。",
        "source": "fallback_rule",
    }


def summarize_question_set(question_set_json: str) -> dict[str, int]:
    try:
        questions = json.loads(question_set_json)
    except json.JSONDecodeError:
        questions = []
    if not isinstance(questions, list):
        questions = []
    return {
        "question_count": len(questions),
        "bank_question_count": len([item for item in questions if isinstance(item, dict) and item.get("source") == "question_bank"]),
        "fallback_question_count": len([item for item in questions if isinstance(item, dict) and item.get("source") == "fallback_rule"]),
        "equivalent_group_count": len({item.get("equivalent_group") for item in questions if isinstance(item, dict) and item.get("equivalent_group")}),
    }
