from __future__ import annotations

import json
from typing import Any, Dict

import httpx

from app.core.config import get_settings
from app.services.notice_parser.regex_parser import parse_notice_regex

SYSTEM_PROMPT = (
    "You extract academic notice details into strict JSON with keys: "
    "course (normalized code like CSE-3101 or null), "
    "type (one of: ct, quiz, assignment, lab_report, lab_performance, viva, midterm, final, other), "
    "title (short clear title), "
    "date (YYYY-MM-DD or null), "
    "time (HH:MM 24h or null), "
    "marks (number or null), "
    "link (URL or null), "
    "confidence (0.0 to 1.0). "
    "Respond ONLY with valid JSON, no markdown fences."
)


def _strip_json_fences(raw: str) -> str:
    txt = raw.strip()
    if txt.startswith("```"):
        txt = txt.split("\n", 1)[-1]
        if txt.endswith("```"):
            txt = txt[:-3]
    return txt.strip()


async def parse_notice_text(raw_text: str, tz_name: str = "Asia/Dhaka") -> Dict[str, Any]:
    """Use configured LLM provider with automatic fallback to deterministic regex parser."""
    settings = get_settings()
    provider = (settings.notice_parser_provider or "none").lower()

    if provider == "none":
        return parse_notice_regex(raw_text, tz_name=tz_name)

    try:
        content = ""
        if provider == "gemini" and settings.gemini_api_key:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{settings.gemini_model}:generateContent"
            )
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    params={"key": settings.gemini_api_key},
                    json={
                        "contents": [
                            {
                                "parts": [
                                    {
                                        "text": f"{SYSTEM_PROMPT}\nTimezone: {tz_name}\nNotice:\n{raw_text}"
                                    }
                                ]
                            }
                        ],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
                    },
                )
                resp.raise_for_status()
                content = resp.json()["candidates"][0]["content"]["parts"][0]["text"]

        elif provider == "openai_compatible" and settings.openai_api_key:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{settings.openai_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json={
                        "model": settings.openai_model,
                        "temperature": 0.1,
                        "messages": [
                            {"role": "system", "content": SYSTEM_PROMPT},
                            {"role": "user", "content": f"Timezone: {tz_name}\nNotice:\n{raw_text}"},
                        ],
                    },
                )
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]

        elif provider == "ollama":
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"{settings.ollama_base_url.rstrip('/')}/api/generate",
                    json={
                        "model": settings.ollama_model,
                        "prompt": f"{SYSTEM_PROMPT}\nTimezone: {tz_name}\nNotice:\n{raw_text}",
                        "format": "json",
                        "stream": False,
                    },
                )
                resp.raise_for_status()
                content = resp.json().get("response", "")

        if content:
            parsed = json.loads(_strip_json_fences(content))
            conf = float(parsed.pop("confidence", 0.8))
            return {
                "parsed_json": parsed,
                "parser_engine": provider,
                "parser_confidence": round(max(0.0, min(1.0, conf)), 2),
            }
    except Exception:
        # Always degrade gracefully to deterministic fallback
        pass

    return parse_notice_regex(raw_text, tz_name=tz_name)
