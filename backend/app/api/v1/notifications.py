from __future__ import annotations

from datetime import timedelta
from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.enums import (
    AttendanceStatus,
    NotificationChannel,
    NotificationState,
    ReminderEntityType,
    ReminderStage,
)
from app.models.models import (
    AttendanceLog,
    DeviceToken,
    NotificationLog,
    ReminderRule,
    User,
)
from app.services.notifications.fcm import send_fcm_notification
from app.services.notifications.state_machine import (
    apply_snooze_transition,
    schedule_upcoming_notifications_for_user,
)
from app.services.notifications.webpush import send_web_push

router = APIRouter(tags=["notifications"])


class ReminderRuleUpdateItem(BaseModel):
    entity_type: ReminderEntityType
    stage: ReminderStage
    offset_minutes: int
    repeat_interval_min: Optional[int] = None
    max_repeats: int = Field(default=1, ge=1, le=10)
    max_snoozes: int = Field(default=2, ge=0, le=2)  # capped at 2 by design
    snooze_duration_min: int = Field(default=5, ge=1, le=30)
    channels: List[NotificationChannel] = Field(
        default_factory=lambda: [
            NotificationChannel.fcm_android,
            NotificationChannel.web_push,
            NotificationChannel.in_app,
        ]
    )
    priority: str = Field(default="high", pattern="^(normal|high|critical)$")
    is_enabled: bool = True


class ReminderRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    entity_type: ReminderEntityType
    stage: ReminderStage
    offset_minutes: int
    repeat_interval_min: Optional[int]
    max_repeats: int
    max_snoozes: int
    snooze_duration_min: int
    channels: List[NotificationChannel]
    priority: str
    is_enabled: bool


class NotificationActionRequest(BaseModel):
    action: str = Field(pattern="^(join_class|snooze_5m|attended|missed|acknowledge)$")
    reason: Optional[str] = Field(default=None, max_length=300)


@router.get("/reminders/rules", response_model=List[ReminderRuleResponse])
async def list_reminder_rules(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ReminderRule).where(ReminderRule.user_id == current_user.id)
    )
    return [ReminderRuleResponse.model_validate(r) for r in res.scalars().all()]


