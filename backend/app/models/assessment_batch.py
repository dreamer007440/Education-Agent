from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AssessmentBatch(Base):
    __tablename__ = "assessment_batches"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False, index=True)
    batch_type: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    stage: Mapped[int] = mapped_column(Integer, default=1)
    knowledge_points_json: Mapped[str] = mapped_column(Text, default="[]")
    question_set_json: Mapped[str] = mapped_column(Text, default="[]")
    status: Mapped[str] = mapped_column(String(40), default="generated")
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    evidence_summary: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
