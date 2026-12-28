from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import AssessmentCategory, NoticeSourceType, NoticeVerificationStatus


class NoticeParseRequest(BaseModel):
    raw_text: str = Field(min_length=3, max_length=4000)
    source_type: NoticeSourceType = NoticeSourceType.whatsapp
    matched_course_id: Optional[UUID] = None


class NoticeUpdateRequest(BaseModel):
    parsed_json: Optional[Dict[str, Any]] = None
    matched_course_id: Optional[UUID] = None
    verification_status: Optional[NoticeVerificationStatus] = None


class NoticeConfirmRequest(BaseModel):
    course_id: UUID
    category: AssessmentCategory = AssessmentCategory.assignment
    title: str = Field(min_length=2, max_length=200)
    due_at: Optional[datetime] = None
    max_score: Decimal = Field(default=Decimal("10"), gt=0)
    weight: Decimal = Field(default=Decimal("5"), ge=0, le=100)
    description: Optional[str] = None
    classroom_url: Optional[str] = None


class NoticeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_type: NoticeSourceType
    raw_text: str
    parsed_json: Dict[str, Any]
    parser_engine: Optional[str]
    parser_confidence: Optional[Decimal]
    verification_status: NoticeVerificationStatus
    matched_course_id: Optional[UUID]
    confirmed_assessment_id: Optional[UUID]
    reviewed_at: Optional[datetime]
    created_at: datetime
