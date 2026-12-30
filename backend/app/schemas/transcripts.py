from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import AttemptTag, SnapshotStatus, TranscriptSourceType


class CourseRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    snapshot_id: UUID
    logical_course_key: str
    semester_label: str
    course_code: str
    course_title: str
    credit_hours: Optional[Decimal]
    raw_status_marker: Optional[str]
    attempt_tag: AttemptTag
    taken_with_batch: Optional[str]
    letter_grade: Optional[str]
    grade_point: Optional[Decimal]
    gp_x_ch: Optional[Decimal]
    is_manual_override: bool
    manual_override_reason: Optional[str]
    flags_json: List[str]
    source_page: Optional[int]
    parse_confidence: Optional[Decimal]
    is_duplicate_suppressed: bool
    is_included_in_cgpa: bool


class CourseRecordUpdateRequest(BaseModel):
    semester_label: Optional[str] = None
    course_code: Optional[str] = None
    course_title: Optional[str] = None
    credit_hours: Optional[Decimal] = Field(default=None, ge=0, le=20)
    raw_status_marker: Optional[str] = None
    attempt_tag: Optional[AttemptTag] = None
    letter_grade: Optional[str] = None
    grade_point: Optional[Decimal] = Field(default=None, ge=0, le=4)
    is_duplicate_suppressed: Optional[bool] = None
    is_included_in_cgpa: Optional[bool] = None
    is_manual_override: bool = True
    manual_override_reason: Optional[str] = Field(default=None, max_length=300)


class CourseRecordCreateRequest(BaseModel):
    semester_label: str = Field(min_length=1, max_length=64)
    course_code: str = Field(min_length=2, max_length=32)
    course_title: str = Field(default="", max_length=200)
    credit_hours: Decimal = Field(gt=0, le=20)
    letter_grade: str = Field(min_length=1, max_length=10)


class TranscriptSnapshotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    source_type: TranscriptSourceType
    status: SnapshotStatus
    is_active: bool
    original_filename: Optional[str]
    page_count: Optional[int]
    is_draft: bool
    draft_disclaimer_text: Optional[str]
    computed_cgpa: Optional[Decimal]
    computed_credits: Optional[Decimal]
    is_manual_override: bool
    manual_cgpa: Optional[Decimal]
    manual_credits: Optional[Decimal]
    manual_override_reason: Optional[str]
    diff_summary_json: Dict[str, Any]
    parser_warnings_json: List[Dict[str, Any]]
    imported_at: datetime
    committed_at: Optional[datetime]
    records: Optional[List[CourseRecordResponse]] = None


class CommitSnapshotRequest(BaseModel):
    overwrite_manual_overrides: bool = False


class ManualCgpaOverrideRequest(BaseModel):
    manual_cgpa: Decimal = Field(ge=0, le=4)
    manual_credits: Optional[Decimal] = Field(default=None, ge=0)
    reason: str = Field(min_length=2, max_length=300)
