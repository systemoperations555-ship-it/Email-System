"""Slack: read channels and messages, and post a message once a person approves it.

Uses a Slack app's bot token (SLACK_BOT_TOKEN, starts with xoxb-). You get it by installing your Slack app to
the workspace ("OAuth & Permissions" page in Slack), then paste it on the Integrations page.
Scopes the app needs: channels:read, channels:history, groups:read, groups:history, chat:write.
"""

from __future__ import annotations

from typing import Any

import httpx

from app.connectors import ConnectorError
from app.settings import get_settings

BASE_URL = "https://slack.com/api"


async def _call(method: str, *, params: dict | None = None, json: dict | None = None) -> dict[str, Any]:
    s = get_settings()
    if s.SLACK_BOT_TOKEN is None:
        raise ConnectorError("Slack is not connected: add SLACK_BOT_TOKEN on the Integrations page.")
    headers = {"Authorization": f"Bearer {s.SLACK_BOT_TOKEN.get_secret_value()}"}
    try:
        async with httpx.AsyncClient(timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            if json is not None:
                r = await c.post(f"{BASE_URL}/{method}", json=json, headers=headers)
            else:
                r = await c.get(f"{BASE_URL}/{method}", params=params, headers=headers)
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Slack could not be reached ({type(exc).__name__}).") from exc
    data = r.json() if r.content else {}
    if r.status_code >= 400 or not data.get("ok"):
        raise ConnectorError(f"Slack refused {method}: {data.get('error') or r.status_code}")
    return data


async def channels(limit: int = 100) -> list[dict[str, Any]]:
    data = await _call(
        "conversations.list",
        params={
            "types": "public_channel,private_channel",
            "exclude_archived": "true",
            "limit": min(limit, 200),
        },
    )
    return [
        {
            "id": c["id"],
            "name": c.get("name"),
            "is_member": c.get("is_member"),
            "topic": c.get("topic", {}).get("value"),
        }
        for c in data.get("channels", [])
    ]


async def history(channel: str, limit: int = 20) -> list[dict[str, Any]]:
    data = await _call("conversations.history", params={"channel": channel, "limit": min(limit, 100)})
    return [
        {"ts": m.get("ts"), "user": m.get("user") or m.get("bot_id"), "text": (m.get("text") or "")[:2000]}
        for m in data.get("messages", [])
    ]


async def post_message(channel: str, text: str) -> dict[str, Any]:
    data = await _call("chat.postMessage", json={"channel": channel, "text": text})
    return {"channel": data.get("channel"), "ts": data.get("ts")}
