from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, List
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.timezone import (
    combine_local_to_utc,
    local_today,
    python_weekday_to_sun0,
    utc_now,
)
from app.models.enums import (
    AttendanceStatus,
    DevicePlatform,
    NotificationChannel,
    NotificationState,
    ReminderEntityType,
    ReminderStage,
)
from app.models.models import (
    Assessment,
    AttendanceLog,
    Course,
    DeviceToken,
    NotificationLog,
    ReminderRule,
    RoutineSlot,
    User,
)
from app.services.grading_engine import COMPLETED_ASSESSMENT_STATUSES
from app.services.notifications.fcm import format_fcm_actions, send_fcm_notification
from app.services.notifications.webpush import send_web_push

MAX_CLASS_SNOOZES = 2

ASSESSMENT_ESCALATION_STAGES = [
    (ReminderStage.due_t_minus_72h, timedelta(hours=72), "T-72h: Prep & Rubric Check"),
    (ReminderStage.due_t_minus_24h, timedelta(hours=24), "T-24h: Draft Check Required"),
    (ReminderStage.due_t_minus_6h, timedelta(hours=6), "T-6h: Final Polish & Verify"),
    (ReminderStage.due_t_minus_2h, timedelta(hours=2), "T-2h: URGENT — Upload Now!"),
]


def can_snooze(snooze_count: int, max_snoozes: int = MAX_CLASS_SNOOZES) -> bool:
    return snooze_count < max_snoozes


def apply_snooze_transition(log: NotificationLog, snooze_minutes: int = 5, now: datetime | None = None) -> bool:
    """Enforce hard snooze cap (max 2 snoozes on class join alerts)."""
    if not can_snooze(log.snooze_count, log.max_snoozes):
        return False
    now = now or utc_now()
    log.snooze_count += 1
    log.state = NotificationState.snoozed
    log.scheduled_for = now + timedelta(minutes=snooze_minutes)
    return True


