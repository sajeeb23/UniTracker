from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any, Dict

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.core.security import encrypt_secret
from app.core.timezone import utc_now
from app.models.models import OAuthAccount, User
from app.services.classroom_sync import (
    CLASSROOM_SCOPES,
    build_classroom_auth_url,
    sync_user_classroom,
)

router = APIRouter(prefix="/integrations/classroom", tags=["classroom"])


@router.post("/connect")
async def connect_classroom(current_user: User = Depends(get_current_user)) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.google_client_id:
        return {
            "configured": False,
            "auth_url": None,
            "fallback_message": (
                "Google Classroom OAuth is not configured on this server. "
                "Paste Classroom URLs on courses and use the Manual Notice Inbox instead."
            ),
        }
    state = f"{current_user.id}:{secrets.token_urlsafe(16)}"
    return {
        "configured": True,
        "auth_url": build_classroom_auth_url(state),
        "fallback_message": (
            "If your university Google Workspace blocks external OAuth apps, "
            "you can fall back to the Manual Notice Inbox anytime."
        ),
    }


@router.get("/callback")
async def classroom_oauth_callback(
    code: str = Query(...),
    state: str = Query(...),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    settings = get_settings()
    if not settings.google_client_id or not settings.google_client_secret:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google Classroom OAuth is not configured",
        )
    try:
        from uuid import UUID
        user_id = UUID(state.split(":")[0])
    except Exception:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid OAuth state")

    async with httpx.AsyncClient(timeout=12.0) as client:
        resp = await client.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "redirect_uri": settings.google_classroom_redirect_uri,
                "grant_type": "authorization_code",
            },
        )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google Classroom token exchange failed (Workspace may restrict access).",
        )
    tok = resp.json()

    from app.core.db import set_tenant_context
    await set_tenant_context(db, user_id)

    res = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user_id,
            OAuthAccount.provider == "google_classroom",
        )
    )
    account = res.scalar_one_or_none()
    exp = datetime.fromtimestamp(utc_now().timestamp() + int(tok.get("expires_in", 3500)), tz=timezone.utc)
    if account is None:
        account = OAuthAccount(
            user_id=user_id,
            provider="google_classroom",
            provider_account_id=str(user_id),
            encrypted_access_token=encrypt_secret(tok.get("access_token")),
            encrypted_refresh_token=encrypt_secret(tok.get("refresh_token")),
            scopes=CLASSROOM_SCOPES,
            token_expires_at=exp,
            sync_status="connected",
        )
        db.add(account)
    else:
        account.encrypted_access_token = encrypt_secret(tok.get("access_token"))
        if tok.get("refresh_token"):
            account.encrypted_refresh_token = encrypt_secret(tok.get("refresh_token"))
        account.token_expires_at = exp
        account.sync_status = "connected"
        account.last_error = None
    await db.commit()
    return {"status": "connected", "message": "Google Classroom linked successfully."}


@router.get("/status")
async def classroom_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    res = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == current_user.id,
            OAuthAccount.provider == "google_classroom",
        )
    )
    account = res.scalar_one_or_none()
    if account is None:
        return {
            "connected": False,
            "sync_status": "not_connected",
            "last_error": None,
            "fallback_active": True,
        }
    return {
        "connected": account.sync_status == "connected",
        "sync_status": account.sync_status,
        "last_error": account.last_error,
        "fallback_active": account.sync_status != "connected",
    }


@router.post("/sync")
async def trigger_classroom_sync(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    return await sync_user_classroom(db, current_user.id)
