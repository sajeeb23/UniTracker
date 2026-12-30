from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import (
    combine_local_to_utc,
    local_today,
    python_weekday_to_sun0,
    utc_now,
)
from app.models.enums import (
    AssessmentStatus,
    AttendanceStatus,
    CourseLane,
    NoticeVerificationStatus,
)
from app.models.models import (
    Assessment,
    AttendanceLog,
    Course,
    ManualNotice,
    RoutineSlot,
    TranscriptSnapshot,
    User,
)
from app.services.grading_engine import COMPLETED_ASSESSMENT_STATUSES, compute_course_metrics

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _find_live_or_next_class(
    slots_with_courses: List[tuple[RoutineSlot, Course]], tz_name: str
) -> Optional[Dict[str, Any]]:
    now = utc_now()
    today = local_today(tz_name)

    candidates: List[Dict[str, Any]] = []
    for day_offset in range(0, 8):
        target_date = today + timedelta(days=day_offset)
        dow = python_weekday_to_sun0(target_date.weekday())
        for slot, course in slots_with_courses:
            if not slot.is_active or slot.day_of_week != dow:
                continue
            if slot.effective_from and target_date < slot.effective_from:
                continue
            if slot.effective_until and target_date > slot.effective_until:
                continue
            start_utc = combine_local_to_utc(target_date, slot.start_time, tz_name)
            end_utc = combine_local_to_utc(target_date, slot.end_time, tz_name)
            if end_utc <= now:
                continue
            minutes_until_start = int((start_utc - now).total_seconds() // 60)
            is_live = start_utc <= now < end_utc
            is_urgent = is_live or (0 <= minutes_until_start <= 15)
            link_stale = (
                slot.verified_at is None or (now - slot.verified_at) > timedelta(days=14)
            ) if slot.meet_url else False
            candidates.append(
                {
                    "slot_id": str(slot.id),
                    "course_id": str(course.id),
                    "course_code": course.code,
                    "course_title": course.title,
                    "instructor_name": slot.instructor_name or course.instructor_name,
                    "is_lab": slot.is_lab,
                    "delivery_mode": slot.delivery_mode,
                    "badge": "Lab (Physical)" if (slot.is_lab and slot.delivery_mode == "physical") else (
                        "Lab (Online)" if slot.is_lab else "Theory (Online)" if slot.delivery_mode == "online" else "Theory (Physical)"
                    ),
                    "room_location": slot.room_location,
                    "meet_url": slot.meet_url,
                    "backup_url": slot.backup_url,
                    "verified_at": slot.verified_at.isoformat() if slot.verified_at else None,
                    "link_stale": link_stale,
                    "class_date": target_date.isoformat(),
                    "start_time": slot.start_time.strftime("%H:%M"),
                    "end_time": slot.end_time.strftime("%H:%M"),
                    "start_utc": start_utc.isoformat(),
                    "end_utc": end_utc.isoformat(),
                    "minutes_until_start": max(0, minutes_until_start),
                    "is_live": is_live,
                    "is_urgent": is_urgent,
                }
            )
    if not candidates:
        return None
    candidates.sort(key=lambda x: x["start_utc"])
    return candidates[0]


@router.get("")
async def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    now = utc_now()

    c_res = await db.execute(
        select(Course).where(Course.user_id == current_user.id, Course.is_archived.is_(False))
    )
    courses = c_res.scalars().all()
    course_map = {c.id: c for c in courses}

    a_res = await db.execute(select(Assessment).where(Assessment.user_id == current_user.id))
    assessments = a_res.scalars().all()
    assessments_by_course: Dict[str, List[Assessment]] = {}
    for a in assessments:
        assessments_by_course.setdefault(str(a.course_id), []).append(a)

    att_res = await db.execute(select(AttendanceLog).where(AttendanceLog.user_id == current_user.id))
    att_logs = att_res.scalars().all()
    att_by_course: Dict[str, List[AttendanceLog]] = {}
    for log in att_logs:
        att_by_course.setdefault(str(log.course_id), []).append(log)

    n_res = await db.execute(
        select(ManualNotice).where(
            ManualNotice.user_id == current_user.id,
            ManualNotice.verification_status.in_(
                [NoticeVerificationStatus.pending_review, NoticeVerificationStatus.needs_clarification]
            ),
        )
        .order_by(ManualNotice.created_at.desc())
    )
    unverified_notices = n_res.scalars().all()
    notice_counts: Dict[str, int] = {}
    for n in unverified_notices:
        if n.matched_course_id:
            key = str(n.matched_course_id)
            notice_counts[key] = notice_counts.get(key, 0) + 1

    slot_res = await db.execute(
        select(RoutineSlot, Course)
        .join(Course, Course.id == RoutineSlot.course_id)
        .where(RoutineSlot.user_id == current_user.id, RoutineSlot.is_active.is_(True))
    )
    slots_with_courses = slot_res.all()
    hero_class = _find_live_or_next_class(slots_with_courses, current_user.timezone)

    active_grid: List[Dict[str, Any]] = []
    recovery_queue: List[Dict[str, Any]] = []
    for c in courses:
        metrics = compute_course_metrics(
            c,
            assessments_by_course.get(str(c.id), []),
            att_by_course.get(str(c.id), []),
            pending_notice_count=notice_counts.get(str(c.id), 0),
            now=now,
        )
        metrics["is_cleared"] = c.is_cleared
        if c.lane == CourseLane.recovery:
            recovery_queue.append(metrics)
        else:
            active_grid.append(metrics)

    # Action Queue: ONLY Overdue, Due within 48h, and Unverified Manual Notices
    cutoff_48h = now + timedelta(hours=48)
    overdue_items: List[Dict[str, Any]] = []
    due_48h_items: List[Dict[str, Any]] = []
    for a in assessments:
        if a.status in COMPLETED_ASSESSMENT_STATUSES or a.due_at is None:
            continue
        course = course_map.get(a.course_id)
        item = {
            "id": str(a.id),
            "course_id": str(a.course_id),
            "course_code": course.code if course else "",
            "category": a.category.value,
            "title": a.title,
            "weight": float(a.weight),
            "status": a.status.value,
            "due_at": a.due_at.isoformat(),
            "draft_url": a.draft_url,
            "draft_checked_at": a.draft_checked_at.isoformat() if a.draft_checked_at else None,
            "classroom_url": a.classroom_url,
        }
        if a.due_at < now:
            overdue_items.append(item)
        elif a.due_at <= cutoff_48h:
            due_48h_items.append(item)

    overdue_items.sort(key=lambda x: x["due_at"])
    due_48h_items.sort(key=lambda x: x["due_at"])

    # Today's scheduled slots, each with today's attendance record
    today = local_today(current_user.timezone)
    today_dow = python_weekday_to_sun0(today.weekday())
    today_logs = {l.slot_id: l.status.value for l in att_logs if l.class_date == today}
    today_classes: List[Dict[str, Any]] = []
    for slot, course in sorted(slots_with_courses, key=lambda x: x[0].start_time):
        if not slot.is_active or slot.day_of_week != today_dow:
            continue
        if (slot.effective_from and today < slot.effective_from) or (
            slot.effective_until and today > slot.effective_until
        ):
            continue
        today_classes.append(
            {
                "slot_id": str(slot.id),
                "course_code": course.code,
                "course_title": course.title,
                "class_date": today.isoformat(),
                "start_time": slot.start_time.strftime("%H:%M"),
                "end_time": slot.end_time.strftime("%H:%M"),
                "start_utc": combine_local_to_utc(today, slot.start_time, current_user.timezone).isoformat(),
                "end_utc": combine_local_to_utc(today, slot.end_time, current_user.timezone).isoformat(),
                "delivery_mode": slot.delivery_mode,
                "is_lab": slot.is_lab,
                "room_location": slot.room_location,
                "meet_url": slot.meet_url,
                "backup_url": slot.backup_url,
                "attendance_status": today_logs.get(slot.id),
            }
        )

    # Task queue: not done yet, or done and still waiting for official marks
    tasks: List[Dict[str, Any]] = []
    for a in assessments:
        course = course_map.get(a.course_id)
        if course is None or a.category.value == "attendance":
            continue
        if a.status in (AssessmentStatus.graded, AssessmentStatus.waived, AssessmentStatus.missed):
            continue
        tasks.append(
            {
                "id": str(a.id),
                "course_id": str(a.course_id),
                "course_code": course.code,
                "category": a.category.value,
                "title": a.title,
                "status": a.status.value,
                "due_at": a.due_at.isoformat() if a.due_at else None,
                "raw_score": float(a.raw_score) if a.raw_score is not None else None,
                "max_score": float(a.max_score),
                "weight": float(a.weight),
            }
        )
    tasks.sort(key=lambda t: (t["due_at"] is None, t["due_at"] or ""))

    pending_attendance_count = sum(1 for l in att_logs if l.status == AttendanceStatus.pending)

    # Effective CGPA badge from active committed snapshot
    snap_res = await db.execute(
        select(TranscriptSnapshot).where(
            TranscriptSnapshot.user_id == current_user.id,
            TranscriptSnapshot.is_active.is_(True),
        )
    )
    snap = snap_res.scalar_one_or_none()
    cgpa_summary = None
    if snap:
        effective = snap.manual_cgpa if snap.is_manual_override and snap.manual_cgpa is not None else snap.computed_cgpa
        credits = snap.manual_credits if snap.is_manual_override and snap.manual_credits is not None else snap.computed_credits
        cgpa_summary = {
            "snapshot_id": str(snap.id),
            "effective_cgpa": float(effective) if effective is not None else None,
            "effective_credits": float(credits) if credits is not None else None,
            "computed_cgpa": float(snap.computed_cgpa) if snap.computed_cgpa is not None else None,
            "is_manual_override": snap.is_manual_override,
            "manual_override_reason": snap.manual_override_reason,
            "is_draft": snap.is_draft,
        }

    return {
        "server_time": now.isoformat(),
        "timezone": current_user.timezone,
        "hero_class": hero_class,
        "today_classes": today_classes,
        "tasks": tasks,
        "command_grid": active_grid,
        "recovery_queue": recovery_queue,
        "action_queue": {
            "overdue": overdue_items,
            "due_48h": due_48h_items,
            "unverified_notices": [
                {
                    "id": str(n.id),
                    "source_type": n.source_type.value,
                    "raw_text": n.raw_text,
                    "parsed_json": n.parsed_json,
                    "verification_status": n.verification_status.value,
                    "parser_confidence": float(n.parser_confidence) if n.parser_confidence is not None else None,
                    "created_at": n.created_at.isoformat(),
                }
                for n in unverified_notices
            ],
        },
        "pending_attendance_count": pending_attendance_count,
        "at_risk_count": sum(1 for c in active_grid if c["is_at_risk"]),
        "cgpa_summary": cgpa_summary,
    }
