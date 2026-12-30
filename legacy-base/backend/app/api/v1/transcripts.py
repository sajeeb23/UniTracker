from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.core.storage import get_storage
from app.core.timezone import utc_now
from app.models.enums import SnapshotStatus, TranscriptSourceType
from app.models.models import CourseRecord, TranscriptSnapshot, User
from app.schemas.transcripts import (
    CommitSnapshotRequest,
    CourseRecordResponse,
    CourseRecordUpdateRequest,
    ManualCgpaOverrideRequest,
    TranscriptSnapshotResponse,
)
from app.services.cgpa_engine import build_gp_map_from_policy, compute_cgpa
from app.services.pdf_parser.differ import compute_snapshot_diff
from app.services.pdf_parser.extractor import extract_transcript_pdf

router = APIRouter(prefix="/transcripts", tags=["transcripts"])


async def _get_snapshot_or_404(db: AsyncSession, user_id: UUID, snapshot_id: UUID) -> TranscriptSnapshot:
    res = await db.execute(
        select(TranscriptSnapshot).where(
            TranscriptSnapshot.id == snapshot_id,
            TranscriptSnapshot.user_id == user_id,
        )
    )
    snap = res.scalar_one_or_none()
    if snap is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Snapshot not found")
    return snap


async def _get_active_snapshot(db: AsyncSession, user_id: UUID) -> TranscriptSnapshot | None:
    res = await db.execute(
        select(TranscriptSnapshot).where(
            TranscriptSnapshot.user_id == user_id,
            TranscriptSnapshot.is_active.is_(True),
        )
    )
    return res.scalar_one_or_none()


