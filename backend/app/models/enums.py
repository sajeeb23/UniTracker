from __future__ import annotations

import enum


class UserRole(str, enum.Enum):
    student = "student"
    admin = "admin"


class BatchMemberRole(str, enum.Enum):
    member = "member"
    moderator = "moderator"
    owner = "owner"


class SharedItemType(str, enum.Enum):
    routine_slot = "routine_slot"
    meet_link = "meet_link"
    notice = "notice"


class TranscriptSourceType(str, enum.Enum):
    pdf_upload = "pdf_upload"
    manual_entry = "manual_entry"


class SnapshotStatus(str, enum.Enum):
    uploaded = "uploaded"
    parsing = "parsing"
    parsed_pending_review = "parsed_pending_review"
    committed = "committed"
    superseded = "superseded"
    failed = "failed"


class AttemptTag(str, enum.Enum):
    regular = "regular"
    supple = "supple"
    retake = "retake"
    clear_supple = "clear_supple"
    improvement = "improvement"
    incomplete = "incomplete"
    exempt = "exempt"


class SemesterStatus(str, enum.Enum):
    planned = "planned"
    active = "active"
    completed = "completed"
    archived = "archived"


class CourseType(str, enum.Enum):
    theory = "theory"
    lab = "lab"
    supple = "supple"
    retake = "retake"
    thesis = "thesis"


class CourseLane(str, enum.Enum):
    active = "active"
    recovery = "recovery"


class AssessmentCategory(str, enum.Enum):
    attendance = "attendance"
    ct = "ct"
    quiz = "quiz"
    assignment = "assignment"
    lab_performance = "lab_performance"
    lab_report = "lab_report"
    viva = "viva"
    midterm = "midterm"
    final = "final"
    other = "other"


class AssessmentStatus(str, enum.Enum):
    upcoming = "upcoming"
    in_progress = "in_progress"
    draft_ready = "draft_ready"
    submitted = "submitted"
    verified = "verified"
    graded = "graded"
    missed = "missed"
    waived = "waived"


class PostMortemTag(str, enum.Enum):
    workload_office = "workload_office"
    unclear_rubric = "unclear_rubric"
    concept_gap = "concept_gap"
    tech_issue = "tech_issue"
    time_management = "time_management"
    other = "other"


class AttendanceStatus(str, enum.Enum):
    pending = "pending"
    attended = "attended"
    missed = "missed"
    late = "late"
    cancelled = "cancelled"


class NoticeSourceType(str, enum.Enum):
    whatsapp = "whatsapp"
    messenger = "messenger"
    classroom = "classroom"
    email = "email"
    verbal = "verbal"
    manual = "manual"


class NoticeVerificationStatus(str, enum.Enum):
    pending_review = "pending_review"
    needs_clarification = "needs_clarification"
    confirmed = "confirmed"
    dismissed = "dismissed"


class ReminderEntityType(str, enum.Enum):
    routine_slot = "routine_slot"
    assessment = "assessment"
    attendance_gate = "attendance_gate"
    manual_notice = "manual_notice"


class ReminderStage(str, enum.Enum):
    class_t_minus_15m = "class_t_minus_15m"
    class_live = "class_live"
    class_snooze = "class_snooze"
    due_t_minus_72h = "due_t_minus_72h"
    due_t_minus_24h = "due_t_minus_24h"
    due_t_minus_6h = "due_t_minus_6h"
    due_t_minus_2h = "due_t_minus_2h"
    due_overdue = "due_overdue"
    attendance_end_plus_5m = "attendance_end_plus_5m"
    attendance_nag = "attendance_nag"
    custom = "custom"


class NotificationState(str, enum.Enum):
    scheduled = "scheduled"
    sent = "sent"
    delivered = "delivered"
    snoozed = "snoozed"
    acknowledged = "acknowledged"
    action_taken = "action_taken"
    expired = "expired"
    failed = "failed"
    cancelled = "cancelled"


class NotificationChannel(str, enum.Enum):
    web_push = "web_push"
    fcm_android = "fcm_android"
    local_alarm = "local_alarm"
    in_app = "in_app"


class DevicePlatform(str, enum.Enum):
    android = "android"
    web = "web"
    ios = "ios"
