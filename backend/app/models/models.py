from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4

from sqlalchemy import (
    Boolean,
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    LargeBinary,
    Numeric,
    SmallInteger,
    String,
    Text,
    Time,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import ARRAY, CITEXT, JSONB, UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.models.enums import (
    AssessmentCategory,
    AssessmentStatus,
    AttemptTag,
    AttendanceStatus,
    BatchMemberRole,
    CourseLane,
    CourseType,
    DevicePlatform,
    NoticeSourceType,
    NoticeVerificationStatus,
    NotificationChannel,
    NotificationState,
    PostMortemTag,
    ReminderEntityType,
    ReminderStage,
    SemesterStatus,
    SharedItemType,
    SnapshotStatus,
    TranscriptSourceType,
    UserRole,
)

DEFAULT_GRADING_POLICY: Dict[str, Any] = {
    "retake_rule": "best_grade",
    "supple_grade_cap": None,
    "default_ca_weight": 60,
    "default_final_weight": 40,
    "default_target_ca": 55,
    "default_max_absence_pct": 25,
    "scale": [
        {"letter": "A+", "min_mark": 80, "gp": 4.00},
        {"letter": "A", "min_mark": 75, "gp": 3.75},
        {"letter": "A-", "min_mark": 70, "gp": 3.50},
        {"letter": "B+", "min_mark": 65, "gp": 3.25},
        {"letter": "B", "min_mark": 60, "gp": 3.00},
        {"letter": "B-", "min_mark": 55, "gp": 2.75},
        {"letter": "C+", "min_mark": 50, "gp": 2.50},
        {"letter": "C", "min_mark": 45, "gp": 2.25},
        {"letter": "D", "min_mark": 40, "gp": 2.00},
        {"letter": "F", "min_mark": 0, "gp": 0.00},
    ],
}

DEFAULT_COURSE_WEIGHTS: Dict[str, Any] = {
    "ca_total": 60,
    "final_total": 40,
    "breakdown": {
        "attendance": 10,
        "ct": 20,
        "quiz": 10,
        "assignment": 20,
    },
    "ct_best_n": None,
}


def _enum(enum_cls: type, name: str) -> SAEnum:
    return SAEnum(enum_cls, name=name, create_type=False)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )


