from datetime import datetime

from pydantic import BaseModel, Field


class ClassCohortRead(BaseModel):
    id: int
    course_id: int
    name: str
    class_code: str
    description: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TeacherAuthorizationCreate(BaseModel):
    teacher_user_id: int
    course_id: int
    cohort_id: int | None = None
    class_scope: str = "default"
    authorization_role: str = Field(default="teacher", pattern="^(teacher|assistant|temporary)$")
    expires_at: datetime | None = None


class TeacherAuthorizationUpdate(BaseModel):
    cohort_id: int | None = None
    class_scope: str | None = None
    authorization_role: str | None = Field(default=None, pattern="^(teacher|assistant|temporary)$")
    status: str | None = Field(default=None, pattern="^(active|revoked|expired)$")
    expires_at: datetime | None = None


class TeacherAuthorizationRead(BaseModel):
    id: int
    teacher_user_id: int
    course_id: int
    cohort_id: int | None
    class_scope: str
    authorization_role: str
    status: str
    expires_at: datetime | None
    granted_by_user_id: int | None
    created_at: datetime

    model_config = {"from_attributes": True}


class AuditLogRead(BaseModel):
    id: int
    actor_user_id: int | None
    action: str
    target_type: str
    target_id: str
    result: str
    detail_json: str
    created_at: datetime

    model_config = {"from_attributes": True}
