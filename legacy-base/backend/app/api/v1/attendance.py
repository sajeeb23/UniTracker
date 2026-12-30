from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import local_today, python_weekday_to_sun0, utc_now
from app.models.enums import AttendanceStatus, NotificationState, ReminderEntityType
from app.models.models import AttendanceLog, Course, NotificationLog, RoutineSlot, User
from app.schemas.academics import AttendanceLogRequest, AttendanceLogResponse

router = APIRouter(prefix="/attendance", tags=["attendance"])


@router.get("/pending")
async def get_pending_attendance(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Return unlogged slots awaiting the end-of-slot Attended / Missed gate."""
    res = await db.execute(
        select(AttendanceLog, RoutineSlot, Course)
        .join(RoutineSlot, RoutineSlot.id == AttendanceLog.slot_id)
        .join(Course, Course.id == AttendanceLog.course_id)
        .where(
            AttendanceLog.user_id == current_user.id,
            AttendanceLog.status == AttendanceStatus.pending,
        )
        .order_by(AttendanceLog.class_date.desc(), RoutineSlot.end_time.desc())
    )
    items: List[Dict[str, Any]] = []
    for log, slot, course in res.all():
        items.append(
            {
                "log_id": str(log.id),
                "slot_id": str(slot.id),
                "course_id": str(course.id),
                "course_code": course.code,
                "course_title": course.title,
                "class_date": log.class_date.isoformat(),
                "start_time": slot.start_time.strftime("%H:%M"),
                "end_time": slot.end_time.strftime("%H:%M"),
                "is_lab": slot.is_lab,
                "prompted_at": log.prompted_at.isoformat() if log.prompted_at else None,
            }
        )
    return items


@router.post("/log", response_model=AttendanceLogResponse)
async def log_attendance(
    payload: AttendanceLogRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    slot_res = await db.execute(
        select(RoutineSlot).where(RoutineSlot.id == payload.slot_id, RoutineSlot.user_id == current_user.id)
    )
    slot = slot_res.scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine slot not found")

    res = await db.execute(
        select(AttendanceLog).where(
            AttendanceLog.user_id == current_user.id,
            AttendanceLog.slot_id == payload.slot_id,
            AttendanceLog.class_date == payload.class_date,
        )
    )
    log = res.scalar_one_or_none()
    now = utc_now()
    if log is None:
        log = AttendanceLog(
            user_id=current_user.id,
            course_id=slot.course_id,
            slot_id=slot.id,
            class_date=payload.class_date,
            status=payload.status,
            reason=payload.reason,
            logged_at=now,
        )
        db.add(log)
        await db.flush()
    else:
        log.status = payload.status
        log.reason = payload.reason
        log.logged_at = now

    # Stop further attendance gate nags once logged
    if payload.status != AttendanceStatus.pending:
        await db.execute(
            update(NotificationLog)
            .where(
                NotificationLog.user_id == current_user.id,
                NotificationLog.entity_type == ReminderEntityType.attendance_gate,
                NotificationLog.entity_id == log.id,
                NotificationLog.state.in_([NotificationState.scheduled, NotificationState.snoozed]),
            )
            .values(state=NotificationState.cancelled)
        )

    await db.commit()
    await db.refresh(log)
    return AttendanceLogResponse.model_validate(log)


@router.get("/summary")
async def get_attendance_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[Dict[str, Any]]:
    c_res = await db.execute(
        select(Course).where(Course.user_id == current_user.id, Course.is_archived.is_(False))
    )
    courses = c_res.scalars().all()
    log_res = await db.execute(
        select(AttendanceLog).where(AttendanceLog.user_id == current_user.id)
    )
    logs_by_course: Dict[str, List[AttendanceLog]] = {}
    for log in log_res.scalars().all():
        logs_by_course.setdefault(str(log.course_id), []).append(log)

    summary = []
    for c in courses:
        c_logs = logs_by_course.get(str(c.id), [])
        attended = sum(1 for l in c_logs if l.status in (AttendanceStatus.attended, AttendanceStatus.late))
        missed = sum(1 for l in c_logs if l.status == AttendanceStatus.missed)
        pending = sum(1 for l in c_logs if l.status == AttendanceStatus.pending)
        held = attended + missed
        pct = round((attended / held) * 100.0, 1) if held > 0 else 100.0
        safe_skips = int(c.max_absences_allowed) - missed
        summary.append(
            {
                "course_id": str(c.id),
                "code": c.code,
                "title": c.title,
                "attended": attended,
                "missed": missed,
                "pending": pending,
                "held": held,
                "planned_total": int(c.planned_total_classes),
                "attendance_pct": pct,
                "max_absences_allowed": int(c.max_absences_allowed),
                "safe_skips_remaining": safe_skips,
                "at_risk": safe_skips <= 0,
            }
        )
    return summary
