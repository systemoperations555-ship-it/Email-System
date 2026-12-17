"""Instantly API v2: campaigns, analytics, emails and leads; pause, activate and reply once approved."""

from __future__ import annotations

from typing import Any

import httpx

from app.connectors import ConnectorError, path_id
from app.settings import get_settings


async def _request(method: str, path: str, *, params: dict | None = None, json: Any = None) -> Any:
    s = get_settings()
    if s.INSTANTLY_API_KEY is None:
        raise ConnectorError("Instantly is not connected: add INSTANTLY_API_KEY on the Integrations page.")
    headers = {"Authorization": f"Bearer {s.INSTANTLY_API_KEY.get_secret_value()}"}
    clean = {k: v for k, v in (params or {}).items() if v not in (None, "")}
    try:
        async with httpx.AsyncClient(base_url=s.INSTANTLY_BASE_URL, timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            r = await c.request(method, path, params=clean, json=json, headers=headers)
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Instantly could not be reached ({type(exc).__name__}).") from exc
    if r.status_code >= 400:
        raise ConnectorError(f"Instantly answered {r.status_code}: {r.text[:300]}")
    return r.json() if r.content else {}


async def list_campaigns(
    search: str | None = None, limit: int = 50, starting_after: str | None = None
) -> Any:
    params = {"search": search, "limit": min(limit, 100), "starting_after": starting_after}
    return await _request("GET", "/campaigns", params=params)


async def get_campaign(campaign_id: str) -> Any:
    return await _request("GET", f"/campaigns/{path_id(campaign_id)}")


async def campaign_analytics(
    campaign_id: str | None = None, start_date: str | None = None, end_date: str | None = None
) -> Any:
    params = {"id": campaign_id, "start_date": start_date, "end_date": end_date}
    return await _request("GET", "/campaigns/analytics", params=params)


async def daily_analytics(
    start_date: str | None = None, end_date: str | None = None, campaign_id: str | None = None
) -> Any:
    """Per-day totals (sent, contacted, replies, opportunities, ...) across campaigns, or for one."""
    params = {"campaign_id": campaign_id, "start_date": start_date, "end_date": end_date}
    return await _request("GET", "/campaigns/analytics/daily", params=params)


async def list_emails(
    campaign_id: str | None = None, search: str | None = None, received_only: bool = True, limit: int = 20
) -> Any:
    params: dict[str, Any] = {"campaign_id": campaign_id, "search": search, "limit": min(limit, 100)}
    if received_only:
        params["email_type"] = "received"
    return await _request("GET", "/emails", params=params)


async def list_leads(search: str | None = None, campaign_id: str | None = None, limit: int = 20) -> Any:
    body = {
        k: v for k, v in {"search": search, "campaign": campaign_id, "limit": min(limit, 100)}.items() if v
    }
    return await _request("POST", "/leads/list", json=body)


async def pause_campaign(campaign_id: str) -> Any:
    return await _request("POST", f"/campaigns/{path_id(campaign_id)}/pause")


async def activate_campaign(campaign_id: str) -> Any:
    return await _request("POST", f"/campaigns/{path_id(campaign_id)}/activate")


async def create_webhook(*, name: str, url: str, event_type: str, headers: dict[str, str]) -> Any:
    """Ask Instantly to POST each `event_type` event to `url`, with these extra headers."""
    body = {"name": name, "target_hook_url": url, "event_type": event_type, "headers": headers}
    return await _request("POST", "/webhooks", json=body)


async def delete_webhook(webhook_id: str) -> Any:
    return await _request("DELETE", f"/webhooks/{path_id(webhook_id)}")


async def reply_to_email(sending_account: str, reply_to_uuid: str, subject: str, body: str) -> Any:
    if not get_settings().OUTBOUND_SEND_ENABLED:
        raise ConnectorError(
            "Sending is switched off (OUTBOUND_SEND_ENABLED=false in backend/.env). Nothing was sent."
        )
    payload = {
        "eh": sending_account,
        "reply_to_uuid": reply_to_uuid,
        "subject": subject,
        "body": {"text": body},
    }
    return await _request("POST", "/emails/reply", json=payload)
