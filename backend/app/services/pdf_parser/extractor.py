from __future__ import annotations

import io
import re
from decimal import Decimal
from typing import Any, Dict, List, Optional

from app.services.pdf_parser.columns import (
    assign_row_to_columns,
    detect_column_anchors,
    repair_shifted_row,
)
from app.services.pdf_parser.markers import (
    COURSE_CODE_RE,
    DEFAULT_GP_MAP,
    LETTER_GRADES,
    SEMESTER_HEADER_RE,
    SEMESTER_LINE_RE,
    detect_draft_disclaimer,
    flag_duplicate_rows,
    normalize_course_code,
    parse_attempt_marker,
    parse_decimal_safe,
)


def _build_record(
    cols: Dict[str, str],
    semester_label: str,
    page_num: int,
    row_index: int,
    shifted: bool,
    gp_map: Dict[str, Decimal] | None = None,
) -> Optional[Dict[str, Any]]:
    raw_code = (cols.get("code") or "").strip()
    if not raw_code:
        return None
    norm_code = normalize_course_code(raw_code)
    if not COURSE_CODE_RE.match(norm_code):
        return None

    title = re.sub(r"\s+", " ", (cols.get("title") or "").strip())
    raw_marker = (cols.get("status") or "").strip() or None
    ch = parse_decimal_safe(cols.get("ch"))
    taken_with = (cols.get("with") or "").strip() or None
    raw_lg = (cols.get("lg") or "").strip().upper() or None
    gp_x_ch = parse_decimal_safe(cols.get("gp_ch"))

    # Strip marker annotations embedded inside letter grade (e.g., "F*(S)")
    clean_lg = raw_lg
    if raw_lg and raw_lg not in LETTER_GRADES:
        if raw_lg.startswith("F*"):
            raw_marker = raw_marker or raw_lg
            clean_lg = "F"
        elif raw_lg.startswith("F("):
            raw_marker = raw_marker or raw_lg
            clean_lg = "F"

    attempt_tag, flags = parse_attempt_marker(raw_marker, raw_lg)
    if shifted and "shifted_columns" not in flags:
        flags.append("shifted_columns")
    if ch is None:
        flags.append("missing_ch")
    if not title:
        flags.append("missing_title")
    if clean_lg is None:
        flags.append("missing_grade")

    lookup_map = gp_map or DEFAULT_GP_MAP
    gp = lookup_map.get(clean_lg) if clean_lg else None
    if gp is None and gp_x_ch is not None and ch is not None and ch > 0:
        gp = (gp_x_ch / ch).quantize(Decimal("0.01"))
    if gp_x_ch is None and gp is not None and ch is not None:
        gp_x_ch = (gp * ch).quantize(Decimal("0.01"))

    # Compute parse confidence penalty for flagged edge cases
    confidence = Decimal("0.98")
    if "shifted_columns" in flags:
        confidence -= Decimal("0.20")
    if "missing_ch" in flags:
        confidence -= Decimal("0.25")
    if "missing_grade" in flags:
        confidence -= Decimal("0.15")
    if "missing_title" in flags:
        confidence -= Decimal("0.10")
    confidence = max(Decimal("0.20"), confidence)

    sem_clean = semester_label.strip() or "Unspecified"
    logical_key = f"{norm_code}::{sem_clean.upper().replace(' ', '-')}"

    return {
        "logical_course_key": logical_key,
        "semester_label": sem_clean,
        "course_code": norm_code,
        "course_title": title or norm_code,
        "credit_hours": ch,
        "raw_status_marker": raw_marker,
        "attempt_tag": attempt_tag,
        "taken_with_batch": taken_with,
        "letter_grade": clean_lg,
        "grade_point": gp,
        "gp_x_ch": gp_x_ch,
        "flags_json": flags,
        "raw_row_json": dict(cols),
        "source_page": page_num,
        "source_row_index": row_index,
        "parse_confidence": confidence,
        "is_duplicate_suppressed": False,
        "is_included_in_cgpa": ch is not None,
    }


