from datetime import datetime

from sqlalchemy import DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class RecommendationStrategyVersion(Base):
    __tablename__ = "recommendation_strategy_versions"

    id: Mapped[int] = mapped_column(primary_key=True, index=True)
    strategy_version: Mapped[str] = mapped_column(String(120), unique=True, nullable=False, index=True)
    weights_json: Mapped[str] = mapped_column(Text, default="{}")
    cooldown_days: Mapped[int] = mapped_column(Integer, default=7)
    exploration_rate: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(40), default="archived", index=True)
    change_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)

