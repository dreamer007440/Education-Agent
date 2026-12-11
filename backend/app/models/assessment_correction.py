from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AssessmentCorrection(Base):
    __tablename__ = "assessment_corrections"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    answer_id: Mapped[int] = mapped_column(ForeignKey("assessment_answers.id"), nullable=False, index=True)
    batch_id: Mapped[int] = mapped_column(ForeignKey("assessment_batches.id"), nullable=False, index=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False, index=True)
    question_id: Mapped[int | None] = mapped_column(ForeignKey("assessment_questions.id"), nullable=True, index=True)
    knowledge_point: Mapped[str] = mapped_column(String(120), default="", index=True)
    mistake_tag: Mapped[str] = mapped_column(String(120), default="")
    original_answer: Mapped[str] = mapped_column(Text, default="")
    correction_text: Mapped[str] = mapped_column(Text, nullable=False)
    reflection_summary: Mapped[str] = mapped_column(Text, default="")
    teacher_feedback: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(40), default="submitted", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
