from __future__ import annotations

import re
from typing import Dict, List, Optional, Tuple

# Canonical column order in Draft Academic Record PDFs
CANONICAL_COLUMNS = ["code", "title", "status", "ch", "with", "lg", "gp_ch"]

HEADER_SYNONYMS: Dict[str, List[str]] = {
    "code": ["code", "course code", "course no", "sub code"],
    "title": ["title", "course title", "course name", "subject"],
    "status": ["status", "remarks", "remark", "type"],
    "ch": ["ch", "cr", "credit", "credits", "cr.hr", "credit hours"],
    "with": ["with", "batch", "taken with"],
    "lg": ["lg", "grade", "letter grade", "l.g"],
    "gp_ch": ["gp/ch", "gp*ch", "gp", "gpxch", "points", "grade point"],
}


def detect_column_anchors(words: List[Dict]) -> Optional[Dict[str, Tuple[float, float]]]:
    """Find header row words and derive horizontal X-boundaries for each column."""
    # Group words by rounded Y coordinate (same visual row)
    by_y: Dict[int, List[Dict]] = {}
    for w in words:
        y_key = round(float(w.get("top", 0)) / 4) * 4
        by_y.setdefault(y_key, []).append(w)

    best_anchors: Dict[str, float] = {}
    for _y, row_words in sorted(by_y.items()):
        row_words_sorted = sorted(row_words, key=lambda x: x["x0"])
        found: Dict[str, float] = {}
        for w in row_words_sorted:
            txt = re.sub(r"[^a-z/*]", "", str(w.get("text", "")).lower())
            if not txt:
                continue
            for col_name, syns in HEADER_SYNONYMS.items():
                if col_name in found:
                    continue
                if txt in [s.replace(" ", "").replace(".", "") for s in syns]:
                    found[col_name] = float(w["x0"])
                    break
        if len(found) >= 4 and ("code" in found or "title" in found):
            best_anchors = found
            break

    if not best_anchors:
        return None

    ordered = sorted(best_anchors.items(), key=lambda kv: kv[1])
    bounds: Dict[str, Tuple[float, float]] = {}
    for i, (col_name, x_start) in enumerate(ordered):
        left = 0.0 if i == 0 else (ordered[i - 1][1] + x_start) / 2.0 - 4.0
        right = 9999.0 if i == len(ordered) - 1 else (x_start + ordered[i + 1][1]) / 2.0 - 4.0
        bounds[col_name] = (left, right)

    # "Status" is left-aligned after a long title column, so split at its own left edge
    # instead of halfway between the headings.
    names = [name for name, _ in ordered]
    if "status" in names:
        i = names.index("status")
        left = best_anchors["status"] - 4.0
        right = ordered[i + 1][1] - 4.0 if i + 1 < len(ordered) else 9999.0
        bounds["status"] = (left, right)
        if i > 0:
            bounds[names[i - 1]] = (bounds[names[i - 1]][0], left)
        if i + 1 < len(ordered):
            bounds[names[i + 1]] = (right, bounds[names[i + 1]][1])
    return bounds


def assign_row_to_columns(
    row_words: List[Dict], bounds: Dict[str, Tuple[float, float]]
) -> Dict[str, str]:
    buckets: Dict[str, List[str]] = {c: [] for c in CANONICAL_COLUMNS}
    for w in sorted(row_words, key=lambda x: x["x0"]):
        cx = (float(w["x0"]) + float(w["x1"])) / 2.0
        matched = None
        for col, (lo, hi) in bounds.items():
            if lo <= cx < hi:
                matched = col
                break
        if matched:
            buckets[matched].append(str(w["text"]).strip())
    return {k: " ".join(v).strip() for k, v in buckets.items()}


def repair_shifted_row(cols: Dict[str, str]) -> Tuple[Dict[str, str], bool]:
    """Heuristic repair for shifted/misaligned table columns."""
    from app.services.pdf_parser.markers import LETTER_GRADES, parse_decimal_safe

    shifted = False
    repaired = dict(cols)

    # Case 1: Letter grade spilled into `with` column (missing status/ch cell)
    with_val = (repaired.get("with") or "").strip().upper()
    lg_val = (repaired.get("lg") or "").strip().upper()
    if not lg_val and with_val in LETTER_GRADES:
        repaired["lg"] = with_val
        repaired["with"] = ""
        shifted = True

    # Case 2: Credit hours spilled into `status` column
    status_val = (repaired.get("status") or "").strip()
    ch_val = (repaired.get("ch") or "").strip()
    if not ch_val and status_val:
        d = parse_decimal_safe(status_val)
        if d is not None and d in (0, 0.75, 1, 1.5, 2, 3, 4, 6):
            repaired["ch"] = status_val
            repaired["status"] = ""
            shifted = True

    # Case 3: GP/CH value ended up in `lg` column
    if lg_val and lg_val not in LETTER_GRADES and parse_decimal_safe(lg_val) is not None and not repaired.get("gp_ch"):
        repaired["gp_ch"] = lg_val
        repaired["lg"] = ""
        shifted = True

    # Case 4: Special marker F*(S)/F*(R)/clear(S) spilled into `title` tail
    title_val = repaired.get("title") or ""
    if not repaired.get("status"):
        for marker in ("clear(S)", "F*(S)", "F*(R)", "F(S)", "F(R)"):
            if marker.lower() in title_val.lower():
                idx = title_val.lower().find(marker.lower())
                repaired["status"] = title_val[idx : idx + len(marker)]
                repaired["title"] = (title_val[:idx] + title_val[idx + len(marker) :]).strip()
                shifted = True
                break

    return repaired, shifted
