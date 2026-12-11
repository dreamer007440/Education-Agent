from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class LearningResource(Base):
    __tablename__ = "learning_resources"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False)
    profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id"), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(50), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    difficulty_level: Mapped[str] = mapped_column(String(50), default="intermediate")
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=20)
    target_stage: Mapped[int] = mapped_column(Integer, default=1)
    generation_reason: Mapped[str] = mapped_column(Text, default="")
    review_status: Mapped[str] = mapped_column(String(50), default="grounded")
    modality: Mapped[str] = mapped_column(String(50), default="text")
    resource_meta_json: Mapped[str] = mapped_column(Text, default="{}")
    source_refs: Mapped[str] = mapped_column(Text, nullable=False)
