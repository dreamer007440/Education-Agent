from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TeacherCourseAuthorization(Base):
    __tablename__ = "teacher_course_authorizations"
    __table_args__ = (UniqueConstraint("teacher_user_id", "course_id", name="uq_teacher_course_auth"),)

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    teacher_user_id: Mapped[int] = mapped_column(ForeignKey("user_accounts.id"), nullable=False, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False, index=True)
    cohort_id: Mapped[int | None] = mapped_column(ForeignKey("class_cohorts.id"), nullable=True, index=True)
    class_scope: Mapped[str] = mapped_column(String(100), default="default")
    authorization_role: Mapped[str] = mapped_column(String(40), default="teacher", index=True)
    status: Mapped[str] = mapped_column(String(40), default="active", index=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    granted_by_user_id: Mapped[int | None] = mapped_column(ForeignKey("user_accounts.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
