from __future__ import annotations

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.db import get_db
from app.models.models import User
from app.schemas.auth import UserResponse

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminUserResponse(UserResponse):
    is_active: bool


class AdminUserUpdate(BaseModel):
    is_active: bool


@router.get("/users", response_model=List[AdminUserResponse])
async def list_users(
    _: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).order_by(User.created_at.desc()))
    return [AdminUserResponse.model_validate(u) for u in res.scalars().all()]


@router.patch("/users/{user_id}", response_model=AdminUserResponse)
async def set_user_active(
    user_id: UUID,
    payload: AdminUserUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot disable your own account")
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.is_active = payload.is_active
    await db.commit()
    await db.refresh(user)
    return AdminUserResponse.model_validate(user)