async def schedule_upcoming_notifications_for_user(
    db: AsyncSession, user: User, horizon_hours: int = 48
) -> int:
    """Idempotently schedule upcoming class alerts, assessment escalations, and attendance gates."""
    now = utc_now()
    horizon = now + timedelta(hours=horizon_hours)
    today = local_today(user.timezone)
    created = 0

    # Fetch user's active reminder rules
    rule_res = await db.execute(
        select(ReminderRule).where(ReminderRule.user_id == user.id, ReminderRule.is_enabled.is_(True))
    )
    rules_map = {(r.entity_type, r.stage): r for r in rule_res.scalars().all()}

    # 1. Routine Slots: T-15m alert, Live alert, and End-of-Slot +5m Attendance Gate
    slot_res = await db.execute(
        select(RoutineSlot, Course)
        .join(Course, Course.id == RoutineSlot.course_id)
        .where(RoutineSlot.user_id == user.id, RoutineSlot.is_active.is_(True))
    )
    for slot, course in slot_res.all():
        for offset in range(0, 3):
            target_date = today + timedelta(days=offset)
            if slot.day_of_week != python_weekday_to_sun0(target_date.weekday()):
                continue
            start_utc = combine_local_to_utc(target_date, slot.start_time, user.timezone)
            end_utc = combine_local_to_utc(target_date, slot.end_time, user.timezone)

            # T-15m Class Join Alert
            t15 = start_utc - timedelta(minutes=15)
            if now - timedelta(minutes=2) <= t15 <= horizon:
                rule = rules_map.get((ReminderEntityType.routine_slot, ReminderStage.class_t_minus_15m))
                max_snz = rule.max_snoozes if rule else MAX_CLASS_SNOOZES
                idem = f"slot:{slot.id}:{target_date.isoformat()}:t15"
                stmt = (
                    pg_insert(NotificationLog)
                    .values(
                        user_id=user.id,
                        entity_type=ReminderEntityType.routine_slot,
                        entity_id=slot.id,
                        stage=ReminderStage.class_t_minus_15m,
                        channel=NotificationChannel.fcm_android,
                        idempotency_key=idem,
                        state=NotificationState.scheduled,
                        scheduled_for=t15,
                        max_snoozes=max_snz,
                        payload_json={
                            "title": f"{course.code} starts in 15 min",
                            "body": f"{course.title} — {'Physical Lab' if slot.is_lab else 'Online Lecture'} ({slot.start_time.strftime('%H:%M')})",
                            "course_code": course.code,
                            "meet_url": slot.meet_url,
                            "backup_url": slot.backup_url,
                            "is_lab": slot.is_lab,
                            "class_date": target_date.isoformat(),
                            "actions": format_fcm_actions("routine_slot", 0, max_snz),
                            "channel_id": "CRITICAL_CLASS_ALERT",
                        },
                    )
                    .on_conflict_do_nothing(index_elements=["idempotency_key"])
                )
                res = await db.execute(stmt)
                created += res.rowcount or 0

            # End-of-Slot +5m Attendance Gate
            gate_time = end_utc + timedelta(minutes=5)
            if now - timedelta(minutes=10) <= gate_time <= now + timedelta(minutes=5):
                # Ensure pending AttendanceLog exists
                att_res = await db.execute(
                    select(AttendanceLog).where(
                        AttendanceLog.user_id == user.id,
                        AttendanceLog.slot_id == slot.id,
                        AttendanceLog.class_date == target_date,
                    )
                )
                att_log = att_res.scalar_one_or_none()
                if att_log is None:
                    att_log = AttendanceLog(
                        user_id=user.id,
                        course_id=course.id,
                        slot_id=slot.id,
                        class_date=target_date,
                        status=AttendanceStatus.pending,
                        prompted_at=now,
                    )
                    db.add(att_log)
                    await db.flush()

                if att_log.status == AttendanceStatus.pending:
                    idem = f"att:{att_log.id}:end5"
                    stmt = (
                        pg_insert(NotificationLog)
                        .values(
                            user_id=user.id,
                            entity_type=ReminderEntityType.attendance_gate,
                            entity_id=att_log.id,
                            stage=ReminderStage.attendance_end_plus_5m,
                            channel=NotificationChannel.fcm_android,
                            idempotency_key=idem,
                            state=NotificationState.scheduled,
                            scheduled_for=gate_time,
                            max_snoozes=0,
                            payload_json={
                                "title": f"Did you attend {course.code}?",
                                "body": f"Log attendance for {slot.start_time.strftime('%H:%M')}–{slot.end_time.strftime('%H:%M')} slot.",
                                "slot_id": str(slot.id),
                                "class_date": target_date.isoformat(),
                                "actions": format_fcm_actions("attendance_gate", 0, 0),
                                "channel_id": "ATTENDANCE_GATE",
                            },
                        )
                        .on_conflict_do_nothing(index_elements=["idempotency_key"])
                    )
                    res = await db.execute(stmt)
                    created += res.rowcount or 0

    # 2. Assessments: Escalating T-72h, T-24h (draft check), T-6h, T-2h warnings
    a_res = await db.execute(
        select(Assessment, Course)
        .join(Course, Course.id == Assessment.course_id)
        .where(
            Assessment.user_id == user.id,
            Assessment.due_at.is_not(None),
            Assessment.status.not_in(list(COMPLETED_ASSESSMENT_STATUSES)),
        )
    )
    for assessment, course in a_res.all():
        due_at = assessment.due_at
        if due_at is None:
            continue
        for stage, lead_delta, label in ASSESSMENT_ESCALATION_STAGES:
            fire_at = due_at - lead_delta
            if not (now - timedelta(minutes=15) <= fire_at <= horizon):
                continue
            body = f"{course.code}: {assessment.title} (weight {float(assessment.weight):.0f})"
            if stage == ReminderStage.due_t_minus_24h and not assessment.draft_url and not assessment.draft_checked_at:
                body = f"NO DRAFT ATTACHED! {body}"
            idem = f"assess:{assessment.id}:{stage.value}"
            stmt = (
                pg_insert(NotificationLog)
                .values(
                    user_id=user.id,
                    entity_type=ReminderEntityType.assessment,
                    entity_id=assessment.id,
                    stage=stage,
                    channel=NotificationChannel.fcm_android,
                    idempotency_key=idem,
                    state=NotificationState.scheduled,
                    scheduled_for=fire_at,
                    max_snoozes=0,
                    payload_json={
                        "title": label,
                        "body": body,
                        "assessment_id": str(assessment.id),
                        "course_id": str(course.id),
                        "classroom_url": assessment.classroom_url,
                        "actions": format_fcm_actions("assessment", 0, 0),
                        "channel_id": "SUBMISSION_ESCALATION",
                    },
                )
                .on_conflict_do_nothing(index_elements=["idempotency_key"])
            )
            res = await db.execute(stmt)
            created += res.rowcount or 0

    await db.commit()
    return created


