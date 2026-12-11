from pydantic import BaseModel


class SystemStatusRead(BaseModel):
    app_name: str
    app_env: str
    llm_enabled: bool
    llm_available: bool
    knowledge_document_count: int
    knowledge_chunk_count: int
    stream_enabled: bool
    workflow_checkpoint_enabled: bool = True
    workflow_trace_enabled: bool = True
    workflow_trace_count: int = 0
    langfuse_configured: bool = False
    safety_blocked_resource_count: int
    multimodal_asset_total: int = 0
    multimodal_asset_new_7d: int = 0
    multimodal_asset_type_ratio: dict[str, int] = {}


class ImageHealthRead(BaseModel):
    image_generation_enabled: bool
    config_complete: bool
    missing_config: list[str]
    endpoint: str
    network_reachable: bool
    network_detail: str
    tls_handshake_ok: bool
    raw_exception: str | None = None
    probe_executed: bool
    probe_ok: bool
    probe_error: str | None = None
    advice: list[str] = []


class FixedEvalItemRead(BaseModel):
    id: str
    question: str | None = None
    expected_mode: str
    grounded: bool
    cited: bool
    review_status: str
    confidence: int
    result: str
    insufficiency_reason: str | None = None


class FixedEvalSummaryRead(BaseModel):
    total_questions: int
    grounded_total: int
    grounded_hit: int
    grounded_cited: int
    reject_total: int
    reject_correct: int
    hit_rate: int
    citation_rate: int
    correct_reject_rate: int
    overall_reject_rate: int
    generated_at: str | None = None
    knowledge_document_count: int | None = None
    knowledge_chunk_count: int | None = None
    knowledge_version: str | None = None
    import_batch: str | None = None
    output_markdown: str | None = None
    items: list[FixedEvalItemRead] = []
