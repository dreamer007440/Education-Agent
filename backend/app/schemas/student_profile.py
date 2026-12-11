from pydantic import BaseModel


class ProfileCreate(BaseModel):
    course_id: int
    learning_goal: str
    foundation_level: str
    weak_points: str
    learning_preference: str
    weekly_hours: int
    common_mistakes: str
    coding_ability: str
    major: str = "Computer Science"
    grade: str = "Sophomore"
    cognitive_style: str = "structured and example-driven"
    attention_span: str = "30-40 minutes"
    preferred_modality: str = "text + diagram"
    practice_preference: str = "progressive practice"
    self_regulation_level: str = "medium"
    emotion_risk: str = "low"
    current_focus: str = ""


class ProfileRead(ProfileCreate):
    id: int
    user_id: int | None = None
    mastery_snapshot_json: str
    behavior_summary_json: str
    profile_version: int
    profile_summary: str
    dynamic_insight: str
    recommended_actions_json: str
    risk_alerts_json: str

    model_config = {"from_attributes": True}
