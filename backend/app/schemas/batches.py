from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import BatchMemberRole, SharedItemType


class BatchCreateRequest(BaseModel):
    join_code: str = Field(min_length=3, max_length=48, examples=["36th-CSE-EVE-A"])
    name: str = Field(min_length=2, max_length=150)
    programme: str = Field(min_length=2, max_length=120)
    batch: str = Field(min_length=1, max_length=60)
    section: str = Field(min_length=1, max_length=40)


class BatchJoinRequest(BaseModel):
    join_code: str = Field(min_length=3, max_length=48)


class BatchGroupResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    join_code: str
    name: str
    programme: str
    batch: str
    section: str
    role: Optional[BatchMemberRole] = None
    pull_shared_routine: bool = True
    pull_shared_links: bool = True
    pull_shared_notices: bool = True
    created_at: datetime


class BatchMembershipUpdate(BaseModel):
    pull_shared_routine: Optional[bool] = None
    pull_shared_links: Optional[bool] = None
    pull_shared_notices: Optional[bool] = None


class SharedItemCreateRequest(BaseModel):
    item_type: SharedItemType
    course_code: Optional[str] = Field(default=None, max_length=32)
    title: str = Field(min_length=2, max_length=200)
    payload_json: Dict[str, Any]


class SharedItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    batch_group_id: UUID
    item_type: SharedItemType
    course_code: Optional[str]
    title: str
    payload_json: Dict[str, Any]
    verified_at: Optional[datetime]
    created_at: datetime