@router.put("/reminders/rules", response_model=List[ReminderRuleResponse])
async def upsert_reminder_rules(
    rules: List[ReminderRuleUpdateItem],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    saved: List[ReminderRule] = []
    for item in rules:
        res = await db.execute(
            select(ReminderRule).where(
                ReminderRule.user_id == current_user.id,
                ReminderRule.entity_type == item.entity_type,
                ReminderRule.stage == item.stage,
            )
        )
        existing = res.scalar_one_or_none()
        if existing is None:
            existing = ReminderRule(user_id=current_user.id, **item.model_dump())
            db.add(existing)
        else:
            for k, v in item.model_dump().items():
                setattr(existing, k, v)
        saved.append(existing)
    await db.commit()
    for r in saved:
        await db.refresh(r)
    return [ReminderRuleResponse.model_validate(r) for r in saved]


@router.get("/notifications/upcoming-window")
async def get_upcoming_window(
    hours: int = Query(default=48, ge=1, le=168),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[Dict[str, Any]]:
    """Sync next 48h of alerts so Android can arm offline exact local alarms via @notifee."""
    await schedule_upcoming_notifications_for_user(db, current_user, horizon_hours=hours)
    now = utc_now()
    cutoff = now + timedelta(hours=hours)
    res = await db.execute(
        select(NotificationLog)
        .where(
            NotificationLog.user_id == current_user.id,
            NotificationLog.state.in_([NotificationState.scheduled, NotificationState.snoozed]),
            NotificationLog.scheduled_for >= now - timedelta(minutes=5),
            NotificationLog.scheduled_for <= cutoff,
        )
        .order_by(NotificationLog.scheduled_for.asc())
    )
    return [
        {
            "id": str(log.id),
            "entity_type": log.entity_type.value,
            "entity_id": str(log.entity_id),
            "stage": log.stage.value,
            "scheduled_for": log.scheduled_for.isoformat(),
            "snooze_count": log.snooze_count,
            "max_snoozes": log.max_snoozes,
            "payload": log.payload_json,
        }
        for log in res.scalars().all()
    ]


@router.get("/notifications/history")
async def list_notification_history(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> List[Dict[str, Any]]:
    res = await db.execute(
        select(NotificationLog)
        .where(NotificationLog.user_id == current_user.id)
        .order_by(NotificationLog.scheduled_for.desc())
        .limit(limit)
    )
    return [
        {
            "id": str(l.id),
            "entity_type": l.entity_type.value,
            "stage": l.stage.value,
            "state": l.state.value,
            "scheduled_for": l.scheduled_for.isoformat(),
            "sent_at": l.sent_at.isoformat() if l.sent_at else None,
            "action_taken_value": l.action_taken_value,
            "snooze_count": l.snooze_count,
            "max_snoozes": l.max_snoozes,
            "payload": l.payload_json,
        }
        for l in res.scalars().all()
    ]


@router.post("/notifications/{log_id}/action")
async def handle_notification_action(
    log_id: UUID,
    payload: NotificationActionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    res = await db.execute(
        select(NotificationLog).where(
            NotificationLog.id == log_id,
            NotificationLog.user_id == current_user.id,
        )
    )
    log = res.scalar_one_or_none()
    if log is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")

    now = utc_now()
    action = payload.action

    if action == "snooze_5m":
        ok = apply_snooze_transition(log, snooze_minutes=5, now=now)
        if not ok:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Snooze limit reached ({log.max_snoozes}/{log.max_snoozes}). Join class now.",
            )
        log.action_taken_value = "snooze_5m"
        await db.commit()
        return {
            "state": log.state.value,
            "snooze_count": log.snooze_count,
            "max_snoozes": log.max_snoozes,
            "next_fire_at": log.scheduled_for.isoformat(),
        }

    if action in ("attended", "missed") and log.entity_type == ReminderEntityType.attendance_gate:
        att_res = await db.execute(
            select(AttendanceLog).where(
                AttendanceLog.id == log.entity_id,
                AttendanceLog.user_id == current_user.id,
            )
        )
        att_log = att_res.scalar_one_or_none()
        if att_log:
            att_log.status = AttendanceStatus.attended if action == "attended" else AttendanceStatus.missed
            att_log.reason = payload.reason
            att_log.logged_at = now

    if action == "acknowledge":
        log.state = NotificationState.acknowledged
        log.acknowledged_at = now
    else:
        log.state = NotificationState.action_taken
        log.action_taken_at = now
    log.action_taken_value = action

    await db.commit()
    return {
        "state": log.state.value,
        "action": action,
        "meet_url": (log.payload_json or {}).get("meet_url") if action == "join_class" else None,
    }


@router.post("/notifications/test")
async def send_test_notification(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    dev_res = await db.execute(
        select(DeviceToken).where(DeviceToken.user_id == current_user.id, DeviceToken.is_active.is_(True))
    )
    devices = dev_res.scalars().all()
    if not devices:
        return {"sent": 0, "message": "No active push devices registered for this account yet."}

    sent = 0
    errors: List[str] = []
    for dev in devices:
        if dev.fcm_token:
            ok, err = await send_fcm_notification(
                dev.fcm_token,
                "UniTracker Test Alert",
                "High-priority class & deadline escalation engine is active.",
                {"type": "test"},
            )
            if ok:
                sent += 1
            elif err:
                errors.append(err)
        elif dev.web_push_sub:
            ok, err = send_web_push(
                dev.web_push_sub,
                {
                    "title": "UniTracker Test Alert",
                    "body": "Web Push escalation engine is active.",
                    "actions": [{"action": "open", "title": "Open Dashboard"}],
                },
            )
            if ok:
                sent += 1
            elif err:
                errors.append(err)

    return {"sent": sent, "errors": errors}
