from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.models.enums import AttemptTag
from app.services.cgpa_engine import compute_cgpa
from app.services.pdf_parser.columns import repair_shifted_row
from app.services.pdf_parser.extractor import extract_transcript_pdf, parse_text_fallback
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


def test_university_layout_with_offset_cells_and_supple_pass():
    """Made-up record in the university's layout: offset cells, long titles, a supple pass."""
    fitz = pytest.importorskip("fitz")
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)

    def put(x, y, text):
        page.insert_text((x, y), text, fontsize=9)

    for x, label in [(43, "Code"), (103, "Title"), (303, "Status"), (343, "CH"), (383, "With"), (423, "LG"), (463, "GP/CH")]:
        put(x, 100, label)
    put(43, 115, "1:1 Spring 2025")
    rows = [
        ("CSE-101", "Programming", "3", "B", "3.00"),
        ("MAT-135", "Matrices and Fourier Analysis", "3", "C+", "2.50"),
        ("MAT-135", "Matrices and Fourier Analysis", "", "clear(S)", "0.00"),
        ("PHY-101", "Physics", "", "F*(S)", "0.00"),
    ]
    for i, (code, title, ch, lg, gp) in enumerate(rows):
        y = 130 + i * 13
        put(43, y, code)
        put(103, y, title)
        put(303, y, "Regular")
        put(348, y, ch)
        put(373, y + 1, "36th[A]")  # sits slightly lower, as in the real file
        put(428, y + 1, lg)
        put(478, y, gp)
    put(43, 115 + 13 * 6, "1:2 Autumn 2025")
    put(43, 115 + 13 * 7, "CSE-201")
    put(103, 115 + 13 * 7, "Data Structure")
    put(303, 115 + 13 * 7, "Regular")
    put(348, 115 + 13 * 7, "3")
    put(428, 115 + 13 * 7, "A")
    put(478, 115 + 13 * 7, "3.75")
    put(43, 240, "Credit completed:9")
    put(43, 253, "CGPA:3.08")

    parsed = extract_transcript_pdf(doc.tobytes())
    counted = {r["course_code"]: r for r in parsed["records"] if r["is_included_in_cgpa"]}
    assert set(counted) == {"CSE-101", "MAT-135", "CSE-201"}
    assert counted["MAT-135"]["letter_grade"] == "C+"
    assert counted["CSE-201"]["semester_label"] == "1:2 Autumn 2025"
    cgpa, credits = compute_cgpa([SimpleNamespace(**r) for r in parsed["records"]])
    assert credits == parsed["printed_totals"]["credits"]
    assert cgpa == parsed["printed_totals"]["cgpa"]
