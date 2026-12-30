from __future__ import annotations

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

from app.models.enums import (
    AssessmentCategory,
    AssessmentStatus,
    AttendanceStatus,
    CourseLane,
    CourseType,
)
from app.services.grading_engine import compute_course_metrics, compute_final_floor


def test_final_exam_floor_calculation():
    floor_a_plus = compute_final_floor(target_total=80.0, earned_ca=52.0, pending_ca_weight=0.0, final_weight=40.0)
    assert floor_a_plus["locked_needed"] == 28.0
    assert floor_a_plus["locked_status"] == "reachable"

    unreachable = compute_final_floor(target_total=80.0, earned_ca=35.0, pending_ca_weight=0.0, final_weight=40.0)
    assert unreachable["locked_status"] == "unreachable"

    secured = compute_final_floor(target_total=75.0, earned_ca=76.0, pending_ca_weight=0.0, final_weight=40.0)
    assert secured["locked_status"] == "secured"
    assert secured["locked_needed"] == 16.0  # the final still needs a pass (16/40)


def test_course_metrics_flags_missed_t24h_draft_check():
    now = datetime.now(timezone.utc)
    course = SimpleNamespace(
        id=uuid4(),
        code="CSE-3101",
        title="Algorithms",
        type=CourseType.theory,
        lane=CourseLane.active,
        credit_hours=Decimal("3.0"),
        target_ca_score=Decimal("55.0"),
        weights_json={"ca_total": 60, "final_total": 40, "ct_best_n": None},
        planned_total_classes=14,
        max_absences_allowed=3,
    )
    assessments = [
        SimpleNamespace(
            id=uuid4(),
            category=AssessmentCategory.ct,
            raw_score=Decimal("18"),
            max_score=Decimal("20"),
            weight=Decimal("20"),
            status=AssessmentStatus.graded,
            due_at=None,
            draft_url=None,
            draft_checked_at=None,
        ),
        SimpleNamespace(
            id=uuid4(),
            category=AssessmentCategory.assignment,
            raw_score=None,
            max_score=Decimal("20"),
            weight=Decimal("20"),
            status=AssessmentStatus.upcoming,
            due_at=now + timedelta(hours=10),
            draft_url=None,
            draft_checked_at=None,
        ),
    ]
    logs = [
        SimpleNamespace(status=AttendanceStatus.attended),
        SimpleNamespace(status=AttendanceStatus.missed),
    ]
    metrics = compute_course_metrics(course, assessments, logs, now=now)
    assert metrics["attendance_marks"] == 5.0  # 1 of 2 classes, out of 10
    assert metrics["earned_ca"] == 23.0
    assert metrics["has_estimates"] is True
    assert metrics["missed_t24_draft_check"] is True
    assert metrics["traffic_light"] == "danger"
    assert metrics["attendance"]["safe_skips_remaining"] == 2

    # An attendance score entered by hand replaces the estimate
    assessments[0].status = AssessmentStatus.graded
    assessments.append(
        SimpleNamespace(
            id=uuid4(),
            category=AssessmentCategory.attendance,
            raw_score=Decimal("8"),
            max_score=Decimal("10"),
            weight=Decimal("10"),
            status=AssessmentStatus.graded,
            due_at=None,
            draft_url=None,
            draft_checked_at=None,
        )
    )
    manual = compute_course_metrics(course, assessments, logs, now=now)
    assert manual["earned_ca"] == 26.0
    assert manual["has_estimates"] is False
