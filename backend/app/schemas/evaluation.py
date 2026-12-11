from pydantic import BaseModel


class EvaluationMetricRead(BaseModel):
    key: str
    label: str
    value: int
    trend: str


class EvaluationRecommendationRead(BaseModel):
    title: str
    description: str


class EvaluationInsightRead(BaseModel):
    title: str
    description: str


class EvaluationComparisonRead(BaseModel):
    label: str
    before: float
    after: float
    delta: float


class EvaluationLoopClosureRead(BaseModel):
    portrait_updated: bool
    path_adjusted: bool
    resource_recommended_again: bool
    adjustment_trigger_count: int
    latest_action: str
    latest_summary: str


class KnowledgeMasteryEvidenceRead(BaseModel):
    knowledge_point: str
    mastery: int
    evidence_count: int
    confidence: str
    basis: str


class EvaluationLayerRead(BaseModel):
    key: str
    label: str
    score: int
    sample_count: int
    confidence_interval: str
    model: str
    evidence: str


class EvaluationReportResponse(BaseModel):
    profile_id: int | None
    report_title: str
    summary: str
    metrics: list[EvaluationMetricRead]
    evaluation_basis: list[str]
    path_adjustments: list[EvaluationInsightRead]
    weak_point_change: list[str]
    resource_usage: list[dict[str, str | int]]
    recommendations: list[EvaluationRecommendationRead]
    comparisons: list[EvaluationComparisonRead] = []
    loop_closure: EvaluationLoopClosureRead | None = None
    stream_enabled: bool = True
    safety_blocked_count: int = 0
    safety_block_rate: int = 0
    multimodal_asset_total: int = 0
    multimodal_asset_new_7d: int = 0
    multimodal_asset_type_ratio: dict[str, int] = {}
    credibility_signals: list[str] = []
    safety_layers: list[str] = []
    demo_storyline: list[str] = []
    knowledge_mastery_evidence: list[KnowledgeMasteryEvidenceRead] = []
    layered_effects: list[EvaluationLayerRead] = []
