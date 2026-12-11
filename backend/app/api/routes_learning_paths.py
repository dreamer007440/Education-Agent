import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile
from app.schemas.learning_behavior import LearningPathAdjustRequest, LearningPathAdjustResponse
from app.schemas.learning_path import LearningPathRead
from app.services.learning_cycle_service import suggest_path_adjustment

router = APIRouter()


@router.get("", response_model=list[LearningPathRead])
def list_learning_paths(profile_id: int | None = None, db: Session = Depends(get_db)):
    query = db.query(LearningPath)
    if profile_id is not None:
        query = query.filter(LearningPath.profile_id == profile_id)
    return [to_learning_path_read(item) for item in query.order_by(LearningPath.id.asc()).all()]


@router.post("/adjust", response_model=LearningPathAdjustResponse)
def adjust_learning_path(payload: LearningPathAdjustRequest, db: Session = Depends(get_db)):
    path = (
        db.query(LearningPath)
        .filter(LearningPath.profile_id == payload.profile_id)
        .order_by(LearningPath.id.desc())
        .first()
    )
    if path is None:
        raise HTTPException(status_code=404, detail="Learning path not found for current profile.")

    profile = db.query(StudentProfile).filter(StudentProfile.id == payload.profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="Profile not found.")

    behaviors = (
        db.query(LearningBehavior)
        .filter(LearningBehavior.profile_id == payload.profile_id)
        .order_by(LearningBehavior.created_at.asc())
        .all()
    )
    if not behaviors:
        raise HTTPException(status_code=400, detail="No learning behavior records found for adjustment.")
    resources = db.query(LearningResource).filter(LearningResource.profile_id == payload.profile_id).all()

    adjustment = suggest_path_adjustment(profile, path, resources, behaviors)
    path.current_stage = int(adjustment["target_stage"])
    path.path_version = (path.path_version or 1) + 1
    path.adjust_reason = payload.reason or str(adjustment["summary"])
    path.weekly_plan_json = json.dumps(adjustment["weekly_plan"], ensure_ascii=False)
    for item in behaviors[-8:]:
        item.trigger_adjustment = adjustment["action"] != "advance"
    db.commit()
    db.refresh(path)

    return LearningPathAdjustResponse(
        path=to_learning_path_read(path),
        adjustment_summary=str(adjustment["summary"]),
        behavior_summary=[
            f"Action: {adjustment['action']}",
            f"Suggested stage: {adjustment['target_stage']}",
            f"Behavior events used: {len(behaviors)}",
        ],
    )


@router.post("/replan", response_model=LearningPathAdjustResponse)
def replan_learning_path(payload: LearningPathAdjustRequest, db: Session = Depends(get_db)):
    return adjust_learning_path(payload, db)


def to_learning_path_read(path: LearningPath) -> LearningPathRead:
    try:
        stages = json.loads(path.stages_json)
    except json.JSONDecodeError:
        stages = []
    return LearningPathRead(
        id=path.id,
        course_id=path.course_id,
        profile_id=path.profile_id,
        title=path.title,
        goal=path.goal,
        total_stages=path.total_stages,
        status=path.status,
        current_stage=path.current_stage,
        path_version=path.path_version,
        adjust_reason=path.adjust_reason,
        weekly_plan_json=path.weekly_plan_json,
        stages_json=path.stages_json,
        stages=stages,
    )
