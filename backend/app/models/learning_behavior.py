from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LearningBehavior(Base):
    __tablename__ = "learning_behaviors"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False, index=True)
    path_id: Mapped[int | None] = mapped_column(ForeignKey("learning_paths.id"), nullable=True, index=True)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False)
    stage: Mapped[int] = mapped_column(Integer, default=1)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=0)
    score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    engagement_level: Mapped[str] = mapped_column(String(40), default="medium")
    note: Mapped[str] = mapped_column(Text, default="")
    trigger_adjustment: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
