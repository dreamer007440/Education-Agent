from typing import Literal

from pydantic import BaseModel


class DiagramModelOptionRead(BaseModel):
    id: str
    label: str
    enabled: bool
    available: bool
    description: str = ""


class DiagramModelConfigRead(BaseModel):
    spark_tti_enabled: bool
    hidream_enabled: bool
    allow_student_choice: bool
    default_provider: str
    primary_mode: str = "structured"
    tti_enhance: bool = False
    prompt_version: str = "v1"
    student_choice_enabled: bool
    available_providers: list[DiagramModelOptionRead]
    spark_tti_available: bool
    hidream_available: bool


class DiagramModelConfigUpdate(BaseModel):
    spark_tti_enabled: bool = True
    hidream_enabled: bool = False
    allow_student_choice: bool = False
    default_provider: Literal["spark_tti", "hidream"] = "spark_tti"
    primary_mode: Literal["structured", "tti"] = "structured"
    tti_enhance: bool = False
    prompt_version: str = "v1"
