from pydantic import BaseModel


class LearningStageRead(BaseModel):
    stage: int
    title: str
    objective: str
    prerequisites: list[str] = []
    recommended_resource_types: list[str] = []
    estimated_minutes: int = 0
    completion_criteria: list[str] = []
    next_action: str = ""
    focus_topic: str = ""


class LearningPathRead(BaseModel):
    id: int
    course_id: int
    profile_id: int
    title: str
    goal: str
    total_stages: int
    status: str
    current_stage: int
    path_version: int
    adjust_reason: str
    weekly_plan_json: str
    stages_json: str
    stages: list[LearningStageRead] = []

    model_config = {"from_attributes": True}
