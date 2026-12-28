from __future__ import annotations

from typing import Any, Dict, List

import httpx

from app.core.config import get_settings


async def send_fcm_notification(
    fcm_token: str,
    title: str,
    body: str,
    data: Dict[str, Any],
    channel_id: str = "CRITICAL_CLASS_ALERT",
    priority: str = "HIGH",
) -> tuple[bool, str | None]:
    """Send actionable high-priority push via Firebase Cloud Messaging HTTP v1."""
    settings = get_settings()
    if not settings.fcm_project_id or not settings.fcm_service_account_json_path:
        return False, "FCM not configured"

    try:
        from google.auth.transport.requests import Request
        from google.oauth2 import service_account

        creds = service_account.Credentials.from_service_account_file(
            settings.fcm_service_account_json_path,
            scopes=["https://www.googleapis.com/auth/firebase.messaging"],
        )
        creds.refresh(Request())
        url = f"https://fcm.googleapis.com/v1/projects/{settings.fcm_project_id}/messages:send"
        str_data = {k: str(v) for k, v in data.items() if v is not None}
        payload = {
            "message": {
                "token": fcm_token,
                "notification": {"title": title, "body": body},
                "data": str_data,
                "android": {
                    "priority": priority,
                    "ttl": "1800s",
                    "notification": {
                        "channel_id": channel_id,
                        "default_sound": True,
                        "default_vibrate_timings": True,
                    },
                },
            }
        }
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                url,
                headers={"Authorization": f"Bearer {creds.token}"},
                json=payload,
            )
        if resp.status_code == 200:
            return True, None
        return False, f"FCM HTTP {resp.status_code}: {resp.text[:200]}"
    except Exception as exc:
        return False, str(exc)


def format_fcm_actions(entity_type: str, snooze_count: int, max_snoozes: int) -> List[Dict[str, str]]:
    if entity_type == "routine_slot":
        actions = [{"id": "join_class", "title": "Join Class"}]
        if snooze_count < max_snoozes:
            remaining = max_snoozes - snooze_count
            actions.append({"id": "snooze_5m", "title": f"Snooze 5m ({remaining} left)"})
        return actions
    if entity_type == "attendance_gate":
        return [
            {"id": "attended", "title": "Attended"},
            {"id": "missed", "title": "Missed (Reason)"},
        ]
    return [
        {"id": "open_task", "title": "Open Task"},
        {"id": "acknowledge", "title": "Acknowledge"},
    ]
