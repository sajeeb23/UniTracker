from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.enums import DevicePlatform, UserRole


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    student_id: str = Field(min_length=2, max_length=64)
    full_name: str = Field(min_length=2, max_length=150)
    programme: str = Field(default="", max_length=120)
    batch: str = Field(default="", max_length=60)
    section: str = Field(default="", max_length=40)
    timezone: str = Field(default="Asia/Dhaka", max_length=64)
    device_label: Optional[str] = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    device_label: Optional[str] = Field(default=None, max_length=120)


class GoogleOAuthRequest(BaseModel):
    id_token: str
    student_id: Optional[str] = Field(default=None, max_length=64)
    programme: Optional[str] = Field(default=None, max_length=120)
    batch: Optional[str] = Field(default=None, max_length=60)
    section: Optional[str] = Field(default=None, max_length=40)
    timezone: str = Field(default="Asia/Dhaka", max_length=64)
    device_label: Optional[str] = Field(default=None, max_length=120)


class RefreshRequest(BaseModel):
    refresh_token: str


class LogoutRequest(BaseModel):
    refresh_token: str


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    role: UserRole
    student_id: str
    full_name: str
    programme: str
    batch: str
    section: str
    timezone: str
    grading_policy_json: Dict[str, Any]
    created_at: datetime


class UserUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    student_id: Optional[str] = Field(default=None, min_length=2, max_length=64)
    programme: Optional[str] = Field(default=None, max_length=120)
    batch: Optional[str] = Field(default=None, max_length=60)
    section: Optional[str] = Field(default=None, max_length=40)
    timezone: Optional[str] = Field(default=None, max_length=64)
    grading_policy_json: Optional[Dict[str, Any]] = None


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserResponse


class DeviceRegisterRequest(BaseModel):
    platform: DevicePlatform
    device_name: Optional[str] = Field(default=None, max_length=120)
    fcm_token: Optional[str] = None
    web_push_sub: Optional[Dict[str, Any]] = None
    app_version: Optional[str] = Field(default=None, max_length=40)


class DeviceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    platform: DevicePlatform
    device_name: Optional[str]
    app_version: Optional[str]
    last_seen_at: datetime
    is_active: bool
