from __future__ import annotations

from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

DEFAULT_TIMEZONE = "Asia/Dhaka"


def get_user_tz(tz_name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(tz_name or DEFAULT_TIMEZONE)
    except Exception:
        return ZoneInfo(DEFAULT_TIMEZONE)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def local_today(tz_name: str | None = None) -> date:
    return utc_now().astimezone(get_user_tz(tz_name)).date()


def combine_local_to_utc(d: date, t: time, tz_name: str | None = None) -> datetime:
    tz = get_user_tz(tz_name)
    local_dt = datetime.combine(d, t, tzinfo=tz)
    return local_dt.astimezone(timezone.utc)


def python_weekday_to_sun0(py_weekday: int) -> int:
    """Convert Python weekday (Mon=0..Sun=6) to DB convention (Sun=0..Sat=6)."""
    return (py_weekday + 1) % 7
