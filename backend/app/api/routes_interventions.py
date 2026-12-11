import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import LearningBehavior, StudentProfile, TeacherInterventionTask, UserAccount
from app.schemas.intervention import InterventionCreate, InterventionRead, InterventionStatusUpdate, InterventionUpdate
from app.services.access_control import ensure_profile_access, require_role

router = APIRouter()


@router.get("", response_model=list[InterventionRead])
def list_interventions(
    profile_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    query = db.query(TeacherInterventionTask)
    if profile_id is not None:
        ensure_profile_access(db, profile_id, current_user)
        query = query.filter(TeacherInterventionTask.profile_id == profile_id)
    if current_user is not None and current_user.role == "student":
        profile_ids = [
            profile.id
            for profile in db.query(StudentProfile)
            .filter((StudentProfile.user_id == current_user.id) | (StudentProfile.user_id.is_(None)))
            .all()
        ]
        query = query.filter(TeacherInterventionTask.profile_id.in_(profile_ids or [-1]))
    return query.order_by(TeacherInterventionTask.created_at.desc()).limit(100).all()


@router.post("", response_model=InterventionRead)
def create_intervention(
    payload: InterventionCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    user = require_role(current_user, {"teacher", "admin"})
    profile = ensure_profile_access(db, payload.profile_id, user)
    latest_scored = (
        db.query(LearningBehavior)
        .filter(LearningBehavior.profile_id == profile.id, LearningBehavior.score.isnot(None))
        .order_by(LearningBehavior.created_at.desc())
        .first()
    )
    task_payload = {
        "task_type": payload.task_type,
        "assigned_resource_ids": payload.assigned_resource_ids,
        "assessment_batch_id": payload.assessment_batch_id,
    }
    task = TeacherInterventionTask(
        profile_id=profile.id,
        resource_id=payload.resource_id,
        teacher_user_id=user.id,
        trigger_reason=payload.trigger_reason,
        target_knowledge_points=json.dumps(payload.target_knowledge_points, ensure_ascii=False),
        task_payload_json=json.dumps(task_payload, ensure_ascii=False),
        priority=payload.priority,
        status="issued",
        teacher_note=payload.teacher_note,
        pre_score=latest_scored.score if latest_scored else None,
        due_at=payload.due_at,
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.put("/{task_id}", response_model=InterventionRead)
def update_intervention(
    task_id: int,
    payload: InterventionUpdate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    user = require_role(current_user, {"teacher", "admin"})
    task = db.query(TeacherInterventionTask).filter(TeacherInterventionTask.id == task_id).first()
    if task is None:
        raise HTTPException(status_code=404, detail="干预任务不存在。")
    ensure_profile_access(db, task.profile_id, user)

    updates = payload.model_dump(exclude_unset=True)
    if "resource_id" in updates:
        task.resource_id = updates["resource_id"]
    if updates.get("trigger_reason"):
        task.trigger_reason = updates["trigger_reason"]
    if updates.get("target_knowledge_points") is not None:
        task.target_knowledge_points = json.dumps(updates["target_knowledge_points"], ensure_ascii=False)
    if updates.get("priority"):
        task.priority = updates["priority"]
    if "due_at" in updates:
        task.due_at = updates["due_at"]
    if updates.get("teacher_note") is not None:
        task.teacher_note = updates["teacher_note"]
    if updates.get("status"):
        task.status = updates["status"]

    try:
        task_payload = json.loads(task.task_payload_json or "{}")
        if not isinstance(task_payload, dict):
            task_payload = {}
    except json.JSONDecodeError:
        task_payload = {}
    for key in ("task_type", "assigned_resource_ids", "assessment_batch_id"):
        if key in updates:
            task_payload[key] = updates[key]
    task.task_payload_json = json.dumps(task_payload, ensure_ascii=False)
    task.updated_at = datetime.utcnow()

    db.add(task)
    db.commit()
    db.refresh(task)
    return task


@router.post("/{task_id}/status", response_model=InterventionRead)
def update_intervention_status(
    task_id: int,
    payload: InterventionStatusUpdate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    task = db.query(TeacherInterventionTask).filter(TeacherInterventionTask.id == task_id).first()
    if task is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="干预任务不存在。")
    ensure_profile_access(db, task.profile_id, current_user)
    task.status = payload.status
    if payload.student_feedback.strip():
        task.student_feedback = payload.student_feedback.strip()
    if payload.post_score is not None:
        task.post_score = payload.post_score
        task.improvement = payload.post_score - task.pre_score if task.pre_score is not None else None
    task.updated_at = datetime.utcnow()
    db.add(task)
    db.commit()
    db.refresh(task)
    return task