@router.post("/upload", response_model=TranscriptSnapshotResponse, status_code=status.HTTP_201_CREATED)
async def upload_transcript_pdf(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload PDF -> private S3/MinIO key -> extract & flag edge cases -> pending review snapshot."""
    settings = get_settings()
    if not (file.filename or "").lower().endswith(".pdf") and file.content_type != "application/pdf":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only PDF files are accepted")

    content = await file.read()
    max_bytes = settings.max_pdf_upload_mb * 1024 * 1024
    if len(content) == 0 or len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"PDF must be between 1 byte and {settings.max_pdf_upload_mb}MB",
        )
    if not content.startswith(b"%PDF"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PDF file signature")

    snapshot_id = uuid4()
    storage_key = None
    file_sha256 = None
    try:
        storage = get_storage()
        storage_key, file_sha256 = storage.put_user_pdf(current_user.id, snapshot_id, content)
    except Exception:
        # Allow parsing even if object storage is offline during local tests
        import hashlib
        file_sha256 = hashlib.sha256(content).hexdigest()
        storage_key = None

    prev_snap = await _get_active_snapshot(db, current_user.id)

    snapshot = TranscriptSnapshot(
        id=snapshot_id,
        user_id=current_user.id,
        source_type=TranscriptSourceType.pdf_upload,
        status=SnapshotStatus.parsing,
        is_active=False,
        file_storage_key=storage_key,
        file_sha256=file_sha256,
        original_filename=(file.filename or "transcript.pdf")[:255],
        previous_snapshot_id=prev_snap.id if prev_snap else None,
        imported_at=utc_now(),
    )
    db.add(snapshot)
    await db.flush()

    try:
        gp_map = build_gp_map_from_policy(current_user.grading_policy_json)
        parsed = extract_transcript_pdf(content, gp_map=gp_map)
    except Exception as exc:
        snapshot.status = SnapshotStatus.failed
        snapshot.parser_warnings_json = [{"page": 0, "code": "parse_error", "message": str(exc)}]
        await db.commit()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"PDF parsing failed: {exc}")

    snapshot.page_count = parsed["page_count"]
    snapshot.is_draft = parsed["is_draft"]
    snapshot.draft_disclaimer_text = parsed["draft_disclaimer_text"]
    snapshot.parser_warnings_json = parsed["warnings"]

    created_records: List[CourseRecord] = []
    for row_data in parsed["records"]:
        rec = CourseRecord(
            user_id=current_user.id,
            snapshot_id=snapshot.id,
            **row_data,
        )
        db.add(rec)
        created_records.append(rec)
    await db.flush()

    computed_cgpa, computed_credits = compute_cgpa(created_records, current_user.grading_policy_json)
    snapshot.computed_cgpa = computed_cgpa
    snapshot.computed_credits = computed_credits

    # Compute delta diff against active committed snapshot
    if prev_snap:
        prev_res = await db.execute(
            select(CourseRecord).where(
                CourseRecord.user_id == current_user.id,
                CourseRecord.snapshot_id == prev_snap.id,
            )
        )
        prev_records = prev_res.scalars().all()
        snapshot.diff_summary_json = compute_snapshot_diff(
            created_records, prev_records, computed_cgpa, prev_snap.computed_cgpa
        )

    snapshot.status = SnapshotStatus.parsed_pending_review
    await db.commit()
    await db.refresh(snapshot)

    resp = TranscriptSnapshotResponse.model_validate(snapshot)
    resp.records = [CourseRecordResponse.model_validate(r) for r in created_records]
    return resp


@router.get("/snapshots", response_model=List[TranscriptSnapshotResponse])
async def list_snapshots(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    res = await db.execute(
        select(TranscriptSnapshot)
        .where(TranscriptSnapshot.user_id == current_user.id)
        .order_by(TranscriptSnapshot.imported_at.desc())
    )
    return [TranscriptSnapshotResponse.model_validate(s) for s in res.scalars().all()]


@router.get("/snapshots/{snapshot_id}", response_model=TranscriptSnapshotResponse)
async def get_snapshot(
    snapshot_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    snap = await _get_snapshot_or_404(db, current_user.id, snapshot_id)
    r_res = await db.execute(
        select(CourseRecord)
        .where(CourseRecord.user_id == current_user.id, CourseRecord.snapshot_id == snap.id)
        .order_by(CourseRecord.source_page.asc().nulls_last(), CourseRecord.source_row_index.asc().nulls_last())
    )
    resp = TranscriptSnapshotResponse.model_validate(snap)
    resp.records = [CourseRecordResponse.model_validate(r) for r in r_res.scalars().all()]
    return resp


@router.get("/snapshots/{snapshot_id}/pdf")
async def stream_snapshot_pdf(
    snapshot_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    snap = await _get_snapshot_or_404(db, current_user.id, snapshot_id)
    if not snap.file_storage_key:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Raw PDF is not stored for this snapshot")
    storage = get_storage()
    try:
        data = storage.get_user_pdf(current_user.id, snap.file_storage_key)
    except PermissionError:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied")
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{snap.original_filename or "transcript.pdf"}"'},
    )


@router.get("/snapshots/{snapshot_id}/diff")
async def get_snapshot_diff(
    snapshot_id: UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    snap = await _get_snapshot_or_404(db, current_user.id, snapshot_id)
    prev_snap = await _get_active_snapshot(db, current_user.id)
    r_res = await db.execute(
        select(CourseRecord).where(CourseRecord.user_id == current_user.id, CourseRecord.snapshot_id == snap.id)
    )
    new_records = r_res.scalars().all()
    if prev_snap is None or prev_snap.id == snap.id:
        return snap.diff_summary_json or {
            "new_courses_count": len(new_records),
            "changed_grades_count": 0,
            "cleared_supples_count": 0,
            "preserved_manual_overrides_count": 0,
            "cgpa_delta": None,
            "new_courses": [],
            "changed_grades": [],
            "cleared_supples": [],
            "preserved_manual_overrides": [],
        }

    p_res = await db.execute(
        select(CourseRecord).where(CourseRecord.user_id == current_user.id, CourseRecord.snapshot_id == prev_snap.id)
    )
    diff = compute_snapshot_diff(new_records, p_res.scalars().all(), snap.computed_cgpa, prev_snap.computed_cgpa)
    snap.diff_summary_json = diff
    await db.commit()
    return diff


@router.patch("/snapshots/{snapshot_id}/records/{record_id}", response_model=CourseRecordResponse)
async def update_snapshot_record(
    snapshot_id: UUID,
    record_id: UUID,
    payload: CourseRecordUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    snap = await _get_snapshot_or_404(db, current_user.id, snapshot_id)
    res = await db.execute(
        select(CourseRecord).where(
            CourseRecord.id == record_id,
            CourseRecord.snapshot_id == snap.id,
            CourseRecord.user_id == current_user.id,
        )
    )
    rec = res.scalar_one_or_none()
    if rec is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course record not found")

    data = payload.model_dump(exclude_unset=True)
    for k, v in data.items():
        setattr(rec, k, v)
    if rec.credit_hours is not None and rec.grade_point is not None:
        rec.gp_x_ch = (Decimal(str(rec.credit_hours)) * Decimal(str(rec.grade_point))).quantize(Decimal("0.01"))
    if rec.is_duplicate_suppressed:
        rec.is_included_in_cgpa = False

    # Recompute snapshot CGPA live
    all_res = await db.execute(
        select(CourseRecord).where(CourseRecord.user_id == current_user.id, CourseRecord.snapshot_id == snap.id)
    )
    all_recs = all_res.scalars().all()
    snap.computed_cgpa, snap.computed_credits = compute_cgpa(all_recs, current_user.grading_policy_json)

    await db.commit()
    await db.refresh(rec)
    return CourseRecordResponse.model_validate(rec)


@router.post("/snapshots/{snapshot_id}/commit", response_model=TranscriptSnapshotResponse)
async def commit_snapshot(
    snapshot_id: UUID,
    payload: CommitSnapshotRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Commit reviewed snapshot. Preserves manual row & CGPA overrides unless explicitly overwritten."""
    snap = await _get_snapshot_or_404(db, current_user.id, snapshot_id)
    prev_snap = await _get_active_snapshot(db, current_user.id)

    new_res = await db.execute(
        select(CourseRecord).where(CourseRecord.user_id == current_user.id, CourseRecord.snapshot_id == snap.id)
    )
    new_records = new_res.scalars().all()

    if prev_snap and prev_snap.id != snap.id:
        if not payload.overwrite_manual_overrides:
            # Preserve row-level manual overrides
            p_res = await db.execute(
                select(CourseRecord).where(
                    CourseRecord.user_id == current_user.id,
                    CourseRecord.snapshot_id == prev_snap.id,
                    CourseRecord.is_manual_override.is_(True),
                )
            )
            prev_overrides = {r.logical_course_key: r for r in p_res.scalars().all()}
            for rec in new_records:
                ov = prev_overrides.get(rec.logical_course_key)
                if ov and not rec.is_manual_override:
                    rec.credit_hours = ov.credit_hours
                    rec.letter_grade = ov.letter_grade
                    rec.grade_point = ov.grade_point
                    rec.gp_x_ch = ov.gp_x_ch
                    rec.attempt_tag = ov.attempt_tag
                    rec.is_manual_override = True
                    rec.manual_override_reason = ov.manual_override_reason
                    rec.override_source_id = ov.id

            # Preserve CGPA-level manual override
            if prev_snap.is_manual_override:
                snap.is_manual_override = True
                snap.manual_cgpa = prev_snap.manual_cgpa
                snap.manual_credits = prev_snap.manual_credits
                snap.manual_override_reason = prev_snap.manual_override_reason
                snap.manual_override_at = prev_snap.manual_override_at

        prev_snap.is_active = False
        prev_snap.status = SnapshotStatus.superseded

    snap.computed_cgpa, snap.computed_credits = compute_cgpa(new_records, current_user.grading_policy_json)
    snap.status = SnapshotStatus.committed
    snap.is_active = True
    snap.committed_at = utc_now()

    await db.commit()
    await db.refresh(snap)
    resp = TranscriptSnapshotResponse.model_validate(snap)
    resp.records = [CourseRecordResponse.model_validate(r) for r in new_records]
    return resp


@router.get("/cgpa/summary")
async def get_cgpa_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    snap = await _get_active_snapshot(db, current_user.id)
    if snap is None:
        return {
            "has_snapshot": False,
            "effective_cgpa": None,
            "effective_credits": None,
            "computed_cgpa": None,
            "computed_credits": None,
            "is_manual_override": False,
            "manual_cgpa": None,
            "manual_credits": None,
            "manual_override_reason": None,
            "is_draft": False,
            "retake_rule": (current_user.grading_policy_json or {}).get("retake_rule", "best_grade"),
        }

    effective_cgpa = snap.manual_cgpa if snap.is_manual_override and snap.manual_cgpa is not None else snap.computed_cgpa
    effective_credits = (
        snap.manual_credits if snap.is_manual_override and snap.manual_credits is not None else snap.computed_credits
    )
    return {
        "has_snapshot": True,
        "snapshot_id": str(snap.id),
        "effective_cgpa": float(effective_cgpa) if effective_cgpa is not None else None,
        "effective_credits": float(effective_credits) if effective_credits is not None else None,
        "computed_cgpa": float(snap.computed_cgpa) if snap.computed_cgpa is not None else None,
        "computed_credits": float(snap.computed_credits) if snap.computed_credits is not None else None,
        "is_manual_override": snap.is_manual_override,
        "manual_cgpa": float(snap.manual_cgpa) if snap.manual_cgpa is not None else None,
        "manual_credits": float(snap.manual_credits) if snap.manual_credits is not None else None,
        "manual_override_reason": snap.manual_override_reason,
        "is_draft": snap.is_draft,
        "retake_rule": (current_user.grading_policy_json or {}).get("retake_rule", "best_grade"),
    }


@router.put("/cgpa/override")
async def set_manual_cgpa_override(
    payload: ManualCgpaOverrideRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    snap = await _get_active_snapshot(db, current_user.id)
    if snap is None:
        # Create a manual_entry snapshot so users can set CGPA before uploading any PDF
        snap = TranscriptSnapshot(
            user_id=current_user.id,
            source_type=TranscriptSourceType.manual_entry,
            status=SnapshotStatus.committed,
            is_active=True,
            committed_at=utc_now(),
        )
        db.add(snap)
        await db.flush()

    snap.is_manual_override = True
    snap.manual_cgpa = payload.manual_cgpa
    if payload.manual_credits is not None:
        snap.manual_credits = payload.manual_credits
    snap.manual_override_reason = payload.reason.strip()
    snap.manual_override_at = utc_now()
    await db.commit()
    return await get_cgpa_summary(current_user=current_user, db=db)


@router.delete("/cgpa/override")
async def reset_manual_cgpa_override(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Reset to PDF Calculation."""
    snap = await _get_active_snapshot(db, current_user.id)
    if snap is not None:
        snap.is_manual_override = False
        snap.manual_cgpa = None
        snap.manual_credits = None
        snap.manual_override_reason = None
        snap.manual_override_at = None
        await db.commit()
    return await get_cgpa_summary(current_user=current_user, db=db)
