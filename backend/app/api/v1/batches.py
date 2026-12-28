from __future__ import annotations

from datetime import time
from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.enums import (
    BatchMemberRole,
    NoticeSourceType,
    NoticeVerificationStatus,
    SharedItemType,
)
from app.models.models import (
    BatchGroup,
    BatchMembership,
    Course,
    ManualNotice,
    RoutineSlot,
    SharedBatchItem,
    User,
)
from app.schemas.batches import (
    BatchCreateRequest,
    BatchGroupResponse,
    BatchJoinRequest,
    BatchMembershipUpdate,
    SharedItemCreateRequest,
    SharedItemResponse,
)

router = APIRouter(prefix="/batches", tags=["batches"])


async def _require_membership(
    db: AsyncSession, batch_id: UUID, user_id: UUID
) -> BatchMembership:
    res = await db.execute(
        select(BatchMembership).where(
            BatchMembership.batch_group_id == batch_id,
            BatchMembership.user_id == user_id,
        )
    )
    membership = res.scalar_one_or_none()
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this batch group",
        )
    return membership


@router.get("", response_model=List[BatchGroupResponse])
async def list_my_batches(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(BatchGroup, BatchMembership)
        .join(BatchMembership, BatchMembership.batch_group_id == BatchGroup.id)
        .where(BatchMembership.user_id == current_user.id, BatchGroup.is_active.is_(True))
    )
    items: List[BatchGroupResponse] = []
    for group, membership in res.all():
        items.append(
            BatchGroupResponse(
                id=group.id,
                join_code=group.join_code,
                name=group.name,
                programme=group.programme,
                batch=group.batch,
                section=group.section,
                role=membership.role,
                pull_shared_routine=membership.pull_shared_routine,
                pull_shared_links=membership.pull_shared_links,
                pull_shared_notices=membership.pull_shared_notices,
                created_at=group.created_at,
            )
        )
    return items


