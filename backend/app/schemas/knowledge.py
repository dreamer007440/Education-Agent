from pydantic import BaseModel


class KnowledgeDocumentRead(BaseModel):
    id: int
    course_id: int
    title: str
    source_type: str
    source_path: str
    chapter: str
    source_label: str
    status: str
    review_status: str

    model_config = {"from_attributes": True}


class KnowledgeDocumentDetailRead(KnowledgeDocumentRead):
    content: str


class KnowledgeChunkRead(BaseModel):
    id: int
    document_id: int
    course_id: int
    chunk_index: int
    chapter: str
    section: str
    content: str
    keywords: str
    evidence_weight: float

    model_config = {"from_attributes": True}


class KnowledgeSearchRequest(BaseModel):
    query: str
    course_id: int | None = None
    limit: int = 5


class KnowledgeSearchResult(BaseModel):
    chunk_id: int
    document_id: int
    title: str
    chapter: str
    section: str
    content: str
    keywords: str
    score: int


class KnowledgeSourceRead(BaseModel):
    document_id: int
    title: str
    chapter: str
    section: str
    chunk_id: int
    excerpt: str
    evidence_weight: float


class KnowledgeAskRequest(BaseModel):
    question: str
    course_id: int | None = None
    limit: int = 3


class KnowledgeAnswerResponse(BaseModel):
    question: str
    answer: str
    source_refs: list[str]
    sources: list[KnowledgeSourceRead] = []
    basis_summary: str = ""
    grounded: bool = True
    confidence: int = 0
    review_status: str = "grounded"
    evidence: list[str] = []
    evidence_map: list[dict[str, str | int | float]] = []
    safety_strategy: list[str] = []
    review_trace: list[str] = []
    insufficiency_reason: str | None = None
    llm_fallback: bool = False
    llm_error: str | None = None
    llm_mode: str = "llm_generated"


class KnowledgeDiagramExplainRequest(BaseModel):
    question: str
    answer: str
    evidence: list[str] = []
    provider: str | None = None


class KnowledgeDiagramExplainResponse(BaseModel):
    ok: bool
    asset_url: str | None = None
    error: str | None = None
    asset_kind: str | None = None


class KnowledgeUploadResponse(BaseModel):
    filename: str
    saved_path: str
    imported_documents: int
    imported_chunks: int


class KnowledgeReindexResponse(BaseModel):
    imported_documents: int
    imported_chunks: int
    total_documents: int
    total_chunks: int


class KnowledgeDeleteResponse(BaseModel):
    document_id: int
    title: str
    deleted: bool
