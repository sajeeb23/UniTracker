from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from app.models.enums import AttemptTag
from app.services.cgpa_engine import compute_cgpa
from app.services.pdf_parser.differ import compute_snapshot_diff


def _rec(**kw):
    defaults = {
        "logical_course_key": "CSE-3101::3.1",
        "semester_label": "3.1",
        "course_code": "CSE-3101",
        "course_title": "Algorithms",
        "credit_hours": Decimal("3.0"),
        "raw_status_marker": None,
        "attempt_tag": AttemptTag.regular,
        "letter_grade": "A",
        "grade_point": Decimal("3.75"),
        "is_manual_override": False,
        "manual_override_reason": None,
        "is_duplicate_suppressed": False,
        "is_included_in_cgpa": True,
    }
    defaults.update(kw)
    return SimpleNamespace(**defaults)


def test_cgpa_retake_best_grade_and_supple_cap():
    records = [
        _rec(course_code="CSE-2101", letter_grade="F", grade_point=Decimal("0.00"), attempt_tag=AttemptTag.supple),
        _rec(
            course_code="CSE-2101",
            logical_course_key="CSE-2101::3.1",
            letter_grade="A",
            grade_point=Decimal("3.75"),
            attempt_tag=AttemptTag.clear_supple,
        ),
        _rec(course_code="CSE-3101", letter_grade="A+", grade_point=Decimal("4.00")),
    ]
    cgpa, credits = compute_cgpa(records, {"retake_rule": "best_grade", "supple_grade_cap": None})
    assert credits == Decimal("6.00")
    assert cgpa == Decimal("3.87")  # 3.875 is cut, not rounded

    # With supple cap at 3.25
    cgpa_capped, _ = compute_cgpa(records, {"retake_rule": "best_grade", "supple_grade_cap": 3.25})
    assert cgpa_capped == Decimal("3.62")


def test_snapshot_diff_detects_cleared_supple_and_preserves_override():
    prev = [
        _rec(
            logical_course_key="CSE-2101::2.1",
            course_code="CSE-2101",
            raw_status_marker="F*(S)",
            attempt_tag=AttemptTag.supple,
            letter_grade="F",
            grade_point=Decimal("0.00"),
        ),
        _rec(
            logical_course_key="CSE-2201::2.2",
            course_code="CSE-2201",
            letter_grade="A-",
            grade_point=Decimal("3.50"),
            is_manual_override=True,
            manual_override_reason="Verified with dept",
        ),
    ]
    new = [
        _rec(
            logical_course_key="CSE-2101::2.1",
            course_code="CSE-2101",
            raw_status_marker="clear(S)",
            attempt_tag=AttemptTag.clear_supple,
            letter_grade="B+",
            grade_point=Decimal("3.25"),
        ),
        _rec(
            logical_course_key="CSE-2201::2.2",
            course_code="CSE-2201",
            letter_grade="B",
            grade_point=Decimal("3.00"),
        ),
        _rec(
            logical_course_key="CSE-3101::3.1",
            course_code="CSE-3101",
            letter_grade="A+",
            grade_point=Decimal("4.00"),
        ),
    ]
    diff = compute_snapshot_diff(new, prev, Decimal("3.60"), Decimal("1.75"))
    assert diff["new_courses_count"] == 1
    assert diff["cleared_supples_count"] == 1
    assert diff["preserved_manual_overrides_count"] == 1
    assert diff["cgpa_delta"] == 1.85
