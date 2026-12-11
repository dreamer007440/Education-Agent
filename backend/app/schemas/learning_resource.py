from typing import Literal

from pydantic import BaseModel, Field


class KnowledgeDiagramRequest(BaseModel):
    provider: str | None = None
    force_tti: bool = False


class KnowledgeDiagramResult(BaseModel):
    ok: bool
    resource_id: int
    asset_url: str | None = None
    asset_kind: str | None = None
    provider: str | None = None
    model_used: str | None = None
    diagram_engine: str | None = None
    retries_used: int = 0
    error: str | None = None


class VideoDraftResult(BaseModel):
    ok: bool
    resource_id: int
    json_url: str | None = None
    markdown_url: str | None = None
    model_used: str | None = None
    retries_used: int = 0
    error: str | None = None


class ResourceDocumentResult(BaseModel):
    ok: bool
    resource_id: int
    markdown_file_url: str | None = None
    document_file_url: str | None = None
    document_file_ready: bool = False
    error: str | None = None


class ResourceDocumentBatchResult(BaseModel):
    ok: bool
    profile_id: int
    processed: int
    ready_count: int


class PptFileResult(BaseModel):
    ok: bool
    resource_id: int
    ppt_file_url: str | None = None
    ppt_file_ready: bool = False
    sid: str | None = None
    total_pages: int | None = None
    error: str | None = None


class ResourceReviewUpdate(BaseModel):
    status: Literal["teacher_approved", "teacher_rejected"]
    note: str = Field(default="", max_length=2000)


class ResourceRecommendationFeedbackCreate(BaseModel):
    profile_id: int
    feedback_type: Literal[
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
    recommendation_id: str | None = None
    note: str = Field(default="", max_length=1000)


class ResourceRecommendationFeedbackRead(BaseModel):
    ok: bool
    behavior_id: int
    resource_id: int
    feedback_type: str


class ResourceRead(BaseModel):
    id: int
    course_id: int
    profile_id: int
    resource_type: str
    title: str
    content: str
    summary: str
    difficulty_level: str
    estimated_minutes: int
    target_stage: int
    generation_reason: str
    review_status: str
    modality: str
    resource_meta_json: str
    source_refs: str

    model_config = {"from_attributes": True}
