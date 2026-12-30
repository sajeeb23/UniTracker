from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any, Dict, List, Sequence

from app.core.timezone import utc_now
from app.models.enums import (
    AssessmentCategory,
    AssessmentStatus,
    AttendanceStatus,
)
from app.models.models import Assessment, AttendanceLog, Course

COMPLETED_ASSESSMENT_STATUSES = {
    AssessmentStatus.submitted,
    AssessmentStatus.verified,
    AssessmentStatus.graded,
    AssessmentStatus.waived,
}


def _to_float(val: Decimal | float | int | None, default: float = 0.0) -> float:
    if val is None:
        return default
    return float(val)


# Pass mark in the 40-mark final exam (16 of 40), as a share of the final's weight
FINAL_PASS_RATIO = 16 / 40


def compute_final_floor(
    target_total: float,
    earned_ca: float,
    pending_ca_weight: float,
    final_weight: float,
) -> Dict[str, Any]:
    locked_needed = round(target_total - earned_ca, 2)
    projected_needed = round(target_total - (earned_ca + pending_ca_weight), 2)

    min_final = round(final_weight * FINAL_PASS_RATIO, 2)

    def _status(needed: float) -> str:
        if needed <= 0:
            return "secured"
        if needed <= final_weight:
            return "reachable"
        return "unreachable"

    return {
        "target_total": target_total,
        "locked_needed": max(min_final, locked_needed),
        "locked_raw_needed": locked_needed,
        "locked_status": _status(locked_needed),
        "projected_needed": max(min_final, projected_needed),
        "projected_raw_needed": projected_needed,
        "projected_status": _status(projected_needed),
        "final_weight": final_weight,
    }


