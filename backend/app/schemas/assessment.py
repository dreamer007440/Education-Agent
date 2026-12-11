from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


AssessmentBatchType = Literal["diagnostic", "stage", "delayed", "transfer"]


class AssessmentBatchCreate(BaseModel):
    profile_id: int
    batch_type: AssessmentBatchType
    stage: int = Field(default=1, ge=1)
    knowledge_points: list[str] = []
    question_count: int = Field(default=5, ge=3, le=12)


class AssessmentBatchSubmit(BaseModel):
    score: int = Field(ge=0, le=100)
    evidence_summary: str = ""


class AssessmentAnswerSubmit(BaseModel):
    question_id: int | None = None
    knowledge_point: str = ""
    difficulty: str = ""
    answer_text: str = ""
    score: int | None = Field(default=None, ge=0, le=100)
    duration_seconds: int = Field(default=0, ge=0)
    hint_count: int = Field(default=0, ge=0)
    mistake_tag: str = ""
    rubric_feedback: str = ""


class AssessmentAnswerRead(BaseModel):
    id: int
    batch_id: int
    profile_id: int
    question_id: int | None
    knowledge_point: str
    difficulty: str
    answer_text: str
    score: int
    duration_seconds: int
    hint_count: int
    mistake_tag: str
    rubric_feedback: str
    created_at: datetime

    model_config = {"from_attributes": True}


class AssessmentCorrectionCreate(BaseModel):
    answer_id: int
    correction_text: str = Field(min_length=1, max_length=4000)
    reflection_summary: str = ""


class AssessmentCorrectionRead(BaseModel):
    id: int
    answer_id: int
    batch_id: int
    profile_id: int
    question_id: int | None
    knowledge_point: str
    mistake_tag: str
    original_answer: str
    correction_text: str
    reflection_summary: str
    teacher_feedback: str
    status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class AssessmentBatchRead(BaseModel):
    id: int
    profile_id: int
    course_id: int
    batch_type: str
    stage: int
    knowledge_points_json: str
    question_set_json: str
    status: str
    score: int | None
    evidence_summary: str
    created_at: datetime
    completed_at: datetime | None

    model_config = {"from_attributes": True}


class AssessmentQualityRead(BaseModel):
    question_count: int
    answer_count: int
    average_score: float
    average_duration_seconds: float
    average_hint_count: float
    difficulty_distribution: dict[str, int]
    abnormal_question_count: int
    top_mistake_tags: dict[str, int]
    discrimination_average: float
    reliability_average: float
    cooling_question_count: int
    quality_status_distribution: dict[str, int]
    question_samples: list[dict[str, str | int | float | None]]


class AssessmentQuestionRead(BaseModel):
    id: int
    course_id: int
    knowledge_point: str
    difficulty: str
    cognitive_level: str
    question_type: str
    equivalent_group: str
    version: str
    prompt: str
    standard_answer: str
    rubric: str
    exposure_count: int
    discrimination_index: float
    reliability_score: float
    quality_status: str
    status: str
    created_at: datetime

    model_config = {"from_attributes": True}
