from __future__ import annotations

from decimal import Decimal, ROUND_DOWN, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Sequence, Tuple

from app.models.enums import AttemptTag


def build_gp_map_from_policy(grading_policy: Dict[str, Any] | None) -> Dict[str, Decimal]:
    scale = (grading_policy or {}).get("scale") or []
    result: Dict[str, Decimal] = {}
    for entry in scale:
        letter = str(entry.get("letter", "")).upper()
        if letter:
            result[letter] = Decimal(str(entry.get("gp", 0)))
    return result


def compute_cgpa(
    records: Sequence[Any],
    grading_policy: Dict[str, Any] | None = None,
) -> Tuple[Optional[Decimal], Decimal]:
    """Calculate CGPA & earned credits respecting retake_rule and supple_grade_cap."""
    policy = grading_policy or {}
    retake_rule = policy.get("retake_rule", "best_grade")  # best_grade | latest_attempt
    supple_cap_raw = policy.get("supple_grade_cap")
    supple_cap = Decimal(str(supple_cap_raw)) if supple_cap_raw is not None else None

    # Group attempts by normalized course_code across semesters so retakes replace earlier attempts
    by_code: Dict[str, List[Any]] = {}
    for r in records:
        if getattr(r, "is_duplicate_suppressed", False):
            continue
        if not getattr(r, "is_included_in_cgpa", True):
            continue
        if r.credit_hours is None or r.grade_point is None:
            continue
        if r.attempt_tag in (AttemptTag.exempt, AttemptTag.incomplete):
            continue
        by_code.setdefault(r.course_code.upper(), []).append(r)

    total_gp_x_ch = Decimal("0")
    total_ch = Decimal("0")

    for _code, attempts in by_code.items():
        if retake_rule == "latest_attempt":
            chosen = attempts[-1]
        else:
            chosen = max(attempts, key=lambda a: Decimal(str(a.grade_point)))

        ch = Decimal(str(chosen.credit_hours))
        gp = Decimal(str(chosen.grade_point))
        if supple_cap is not None and chosen.attempt_tag == AttemptTag.clear_supple:
            gp = min(gp, supple_cap)

        total_ch += ch
        total_gp_x_ch += ch * gp

    if total_ch <= 0:
        return None, Decimal("0.00")

    # The university cuts CGPA to two decimals (2.945 is printed as 2.94)
    cgpa = (total_gp_x_ch / total_ch).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
    return cgpa, total_ch.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
