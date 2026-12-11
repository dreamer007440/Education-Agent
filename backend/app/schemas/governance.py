from typing import Any

from pydantic import BaseModel, Field


class RecommendationStrategyRead(BaseModel):
    strategy_version: str
    weights: dict[str, float]
    cooldown_days: int
    exploration_rate: float
    updated_at: str


class RecommendationStrategyUpdate(BaseModel):
    weights: dict[str, float] = Field(default_factory=dict)
    cooldown_days: int | None = Field(default=None, ge=1, le=30)
    exploration_rate: float | None = Field(default=None, ge=0, le=0.3)
    change_note: str = ""


class RecommendationStrategyVersionRead(RecommendationStrategyRead):
    id: int
    status: str
    change_note: str


class GovernanceDashboardRead(BaseModel):
    recommendation: dict[str, int | float | str]
    learning_effect: dict[str, int | float | str]
    intervention: dict[str, int | float | str]
    assessment: dict[str, int | float | str]
    strategy: RecommendationStrategyRead
    ab_test: dict[str, Any]
    drilldown: dict
    strategy_effect_curve: list[dict[str, int | float | str]] = []