async def dispatch_due_notifications(db: AsyncSession, user_id: UUID | None = None) -> Dict[str, int]:
    """Send all due scheduled/snoozed notifications across active FCM + Web Push devices."""
    now = utc_now()
    stmt = select(NotificationLog).where(
        NotificationLog.state.in_([NotificationState.scheduled, NotificationState.snoozed]),
        NotificationLog.scheduled_for <= now,
    )
    if user_id is not None:
        stmt = stmt.where(NotificationLog.user_id == user_id)
    stmt = stmt.order_by(NotificationLog.scheduled_for.asc()).limit(200)

    res = await db.execute(stmt)
    due_logs = res.scalars().all()
    sent_count = 0
    failed_count = 0

    for log in due_logs:
        dev_res = await db.execute(
            select(DeviceToken).where(DeviceToken.user_id == log.user_id, DeviceToken.is_active.is_(True))
        )
        devices = dev_res.scalars().all()
        payload = dict(log.payload_json or {})
        payload["log_id"] = str(log.id)
        payload["entity_type"] = log.entity_type.value
        payload["entity_id"] = str(log.entity_id)
        payload["stage"] = log.stage.value
        payload["snooze_count"] = log.snooze_count
        payload["max_snoozes"] = log.max_snoozes
        payload["actions"] = format_fcm_actions(log.entity_type.value, log.snooze_count, log.max_snoozes)

        title = str(payload.get("title", "UniTracker Alert"))
        body = str(payload.get("body", ""))
        any_ok = False
        errors: List[str] = []

        for dev in devices:
            if dev.platform == DevicePlatform.android and dev.fcm_token:
                ok, err = await send_fcm_notification(
                    fcm_token=dev.fcm_token,
                    title=title,
                    body=body,
                    data={
                        "log_id": str(log.id),
                        "entity_type": log.entity_type.value,
                        "entity_id": str(log.entity_id),
                        "meet_url": payload.get("meet_url") or "",
                        "snooze_count": str(log.snooze_count),
                        "max_snoozes": str(log.max_snoozes),
                    },
                    channel_id=str(payload.get("channel_id", "CRITICAL_CLASS_ALERT")),
                )
                if ok:
                    any_ok = True
                elif err:
                    errors.append(err)
            elif dev.platform == DevicePlatform.web and dev.web_push_sub:
                ok, err = send_web_push(dev.web_push_sub, payload)
                if ok:
                    any_ok = True
                elif err:
                    errors.append(err)

        log.sent_at = now
        if any_ok or not devices:
            # Mark delivered for in-app feed even if no external push token registered yet
            log.state = NotificationState.delivered if any_ok else NotificationState.sent
            log.delivered_at = now if any_ok else None
            sent_count += 1
        else:
            log.state = NotificationState.failed
            log.error_message = "; ".join(errors)[:500]
            failed_count += 1

    await db.commit()
    return {"sent": sent_count, "failed": failed_count}