# ---------------------------------------------------------------------------
# 1. Users, Auth & Optional Batch Sharing Layer
# ---------------------------------------------------------------------------
class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(CITEXT(), unique=True, nullable=False)
    password_hash: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    role: Mapped[UserRole] = mapped_column(_enum(UserRole, "user_role"), default=UserRole.student, nullable=False)
    student_id: Mapped[str] = mapped_column(String(64), nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    programme: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    batch: Mapped[str] = mapped_column(String(60), default="", nullable=False)
    section: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Dhaka", nullable=False)
    grading_policy_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, default=lambda: dict(DEFAULT_GRADING_POLICY), nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class OAuthAccount(Base, TimestampMixin):
    __tablename__ = "oauth_accounts"
    __table_args__ = (
        UniqueConstraint("provider", "provider_account_id"),
        UniqueConstraint("user_id", "provider"),
    )

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    provider: Mapped[str] = mapped_column(String(40), nullable=False)
    provider_account_id: Mapped[str] = mapped_column(String(255), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(CITEXT(), nullable=True)
    encrypted_access_token: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    encrypted_refresh_token: Mapped[Optional[bytes]] = mapped_column(LargeBinary, nullable=True)
    scopes: Mapped[List[str]] = mapped_column(ARRAY(Text), default=list, nullable=False)
    token_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    sync_status: Mapped[str] = mapped_column(String(40), default="connected", nullable=False)
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token_hash: Mapped[str] = mapped_column(Text, unique=True, nullable=False)
    device_label: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class BatchGroup(Base, TimestampMixin):
    __tablename__ = "batch_groups"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    join_code: Mapped[str] = mapped_column(CITEXT(), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    programme: Mapped[str] = mapped_column(String(120), nullable=False)
    batch: Mapped[str] = mapped_column(String(60), nullable=False)
    section: Mapped[str] = mapped_column(String(40), nullable=False)
    created_by: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class BatchMembership(Base):
    __tablename__ = "batch_memberships"
    __table_args__ = (UniqueConstraint("batch_group_id", "user_id"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    batch_group_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("batch_groups.id", ondelete="CASCADE"), nullable=False)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[BatchMemberRole] = mapped_column(_enum(BatchMemberRole, "batch_member_role"), default=BatchMemberRole.member, nullable=False)
    pull_shared_routine: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    pull_shared_links: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    pull_shared_notices: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class SharedBatchItem(Base, TimestampMixin):
    __tablename__ = "shared_batch_items"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    batch_group_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("batch_groups.id", ondelete="CASCADE"), nullable=False)
    item_type: Mapped[SharedItemType] = mapped_column(_enum(SharedItemType, "shared_item_type"), nullable=False)
    course_code: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    payload_json: Mapped[Dict[str, Any]] = mapped_column(JSONB, nullable=False)
    verified_by: Mapped[Optional[UUID]] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    submitted_by: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


# ---------------------------------------------------------------------------
# 2. Result PDF Importer & Dual-Mode CGPA Engine
# ---------------------------------------------------------------------------
class TranscriptSnapshot(Base, TimestampMixin):
    __tablename__ = "transcript_snapshots"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    source_type: Mapped[TranscriptSourceType] = mapped_column(
        _enum(TranscriptSourceType, "transcript_source_type"),
        default=TranscriptSourceType.pdf_upload,
        nullable=False,
    )
    status: Mapped[SnapshotStatus] = mapped_column(
        _enum(SnapshotStatus, "snapshot_status"),
        default=SnapshotStatus.uploaded,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    file_storage_key: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    file_sha256: Mapped[Optional[str]] = mapped_column(CHAR(64), nullable=True)
    original_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    page_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    is_draft: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    draft_disclaimer_text: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    computed_cgpa: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 2), nullable=True)
    computed_credits: Mapped[Optional[Decimal]] = mapped_column(Numeric(6, 2), nullable=True)
    is_manual_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    manual_cgpa: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 2), nullable=True)
    manual_credits: Mapped[Optional[Decimal]] = mapped_column(Numeric(6, 2), nullable=True)
    manual_override_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    manual_override_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    previous_snapshot_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("transcript_snapshots.id", ondelete="SET NULL"), nullable=True
    )
    diff_summary_json: Mapped[Dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    parser_warnings_json: Mapped[List[Dict[str, Any]]] = mapped_column(JSONB, default=list, nullable=False)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    committed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    records: Mapped[List["CourseRecord"]] = relationship(
        lazy="selectin",
        back_populates="snapshot", cascade="all, delete-orphan"
    )


class CourseRecord(Base, TimestampMixin):
    __tablename__ = "course_records"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    snapshot_id: Mapped[UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("transcript_snapshots.id", ondelete="CASCADE"), nullable=False
    )
    logical_course_key: Mapped[str] = mapped_column(String(80), nullable=False)
    semester_label: Mapped[str] = mapped_column(String(64), nullable=False)
    course_code: Mapped[str] = mapped_column(String(32), nullable=False)
    course_title: Mapped[str] = mapped_column(String(200), nullable=False)
    credit_hours: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 2), nullable=True)
    raw_status_marker: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    attempt_tag: Mapped[AttemptTag] = mapped_column(
        _enum(AttemptTag, "attempt_tag"), default=AttemptTag.regular, nullable=False
    )
    taken_with_batch: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    letter_grade: Mapped[Optional[str]] = mapped_column(String(10), nullable=True)
    grade_point: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 2), nullable=True)
    gp_x_ch: Mapped[Optional[Decimal]] = mapped_column(Numeric(6, 2), nullable=True)
    is_manual_override: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    manual_override_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    override_source_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("course_records.id", ondelete="SET NULL"), nullable=True
    )
    flags_json: Mapped[List[str]] = mapped_column(JSONB, default=list, nullable=False)
    raw_row_json: Mapped[Dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    source_page: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    source_row_index: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    parse_confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2), nullable=True)
    is_duplicate_suppressed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_included_in_cgpa: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    snapshot: Mapped["TranscriptSnapshot"] = relationship(back_populates="records")


