from __future__ import annotations

from typing import Any, Dict, List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.enums import SharedItemType, UserRole
from app.models.models import BatchGroup, BatchMembership, SharedBatchItem, User

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminUserItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: str
    role: UserRole
    student_id: str
    full_name: str
    programme: str
    batch: str
    section: str
    timezone: str
    is_active: bool


class AdminUserUpdate(BaseModel):
    is_active: Optional[bool] = None
    role: Optional[UserRole] = None


class AdminBatchItem(BaseModel):
    id: UUID
    join_code: str
    name: str
    programme: str
    batch: str
    section: str
    is_active: bool
    member_count: int


class AdminSharedItemCreate(BaseModel):
    batch_group_id: UUID
    item_type: SharedItemType
    course_code: Optional[str] = Field(default=None, max_length=32)
    title: str = Field(min_length=2, max_length=200)
    payload_json: Dict[str, Any] = Field(default_factory=dict)


@router.get("/overview")
async def get_admin_overview(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """System-level counts only. Private transcripts, CGPA, and grades are never exposed here."""
    total_users = (await db.execute(select(func.count(User.id)))).scalar() or 0
    active_users = (
        await db.execute(select(func.count(User.id)).where(User.is_active.is_(True)))
    ).scalar() or 0
    admin_users = (
        await db.execute(select(func.count(User.id)).where(User.role == UserRole.admin))
    ).scalar() or 0
    total_batches = (await db.execute(select(func.count(BatchGroup.id)))).scalar() or 0
    active_batches = (
        await db.execute(select(func.count(BatchGroup.id)).where(BatchGroup.is_active.is_(True)))
    ).scalar() or 0
    shared_items = (
        await db.execute(select(func.count(SharedBatchItem.id)).where(SharedBatchItem.is_active.is_(True)))
    ).scalar() or 0

    return {
        "server_time": utc_now().isoformat(),
        "total_users": total_users,
        "active_users": active_users,
        "admin_users": admin_users,
        "total_batches": total_batches,
        "active_batches": active_batches,
        "shared_items": shared_items,
        "privacy_note": "Transcripts, CGPA, supples/retakes, and personal grades remain strictly private per user.",
    }


@router.get("/users", response_model=List[AdminUserItem])
async def list_users(
    q: Optional[str] = Query(default=None),
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(User).order_by(User.created_at.desc())
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(
            User.full_name.ilike(like)
            | User.email.ilike(like)
            | User.student_id.ilike(like)
            | User.batch.ilike(like)
        )
    res = await db.execute(stmt.limit(200))
    return [AdminUserItem.model_validate(u) for u in res.scalars().all()]


@router.patch("/users/{user_id}", response_model=AdminUserItem)
async def update_user_status(
    user_id: UUID,
    payload: AdminUserUpdate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot deactivate your own admin account",
        )
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    await db.commit()
    await db.refresh(user)
    return AdminUserItem.model_validate(user)


@router.get("/batches", response_model=List[AdminBatchItem])
async def list_batches_admin(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(BatchGroup, func.count(BatchMembership.id).label("member_count"))
        .outerjoin(BatchMembership, BatchMembership.batch_group_id == BatchGroup.id)
        .group_by(BatchGroup.id)
        .order_by(BatchGroup.created_at.desc())
    )
    res = await db.execute(stmt)
    return [
        AdminBatchItem(
            id=g.id,
            join_code=g.join_code,
            name=g.name,
            programme=g.programme,
            batch=g.batch,
            section=g.section,
            is_active=g.is_active,
            member_count=count,
        )
        for g, count in res.all()
    ]


@router.patch("/batches/{batch_id}/toggle")
async def toggle_batch_active(
    batch_id: UUID,
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    res = await db.execute(select(BatchGroup).where(BatchGroup.id == batch_id))
    group = res.scalar_one_or_none()
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")
    group.is_active = not group.is_active
    await db.commit()
    return {"id": str(group.id), "is_active": group.is_active}


@router.get("/shared-items")
async def list_shared_items_admin(
    _admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> List[Dict[str, Any]]:
    stmt = (
        select(SharedBatchItem, BatchGroup.join_code)
        .join(BatchGroup, BatchGroup.id == SharedBatchItem.batch_group_id)
        .order_by(SharedBatchItem.created_at.desc())
        .limit(100)
    )
    res = await db.execute(stmt)
    return [
        {
            "id": str(item.id),
            "batch_group_id": str(item.batch_group_id),
            "join_code": join_code,
            "item_type": item.item_type.value,
            "course_code": item.course_code,
            "title": item.title,
            "payload_json": item.payload_json,
            "verified_at": item.verified_at.isoformat() if item.verified_at else None,
            "is_active": item.is_active,
        }
        for item, join_code in res.all()
    ]


@router.post("/shared-items", status_code=status.HTTP_201_CREATED)
async def create_verified_shared_item(
    payload: AdminSharedItemCreate,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    g_res = await db.execute(select(BatchGroup).where(BatchGroup.id == payload.batch_group_id))
    if g_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch not found")
    item = SharedBatchItem(
        batch_group_id=payload.batch_group_id,
        item_type=payload.item_type,
        course_code=payload.course_code.upper() if payload.course_code else None,
        title=payload.title.strip(),
        payload_json=payload.payload_json,
        submitted_by=admin.id,
        verified_by=admin.id,
        verified_at=utc_now(),
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return {
        "id": str(item.id),
        "title": item.title,
        "item_type": item.item_type.value,
        "verified_at": item.verified_at.isoformat() if item.verified_at else None,
    }


@router.post("/shared-items/{item_id}/verify")
async def verify_shared_item(
    item_id: UUID,
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    res = await db.execute(select(SharedBatchItem).where(SharedBatchItem.id == item_id))
    item = res.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared item not found")
    item.verified_by = admin.id
    item.verified_at = utc_now()
    await db.commit()
    return {"id": str(item.id), "verified_at": item.verified_at.isoformat()}
