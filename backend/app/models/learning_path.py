from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LearningPath(Base):
    __tablename__ = "learning_paths"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    goal: Mapped[str] = mapped_column(Text, nullable=False)
    total_stages: Mapped[int] = mapped_column(Integer, default=3)
    status: Mapped[str] = mapped_column(String(50), default="active")
    current_stage: Mapped[int] = mapped_column(Integer, default=1)
    path_version: Mapped[int] = mapped_column(Integer, default=1)
    adjust_reason: Mapped[str] = mapped_column(Text, default="")
    weekly_plan_json: Mapped[str] = mapped_column(Text, default="[]")
    stages_json: Mapped[str] = mapped_column(Text, nullable=False)
