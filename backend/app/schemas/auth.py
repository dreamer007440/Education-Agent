from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


UserRole = Literal["student", "teacher", "admin"]


class UserAccountRead(BaseModel):
    id: int
    username: str
    display_name: str
    role: UserRole
    created_at: datetime

    model_config = {"from_attributes": True}


class AuthRegisterRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=6, max_length=50)
    display_name: str = Field(min_length=2, max_length=50)
    role: UserRole


class AuthLoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    password: str = Field(min_length=6, max_length=50)
    role: UserRole


class ResetPasswordRequest(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    role: UserRole
    new_password: str = Field(min_length=6, max_length=50)


class AuthResponse(BaseModel):
    token: str
    user: UserAccountRead