def parse_text_fallback(
    full_text: str, page_num: int = 1, gp_map: Dict[str, Decimal] | None = None
) -> List[Dict[str, Any]]:
    """Line-based regex fallback for irregular tables or OCR text."""
    records: List[Dict[str, Any]] = []
    current_sem = "Unspecified"
    line_idx = 0
    row_re = re.compile(
        r"^\s*([A-Z]{2,5}\s*[-–]?\s*\d{3,4}[A-Z]?)\s+(.+?)\s*$",
        re.I,
    )
    for raw_line in full_text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        sem_m = SEMESTER_HEADER_RE.search(line)
        if sem_m and not COURSE_CODE_RE.match(line.split()[0]):
            if any(k in line.lower() for k in ("semester", "year", "level", "spring", "summer", "fall", "autumn")):
                current_sem = sem_m.group(1).strip()
                continue

        m = row_re.match(line)
        if not m:
            continue
        code, rest = m.group(1), m.group(2)
        tokens = rest.split()

        cols: Dict[str, str] = {"code": code, "title": "", "status": "", "ch": "", "with": "", "lg": "", "gp_ch": ""}
        title_parts: List[str] = []
        shifted = False

        # Scan right-to-left for GP/CH, LG, With, CH, Status
        idx = len(tokens) - 1
        if idx >= 0 and parse_decimal_safe(tokens[idx]) is not None:
            val = parse_decimal_safe(tokens[idx])
            if val is not None and val > Decimal("4.00"):
                cols["gp_ch"] = tokens[idx]
                idx -= 1
            elif val is not None and not cols["ch"] and idx >= 1 and tokens[idx - 1].upper() in LETTER_GRADES:
                cols["gp_ch"] = tokens[idx]
                idx -= 1

        if idx >= 0 and (tokens[idx].upper() in LETTER_GRADES or tokens[idx].upper().startswith("F*")):
            cols["lg"] = tokens[idx]
            idx -= 1

        if idx >= 0 and re.match(r"^\d{1,3}(st|nd|rd|th)?$", tokens[idx], re.I) and parse_decimal_safe(tokens[idx]) is None:
            cols["with"] = tokens[idx]
            idx -= 1

        if idx >= 0 and parse_decimal_safe(tokens[idx]) is not None:
            cols["ch"] = tokens[idx]
            idx -= 1

        if idx >= 0 and any(k in tokens[idx].lower() for k in ("f*(", "clear(", "supple", "retake", "imp")):
            cols["status"] = tokens[idx]
            idx -= 1

        title_parts = tokens[: idx + 1]
        cols["title"] = " ".join(title_parts)

        cols, repaired_flag = repair_shifted_row(cols)
        shifted = shifted or repaired_flag
        rec = _build_record(cols, current_sem, page_num, line_idx, shifted, gp_map)
        if rec:
            records.append(rec)
            line_idx += 1

    return flag_duplicate_rows(records)


def _split_glued_status(words: List[Dict]) -> List[Dict]:
    """Long titles can touch the next column, e.g. "AnalysisRegular"."""
    result: List[Dict] = []
    for w in words:
        m = re.match(r"^(.+?[a-z])(Regular)$", str(w["text"]))
        if not m:
            result.append(w)
            continue
        cut = float(w["x1"]) - (float(w["x1"]) - float(w["x0"])) * len(m.group(2)) / len(w["text"])
        result.append({**w, "text": m.group(1), "x1": cut})
        result.append({**w, "text": m.group(2), "x0": cut})
    return result


def _group_course_rows(words: List[Dict]) -> List[Any]:
    """Return semester labels (str) and course rows (list of words) in page order.

    A course row starts at its course code and runs to the next one, so cells that sit a
    little higher or lower, and wrapped titles, stay in the same row.
    """
    lines: List[List[Dict]] = []
    for w in sorted(_split_glued_status(words), key=lambda x: (float(x["top"]), float(x["x0"]))):
        if lines and float(w["top"]) - float(lines[-1][0]["top"]) <= 2.5:
            lines[-1].append(w)
        else:
            lines.append([w])

    rows: List[Any] = []
    current: Optional[List[Dict]] = None
    for line in lines:
        line.sort(key=lambda x: float(x["x0"]))
        text = " ".join(str(w["text"]) for w in line)
        first = str(line[0]["text"])
        starts_course = bool(COURSE_CODE_RE.match(normalize_course_code(first)))
        sem = None if starts_course else SEMESTER_LINE_RE.match(text)
        if sem:
            rows.append(sem.group(0).strip())
            current = None
        elif starts_course:
            current = list(line)
            rows.append(current)
        elif text.lower().startswith(("credit completed", "cgpa", "note:")):
            current = None
        elif current is not None and float(line[0]["top"]) - float(current[0]["top"]) <= 30:
            current.extend(line)
    return rows


