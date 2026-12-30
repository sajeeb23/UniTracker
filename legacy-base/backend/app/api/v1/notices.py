from __future__ import annotations

from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.timezone import utc_now
from app.models.enums import AssessmentStatus, NoticeVerificationStatus
from app.models.models import Assessment, Course, ManualNotice, User
from app.schemas.notices import (
    NoticeConfirmRequest,
    NoticeParseRequest,
    NoticeResponse,
    NoticeUpdateRequest,
)
from app.services.notice_parser.llm_adapter import parse_notice_text

router = APIRouter(prefix="/notices", tags=["notices"])


@router.post("/parse", response_model=NoticeResponse, status_code=status.HTTP_201_CREATED)
async def parse_and_queue_notice(
    payload: NoticeParseRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Parse messy WhatsApp/Messenger/verbal notice and land it in the Needs Confirmation inbox."""
    parsed = await parse_notice_text(payload.raw_text, tz_name=current_user.timezone)
    parsed_json = parsed["parsed_json"]

    matched_course_id = payload.matched_course_id
    if matched_course_id is None and parsed_json.get("course"):
        code_norm = str(parsed_json["course"]).upper()
        c_res = await db.execute(
            select(Course).where(
                Course.user_id == current_user.id,
                Course.code == code_norm,
                Course.is_archived.is_(False),
            )
        )
        matched = c_res.scalars().first()
        if matched:
            matched_course_id = matched.id

    confidence = parsed["parser_confidence"]
    initial_status = (
        NoticeVerificationStatus.needs_clarification
        if confidence < 0.55 or matched_course_id is None
        else NoticeVerificationStatus.pending_review
    )

    notice = ManualNotice(
        user_id=current_user.id,
        source_type=payload.source_type,
        raw_text=payload.raw_text.strip(),
        parsed_json=parsed_json,
        parser_engine=parsed["parser_engine"],
        parser_confidence=confidence,
        verification_status=initial_status,
        matched_course_id=matched_course_id,
    )
    db.add(notice)
    await db.commit()
    await db.refresh(notice)
    return NoticeResponse.model_validate(notice)


@router.get("", response_model=List[NoticeResponse])
async def list_notices(
    status_filter: Optional[NoticeVerificationStatus] = Query(default=None, alias="status"),
    include_resolved: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(ManualNotice).where(ManualNotice.user_id == current_user.id)
    if status_filter:
        stmt = stmt.where(ManualNotice.verification_status == status_filter)
    elif not include_resolved:
        stmt = stmt.where(
            ManualNotice.verification_status.in_(
                [NoticeVerificationStatus.pending_review, NoticeVerificationStatus.needs_clarification]
            )
        )
    stmt = stmt.order_by(ManualNotice.created_at.desc())
    res = await db.execute(stmt)
    return [NoticeResponse.model_validate(n) for n in res.scalars().all()]


@router.patch("/{notice_id}", response_model=NoticeResponse)
async def update_notice(
    notice_id: UUID,
    payload: NoticeUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ManualNotice).where(ManualNotice.id == notice_id, ManualNotice.user_id == current_user.id)
    )
    notice = res.scalar_one_or_none()
    if notice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notice not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(notice, k, v)
    await db.commit()
    await db.refresh(notice)
    return NoticeResponse.model_validate(notice)


@router.post("/{notice_id}/confirm")
async def confirm_notice_to_assessment(
    notice_id: UUID,
    payload: NoticeConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Promote a verified manual notice into an active assessment tracked by the escalation engine."""
    res = await db.execute(
        select(ManualNotice).where(ManualNotice.id == notice_id, ManualNotice.user_id == current_user.id)
    )
    notice = res.scalar_one_or_none()
    if notice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notice not found")

    c_res = await db.execute(
        select(Course).where(Course.id == payload.course_id, Course.user_id == current_user.id)
    )
    if c_res.scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    assessment = Assessment(
        user_id=current_user.id,
        course_id=payload.course_id,
        category=payload.category,
        title=payload.title.strip(),
        description=payload.description or notice.raw_text,
        max_score=payload.max_score,
        weight=payload.weight,
        status=AssessmentStatus.upcoming,
        due_at=payload.due_at,
        classroom_url=payload.classroom_url,
        source_notice_id=notice.id,
    )
    db.add(assessment)
    await db.flush()

    notice.matched_course_id = payload.course_id
    notice.confirmed_assessment_id = assessment.id
    notice.verification_status = NoticeVerificationStatus.confirmed
    notice.reviewed_at = utc_now()

    await db.commit()
    return {
        "notice_id": str(notice.id),
        "assessment_id": str(assessment.id),
        "verification_status": notice.verification_status.value,
    }


@router.post("/{notice_id}/dismiss", response_model=NoticeResponse)
async def dismiss_notice(
    notice_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(ManualNotice).where(ManualNotice.id == notice_id, ManualNotice.user_id == current_user.id)
    )
    notice = res.scalar_one_or_none()
    if notice is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notice not found")
    notice.verification_status = NoticeVerificationStatus.dismissed
    notice.reviewed_at = utc_now()
    await db.commit()
    await db.refresh(notice)
    return NoticeResponse.model_validate(notice)
