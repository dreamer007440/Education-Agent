from sqlalchemy import ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class StudentProfile(Base):
    __tablename__ = "student_profiles"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("user_accounts.id"), nullable=True, index=True)
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), nullable=False)
    major: Mapped[str] = mapped_column(String(100), default="Computer Science")
    grade: Mapped[str] = mapped_column(String(50), default="Sophomore")
    learning_goal: Mapped[str] = mapped_column(Text, nullable=False)
    foundation_level: Mapped[str] = mapped_column(String(50), nullable=False)
    weak_points: Mapped[str] = mapped_column(Text, nullable=False)
    learning_preference: Mapped[str] = mapped_column(String(100), nullable=False)
    weekly_hours: Mapped[int] = mapped_column(Integer, default=6)
    common_mistakes: Mapped[str] = mapped_column(Text, nullable=False)
    coding_ability: Mapped[str] = mapped_column(String(50), nullable=False)
    cognitive_style: Mapped[str] = mapped_column(String(100), default="structured and example-driven")
    attention_span: Mapped[str] = mapped_column(String(50), default="30-40 minutes")
    preferred_modality: Mapped[str] = mapped_column(String(50), default="text + diagram")
    practice_preference: Mapped[str] = mapped_column(String(50), default="progressive practice")
    self_regulation_level: Mapped[str] = mapped_column(String(50), default="medium")
    emotion_risk: Mapped[str] = mapped_column(String(50), default="low")
    current_focus: Mapped[str] = mapped_column(Text, default="")
    mastery_snapshot_json: Mapped[str] = mapped_column(Text, default="[]")
    behavior_summary_json: Mapped[str] = mapped_column(Text, default="[]")
    profile_version: Mapped[int] = mapped_column(Integer, default=1)
    profile_summary: Mapped[str] = mapped_column(Text, nullable=False)
    dynamic_insight: Mapped[str] = mapped_column(Text, default="")
    recommended_actions_json: Mapped[str] = mapped_column(Text, default="[]")
    risk_alerts_json: Mapped[str] = mapped_column(Text, default="[]")
    update_timeline_json: Mapped[str] = mapped_column(Text, default="[]")

    course: Mapped["Course"] = relationship()
