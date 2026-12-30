from __future__ import annotations

from datetime import timedelta
from typing import List
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db, set_tenant_context
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_opaque_token,
    hash_password,
    verify_password,
)
from app.core.timezone import utc_now
from app.models.enums import (
    NotificationChannel,
    ReminderEntityType,
    ReminderStage,
)
from app.models.models import (
    DEFAULT_GRADING_POLICY,
    DeviceToken,
    OAuthAccount,
    RefreshToken,
    ReminderRule,
    User,
)
from app.schemas.auth import (
    DeviceRegisterRequest,
    DeviceResponse,
    GoogleOAuthRequest,
    LoginRequest,
    LogoutRequest,
    RefreshRequest,
    RegisterRequest,
    TokenResponse,
    UserResponse,
    UserUpdateRequest,
)

router = APIRouter(tags=["auth"])


DEFAULT_REMINDER_RULES = [
    (ReminderEntityType.routine_slot, ReminderStage.class_t_minus_15m, -15, None, 1, 2, 5, "critical"),
    (ReminderEntityType.routine_slot, ReminderStage.class_live, 0, None, 1, 2, 5, "critical"),
    (ReminderEntityType.assessment, ReminderStage.due_t_minus_72h, -4320, None, 1, 0, 0, "normal"),
    (ReminderEntityType.assessment, ReminderStage.due_t_minus_24h, -1440, None, 1, 0, 0, "high"),
    (ReminderEntityType.assessment, ReminderStage.due_t_minus_6h, -360, None, 1, 0, 0, "critical"),
    (ReminderEntityType.assessment, ReminderStage.due_t_minus_2h, -120, 45, 3, 0, 0, "critical"),
    (ReminderEntityType.attendance_gate, ReminderStage.attendance_end_plus_5m, 5, 30, 4, 0, 0, "high"),
]


async def seed_default_reminder_rules(db: AsyncSession, user_id: UUID) -> None:
    await set_tenant_context(db, user_id)
    for entity_type, stage, offset_min, repeat_min, max_rep, max_snz, snz_min, prio in DEFAULT_REMINDER_RULES:
        db.add(
            ReminderRule(
                user_id=user_id,
                entity_type=entity_type,
                stage=stage,
                offset_minutes=offset_min,
                repeat_interval_min=repeat_min,
                max_repeats=max_rep,
                max_snoozes=max_snz,
                snooze_duration_min=snz_min,
                channels=[
                    NotificationChannel.fcm_android,
                    NotificationChannel.web_push,
                    NotificationChannel.in_app,
                ],
                priority=prio,
                is_enabled=True,
            )
        )


async def _issue_tokens(db: AsyncSession, user: User, device_label: str | None = None) -> TokenResponse:
    settings = get_settings()
    access_token = create_access_token(user.id, user.role.value)
    raw_refresh = generate_refresh_token()
    db.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_opaque_token(raw_refresh),
            device_label=device_label,
            expires_at=utc_now() + timedelta(days=settings.refresh_token_expire_days),
        )
    )
    await db.flush()
    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=settings.access_token_expire_minutes * 60,
        user=UserResponse.model_validate(user),
    )


@router.get("/auth/config")
async def auth_config():
    return {"auth_disabled": get_settings().auth_disabled}


@router.post("/auth/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(select(User).where(User.email == payload.email))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        student_id=payload.student_id.strip(),
        full_name=payload.full_name.strip(),
        programme=payload.programme.strip(),
        batch=payload.batch.strip(),
        section=payload.section.strip(),
        timezone=payload.timezone.strip() or "Asia/Dhaka",
        grading_policy_json=dict(DEFAULT_GRADING_POLICY),
    )
    db.add(user)
    await db.flush()
    await seed_default_reminder_rules(db, user.id)
    tokens = await _issue_tokens(db, user, payload.device_label)
    await db.commit()
    return tokens


