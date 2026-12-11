import json

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import LearningBehavior, LearningPath, LearningResource, StudentProfile, UserAccount
from app.schemas.learning_behavior import LearningBehaviorCreate, LearningBehaviorCreateResponse, LearningBehaviorRead
from app.schemas.learning_path import LearningPathRead
from app.services.generation_service import regenerate_learning_resources
from app.services.access_control import ensure_profile_access
from app.services.learning_cycle_service import suggest_path_adjustment
from app.services.profile_service import update_profile_from_behavior

router = APIRouter()
ACTIVE_BEHAVIOR_EVENTS = {"lesson_complete", "practice_complete", "quiz_submit", "qa_interaction", "reflection_note"}


@router.get("", response_model=list[LearningBehaviorRead])
def list_learning_behaviors(
    profile_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(LearningBehavior)
    if profile_id is not None:
        ensure_profile_access(db, profile_id, current_user)
        query = query.filter(LearningBehavior.profile_id == profile_id)
    return query.order_by(LearningBehavior.created_at.desc()).limit(50).all()


@router.post("", response_model=LearningBehaviorCreateResponse)
def create_learning_behavior(
    payload: LearningBehaviorCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    ensure_profile_access(db, payload.profile_id, current_user, allow_teacher=False)
    latest_path = (
        db.query(LearningPath)
        .filter(LearningPath.profile_id == payload.profile_id)
        .order_by(LearningPath.id.desc())
        .first()
    )
    behavior = LearningBehavior(
        profile_id=payload.profile_id,
        path_id=latest_path.id if latest_path else None,
        event_type=payload.event_type,
        stage=payload.stage,
        duration_minutes=payload.duration_minutes,
        score=payload.score,
        engagement_level=payload.engagement_level,
        note=payload.note,
        trigger_adjustment=payload.trigger_adjustment,
    )
    db.add(behavior)
    db.commit()
    db.refresh(behavior)

    profile_update = None
    path_update = None
    resource_regenerated = False
    profile = db.query(StudentProfile).filter(StudentProfile.id == payload.profile_id).first()
    if profile is not None and (payload.trigger_adjustment or payload.event_type in ACTIVE_BEHAVIOR_EVENTS):
        update_result = update_profile_from_behavior(
            db,
            profile,
            event_type=payload.event_type,
            stage=payload.stage,
            score=payload.score,
            engagement_level=payload.engagement_level,
            note=payload.note,
        )
        if update_result:
            profile_update = update_result

        resources = db.query(LearningResource).filter(LearningResource.profile_id == payload.profile_id).all()
        active_path = (
            db.query(LearningPath)
            .filter(LearningPath.profile_id == payload.profile_id)
            .order_by(LearningPath.id.desc())
            .first()
        )
        behaviors = (
            db.query(LearningBehavior)
            .filter(LearningBehavior.profile_id == payload.profile_id)
            .order_by(LearningBehavior.created_at.asc())
            .all()
        )
        if active_path is not None:
            adjustment = suggest_path_adjustment(profile, active_path, resources, behaviors)
            active_path.current_stage = int(adjustment["target_stage"])
            active_path.path_version = (active_path.path_version or 1) + 1
            active_path.adjust_reason = str(adjustment["summary"])
            active_path.weekly_plan_json = json.dumps(adjustment["weekly_plan"], ensure_ascii=False)
            db.add(active_path)
            db.commit()
            db.refresh(active_path)
            path_update = _to_learning_path_read(active_path)

            if adjustment["action"] != "advance":
                regenerate_learning_resources(db, profile, replace_existing=True)
                resource_regenerated = True

    return LearningBehaviorCreateResponse(
        behavior=LearningBehaviorRead.model_validate(behavior),
        profile_update=profile_update,
        path_update=path_update,
        resource_regenerated=resource_regenerated,
    )


def _to_learning_path_read(path: LearningPath) -> LearningPathRead:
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
