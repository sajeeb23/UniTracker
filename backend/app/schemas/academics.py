from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import (
    AssessmentCategory,
    AssessmentStatus,
    AttendanceStatus,
    CourseLane,
    CourseType,
    PostMortemTag,
    SemesterStatus,
)


# --- Semesters ---
class SemesterCreate(BaseModel):
    label: str = Field(min_length=1, max_length=64, examples=["3.1"])
    status: SemesterStatus = SemesterStatus.planned
    target_gpa: Optional[Decimal] = Field(default=None, ge=0, le=4)
    credit_cap: Optional[Decimal] = Field(default=None, gt=0)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    sort_order: int = 0


class SemesterUpdate(BaseModel):
    label: Optional[str] = Field(default=None, min_length=1, max_length=64)
    status: Optional[SemesterStatus] = None
    target_gpa: Optional[Decimal] = Field(default=None, ge=0, le=4)
    credit_cap: Optional[Decimal] = Field(default=None, gt=0)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    sort_order: Optional[int] = None


class SemesterResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    label: str
    status: SemesterStatus
    target_gpa: Optional[Decimal]
    credit_cap: Optional[Decimal]
    start_date: Optional[date]
    end_date: Optional[date]
    sort_order: int
    created_at: datetime


# --- Courses ---
class CourseCreate(BaseModel):
    semester_id: UUID
    code: str = Field(min_length=2, max_length=32)
    title: str = Field(min_length=2, max_length=200)
    credit_hours: Decimal = Field(gt=0, le=12)
    type: CourseType = CourseType.theory
    lane: Optional[CourseLane] = None  # defaults to recovery for supple/retake
    instructor_name: Optional[str] = Field(default=None, max_length=150)
    target_ca_score: Decimal = Field(default=Decimal("55.00"), ge=0, le=60)
    weights_json: Optional[Dict[str, Any]] = None
    planned_total_classes: int = Field(default=14, gt=0, le=100)
    max_absences_allowed: int = Field(default=3, ge=0, le=50)
    classroom_course_id: Optional[str] = Field(default=None, max_length=128)
    classroom_url: Optional[str] = None
    source_record_id: Optional[UUID] = None


class CourseUpdate(BaseModel):
    code: Optional[str] = Field(default=None, min_length=2, max_length=32)
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    credit_hours: Optional[Decimal] = Field(default=None, gt=0, le=12)
    type: Optional[CourseType] = None
    lane: Optional[CourseLane] = None
    instructor_name: Optional[str] = Field(default=None, max_length=150)
    target_ca_score: Optional[Decimal] = Field(default=None, ge=0, le=60)
    weights_json: Optional[Dict[str, Any]] = None
    planned_total_classes: Optional[int] = Field(default=None, gt=0, le=100)
    max_absences_allowed: Optional[int] = Field(default=None, ge=0, le=50)
    classroom_course_id: Optional[str] = None
    classroom_url: Optional[str] = None
    is_cleared: Optional[bool] = None
    is_archived: Optional[bool] = None


class CourseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    semester_id: UUID
    code: str
    title: str
    credit_hours: Decimal
    type: CourseType
    lane: CourseLane
    instructor_name: Optional[str]
    target_ca_score: Decimal
    weights_json: Dict[str, Any]
    planned_total_classes: int
    max_absences_allowed: int
    classroom_course_id: Optional[str]
    classroom_url: Optional[str]
    is_cleared: bool
    is_archived: bool
    metrics: Optional[Dict[str, Any]] = None


# --- Routine Slots ---
class RoutineSlotCreate(BaseModel):
    course_id: UUID
    day_of_week: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    is_lab: bool = False
    delivery_mode: str = Field(default="online", pattern="^(online|physical|hybrid)$")
    room_location: Optional[str] = Field(default=None, max_length=120)
    instructor_name: Optional[str] = Field(default=None, max_length=150)
    meet_url: Optional[str] = None
    backup_url: Optional[str] = None
    effective_from: Optional[date] = None
    effective_until: Optional[date] = None


class RoutineSlotUpdate(BaseModel):
    day_of_week: Optional[int] = Field(default=None, ge=0, le=6)
    start_time: Optional[time] = None
    end_time: Optional[time] = None
    is_lab: Optional[bool] = None
    delivery_mode: Optional[str] = Field(default=None, pattern="^(online|physical|hybrid)$")
    room_location: Optional[str] = None
    instructor_name: Optional[str] = None
    meet_url: Optional[str] = None
    backup_url: Optional[str] = None
    effective_from: Optional[date] = None
    effective_until: Optional[date] = None
    is_active: Optional[bool] = None


class RoutineSlotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    course_id: UUID
    course_code: Optional[str] = None
    course_title: Optional[str] = None
    day_of_week: int
    start_time: time
    end_time: time
    is_lab: bool
    delivery_mode: str
    room_location: Optional[str]
    instructor_name: Optional[str]
    meet_url: Optional[str]
    backup_url: Optional[str]
    verified_at: Optional[datetime]
    is_active: bool


# --- Assessments ---
class AssessmentCreate(BaseModel):
    course_id: UUID
    category: AssessmentCategory
    title: str = Field(min_length=2, max_length=200)
    description: Optional[str] = None
    raw_score: Optional[Decimal] = Field(default=None, ge=0)
    max_score: Decimal = Field(gt=0)
    weight: Decimal = Field(ge=0, le=100)
    status: AssessmentStatus = AssessmentStatus.upcoming
    due_at: Optional[datetime] = None
    draft_url: Optional[str] = None
    submission_url: Optional[str] = None
    post_mortem_tag: Optional[PostMortemTag] = None
    post_mortem_note: Optional[str] = None


class AssessmentUpdate(BaseModel):
    category: Optional[AssessmentCategory] = None
    title: Optional[str] = Field(default=None, min_length=2, max_length=200)
    description: Optional[str] = None
    raw_score: Optional[Decimal] = Field(default=None, ge=0)
    max_score: Optional[Decimal] = Field(default=None, gt=0)
    weight: Optional[Decimal] = Field(default=None, ge=0, le=100)
    status: Optional[AssessmentStatus] = None
    due_at: Optional[datetime] = None
    draft_url: Optional[str] = None
    submission_url: Optional[str] = None
    post_mortem_tag: Optional[PostMortemTag] = None
    post_mortem_note: Optional[str] = None


class AssessmentSubmitRequest(BaseModel):
    submission_url: Optional[str] = None
    verified: bool = False


class AssessmentDraftCheckRequest(BaseModel):
    draft_url: Optional[str] = None


class AssessmentResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    course_id: UUID
    course_code: Optional[str] = None
    category: AssessmentCategory
    title: str
    description: Optional[str]
    raw_score: Optional[Decimal]
    max_score: Decimal
    weight: Decimal
    status: AssessmentStatus
    due_at: Optional[datetime]
    draft_url: Optional[str]
    draft_checked_at: Optional[datetime]
    submission_url: Optional[str]
    submitted_at: Optional[datetime]
    verified_at: Optional[datetime]
    post_mortem_tag: Optional[PostMortemTag]
    post_mortem_note: Optional[str]
    classroom_url: Optional[str]
    created_at: datetime


# --- Attendance ---
class AttendanceLogRequest(BaseModel):
    slot_id: UUID
    class_date: date
    status: AttendanceStatus
    reason: Optional[str] = Field(default=None, max_length=300)


class AttendanceLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    course_id: UUID
    slot_id: UUID
    class_date: date
    status: AttendanceStatus
    reason: Optional[str]
    prompted_at: Optional[datetime]
    logged_at: Optional[datetime]
