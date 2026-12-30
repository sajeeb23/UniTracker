from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, List, Optional, Tuple

from app.models.enums import AttemptTag

DRAFT_PATTERNS = [
    re.compile(r"\bdraft\s+(academic\s+)?(record|transcript|result|copy)\b", re.I),
    re.compile(r"\bunverified\b", re.I),
    re.compile(r"\bnot\s+for\s+official\s+use\b", re.I),
    re.compile(r"\bprovisional\s+(result|record|transcript)\b", re.I),
    re.compile(r"\bsubject\s+to\s+verification\b", re.I),
]

SEMESTER_HEADER_RE = re.compile(
    r"((?:Year|Level)\s*\d\s*(?:Semester|Term)\s*\d|\b\d\.\d\b|\b(?:Spring|Summer|Fall|Autumn)\s*[-/]?\s*20\d{2}\b|\bSemester\s*[:\-]?\s*[A-Za-z0-9\.\-\s]{2,20})",
    re.I,
)

# A whole line that is only a semester heading, e.g. "1:3 Autumn 2025"
SEMESTER_LINE_RE = re.compile(
    r"^(?:\d\s*[:.]\s*\d\s*)?(?:(?:Spring|Summer|Fall|Autumn)\s*[-/]?\s*20\d{2}|(?:Year|Level)\s*\d\s*(?:Semester|Term)\s*\d|Semester\s*[:\-]?\s*[\d.:]+)\s*$",
    re.I,
)

COURSE_CODE_RE = re.compile(r"^([A-Z]{2,5})\s*[-–]?\s*(\d{3,4}[A-Z]?)$", re.I)

LETTER_GRADES = {"A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D+", "D", "F", "I", "W", "S", "P", "AB", "EX"}

DEFAULT_GP_MAP: Dict[str, Decimal] = {
    "A+": Decimal("4.00"),
    "A": Decimal("3.75"),
    "A-": Decimal("3.50"),
    "B+": Decimal("3.25"),
    "B": Decimal("3.00"),
    "B-": Decimal("2.75"),
    "C+": Decimal("2.50"),
    "C": Decimal("2.25"),
    "D": Decimal("2.00"),
    "F": Decimal("0.00"),
}


def detect_draft_disclaimer(full_text: str) -> Tuple[bool, Optional[str]]:
    for line in full_text.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        for pat in DRAFT_PATTERNS:
            if pat.search(stripped):
                return True, stripped[:240]
    return False, None


def normalize_course_code(raw: str) -> str:
    cleaned = re.sub(r"\s+", "", raw.strip().upper()).replace("–", "-")
    m = COURSE_CODE_RE.match(cleaned)
    if m:
        return f"{m.group(1)}-{m.group(2)}"
    return cleaned


def parse_attempt_marker(raw_marker: Optional[str], raw_grade: Optional[str] = None) -> Tuple[AttemptTag, List[str]]:
    """Classify special university markers: F*(S), F*(R), clear(S), etc."""
    combined = f"{raw_marker or ''} {raw_grade or ''}".strip()
    compact = re.sub(r"\s+", "", combined).lower()
    flags: List[str] = []

    if "clear(s)" in compact or "clearsupple" in compact:
        flags.append("marker_clear_supple")
        return AttemptTag.clear_supple, flags
    if "f*(s)" in compact or "f(s)" in compact or "supple" in compact:
        flags.append("marker_supple")
        return AttemptTag.supple, flags
    if "f*(r)" in compact or "f(r)" in compact or "retake" in compact:
        flags.append("marker_retake")
        return AttemptTag.retake, flags
    if "imp" in compact:
        flags.append("marker_improvement")
        return AttemptTag.improvement, flags
    if compact in ("i", "inc", "incomplete"):
        flags.append("marker_incomplete")
        return AttemptTag.incomplete, flags
    if "exempt" in compact or compact == "ex":
        return AttemptTag.exempt, flags
    return AttemptTag.regular, flags


def parse_decimal_safe(value: Any) -> Optional[Decimal]:
    if value is None:
        return None
    s = str(value).strip().replace(",", "")
    if not s or s in ("-", "--", "N/A", "n/a"):
        return None
    try:
        return Decimal(s)
    except InvalidOperation:
        return None


def flag_duplicate_rows(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Mark duplicate course rows printed more than once in the same semester."""
    seen: Dict[Tuple[str, str], List[int]] = {}
    for idx, row in enumerate(rows):
        key = (
            (row.get("semester_label") or "").strip().lower(),
            normalize_course_code(row.get("course_code") or ""),
        )
        if not key[1]:
            continue
        seen.setdefault(key, []).append(idx)

    for indices in seen.values():
        if len(indices) < 2:
            continue
        # Keep the row that carries credits and a grade, latest first. A "clear(S)" line has
        # neither, so it must not replace the graded row.
        keep = max(
            indices,
            key=lambda i: (
                rows[i].get("credit_hours") is not None,
                rows[i].get("letter_grade") is not None,
                i,
            ),
        )
        for row_idx in indices:
            flags = rows[row_idx].setdefault("flags_json", [])
            if "duplicate_row" not in flags:
                flags.append("duplicate_row")
            if row_idx != keep:
                rows[row_idx]["is_duplicate_suppressed"] = True
                rows[row_idx]["is_included_in_cgpa"] = False
                if rows[row_idx].get("attempt_tag") == AttemptTag.clear_supple:
                    rows[keep]["attempt_tag"] = AttemptTag.clear_supple
                    rows[keep]["raw_status_marker"] = rows[row_idx].get("raw_status_marker")
    return rows
