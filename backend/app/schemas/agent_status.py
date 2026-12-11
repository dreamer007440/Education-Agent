from pydantic import BaseModel


class AgentStepRead(BaseModel):
    step: int
    agent_key: str
    agent_name: str
    status: str
    description: str


class AgentCardRead(BaseModel):
    key: str
    name: str
    title: str
    status: str
    responsibility: str
    input_summary: str
    output_summary: str
    highlight: str
    decision_basis: list[str] = []
    handoff_summary: str = ""
    failure_strategy: str = ""
    evidence_count: int = 0


class AgentWorkflowTaskStepRead(BaseModel):
    key: str
    name: str
    status: str
    message: str
    elapsed_ms: int
    input_summary: str = ""
    output_summary: str = ""
    artifact_refs: list[str] = []
    handoff_to: str = ""
    retry_count: int = 0


class AgentWorkflowTaskRead(BaseModel):
    task_id: str
    profile_id: int
    status: str
    created_at_ms: int
    updated_at_ms: int
    started_at_ms: int | None
    finished_at_ms: int | None
    error: str | None
    retry_count: int
    failed_step_key: str | None = None
    checkpoints: dict[str, dict] = {}
    steps: list[AgentWorkflowTaskStepRead]


class AgentWorkflowStartRequest(BaseModel):
    profile_id: int


class AgentWorkflowRetryRequest(BaseModel):
    from_step: str | None = None
    force_full: bool = False


class WorkflowTraceEventRead(BaseModel):
    id: int
    trace_id: str
    task_id: str
    profile_id: int
    step_key: str | None = None
    event_type: str
    status: str
    elapsed_ms: int
    message: str
    metadata: dict = {}
    created_at_ms: int


class WorkflowTraceTimelineStepRead(BaseModel):
    step_key: str | None = None
    event_type: str
    status: str
    elapsed_ms: int
    message: str
    created_at_ms: int


class WorkflowTraceTimelineRead(BaseModel):
    task_id: str
    profile_id: int
    status: str
    total_elapsed_ms: int
    created_at_ms: int
    steps: list[WorkflowTraceTimelineStepRead]
    event_count: int


class AgentStatusResponse(BaseModel):
    active_profile_id: int | None
    flow_title: str
    agents: list[AgentCardRead]
    steps: list[AgentStepRead]
    latest_workflow_task: AgentWorkflowTaskRead | None = None