# ---------------------------------------------------------------------------
# 3. Semester Planner & Course Builder
# ---------------------------------------------------------------------------
class Semester(Base, TimestampMixin):
    __tablename__ = "semesters"
    __table_args__ = (UniqueConstraint("user_id", "label"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    label: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[SemesterStatus] = mapped_column(
        _enum(SemesterStatus, "semester_status"), default=SemesterStatus.planned, nullable=False
    )
    target_gpa: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2), nullable=True)
    credit_cap: Mapped[Optional[Decimal]] = mapped_column(Numeric(4, 1), nullable=True)
    start_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    courses: Mapped[List["Course"]] = relationship(back_populates="semester", cascade="all, delete-orphan")


class Course(Base, TimestampMixin):
    __tablename__ = "courses"
    __table_args__ = (UniqueConstraint("user_id", "semester_id", "code", "type"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    semester_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("semesters.id", ondelete="CASCADE"), nullable=False)
    code: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    credit_hours: Mapped[Decimal] = mapped_column(Numeric(4, 2), nullable=False)
    type: Mapped[CourseType] = mapped_column(_enum(CourseType, "course_type"), default=CourseType.theory, nullable=False)
    lane: Mapped[CourseLane] = mapped_column(_enum(CourseLane, "course_lane"), default=CourseLane.active, nullable=False)
    instructor_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    target_ca_score: Mapped[Decimal] = mapped_column(Numeric(5, 2), default=Decimal("55.00"), nullable=False)
    weights_json: Mapped[Dict[str, Any]] = mapped_column(
        JSONB, default=lambda: dict(DEFAULT_COURSE_WEIGHTS), nullable=False
    )
    planned_total_classes: Mapped[int] = mapped_column(Integer, default=14, nullable=False)
    max_absences_allowed: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    classroom_course_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    classroom_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_record_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("course_records.id", ondelete="SET NULL"), nullable=True
    )
    is_cleared: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    semester: Mapped["Semester"] = relationship(back_populates="courses")
    routine_slots: Mapped[List["RoutineSlot"]] = relationship(back_populates="course", cascade="all, delete-orphan")
    assessments: Mapped[List["Assessment"]] = relationship(back_populates="course", cascade="all, delete-orphan")


