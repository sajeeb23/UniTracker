from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Dict, List
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import decrypt_secret, encrypt_secret
from app.core.timezone import utc_now
from app.models.enums import AssessmentCategory, AssessmentStatus
from app.models.models import Assessment, Course, OAuthAccount

CLASSROOM_SCOPES = [
    "https://www.googleapis.com/auth/classroom.courses.readonly",
    "https://www.googleapis.com/auth/classroom.coursework.me.readonly",
]

CLASSROOM_API_BASE = "https://classroom.googleapis.com/v1"


def build_classroom_auth_url(state: str) -> str:
    settings = get_settings()
    if not settings.google_client_id:
        return ""
    params = {
        "client_id": settings.google_client_id,
        "redirect_uri": settings.google_classroom_redirect_uri,
        "response_type": "code",
        "access_type": "offline",
        "prompt": "consent",
        "scope": " ".join(CLASSROOM_SCOPES),
        "state": state,
    }
    return str(httpx.URL("https://accounts.google.com/o/oauth2/v2/auth", params=params))


async def _refresh_google_access_token(db: AsyncSession, account: OAuthAccount) -> str | None:
    settings = get_settings()
    refresh_token = decrypt_secret(account.encrypted_refresh_token)
    if not refresh_token or not settings.google_client_id or not settings.google_client_secret:
        return decrypt_secret(account.encrypted_access_token)

    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "refresh_token": refresh_token,
                "grant_type": "refresh_token",
            },
        )
    if resp.status_code != 200:
        account.sync_status = "restricted"
        account.last_error = (
            "Google Classroom access could not be refreshed. Your institutional Workspace may restrict "
            "external apps — use the Manual Notice Inbox or paste Classroom links directly."
        )
        return None

    data = resp.json()
    access_token = data.get("access_token")
    if access_token:
        account.encrypted_access_token = encrypt_secret(access_token)
        expires_in = int(data.get("expires_in", 3500))
        account.token_expires_at = datetime.fromtimestamp(
            utc_now().timestamp() + expires_in, tz=timezone.utc
        )
        account.sync_status = "connected"
        account.last_error = None
    return access_token


def _parse_classroom_due(item: Dict[str, Any]) -> datetime | None:
    due_date = item.get("dueDate")
    if not due_date:
        return None
    due_time = item.get("dueTime") or {}
    return datetime(
        year=int(due_date["year"]),
        month=int(due_date["month"]),
        day=int(due_date["day"]),
        hour=int(due_time.get("hours", 23)),
        minute=int(due_time.get("minutes", 59)),
        tzinfo=timezone.utc,
    )


async def sync_user_classroom(db: AsyncSession, user_id: UUID) -> Dict[str, Any]:
    """Pull published coursework from linked Google Classroom courses with graceful restriction fallback."""
    res = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user_id,
            OAuthAccount.provider == "google_classroom",
        )
    )
    account = res.scalar_one_or_none()
    if account is None:
        return {
            "status": "not_connected",
            "synced_courses": 0,
            "upserted_items": 0,
            "message": "Google Classroom is not linked. You can still paste notices into the Manual Notice Inbox.",
        }

    token = decrypt_secret(account.encrypted_access_token)
    if not token or (account.token_expires_at and account.token_expires_at <= utc_now()):
        token = await _refresh_google_access_token(db, account)

    if not token:
        await db.commit()
        return {
            "status": "restricted",
            "synced_courses": 0,
            "upserted_items": 0,
            "message": account.last_error or "Institutional Workspace restricted Classroom OAuth.",
        }

    c_res = await db.execute(
        select(Course).where(
            Course.user_id == user_id,
            Course.classroom_course_id.is_not(None),
            Course.is_archived.is_(False),
        )
    )
    linked_courses: List[Course] = c_res.scalars().all()
    if not linked_courses:
        return {
            "status": "connected",
            "synced_courses": 0,
            "upserted_items": 0,
            "message": "Add a Classroom Course ID to one or more courses to sync coursework automatically.",
        }

    upserted = 0
    headers = {"Authorization": f"Bearer {token}"}
    async with httpx.AsyncClient(timeout=15.0) as client:
        for course in linked_courses:
            try:
                resp = await client.get(
                    f"{CLASSROOM_API_BASE}/courses/{course.classroom_course_id}/courseWork",
                    headers=headers,
                    params={"courseWorkStates": "PUBLISHED"},
                )
            except httpx.HTTPError as exc:
                account.last_error = f"Network error syncing {course.code}: {exc}"
                continue

            if resp.status_code in (401, 403):
                account.sync_status = "restricted"
                account.last_error = (
                    "Workspace admin restricted Classroom API access (HTTP 403). "
                    "Falling back to Manual Notice Inbox & direct Classroom links."
                )
                await db.commit()
                return {
                    "status": "restricted",
                    "synced_courses": 0,
                    "upserted_items": upserted,
                    "message": account.last_error,
                }
            if resp.status_code != 200:
                continue

            for cw in resp.json().get("courseWork", []):
                cw_id = str(cw.get("id"))
                if not cw_id:
                    continue
                due_at = _parse_classroom_due(cw)
                max_pts = Decimal(str(cw.get("maxPoints") or 10))
                title = (cw.get("title") or "Classroom Task")[:200]
                alt_link = cw.get("alternateLink")

                a_res = await db.execute(
                    select(Assessment).where(
                        Assessment.user_id == user_id,
                        Assessment.classroom_coursework_id == cw_id,
                    )
                )
                existing = a_res.scalar_one_or_none()
                if existing is None:
                    db.add(
                        Assessment(
                            user_id=user_id,
                            course_id=course.id,
                            category=AssessmentCategory.assignment,
                            title=title,
                            description=(cw.get("description") or "")[:1000] or None,
                            max_score=max_pts if max_pts > 0 else Decimal("10"),
                            weight=Decimal("5.00"),
                            status=AssessmentStatus.upcoming,
                            due_at=due_at,
                            classroom_coursework_id=cw_id,
                            classroom_url=alt_link,
                        )
                    )
                else:
                    existing.title = title
                    if due_at:
                        existing.due_at = due_at
                    if alt_link:
                        existing.classroom_url = alt_link
                upserted += 1

    account.sync_status = "connected"
    account.last_error = None
    await db.commit()
    return {
        "status": "connected",
        "synced_courses": len(linked_courses),
        "upserted_items": upserted,
        "message": f"Synced {upserted} published item(s) across {len(linked_courses)} course(s).",
    }
