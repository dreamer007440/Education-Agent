from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

TeacherMessageType = Literal["reminder", "resource_review"]
TeacherReviewStatus = Literal["approved", "rejected"]


class TeacherMessageCreate(BaseModel):
    profile_id: int
    resource_id: int | None = None
    message_type: TeacherMessageType = "reminder"
    title: str = Field(min_length=1, max_length=200)
    content: str = Field(min_length=1)
    review_status: TeacherReviewStatus | None = None


class TeacherMessageRead(BaseModel):
    id: int
    profile_id: int
    resource_id: int | None = None
    message_type: TeacherMessageType
    title: str
    content: str
    review_status: TeacherReviewStatus | None = None
    read: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TeacherMessageMarkRead(BaseModel):
    profile_id: int