def compute_course_metrics(
    course: Course,
    assessments: Sequence[Assessment],
    attendance_logs: Sequence[AttendanceLog],
    pending_notice_count: int = 0,
    now: datetime | None = None,
) -> Dict[str, Any]:
    now = now or utc_now()
    weights = course.weights_json or {}
    ca_weight = float(weights.get("ca_total", 60))
    final_weight = float(weights.get("final_total", 40))
    ct_best_n = weights.get("ct_best_n")
    target_ca = _to_float(course.target_ca_score, 55.0)

    ca_items = [a for a in assessments if a.category != AssessmentCategory.final]
    final_items = [a for a in assessments if a.category == AssessmentCategory.final]

    # Optional Best-N-of-M rule for CTs
    ct_graded = [
        a for a in ca_items if a.category == AssessmentCategory.ct and a.raw_score is not None
    ]
    ct_included_ids = {a.id for a in ct_graded}
    if isinstance(ct_best_n, int) and ct_best_n > 0 and len(ct_graded) > ct_best_n:
        ranked = sorted(
            ct_graded,
            key=lambda a: (_to_float(a.raw_score) / max(_to_float(a.max_score, 1.0), 1e-6)),
            reverse=True,
        )
        ct_included_ids = {a.id for a in ranked[:ct_best_n]}

    earned_ca = 0.0
    graded_ca_weight = 0.0
    pending_ca_weight = 0.0
    missed_t24_draft_check = False

    attended = sum(1 for log in attendance_logs if log.status in (AttendanceStatus.attended, AttendanceStatus.late))
    missed = sum(1 for log in attendance_logs if log.status == AttendanceStatus.missed)

    # Attendance marks are estimated from the log until a score is entered by hand
    attendance_scored = any(a.category == AssessmentCategory.attendance and a.raw_score is not None for a in ca_items)
    attendance_marks = None
    if not attendance_scored and attended + missed > 0:
        attendance_weight = float((weights.get("breakdown") or {}).get("attendance", 10))
        attendance_marks = round(attendance_weight * attended / (attended + missed), 2)
        earned_ca += attendance_marks
        graded_ca_weight += attendance_weight
        ca_items = [a for a in ca_items if a.category != AssessmentCategory.attendance]

    # Any score not yet marked final ("graded") is the student's own estimate
    has_estimates = attendance_marks is not None or any(
        a.raw_score is not None and a.status not in (AssessmentStatus.graded, AssessmentStatus.waived)
        for a in ca_items
    )

    for a in ca_items:
        w = _to_float(a.weight)
        if a.raw_score is not None and a.status != AssessmentStatus.waived:
            if a.category == AssessmentCategory.ct and a.id not in ct_included_ids:
                continue
            max_s = max(_to_float(a.max_score, 1.0), 1e-6)
            earned_ca += (_to_float(a.raw_score) / max_s) * w
            graded_ca_weight += w
        elif a.status not in (AssessmentStatus.waived, AssessmentStatus.missed):
            pending_ca_weight += w
            # Anti-complacency check: passed T-24h without a draft check
            if (
                a.due_at is not None
                and a.status not in COMPLETED_ASSESSMENT_STATUSES
                and (a.due_at - now) <= timedelta(hours=24)
                and a.draft_checked_at is None
                and not a.draft_url
            ):
                missed_t24_draft_check = True

    earned_ca = round(min(earned_ca, ca_weight), 2)
    graded_ca_weight = round(graded_ca_weight, 2)
    # Cap remaining pending CA weight to unallocated CA room
    remaining_room = max(0.0, round(ca_weight - graded_ca_weight, 2))
    pending_ca_weight = round(min(pending_ca_weight, remaining_room), 2)

    final_earned = None
    if final_items:
        scored_finals = [a for a in final_items if a.raw_score is not None]
        if scored_finals:
            final_earned = round(
                sum(
                    (_to_float(a.raw_score) / max(_to_float(a.max_score, 1.0), 1e-6))
                    * _to_float(a.weight)
                    for a in scored_finals
                ),
                2,
            )

    # Attendance & Safe Skips Remaining
    pending_logs = sum(1 for log in attendance_logs if log.status == AttendanceStatus.pending)
    held_classes = attended + missed
    attendance_pct = round((attended / held_classes) * 100.0, 1) if held_classes > 0 else 100.0
    safe_skips_remaining = int(course.max_absences_allowed) - missed

    # Buffer vs Target CA & projected pace
    buffer_vs_target = round(earned_ca - target_ca, 2)
    projected_ca_pace = (
        round((earned_ca / graded_ca_weight) * ca_weight, 2)
        if graded_ca_weight > 0
        else ca_weight
    )

    floor_a_plus = compute_final_floor(80.0, earned_ca, pending_ca_weight, final_weight)
    floor_a = compute_final_floor(75.0, earned_ca, pending_ca_weight, final_weight)

    risk_reasons: List[str] = []
    if missed_t24_draft_check:
        risk_reasons.append("Missed T-24h draft check")
    if safe_skips_remaining < 0:
        risk_reasons.append(f"Exceeded absence cap by {abs(safe_skips_remaining)}")
    if graded_ca_weight > 0 and projected_ca_pace < (target_ca - 5.0):
        risk_reasons.append(f"CA pace {projected_ca_pace:.1f}/{ca_weight:.0f} below safe threshold")
    if graded_ca_weight > 0 and projected_ca_pace < target_ca:
        risk_reasons.append(f"CA pace {projected_ca_pace:.1f}/{ca_weight:.0f} below target {target_ca:.0f}")
    if safe_skips_remaining == 0:
        risk_reasons.append("0 safe skips remaining")
    if pending_notice_count > 0:
        risk_reasons.append(f"{pending_notice_count} unverified notice(s)")

    if (
        missed_t24_draft_check
        or safe_skips_remaining < 0
        or (graded_ca_weight > 0 and projected_ca_pace < (target_ca - 5.0))
    ):
        traffic_light = "danger"
    elif (
        safe_skips_remaining == 0
        or pending_notice_count > 0
        or (graded_ca_weight > 0 and projected_ca_pace < target_ca)
    ):
        traffic_light = "watch"
    else:
        traffic_light = "safe"

    return {
        "course_id": str(course.id),
        "code": course.code,
        "title": course.title,
        "type": course.type.value,
        "lane": course.lane.value,
        "credit_hours": _to_float(course.credit_hours),
        "ca_weight": ca_weight,
        "final_weight": final_weight,
        "target_ca_score": target_ca,
        "earned_ca": earned_ca,
        "graded_ca_weight": graded_ca_weight,
        "pending_ca_weight": pending_ca_weight,
        "projected_ca_pace": projected_ca_pace,
        "final_earned": final_earned,
        "has_estimates": has_estimates,
        "attendance_marks": attendance_marks,
        "buffer_vs_target": buffer_vs_target,
        "final_floor_a_plus": floor_a_plus,
        "final_floor_a": floor_a,
        "attendance": {
            "attended": attended,
            "missed": missed,
            "pending_logs": pending_logs,
            "held_classes": held_classes,
            "planned_total": int(course.planned_total_classes),
            "attendance_pct": attendance_pct,
            "max_absences_allowed": int(course.max_absences_allowed),
            "safe_skips_remaining": safe_skips_remaining,
        },
        "missed_t24_draft_check": missed_t24_draft_check,
        "traffic_light": traffic_light,
        "is_at_risk": traffic_light == "danger",
        "risk_reasons": risk_reasons,
    }
