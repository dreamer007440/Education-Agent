from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TeacherInterventionTask(Base):
    __tablename__ = "teacher_intervention_tasks"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False, index=True)
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("learning_resources.id"), nullable=True, index=True)
    teacher_user_id: Mapped[int | None] = mapped_column(ForeignKey("user_accounts.id"), nullable=True, index=True)
    trigger_reason: Mapped[str] = mapped_column(Text, nullable=False)
    target_knowledge_points: Mapped[str] = mapped_column(Text, default="")
    task_payload_json: Mapped[str] = mapped_column(Text, default="{}")
    priority: Mapped[str] = mapped_column(String(20), default="medium")
    status: Mapped[str] = mapped_column(String(40), default="pending")
    teacher_note: Mapped[str] = mapped_column(Text, default="")
    student_feedback: Mapped[str] = mapped_column(Text, default="")
    pre_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    post_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    improvement: Mapped[int | None] = mapped_column(Integer, nullable=True)
    due_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
