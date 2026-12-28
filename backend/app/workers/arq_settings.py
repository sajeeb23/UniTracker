from __future__ import annotations

from typing import Any, Dict

from arq.connections import RedisSettings
from arq.cron import cron
from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import get_session_factory, set_tenant_context
from app.models.models import OAuthAccount, User
from app.services.classroom_sync import sync_user_classroom
from app.services.notifications.state_machine import (
    dispatch_due_notifications,
    schedule_upcoming_notifications_for_user,
)


async def escalation_tick(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Runs every minute: schedule upcoming alerts & dispatch due notifications per tenant."""
    factory = get_session_factory()
    total_scheduled = 0
    total_sent = 0
    total_failed = 0

    async with factory() as db:
        u_res = await db.execute(select(User).where(User.is_active.is_(True)))
        users = u_res.scalars().all()

    for user in users:
        async with factory() as db:
            await set_tenant_context(db, user.id)
            total_scheduled += await schedule_upcoming_notifications_for_user(db, user, horizon_hours=48)
            stats = await dispatch_due_notifications(db, user_id=user.id)
            total_sent += stats["sent"]
            total_failed += stats["failed"]

    return {
        "scheduled": total_scheduled,
        "sent": total_sent,
        "failed": total_failed,
    }


async def classroom_sync_tick(ctx: Dict[str, Any]) -> Dict[str, Any]:
    """Runs hourly to sync published Google Classroom coursework for linked users."""
    factory = get_session_factory()
    synced_users = 0
    async with factory() as db:
        res = await db.execute(
            select(User.id)
            .join(OAuthAccount, OAuthAccount.user_id == User.id)
            .where(
                User.is_active.is_(True),
                OAuthAccount.provider == "google_classroom",
                OAuthAccount.sync_status == "connected",
            )
        )
        user_ids = [row[0] for row in res.all()]

    for uid in user_ids:
        async with factory() as db:
            await set_tenant_context(db, uid)
            await sync_user_classroom(db, uid)
            synced_users += 1

    return {"synced_users": synced_users}


def _redis_settings() -> RedisSettings:
    return RedisSettings.from_dsn(get_settings().redis_url)


class WorkerSettings:
    functions = [escalation_tick, classroom_sync_tick]
    cron_jobs = [
        cron(escalation_tick, second=0),          # Every minute
        cron(classroom_sync_tick, minute=5),      # Hourly at :05
    ]
    redis_settings = _redis_settings()
    max_jobs = 10
    job_timeout = 120
