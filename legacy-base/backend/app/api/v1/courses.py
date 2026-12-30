from __future__ import annotations

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.enums import CourseLane, CourseType, NoticeVerificationStatus
from app.models.models import (
    Assessment,
    AttendanceLog,
    Course,
    DEFAULT_COURSE_WEIGHTS,
    ManualNotice,
    Semester,
    User,
)
from app.schemas.academics import CourseCreate, CourseResponse, CourseUpdate
from app.services.grading_engine import compute_course_metrics

router = APIRouter(prefix="/courses", tags=["courses"])


async def _course_with_metrics(db: AsyncSession, user_id: UUID, course: Course) -> CourseResponse:
    a_res = await db.execute(
        select(Assessment).where(Assessment.user_id == user_id, Assessment.course_id == course.id)
    )
    att_res = await db.execute(
        select(AttendanceLog).where(AttendanceLog.user_id == user_id, AttendanceLog.course_id == course.id)
    )
    n_res = await db.execute(
        select(func.count(ManualNotice.id)).where(
            ManualNotice.user_id == user_id,
            ManualNotice.matched_course_id == course.id,
            ManualNotice.verification_status.in_(
                [NoticeVerificationStatus.pending_review, NoticeVerificationStatus.needs_clarification]
            ),
        )
    )
    metrics = compute_course_metrics(
        course,
        a_res.scalars().all(),
        att_res.scalars().all(),
        pending_notice_count=n_res.scalar() or 0,
    )
    resp = CourseResponse.model_validate(course)
    resp.metrics = metrics
    return resp


@router.get("", response_model=List[CourseResponse])
async def list_courses(
    semester_id: Optional[UUID] = Query(default=None),
    lane: Optional[CourseLane] = Query(default=None),
    include_archived: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Course).where(Course.user_id == current_user.id)
    if semester_id:
        stmt = stmt.where(Course.semester_id == semester_id)
    if lane:
        stmt = stmt.where(Course.lane == lane)
    if not include_archived:
        stmt = stmt.where(Course.is_archived.is_(False))
    stmt = stmt.order_by(Course.lane.asc(), Course.code.asc())
    res = await db.execute(stmt)
    courses = res.scalars().all()
    return [await _course_with_metrics(db, current_user.id, c) for c in courses]


@router.post("", response_model=CourseResponse, status_code=status.HTTP_201_CREATED)
async def create_course(
    payload: CourseCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    sem_res = await db.execute(
        select(Semester).where(Semester.id == payload.semester_id, Semester.user_id == current_user.id)
    )
    if sem_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Semester not found")

    lane = payload.lane
    if lane is None:
        lane = CourseLane.recovery if payload.type in (CourseType.supple, CourseType.retake) else CourseLane.active

    course = Course(
        user_id=current_user.id,
        semester_id=payload.semester_id,
        code=payload.code.strip().upper(),
        title=payload.title.strip(),
        credit_hours=payload.credit_hours,
        type=payload.type,
        lane=lane,
        instructor_name=payload.instructor_name,
        target_ca_score=payload.target_ca_score,
        weights_json=payload.weights_json or dict(DEFAULT_COURSE_WEIGHTS),
        planned_total_classes=payload.planned_total_classes,
        max_absences_allowed=payload.max_absences_allowed,
        classroom_course_id=payload.classroom_course_id,
        classroom_url=payload.classroom_url,
        source_record_id=payload.source_record_id,
    )
    db.add(course)
    await db.commit()
    await db.refresh(course)
    return await _course_with_metrics(db, current_user.id, course)


@router.get("/{course_id}", response_model=CourseResponse)
async def get_course(
    course_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Course).where(Course.id == course_id, Course.user_id == current_user.id)
    )
    course = res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    return await _course_with_metrics(db, current_user.id, course)


@router.patch("/{course_id}", response_model=CourseResponse)
async def update_course(
    course_id: UUID,
    payload: CourseUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Course).where(Course.id == course_id, Course.user_id == current_user.id)
    )
    course = res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    data = payload.model_dump(exclude_unset=True)
    if "code" in data and data["code"]:
        data["code"] = data["code"].strip().upper()
    for k, v in data.items():
        setattr(course, k, v)
    await db.commit()
    await db.refresh(course)
    return await _course_with_metrics(db, current_user.id, course)


@router.post("/{course_id}/mark-cleared", response_model=CourseResponse)
async def mark_recovery_course_cleared(
    course_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Course).where(Course.id == course_id, Course.user_id == current_user.id)
    )
    course = res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    course.is_cleared = True
    await db.commit()
    await db.refresh(course)
    return await _course_with_metrics(db, current_user.id, course)


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_course(
    course_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Course).where(Course.id == course_id, Course.user_id == current_user.id)
    )
    course = res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    await db.delete(course)
    await db.commit()
