from pydantic import BaseModel, Field

from app.schemas.student_profile import ProfileRead


class ProfileConversationRequest(BaseModel):
    course_id: int = 1
    conversation_text: str


class ProfileFieldChangeRead(BaseModel):
    field: str
    label: str
    previous: str
    current: str


class ProfileConversationResponse(BaseModel):
    extracted_profile: dict[str, str | int]
    profile_summary: str
    dynamic_insight: str
    recommended_actions: list[str]
    risk_alerts: list[str]
    update_log: list[ProfileFieldChangeRead]
    extraction_mode: str = Field(
        default="rules_fallback",
        description="llm：JSON 解析成功；rules_fallback：LLM 不可用或解析失败时回退规则",
    )
    field_confidence: dict[str, float] = Field(default_factory=dict)
    extraction_note: str | None = None


class ProfileConversationCreateResponse(ProfileConversationResponse):
    """对话解析后直接落库建档的完整返回（含新画像 id 与画像对象）。"""

    created_profile_id: int
    created_profile: ProfileRead


# ---------- 单轮对话解析（用于实时预览） ----------


class ProfileConversationRoundRequest(BaseModel):
    """单轮对话解析请求，支持实时预览。"""

    course_id: int = 1
    conversation_text: str
    current_round: int = Field(default=1, ge=1, le=10)


class ProfileConversationRoundResponse(BaseModel):
    """单轮对话解析响应，包含抽取结果、置信度和追问建议。"""

    extracted_profile: dict[str, str | int]
    profile_summary: str
    field_confidence: dict[str, float] = Field(default_factory=dict)
    follow_up_suggestions: list[str] = Field(default_factory=list)
    low_confidence_fields: list[str] = Field(default_factory=list)
    extraction_mode: str = Field(default="rules_fallback")
    extraction_note: str | None = None
    completeness_score: int = Field(default=0, ge=0, le=100)