# ---------------------------------------------------------------------------
# 4. Routine Slots & Canonical Meet Links
# ---------------------------------------------------------------------------
class RoutineSlot(Base, TimestampMixin):
    __tablename__ = "routine_slots"
    __table_args__ = (CheckConstraint("end_time > start_time", name="chk_slot_time_order"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    course_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    day_of_week: Mapped[int] = mapped_column(SmallInteger, nullable=False)  # 0=Sun..6=Sat
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    is_lab: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    delivery_mode: Mapped[str] = mapped_column(String(20), default="online", nullable=False)
    room_location: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    instructor_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    meet_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    backup_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    shared_item_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("shared_batch_items.id", ondelete="SET NULL"), nullable=True
    )
    effective_from: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    effective_until: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    course: Mapped["Course"] = relationship(back_populates="routine_slots")


# ---------------------------------------------------------------------------
# 5. Assessments (40/60 Score Engine + Post-Mortem Tags)
# ---------------------------------------------------------------------------
class Assessment(Base, TimestampMixin):
    __tablename__ = "assessments"
    __table_args__ = (UniqueConstraint("user_id", "classroom_coursework_id"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    course_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    category: Mapped[AssessmentCategory] = mapped_column(_enum(AssessmentCategory, "assessment_category"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    raw_score: Mapped[Optional[Decimal]] = mapped_column(Numeric(6, 2), nullable=True)
    max_score: Mapped[Decimal] = mapped_column(Numeric(6, 2), nullable=False)
    weight: Mapped[Decimal] = mapped_column(Numeric(5, 2), nullable=False)
    status: Mapped[AssessmentStatus] = mapped_column(
        _enum(AssessmentStatus, "assessment_status"), default=AssessmentStatus.upcoming, nullable=False
    )
    due_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    draft_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    draft_checked_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    submission_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    post_mortem_tag: Mapped[Optional[PostMortemTag]] = mapped_column(
        _enum(PostMortemTag, "post_mortem_tag"), nullable=True
    )
    post_mortem_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    classroom_coursework_id: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    classroom_url: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_notice_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("manual_notices.id", ondelete="SET NULL"), nullable=True
    )

    course: Mapped["Course"] = relationship(back_populates="assessments")


# ---------------------------------------------------------------------------
# 6. Attendance Logs (End-of-Slot Gate)
# ---------------------------------------------------------------------------
class AttendanceLog(Base, TimestampMixin):
    __tablename__ = "attendance_logs"
    __table_args__ = (UniqueConstraint("user_id", "slot_id", "class_date"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    course_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False)
    slot_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("routine_slots.id", ondelete="CASCADE"), nullable=False)
    class_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[AttendanceStatus] = mapped_column(
        _enum(AttendanceStatus, "attendance_status"), default=AttendanceStatus.pending, nullable=False
    )
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    prompted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    logged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


# ---------------------------------------------------------------------------
# 7. Manual Notice Inbox
# ---------------------------------------------------------------------------
class ManualNotice(Base, TimestampMixin):
    __tablename__ = "manual_notices"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    source_type: Mapped[NoticeSourceType] = mapped_column(
        _enum(NoticeSourceType, "notice_source_type"), default=NoticeSourceType.whatsapp, nullable=False
    )
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    parsed_json: Mapped[Dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    parser_engine: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    parser_confidence: Mapped[Optional[Decimal]] = mapped_column(Numeric(3, 2), nullable=True)
    verification_status: Mapped[NoticeVerificationStatus] = mapped_column(
        _enum(NoticeVerificationStatus, "notice_verification_status"),
        default=NoticeVerificationStatus.pending_review,
        nullable=False,
    )
    matched_course_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("courses.id", ondelete="SET NULL"), nullable=True
    )
    confirmed_assessment_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("assessments.id", ondelete="SET NULL"), nullable=True
    )
    shared_item_id: Mapped[Optional[UUID]] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("shared_batch_items.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


# ---------------------------------------------------------------------------
# 8. Escalation Engine: Rules, Logs & Device Tokens
# ---------------------------------------------------------------------------
class ReminderRule(Base, TimestampMixin):
    __tablename__ = "reminder_rules"
    __table_args__ = (UniqueConstraint("user_id", "entity_type", "stage"),)

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    entity_type: Mapped[ReminderEntityType] = mapped_column(_enum(ReminderEntityType, "reminder_entity_type"), nullable=False)
    stage: Mapped[ReminderStage] = mapped_column(_enum(ReminderStage, "reminder_stage"), nullable=False)
    offset_minutes: Mapped[int] = mapped_column(Integer, nullable=False)
    repeat_interval_min: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    max_repeats: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    max_snoozes: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    snooze_duration_min: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    channels: Mapped[List[NotificationChannel]] = mapped_column(
        ARRAY(_enum(NotificationChannel, "notification_channel")),
        default=lambda: [
            NotificationChannel.fcm_android,
            NotificationChannel.web_push,
            NotificationChannel.in_app,
        ],
        nullable=False,
    )
    priority: Mapped[str] = mapped_column(String(16), default="high", nullable=False)
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class DeviceToken(Base, TimestampMixin):
    __tablename__ = "device_tokens"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    platform: Mapped[DevicePlatform] = mapped_column(_enum(DevicePlatform, "device_platform"), nullable=False)
    device_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    fcm_token: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    web_push_sub: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSONB, nullable=True)
    app_version: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class NotificationLog(Base, TimestampMixin):
    __tablename__ = "notification_logs"

    id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    entity_type: Mapped[ReminderEntityType] = mapped_column(_enum(ReminderEntityType, "reminder_entity_type"), nullable=False)
    entity_id: Mapped[UUID] = mapped_column(PGUUID(as_uuid=True), nullable=False)
    stage: Mapped[ReminderStage] = mapped_column(_enum(ReminderStage, "reminder_stage"), nullable=False)
    channel: Mapped[NotificationChannel] = mapped_column(_enum(NotificationChannel, "notification_channel"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(180), unique=True, nullable=False)
    state: Mapped[NotificationState] = mapped_column(
        _enum(NotificationState, "notification_state"), default=NotificationState.scheduled, nullable=False
    )
    scheduled_for: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    sent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    action_taken_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    action_taken_value: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    snooze_count: Mapped[int] = mapped_column(SmallInteger, default=0, nullable=False)
    max_snoozes: Mapped[int] = mapped_column(SmallInteger, default=2, nullable=False)
    repeat_attempt: Mapped[int] = mapped_column(SmallInteger, default=1, nullable=False)
    payload_json: Mapped[Dict[str, Any]] = mapped_column(JSONB, default=dict, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
