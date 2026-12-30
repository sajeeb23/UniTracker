from __future__ import annotations

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.models import Semester, User
from app.schemas.academics import SemesterCreate, SemesterResponse, SemesterUpdate

router = APIRouter(prefix="/semesters", tags=["semesters"])


@router.get("", response_model=List[SemesterResponse])
async def list_semesters(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Semester)
        .where(Semester.user_id == current_user.id)
        .order_by(Semester.sort_order.asc(), Semester.created_at.desc())
    )
    return [SemesterResponse.model_validate(s) for s in res.scalars().all()]


@router.post("", response_model=SemesterResponse, status_code=status.HTTP_201_CREATED)
async def create_semester(
    payload: SemesterCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    dup = await db.execute(
        select(Semester).where(Semester.user_id == current_user.id, Semester.label == payload.label.strip())
    )
    if dup.scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Semester label already exists")

    semester = Semester(user_id=current_user.id, **payload.model_dump())
    db.add(semester)
    await db.commit()
    await db.refresh(semester)
    return SemesterResponse.model_validate(semester)


@router.patch("/{semester_id}", response_model=SemesterResponse)
async def update_semester(
    semester_id: UUID,
    payload: SemesterUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Semester).where(Semester.id == semester_id, Semester.user_id == current_user.id)
    )
    semester = res.scalar_one_or_none()
    if semester is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(semester, k, v)
    await db.commit()
    await db.refresh(semester)
    return SemesterResponse.model_validate(semester)


@router.delete("/{semester_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_semester(
    semester_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Semester).where(Semester.id == semester_id, Semester.user_id == current_user.id)
    )
    semester = res.scalar_one_or_none()
    if semester is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")
    await db.delete(semester)
    await db.commit()
