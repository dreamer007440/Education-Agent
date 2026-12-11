from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


InterventionStatus = Literal[
    "pending",
    "issued",
    "student_confirmed",
    "in_progress",
    "completed",
    "ineffective_escalated",
]


class InterventionCreate(BaseModel):
    profile_id: int
    resource_id: int | None = None
    trigger_reason: str = Field(min_length=1, max_length=1000)
    target_knowledge_points: list[str] = []
    task_type: str = "remediation"
    assigned_resource_ids: list[int] = []
    assessment_batch_id: int | None = None
    priority: Literal["low", "medium", "high"] = "medium"
    due_at: datetime | None = None
    teacher_note: str = ""


class InterventionStatusUpdate(BaseModel):
    status: InterventionStatus
    student_feedback: str = ""
    post_score: int | None = Field(default=None, ge=0, le=100)


class InterventionUpdate(BaseModel):
    resource_id: int | None = None
    trigger_reason: str | None = Field(default=None, max_length=1000)
    target_knowledge_points: list[str] | None = None
    task_type: str | None = None
    assigned_resource_ids: list[int] | None = None
    assessment_batch_id: int | None = None
    priority: Literal["low", "medium", "high"] | None = None
    due_at: datetime | None = None
    teacher_note: str | None = None
    status: InterventionStatus | None = None


class InterventionRead(BaseModel):
    id: int
    profile_id: int
    resource_id: int | None
    teacher_user_id: int | None
    trigger_reason: str
    target_knowledge_points: str
    task_payload_json: str
    priority: str
    status: str
    teacher_note: str
    student_feedback: str
    pre_score: int | None
    post_score: int | None
    improvement: int | None
    due_at: datetime | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
