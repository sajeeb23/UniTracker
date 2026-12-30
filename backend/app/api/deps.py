from __future__ import annotations

from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.db import get_db, set_tenant_context
from app.core.security import decode_access_token
from app.models.enums import UserRole
from app.models.models import User

bearer_scheme = HTTPBearer(auto_error=False)


LOCAL_USER_EMAIL = "local@example.com"


async def _get_local_user(db: AsyncSession) -> User:
    """The single user when login is off: the oldest account, so existing data stays visible."""
    stmt = select(User).where(User.is_active.is_(True)).order_by(User.created_at.asc()).limit(1)
    user = (await db.execute(stmt)).scalar_one_or_none()
    if user is not None:
        return user

    from app.api.v1.auth import seed_default_reminder_rules  # avoids an import cycle

    user = User(email=LOCAL_USER_EMAIL, student_id="LOCAL", full_name="Student")
    db.add(user)
    try:
        await db.flush()
        await seed_default_reminder_rules(db, user.id)
        await db.commit()
    except IntegrityError:  # another request created it first
        await db.rollback()
        return (await db.execute(stmt)).scalar_one()
    return user


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    settings = get_settings()
    if settings.auth_disabled:
        if settings.environment.lower() == "production":
            raise HTTPException(status_code=503, detail="AUTH_DISABLED is not allowed in production")
        user = await _get_local_user(db)
        await set_tenant_context(db, user.id)
        return user

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = UUID(payload["sub"])
    except (jwt.InvalidTokenError, KeyError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
        )

    result = await db.execute(select(User).where(User.id == user_id, User.is_active.is_(True)))
    user = result.scalar_one_or_none()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account not found or disabled",
        )

    # Enforce PostgreSQL Row-Level Security for the rest of this request transaction
    await set_tenant_context(db, user.id)
    return user


async def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access only")
    return current_user
