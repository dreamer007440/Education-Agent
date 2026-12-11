from pydantic import BaseModel


class CourseRead(BaseModel):
    id: int
    name: str
    description: str

    model_config = {"from_attributes": True}
