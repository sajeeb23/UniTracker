from __future__ import annotations

from decimal import Decimal

from app.models.enums import AttemptTag
from app.services.pdf_parser.columns import repair_shifted_row
from app.services.pdf_parser.extractor import parse_text_fallback
from app.services.pdf_parser.markers import (
    detect_draft_disclaimer,
    flag_duplicate_rows,
    parse_attempt_marker,
)


def test_draft_disclaimer_detection():
    is_draft, snippet = detect_draft_disclaimer(
        "UNIVERSITY OF XYZ\nDraft Academic Record - Unverified Copy\nCSE-3101 Algorithms"
    )
    assert is_draft is True
    assert snippet is not None and "Draft" in snippet

    is_draft_clean, _ = detect_draft_disclaimer("Official Sealed Transcript\nCSE-3101 Algorithms 3.0 A+")
    assert is_draft_clean is False


def test_special_academic_markers():
    tag, flags = parse_attempt_marker("F*(S)")
    assert tag == AttemptTag.supple
    assert "marker_supple" in flags

    tag_r, flags_r = parse_attempt_marker("F*(R)")
    assert tag_r == AttemptTag.retake
    assert "marker_retake" in flags_r

    tag_c, flags_c = parse_attempt_marker("clear(S)")
    assert tag_c == AttemptTag.clear_supple
    assert "marker_clear_supple" in flags_c


def test_shifted_column_repair():
    cols = {
        "code": "CSE-3102",
        "title": "Database Lab clear(S)",
        "status": "",
        "ch": "1.5",
        "with": "A",
        "lg": "",
        "gp_ch": "5.625",
    }
    repaired, shifted = repair_shifted_row(cols)
    assert shifted is True
    assert repaired["lg"] == "A"
    assert repaired["with"] == ""
    assert repaired["status"] == "clear(S)"
    assert repaired["title"] == "Database Lab"


def test_missing_ch_and_duplicate_row_flags():
    text = """
    Semester 3.1
    CSE-3101 Algorithms 3.0 A+ 12.00
    CSE-3101 Algorithms 3.0 A 11.25
    CSE-3103 Theory of Computation
    """
    rows = parse_text_fallback(text)
    assert len(rows) == 3

    dups = [r for r in rows if r["course_code"] == "CSE-3101"]
    assert len(dups) == 2
    assert "duplicate_row" in dups[0]["flags_json"]
    assert dups[0]["is_duplicate_suppressed"] is True
    assert dups[1]["is_duplicate_suppressed"] is False

    missing_ch = [r for r in rows if r["course_code"] == "CSE-3103"][0]
    assert "missing_ch" in missing_ch["flags_json"]
    assert missing_ch["credit_hours"] is None
    assert missing_ch["is_included_in_cgpa"] is False
