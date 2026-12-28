from __future__ import annotations

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.enums import AssessmentStatus, NotificationState, ReminderEntityType
from app.models.models import Assessment, Course, NotificationLog, User
from app.schemas.academics import (
    AssessmentCreate,
    AssessmentDraftCheckRequest,
    AssessmentResponse,
    AssessmentSubmitRequest,
    AssessmentUpdate,
)

router = APIRouter(prefix="/assessments", tags=["assessments"])


def _serialize(a: Assessment, course: Course | None) -> AssessmentResponse:
    resp = AssessmentResponse.model_validate(a)
    if course:
        resp.course_code = course.code
    return resp


async def _cancel_pending_assessment_alerts(db: AsyncSession, user_id: UUID, assessment_id: UUID) -> None:
    await db.execute(
        update(NotificationLog)
        .where(
            NotificationLog.user_id == user_id,
            NotificationLog.entity_type == ReminderEntityType.assessment,
            NotificationLog.entity_id == assessment_id,
            NotificationLog.state.in_([NotificationState.scheduled, NotificationState.snoozed]),
        )
        .values(state=NotificationState.cancelled)
    )


@router.get("", response_model=List[AssessmentResponse])
async def list_assessments(
    course_id: Optional[UUID] = Query(default=None),
    status_filter: Optional[AssessmentStatus] = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(Assessment, Course)
        .join(Course, Course.id == Assessment.course_id)
        .where(Assessment.user_id == current_user.id)
    )
    if course_id:
        stmt = stmt.where(Assessment.course_id == course_id)
    if status_filter:
        stmt = stmt.where(Assessment.status == status_filter)
    stmt = stmt.order_by(Assessment.due_at.asc().nulls_last(), Assessment.created_at.desc())
    res = await db.execute(stmt)
    return [_serialize(a, c) for a, c in res.all()]


@router.post("", response_model=AssessmentResponse, status_code=status.HTTP_201_CREATED)
async def create_assessment(
    payload: AssessmentCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    c_res = await db.execute(
        select(Course).where(Course.id == payload.course_id, Course.user_id == current_user.id)
    )
    course = c_res.scalar_one_or_none()
    if course is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    assessment = Assessment(user_id=current_user.id, **payload.model_dump())
    if assessment.raw_score is not None and assessment.status == AssessmentStatus.upcoming:
        assessment.status = AssessmentStatus.graded
    db.add(assessment)
    await db.commit()
    await db.refresh(assessment)
    return _serialize(assessment, course)


@router.patch("/{assessment_id}", response_model=AssessmentResponse)
async def update_assessment(
    assessment_id: UUID,
    payload: AssessmentUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Assessment, Course)
        .join(Course, Course.id == Assessment.course_id)
        .where(Assessment.id == assessment_id, Assessment.user_id == current_user.id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    assessment, course = row
    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(assessment, k, v)
    if "raw_score" in data and data["raw_score"] is not None and "status" not in data:
        assessment.status = AssessmentStatus.graded
    if assessment.status in (
        AssessmentStatus.submitted,
        AssessmentStatus.verified,
        AssessmentStatus.graded,
        AssessmentStatus.waived,
    ):
        await _cancel_pending_assessment_alerts(db, current_user.id, assessment.id)
    await db.commit()
    await db.refresh(assessment)
    return _serialize(assessment, course)


@router.post("/{assessment_id}/submit", response_model=AssessmentResponse)
async def mark_assessment_submitted(
    assessment_id: UUID,
    payload: AssessmentSubmitRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Assessment, Course)
        .join(Course, Course.id == Assessment.course_id)
        .where(Assessment.id == assessment_id, Assessment.user_id == current_user.id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    assessment, course = row
    now = utc_now()
    if payload.submission_url:
        assessment.submission_url = payload.submission_url
    assessment.submitted_at = assessment.submitted_at or now
    if payload.verified:
        assessment.status = AssessmentStatus.verified
        assessment.verified_at = now
    else:
        assessment.status = AssessmentStatus.submitted

    await _cancel_pending_assessment_alerts(db, current_user.id, assessment.id)
    await db.commit()
    await db.refresh(assessment)
    return _serialize(assessment, course)


@router.post("/{assessment_id}/draft-check", response_model=AssessmentResponse)
async def draft_check_assessment(
    assessment_id: UUID,
    payload: AssessmentDraftCheckRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Assessment, Course)
        .join(Course, Course.id == Assessment.course_id)
        .where(Assessment.id == assessment_id, Assessment.user_id == current_user.id)
    )
    row = res.first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    assessment, course = row
    if payload.draft_url:
        assessment.draft_url = payload.draft_url
    assessment.draft_checked_at = utc_now()
    if assessment.status in (AssessmentStatus.upcoming, AssessmentStatus.in_progress):
        assessment.status = AssessmentStatus.draft_ready
    await db.commit()
    await db.refresh(assessment)
    return _serialize(assessment, course)


@router.delete("/{assessment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_assessment(
    assessment_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(Assessment).where(Assessment.id == assessment_id, Assessment.user_id == current_user.id)
    )
    assessment = res.scalar_one_or_none()
    if assessment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    await _cancel_pending_assessment_alerts(db, current_user.id, assessment.id)
    await db.delete(assessment)
    await db.commit()
