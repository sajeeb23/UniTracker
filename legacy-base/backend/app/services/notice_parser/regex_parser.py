from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from dateutil import parser as dateutil_parser

from app.core.timezone import get_user_tz, utc_now

COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,5})\s*[-–]?\s*(\d{3,4}[A-Z]?)\b", re.I)
URL_RE = re.compile(r"(https?://[^\s<>\"']+)", re.I)
MARKS_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:marks?|pts?|points?|weight)\b", re.I)
TIME_RE = re.compile(r"\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b", re.I)

TYPE_KEYWORDS = {
    "ct": ["class test", "ct-", "ct ", "ct1", "ct2", "ct3", "ct4"],
    "quiz": ["quiz", "mcq"],
    "assignment": ["assignment", "homework", "hw", "submit", "submission", "report"],
    "lab_report": ["lab report", "lab sheet", "lab task"],
    "lab_performance": ["lab test", "lab exam", "lab evaluation"],
    "viva": ["viva", "presentation", "defense"],
    "midterm": ["midterm", "mid exam", "mid-term"],
    "final": ["final exam", "final test"],
}


def parse_notice_regex(raw_text: str, tz_name: str = "Asia/Dhaka") -> Dict[str, Any]:
    """Zero-dependency heuristic parser for messy WhatsApp/Messenger/verbal faculty notices."""
    text = raw_text.strip()
    lower = text.lower()
    tz = get_user_tz(tz_name)
    now_local = utc_now().astimezone(tz)

    # Course code
    course_code: Optional[str] = None
    m_code = COURSE_CODE_RE.search(text)
    if m_code:
        course_code = f"{m_code.group(1).upper()}-{m_code.group(2).upper()}"

    # Assessment type
    detected_type = "assignment"
    for cat, kws in TYPE_KEYWORDS.items():
        if any(kw in lower for kw in kws):
            detected_type = cat
            break

    # Link (Meet / Classroom / Drive)
    link_m = URL_RE.search(text)
    link = link_m.group(1).rstrip(").,;") if link_m else None

    # Marks
    marks_m = MARKS_RE.search(text)
    marks = float(marks_m.group(1)) if marks_m else None

    # Time extraction
    parsed_time: Optional[str] = None
    hour_val, min_val = 23, 59
    t_m = TIME_RE.search(text)
    if t_m:
        hr = int(t_m.group(1))
        mn = int(t_m.group(2) or 0)
        mer = t_m.group(3).lower()
        if mer == "pm" and hr < 12:
            hr += 12
        elif mer == "am" and hr == 12:
            hr = 0
        hour_val, min_val = hr, mn
        parsed_time = f"{hr:02d}:{mn:02d}"

    # Date extraction
    parsed_date: Optional[str] = None
    if "day after tomorrow" in lower:
        parsed_date = (now_local + timedelta(days=2)).date().isoformat()
    elif "tomorrow" in lower or "tmrw" in lower:
        parsed_date = (now_local + timedelta(days=1)).date().isoformat()
    elif "today" in lower or "tonight" in lower:
        parsed_date = now_local.date().isoformat()
    else:
        weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
        for idx, wd in enumerate(weekdays):
            if wd in lower:
                delta = (idx - now_local.weekday()) % 7
                if delta == 0:
                    delta = 7
                parsed_date = (now_local + timedelta(days=delta)).date().isoformat()
                break

    if parsed_date is None:
        try:
            dt = dateutil_parser.parse(text, fuzzy=True, default=now_local)
            if dt.date() >= now_local.date() - timedelta(days=7):
                parsed_date = dt.date().isoformat()
        except Exception:
            parsed_date = None

    due_at_iso: Optional[str] = None
    if parsed_date:
        y, mo, d = map(int, parsed_date.split("-"))
        due_dt = datetime(y, mo, d, hour_val, min_val, tzinfo=tz)
        due_at_iso = due_dt.isoformat()

    # Title summary (first meaningful line up to 120 chars)
    first_line = next((ln.strip() for ln in text.splitlines() if ln.strip()), text)
    title = first_line[:120]

    # Confidence heuristic
    score = 0.25
    if course_code:
        score += 0.25
    if parsed_date:
        score += 0.25
    if parsed_time:
        score += 0.10
    if marks is not None:
        score += 0.05
    if link:
        score += 0.10

    return {
        "parsed_json": {
            "course": course_code,
            "type": detected_type,
            "title": title,
            "date": parsed_date,
            "time": parsed_time,
            "due_at": due_at_iso,
            "marks": marks,
            "link": link,
        },
        "parser_engine": "regex_fallback",
        "parser_confidence": round(min(score, 0.95), 2),
    }