@router.post("/auth/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == payload.email, User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if user is None or not user.password_hash or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    tokens = await _issue_tokens(db, user, payload.device_label)
    await db.commit()
    return tokens


@router.post("/auth/oauth/google", response_model=TokenResponse)
async def google_login(payload: GoogleOAuthRequest, db: AsyncSession = Depends(get_db)):
    """Verify Google ID token (login-only, decoupled from Google Classroom scopes)."""
    settings = get_settings()
    if not settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail="Google OAuth login is not configured on this server",
        )

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(
            "https://oauth2.googleapis.com/tokeninfo",
            params={"id_token": payload.id_token},
        )
    if resp.status_code != 200:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google ID token")

    info = resp.json()
    if info.get("aud") != settings.google_client_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token audience mismatch")
    if str(info.get("email_verified")).lower() != "true":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google email is not verified")

    google_sub = info["sub"]
    email = info["email"].lower()

    # Check existing user by email
    user_res = await db.execute(select(User).where(User.email == email))
    user = user_res.scalar_one_or_none()
    if user is None:
        user = User(
            email=email,
            password_hash=None,
            student_id=payload.student_id or f"PENDING-{google_sub[:8]}",
            full_name=info.get("name") or email.split("@")[0],
            programme=payload.programme or "",
            batch=payload.batch or "",
            section=payload.section or "",
            timezone=payload.timezone or "Asia/Dhaka",
            grading_policy_json=dict(DEFAULT_GRADING_POLICY),
        )
        db.add(user)
        await db.flush()
        await seed_default_reminder_rules(db, user.id)
    else:
        await set_tenant_context(db, user.id)

    oauth_res = await db.execute(
        select(OAuthAccount).where(
            OAuthAccount.user_id == user.id,
            OAuthAccount.provider == "google_login",
        )
    )
    if oauth_res.scalar_one_or_none() is None:
        db.add(
            OAuthAccount(
                user_id=user.id,
                provider="google_login",
                provider_account_id=google_sub,
                email=email,
                scopes=["openid", "email", "profile"],
                sync_status="connected",
            )
        )

    tokens = await _issue_tokens(db, user, payload.device_label)
    await db.commit()
    return tokens


@router.post("/auth/refresh", response_model=TokenResponse)
async def refresh_tokens(payload: RefreshRequest, db: AsyncSession = Depends(get_db)):
    token_hash = hash_opaque_token(payload.refresh_token)
    res = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    rt = res.scalar_one_or_none()
    if rt is None or rt.revoked_at is not None or rt.expires_at <= utc_now():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token",
        )

    user_res = await db.execute(select(User).where(User.id == rt.user_id, User.is_active.is_(True)))
    user = user_res.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account disabled")

    # Rotate refresh token
    rt.revoked_at = utc_now()
    tokens = await _issue_tokens(db, user, rt.device_label)
    await db.commit()
    return tokens


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(payload: LogoutRequest, db: AsyncSession = Depends(get_db)):
    token_hash = hash_opaque_token(payload.refresh_token)
    res = await db.execute(select(RefreshToken).where(RefreshToken.token_hash == token_hash))
    rt = res.scalar_one_or_none()
    if rt is not None and rt.revoked_at is None:
        rt.revoked_at = utc_now()
        await db.commit()


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return UserResponse.model_validate(current_user)


@router.patch("/me", response_model=UserResponse)
async def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(current_user, field, value)
    await db.commit()
    await db.refresh(current_user)
    return UserResponse.model_validate(current_user)


@router.get("/devices", response_model=List[DeviceResponse])
async def list_devices(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(DeviceToken)
        .where(DeviceToken.user_id == current_user.id, DeviceToken.is_active.is_(True))
        .order_by(DeviceToken.last_seen_at.desc())
    )
    return [DeviceResponse.model_validate(d) for d in res.scalars().all()]


@router.post("/devices", response_model=DeviceResponse, status_code=status.HTTP_201_CREATED)
async def register_device(
    payload: DeviceRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if not payload.fcm_token and not payload.web_push_sub:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either fcm_token or web_push_sub must be provided",
        )

    existing = None
    if payload.fcm_token:
        res = await db.execute(select(DeviceToken).where(DeviceToken.fcm_token == payload.fcm_token))
        existing = res.scalar_one_or_none()
        # Prevent cross-tenant hijacking if a shared device switches accounts
        if existing is not None and existing.user_id != current_user.id:
            existing.user_id = current_user.id

    if existing is not None:
        existing.device_name = payload.device_name or existing.device_name
        existing.app_version = payload.app_version or existing.app_version
        existing.last_seen_at = utc_now()
        existing.is_active = True
        device = existing
    else:
        device = DeviceToken(
            user_id=current_user.id,
            platform=payload.platform,
            device_name=payload.device_name,
            fcm_token=payload.fcm_token,
            web_push_sub=payload.web_push_sub,
            app_version=payload.app_version,
            last_seen_at=utc_now(),
        )
        db.add(device)

    await db.commit()
    await db.refresh(device)
    return DeviceResponse.model_validate(device)


@router.delete("/devices/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_device(
    device_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(DeviceToken).where(DeviceToken.id == device_id, DeviceToken.user_id == current_user.id)
    )
    device = res.scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    await db.delete(device)
    await db.commit()
