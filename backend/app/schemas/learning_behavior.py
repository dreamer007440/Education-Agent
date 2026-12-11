from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.schemas.learning_path import LearningPathRead

LearningBehaviorEventType = Literal[
    "lesson_complete",
    "practice_complete",
    "quiz_submit",
    "qa_interaction",
    "reflection_note",
    "resource_open",
    "resource_export",
    "diagram_generate",
    "video_draft_generate",
    "resource_exposure",
    "resource_click",
    "resource_start",
    "resource_complete",
    "resource_favorite",
    "resource_skip",
    "resource_too_hard",
    "resource_too_easy",
    "resource_irrelevant",
    "resource_format_dislike",
]
LearningEngagementLevel = Literal["high", "medium", "low"]


class LearningBehaviorCreate(BaseModel):
    profile_id: int
    event_type: LearningBehaviorEventType
    stage: int = 1
    duration_minutes: int = 0
    score: int | None = None
    engagement_level: LearningEngagementLevel = "medium"
    note: str = ""
    trigger_adjustment: bool = False


class LearningBehaviorRead(BaseModel):
    id: int
    profile_id: int
    path_id: int | None
    event_type: LearningBehaviorEventType
    stage: int
    duration_minutes: int
    score: int | None
    engagement_level: LearningEngagementLevel
    note: str
    trigger_adjustment: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class LearningBehaviorProfileUpdate(BaseModel):
    profile_version_before: int
    profile_version_after: int
    changed_fields: list[str]
    summary: str


class LearningBehaviorCreateResponse(BaseModel):
    behavior: LearningBehaviorRead
    profile_update: LearningBehaviorProfileUpdate | None = None
    path_update: LearningPathRead | None = None
    resource_regenerated: bool = False


class LearningPathAdjustRequest(BaseModel):
    profile_id: int
    reason: str | None = None


class LearningPathAdjustResponse(BaseModel):
    path: LearningPathRead
    adjustment_summary: str
    behavior_summary: list[str]
