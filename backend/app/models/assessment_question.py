from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AssessmentQuestion(Base):
    __tablename__ = "assessment_questions"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False, index=True)
    knowledge_point: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    difficulty: Mapped[str] = mapped_column(String(40), default="基础", index=True)
    cognitive_level: Mapped[str] = mapped_column(String(40), default="理解")
    question_type: Mapped[str] = mapped_column(String(40), default="short_answer")
    equivalent_group: Mapped[str] = mapped_column(String(80), default="default", index=True)
    version: Mapped[str] = mapped_column(String(40), default="v1")
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    standard_answer: Mapped[str] = mapped_column(Text, default="")
    rubric: Mapped[str] = mapped_column(Text, default="")
    test_cases_json: Mapped[str] = mapped_column(Text, default="[]")
    exposure_count: Mapped[int] = mapped_column(Integer, default=0, index=True)
    discrimination_index: Mapped[float] = mapped_column(Float, default=0)
    reliability_score: Mapped[float] = mapped_column(Float, default=0)
    quality_status: Mapped[str] = mapped_column(String(40), default="normal", index=True)
    last_exposed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(40), default="active", index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
