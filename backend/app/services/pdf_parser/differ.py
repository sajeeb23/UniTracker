from __future__ import annotations

from decimal import Decimal
from typing import Any, Dict, List, Optional, Sequence

from app.models.enums import AttemptTag


def compute_snapshot_diff(
    new_records: Sequence[Any],
    prev_records: Sequence[Any],
    new_cgpa: Optional[Decimal],
    prev_cgpa: Optional[Decimal],
) -> Dict[str, Any]:
    """Compare a newly parsed snapshot against the currently active committed snapshot."""
    prev_by_key: Dict[str, Any] = {}
    for r in prev_records:
        if getattr(r, "is_duplicate_suppressed", False):
            continue
        prev_by_key[r.logical_course_key] = r

    new_courses: List[Dict[str, Any]] = []
    changed_grades: List[Dict[str, Any]] = []
    cleared_supples: List[Dict[str, Any]] = []
    preserved_overrides: List[Dict[str, Any]] = []

    for r in new_records:
        if getattr(r, "is_duplicate_suppressed", False):
            continue
        prev = prev_by_key.get(r.logical_course_key)
        if prev is None:
            new_courses.append(
                {
                    "course_code": r.course_code,
                    "course_title": r.course_title,
                    "semester_label": r.semester_label,
                    "letter_grade": r.letter_grade,
                    "attempt_tag": r.attempt_tag.value if hasattr(r.attempt_tag, "value") else str(r.attempt_tag),
                }
            )
            continue

        if getattr(prev, "is_manual_override", False):
            preserved_overrides.append(
                {
                    "course_code": prev.course_code,
                    "semester_label": prev.semester_label,
                    "manual_grade": prev.letter_grade,
                    "pdf_grade": r.letter_grade,
                    "reason": prev.manual_override_reason,
                }
            )

        if prev.letter_grade != r.letter_grade:
            changed_grades.append(
                {
                    "course_code": r.course_code,
                    "semester_label": r.semester_label,
                    "from_grade": prev.letter_grade,
                    "to_grade": r.letter_grade,
                }
            )

        prev_tag = prev.attempt_tag.value if hasattr(prev.attempt_tag, "value") else str(prev.attempt_tag)
        new_tag = r.attempt_tag.value if hasattr(r.attempt_tag, "value") else str(r.attempt_tag)
        if prev_tag in (AttemptTag.supple.value, AttemptTag.retake.value) and (
            new_tag == AttemptTag.clear_supple.value or (r.letter_grade and r.letter_grade != "F")
        ):
            cleared_supples.append(
                {
                    "course_code": r.course_code,
                    "semester_label": r.semester_label,
                    "from_marker": prev.raw_status_marker or prev_tag,
                    "to_grade": r.letter_grade,
                }
            )

    cgpa_delta = None
    if new_cgpa is not None and prev_cgpa is not None:
        cgpa_delta = float((new_cgpa - prev_cgpa).quantize(Decimal("0.01")))

    return {
        "new_courses_count": len(new_courses),
        "changed_grades_count": len(changed_grades),
        "cleared_supples_count": len(cleared_supples),
        "preserved_manual_overrides_count": len(preserved_overrides),
        "cgpa_delta": cgpa_delta,
        "new_courses": new_courses,
        "changed_grades": changed_grades,
        "cleared_supples": cleared_supples,
        "preserved_manual_overrides": preserved_overrides,
    }