@router.post("", response_model=BatchGroupResponse, status_code=status.HTTP_201_CREATED)
async def create_batch(
    payload: BatchCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    code = payload.join_code.strip().upper()
    existing = await db.execute(select(BatchGroup).where(BatchGroup.join_code == code))
    if existing.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Join code already exists")

    group = BatchGroup(
        join_code=code,
        name=payload.name.strip(),
        programme=payload.programme.strip(),
        batch=payload.batch.strip(),
        section=payload.section.strip(),
        created_by=current_user.id,
    )
    db.add(group)
    await db.flush()

    membership = BatchMembership(
        batch_group_id=group.id,
        user_id=current_user.id,
        role=BatchMemberRole.owner,
    )
    db.add(membership)
    await db.commit()
    await db.refresh(group)

    return BatchGroupResponse(
        id=group.id,
        join_code=group.join_code,
        name=group.name,
        programme=group.programme,
        batch=group.batch,
        section=group.section,
        role=membership.role,
        pull_shared_routine=True,
        pull_shared_links=True,
        pull_shared_notices=True,
        created_at=group.created_at,
    )


@router.post("/join", response_model=BatchGroupResponse)
async def join_batch(
    payload: BatchJoinRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(BatchGroup).where(
            BatchGroup.join_code == payload.join_code.strip(),
            BatchGroup.is_active.is_(True),
        )
    )
    group = res.scalar_one_or_none()
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Batch code not found")

    m_res = await db.execute(
        select(BatchMembership).where(
            BatchMembership.batch_group_id == group.id,
            BatchMembership.user_id == current_user.id,
        )
    )
    membership = m_res.scalar_one_or_none()
    if membership is None:
        membership = BatchMembership(
            batch_group_id=group.id,
            user_id=current_user.id,
            role=BatchMemberRole.member,
        )
        db.add(membership)
        await db.commit()

    return BatchGroupResponse(
        id=group.id,
        join_code=group.join_code,
        name=group.name,
        programme=group.programme,
        batch=group.batch,
        section=group.section,
        role=membership.role,
        pull_shared_routine=membership.pull_shared_routine,
        pull_shared_links=membership.pull_shared_links,
        pull_shared_notices=membership.pull_shared_notices,
        created_at=group.created_at,
    )


@router.patch("/{batch_id}/membership", response_model=BatchGroupResponse)
async def update_membership(
    batch_id: UUID,
    payload: BatchMembershipUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_membership(db, batch_id, current_user.id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(membership, k, v)
    group = await db.get(BatchGroup, batch_id)
    await db.commit()
    return BatchGroupResponse(
        id=group.id,
        join_code=group.join_code,
        name=group.name,
        programme=group.programme,
        batch=group.batch,
        section=group.section,
        role=membership.role,
        pull_shared_routine=membership.pull_shared_routine,
        pull_shared_links=membership.pull_shared_links,
        pull_shared_notices=membership.pull_shared_notices,
        created_at=group.created_at,
    )


@router.delete("/{batch_id}/membership", status_code=status.HTTP_204_NO_CONTENT)
async def leave_batch(
    batch_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_membership(db, batch_id, current_user.id)
    await db.delete(membership)
    await db.commit()


@router.get("/{batch_id}/feed", response_model=List[SharedItemResponse])
async def get_batch_feed(
    batch_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_membership(db, batch_id, current_user.id)
    allowed_types: List[SharedItemType] = []
    if membership.pull_shared_routine:
        allowed_types.append(SharedItemType.routine_slot)
    if membership.pull_shared_links:
        allowed_types.append(SharedItemType.meet_link)
    if membership.pull_shared_notices:
        allowed_types.append(SharedItemType.notice)

    if not allowed_types:
        return []

    res = await db.execute(
        select(SharedBatchItem)
        .where(
            SharedBatchItem.batch_group_id == batch_id,
            SharedBatchItem.is_active.is_(True),
            SharedBatchItem.item_type.in_(allowed_types),
        )
        .order_by(SharedBatchItem.created_at.desc())
        .limit(100)
    )
    return [SharedItemResponse.model_validate(i) for i in res.scalars().all()]


@router.post("/{batch_id}/items", response_model=SharedItemResponse, status_code=status.HTTP_201_CREATED)
async def create_shared_item(
    batch_id: UUID,
    payload: SharedItemCreateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    membership = await _require_membership(db, batch_id, current_user.id)
    is_mod = membership.role in (BatchMemberRole.owner, BatchMemberRole.moderator)
    item = SharedBatchItem(
        batch_group_id=batch_id,
        item_type=payload.item_type,
        course_code=payload.course_code.upper() if payload.course_code else None,
        title=payload.title.strip(),
        payload_json=payload.payload_json,
        submitted_by=current_user.id,
        verified_by=current_user.id if is_mod else None,
        verified_at=utc_now() if is_mod else None,
    )
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return SharedItemResponse.model_validate(item)


@router.post("/{batch_id}/items/{item_id}/adopt")
async def adopt_shared_item(
    batch_id: UUID,
    item_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Copy a shared notice/routine/link into the caller's strictly private workspace."""
    await _require_membership(db, batch_id, current_user.id)
    res = await db.execute(
        select(SharedBatchItem).where(
            SharedBatchItem.id == item_id,
            SharedBatchItem.batch_group_id == batch_id,
            SharedBatchItem.is_active.is_(True),
        )
    )
    item = res.scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Shared item not found")

    data = item.payload_json or {}
    if item.item_type == SharedItemType.notice:
        notice = ManualNotice(
            user_id=current_user.id,
            source_type=NoticeSourceType.manual,
            raw_text=str(data.get("text") or item.title),
            parsed_json={
                "course": item.course_code,
                "title": item.title,
                **data,
            },
            parser_engine="batch_share",
            verification_status=NoticeVerificationStatus.pending_review,
            shared_item_id=item.id,
        )
        db.add(notice)
        await db.commit()
        return {"adopted_type": "manual_notice", "id": str(notice.id)}

    # For routine_slot / meet_link: match user's own private course by code
    if not item.course_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Shared item has no course_code to match against your courses",
        )
    c_res = await db.execute(
        select(Course).where(
            Course.user_id == current_user.id,
            Course.code == item.course_code,
            Course.is_archived.is_(False),
        )
    )
    course = c_res.scalars().first()
    if course is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active course with code {item.course_code} found in your workspace",
        )

    if item.item_type == SharedItemType.meet_link:
        s_res = await db.execute(
            select(RoutineSlot).where(
                RoutineSlot.user_id == current_user.id,
                RoutineSlot.course_id == course.id,
            )
        )
        slots = s_res.scalars().all()
        for slot in slots:
            if data.get("meet_url"):
                slot.meet_url = data["meet_url"]
            if data.get("backup_url"):
                slot.backup_url = data["backup_url"]
            slot.verified_at = utc_now()
            slot.shared_item_id = item.id
        await db.commit()
        return {"adopted_type": "meet_link", "updated_slots": len(slots)}

    slot = RoutineSlot(
        user_id=current_user.id,
        course_id=course.id,
        day_of_week=int(data.get("day_of_week", 5)),
        start_time=time.fromisoformat(str(data.get("start_time", "18:00"))),
        end_time=time.fromisoformat(str(data.get("end_time", "19:30"))),
        is_lab=bool(data.get("is_lab", False)),
        delivery_mode=str(data.get("delivery_mode", "online")),
        room_location=data.get("room_location"),
        instructor_name=data.get("instructor_name") or course.instructor_name,
        meet_url=data.get("meet_url"),
        backup_url=data.get("backup_url"),
        verified_at=item.verified_at,
        shared_item_id=item.id,
    )
    db.add(slot)
    await db.commit()
    return {"adopted_type": "routine_slot", "id": str(slot.id)}
