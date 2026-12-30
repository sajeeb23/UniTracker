from __future__ import annotations

import json
from typing import Any, Dict

from app.core.config import get_settings


def send_web_push(
    subscription_info: Dict[str, Any],
    payload: Dict[str, Any],
) -> tuple[bool, str | None]:
    """Send actionable Web Push notification via VAPID."""
    settings = get_settings()
    if not settings.vapid_private_key or not settings.vapid_public_key:
        return False, "VAPID keys not configured"

    try:
        from pywebpush import WebPushException, webpush

        webpush(
            subscription_info=subscription_info,
            data=json.dumps(payload),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims={"sub": settings.vapid_subject},
            ttl=1800,
        )
        return True, None
    except WebPushException as exc:
        return False, f"WebPush error: {exc}"
    except Exception as exc:
        return False, str(exc)
