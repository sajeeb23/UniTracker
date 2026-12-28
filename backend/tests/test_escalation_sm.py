from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace

from app.models.enums import NotificationState
from app.services.notifications.state_machine import apply_snooze_transition


def test_snooze_cap_enforced_at_two():
    now = datetime(2026, 12, 29, 12, 0, tzinfo=timezone.utc)
    log = SimpleNamespace(
        snooze_count=0,
        max_snoozes=2,
        state=NotificationState.delivered,
        scheduled_for=now,
    )

    assert apply_snooze_transition(log, snooze_minutes=5, now=now) is True
    assert log.snooze_count == 1
    assert log.state == NotificationState.snoozed

    assert apply_snooze_transition(log, snooze_minutes=5, now=now) is True
    assert log.snooze_count == 2

    # 3rd snooze must be blocked
    assert apply_snooze_transition(log, snooze_minutes=5, now=now) is False
    assert log.snooze_count == 2