def read_printed_totals(full_text: str) -> Dict[str, Optional[Decimal]]:
    """The totals the university prints, used to check what we extracted."""
    credits = re.search(r"Credit\s+completed\s*:\s*([\d.]+)", full_text, re.I)
    cgpa = re.search(r"\bCGPA\s*:\s*([\d.]+)", full_text, re.I)
    return {
        "credits": parse_decimal_safe(credits.group(1)) if credits else None,
        "cgpa": parse_decimal_safe(cgpa.group(1)) if cgpa else None,
    }


def extract_transcript_pdf(
    pdf_bytes: bytes, gp_map: Dict[str, Decimal] | None = None
) -> Dict[str, Any]:
    """Extract multi-page university result PDF using pdfplumber + PyMuPDF + OCR fallback."""
    import pdfplumber

    warnings: List[Dict[str, Any]] = []
    all_records: List[Dict[str, Any]] = []
    full_text_parts: List[str] = []
    page_count = 0
    current_sem = "Unspecified"

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        page_count = len(pdf.pages)
        last_bounds = None

        for p_idx, page in enumerate(pdf.pages, start=1):
            page_text = page.extract_text() or ""

            # OCR fallback for scanned PDFs with negligible embedded text
            if len(page_text.strip()) < 40:
                try:
                    import fitz
                    import pytesseract
                    from PIL import Image

                    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
                    pix = doc[p_idx - 1].get_pixmap(dpi=220)
                    img = Image.open(io.BytesIO(pix.tobytes("png")))
                    page_text = pytesseract.image_to_string(img)
                    warnings.append({"page": p_idx, "code": "ocr_used", "message": "Page required OCR fallback"})
                    full_text_parts.append(page_text)
                    ocr_recs = parse_text_fallback(page_text, page_num=p_idx, gp_map=gp_map)
                    all_records.extend(ocr_recs)
                    continue
                except Exception as exc:
                    warnings.append({"page": p_idx, "code": "ocr_failed", "message": str(exc)})
                    continue

            full_text_parts.append(page_text)
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            bounds = detect_column_anchors(words) or last_bounds
            if bounds:
                last_bounds = bounds
                row_idx = 0
                for row_words in _group_course_rows(words):
                    if isinstance(row_words, str):
                        current_sem = row_words
                        continue
                    raw_cols = assign_row_to_columns(row_words, bounds)
                    repaired, shifted = repair_shifted_row(raw_cols)
                    rec = _build_record(repaired, current_sem, p_idx, row_idx, shifted, gp_map)
                    if rec:
                        all_records.append(rec)
                        row_idx += 1
            else:
                warnings.append({
                    "page": p_idx,
                    "code": "header_not_detected",
                    "message": "Using regex fallback parser — please review rows carefully.",
                })
                all_records.extend(parse_text_fallback(page_text, page_num=p_idx, gp_map=gp_map))

    full_text = "\n".join(full_text_parts)
    is_draft, disclaimer = detect_draft_disclaimer(full_text)
    all_records = flag_duplicate_rows(all_records)

    flagged_count = sum(1 for r in all_records if r.get("flags_json"))
    if flagged_count:
        warnings.append({
            "page": 0,
            "code": "edge_cases_flagged",
            "message": f"{flagged_count} row(s) flagged for review (markers, missing CH, duplicates, or shifted columns).",
        })

    return {
        "printed_totals": read_printed_totals(full_text),
        "page_count": page_count,
        "is_draft": is_draft,
        "draft_disclaimer_text": disclaimer,
        "records": all_records,
        "warnings": warnings,
    }
