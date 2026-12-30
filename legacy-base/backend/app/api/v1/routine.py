from __future__ import annotations

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.models import Course, RoutineSlot, User
from app.schemas.academics import RoutineSlotCreate, RoutineSlotResponse, RoutineSlotUpdate

router = APIRouter(prefix="/routine-slots", tags=["routine"])


def _serialize_slot(slot: RoutineSlot, course: Course | None) -> RoutineSlotResponse:
    resp = RoutineSlotResponse.model_validate(slot)
    if course:
        resp.course_code = course.code
        resp.course_title = course.title
    return resp


@router.get("", response_model=List[RoutineSlotResponse])
async def list_routine_slots(
    day_of_week: Optional[int] = Query(default=None, ge=0, le=6),
    course_id: Optional[UUID] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(RoutineSlot, Course)
        .join(Course, Course.id == RoutineSlot.course_id)
        .where(RoutineSlot.user_id == current_user.id, RoutineSlot.is_active.is_(True))
    )
    if day_of_week is not None:
        stmt = stmt.where(RoutineSlot.day_of_week == day_of_week)
    if course_id is not None:
        stmt = stmt.where(RoutineSlot.course_id == course_id)
    stmt = stmt.order_by(RoutineSlot.day_of_week.asc(), RoutineSlot.start_time.asc())
    res = await db.execute(stmt)
    return [_serialize_slot(slot, course) for slot, course in res.all()]


@router.post("", response_model=RoutineSlotResponse, status_code=status.HTTP_201_CREATED)
async def create_routine_slot(
    payload: RoutineSlotCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if payload.end_time <= payload.start_time:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_time must be after start_time")

    c_res = await db.execute(
        select(Course).where(Course.id == payload.course_id, Course.user_id == current_user.id)
    )
    course = c_res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    slot = RoutineSlot(
        user_id=current_user.id,
        **payload.model_dump(),
        verified_at=utc_now() if payload.meet_url else None,
    )
    if not slot.instructor_name:
        slot.instructor_name = course.instructor_name
    db.add(slot)
    await db.commit()
    await db.refresh(slot)
    return _serialize_slot(slot, course)


@router.patch("/{slot_id}", response_model=RoutineSlotResponse)
async def update_routine_slot(
    slot_id: UUID,
    payload: RoutineSlotUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoutineSlot, Course)
        .join(Course, Course.id == RoutineSlot.course_id)
        .where(RoutineSlot.id == slot_id, RoutineSlot.user_id == current_user.id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine slot not found")
    slot, course = row
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(slot, k, v)
    if slot.end_time <= slot.start_time:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="end_time must be after start_time")
    if "meet_url" in data and data["meet_url"]:
        slot.verified_at = utc_now()
    await db.commit()
    await db.refresh(slot)
    return _serialize_slot(slot, course)


@router.post("/{slot_id}/verify-link", response_model=RoutineSlotResponse)
async def verify_meet_link(
    slot_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoutineSlot, Course)
        .join(Course, Course.id == RoutineSlot.course_id)
        .where(RoutineSlot.id == slot_id, RoutineSlot.user_id == current_user.id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine slot not found")
    slot, course = row
    slot.verified_at = utc_now()
    await db.commit()
    await db.refresh(slot)
    return _serialize_slot(slot, course)


@router.delete("/{slot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_routine_slot(
    slot_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(RoutineSlot).where(RoutineSlot.id == slot_id, RoutineSlot.user_id == current_user.id)
    )
    slot = res.scalar_one_or_none()
    if slot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Routine slot not found")
    await db.delete(slot)
    await db.commit()
