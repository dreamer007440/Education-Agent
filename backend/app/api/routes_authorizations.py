from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.api.routes_auth import get_current_user_optional
from app.db.session import get_db
from app.models import AuditLog, ClassCohort, TeacherCourseAuthorization, UserAccount
from app.schemas.authorization import (
    AuditLogRead,
    ClassCohortRead,
    TeacherAuthorizationCreate,
    TeacherAuthorizationRead,
    TeacherAuthorizationUpdate,
)
from app.services.access_control import require_role
from app.services.audit_service import write_audit_log

router = APIRouter()


@router.get("/classes", response_model=list[ClassCohortRead])
def list_class_cohorts(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin", "teacher"})
    return db.query(ClassCohort).order_by(ClassCohort.id.asc()).all()


@router.get("/teacher-course", response_model=list[TeacherAuthorizationRead])
def list_teacher_authorizations(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin"})
    return db.query(TeacherCourseAuthorization).order_by(TeacherCourseAuthorization.created_at.desc()).limit(100).all()


@router.post("/teacher-course", response_model=TeacherAuthorizationRead)
def create_teacher_authorization(
    payload: TeacherAuthorizationCreate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    admin = require_role(current_user, {"admin"})
    record = TeacherCourseAuthorization(
        teacher_user_id=payload.teacher_user_id,
        course_id=payload.course_id,
        cohort_id=payload.cohort_id,
        class_scope=payload.class_scope,
        authorization_role=payload.authorization_role,
        expires_at=payload.expires_at,
        granted_by_user_id=admin.id,
    )
    db.add(record)
    db.flush()
    write_audit_log(
        db,
        actor_user_id=admin.id,
        action="authorization.create",
        target_type="teacher_course_authorization",
        target_id=record.id,
        detail=payload.model_dump(mode="json"),
    )
    db.commit()
    db.refresh(record)
    return record


@router.put("/teacher-course/{authorization_id}", response_model=TeacherAuthorizationRead)
def update_teacher_authorization(
    authorization_id: int,
    payload: TeacherAuthorizationUpdate,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    admin = require_role(current_user, {"admin"})
    record = db.query(TeacherCourseAuthorization).filter(TeacherCourseAuthorization.id == authorization_id).first()
    if record is None:
        raise HTTPException(status_code=404, detail="授权记录不存在。")
    changes = payload.model_dump(exclude_unset=True)
    for key, value in changes.items():
        setattr(record, key, value)
    db.add(record)
    write_audit_log(
        db,
        actor_user_id=admin.id,
        action="authorization.update",
        target_type="teacher_course_authorization",
        target_id=record.id,
        detail=changes,
    )
    db.commit()
    db.refresh(record)
    return record


@router.post("/teacher-course/{authorization_id}/revoke", response_model=TeacherAuthorizationRead)
def revoke_teacher_authorization(
    authorization_id: int,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    admin = require_role(current_user, {"admin"})
    record = db.query(TeacherCourseAuthorization).filter(TeacherCourseAuthorization.id == authorization_id).first()
    if record is None:
        raise HTTPException(status_code=404, detail="授权记录不存在。")
    record.status = "revoked"
    db.add(record)
    write_audit_log(
        db,
        actor_user_id=admin.id,
        action="authorization.revoke",
        target_type="teacher_course_authorization",
        target_id=record.id,
        detail={"teacher_user_id": record.teacher_user_id, "course_id": record.course_id},
    )
    db.commit()
    db.refresh(record)
    return record


@router.post("/teacher-course/{authorization_id}/activate", response_model=TeacherAuthorizationRead)
def activate_teacher_authorization(
    authorization_id: int,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    admin = require_role(current_user, {"admin"})
    record = db.query(TeacherCourseAuthorization).filter(TeacherCourseAuthorization.id == authorization_id).first()
    if record is None:
        raise HTTPException(status_code=404, detail="授权记录不存在。")
    record.status = "active"
    db.add(record)
    write_audit_log(
        db,
        actor_user_id=admin.id,
        action="authorization.activate",
        target_type="teacher_course_authorization",
        target_id=record.id,
        detail={"teacher_user_id": record.teacher_user_id, "course_id": record.course_id},
    )
    db.commit()
    db.refresh(record)
    return record


@router.post("/teacher-course/expire-overdue")
def expire_overdue_authorizations(
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    admin = require_role(current_user, {"admin"})
    overdue = (
        db.query(TeacherCourseAuthorization)
        .filter(
            TeacherCourseAuthorization.status == "active",
            TeacherCourseAuthorization.expires_at.is_not(None),
            TeacherCourseAuthorization.expires_at < datetime.utcnow(),
        )
        .all()
    )
    for record in overdue:
        record.status = "expired"
        db.add(record)
    write_audit_log(
        db,
        actor_user_id=admin.id,
        action="authorization.expire_overdue",
        target_type="teacher_course_authorization",
        target_id="batch",
        detail={"expired_count": len(overdue), "authorization_ids": [item.id for item in overdue]},
    )
    db.commit()
    return {"ok": True, "expired_count": len(overdue)}


@router.get("/audit-logs", response_model=list[AuditLogRead])
def list_audit_logs(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: UserAccount | None = Depends(get_current_user_optional),
):
    require_role(current_user, {"admin"})
    safe_limit = min(max(limit, 1), 200)
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(safe_limit).all()
