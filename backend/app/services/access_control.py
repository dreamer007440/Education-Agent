from datetime import datetime

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import StudentClassEnrollment, StudentProfile, TeacherCourseAuthorization, UserAccount
from app.services.audit_service import write_audit_log


def require_role(user: UserAccount | None, allowed_roles: set[str]) -> UserAccount:
    if user is None:
        raise HTTPException(status_code=401, detail="请先登录。")
    if user.role not in allowed_roles:
        raise HTTPException(status_code=403, detail="当前角色无权执行该操作。")
    return user


def get_profile_or_404(db: Session, profile_id: int) -> StudentProfile:
    profile = db.query(StudentProfile).filter(StudentProfile.id == profile_id).first()
    if profile is None:
        raise HTTPException(status_code=404, detail="学生画像不存在。")
    return profile


def has_teacher_course_access(db: Session, teacher_user_id: int, course_id: int, profile_id: int | None = None) -> bool:
    authorizations = (
        db.query(TeacherCourseAuthorization)
        .filter(
            TeacherCourseAuthorization.teacher_user_id == teacher_user_id,
            TeacherCourseAuthorization.course_id == course_id,
            TeacherCourseAuthorization.status == "active",
        )
        .all()
    )
    now = datetime.utcnow()
    for authorization in authorizations:
        if authorization.expires_at is not None and authorization.expires_at < now:
            continue
        if authorization.cohort_id is None or profile_id is None:
            return True
        enrolled = (
            db.query(StudentClassEnrollment)
            .filter(
                StudentClassEnrollment.profile_id == profile_id,
                StudentClassEnrollment.cohort_id == authorization.cohort_id,
                StudentClassEnrollment.status == "active",
            )
            .first()
        )
        if enrolled is not None:
            return True
    return False


def ensure_profile_access(
    db: Session,
    profile_id: int,
    user: UserAccount | None,
    *,
    allow_teacher: bool = True,
    allow_admin: bool = True,
) -> StudentProfile:
    profile = get_profile_or_404(db, profile_id)
    if user is None:
        return profile
    if user.role == "admin" and allow_admin:
        return profile
    if user.role == "teacher" and allow_teacher and has_teacher_course_access(db, user.id, profile.course_id, profile.id):
        return profile
    if user.role == "student" and (profile.user_id is None or profile.user_id == user.id):
        return profile
    write_access_denied_audit(db, user, profile_id)
    raise HTTPException(status_code=403, detail="无权访问该学生数据。")


def write_access_denied_audit(db: Session, user: UserAccount | None, profile_id: int) -> None:
    try:
        write_audit_log(
            db,
            actor_user_id=user.id if user is not None else None,
            action="access.denied",
            target_type="student_profile",
            target_id=profile_id,
            result="denied",
            detail={"role": user.role if user is not None else "anonymous"},
        )
        db.commit()
    except Exception:
        db.rollback()
