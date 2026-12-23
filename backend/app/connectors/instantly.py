"""Instantly API v2: campaigns, analytics, emails and leads; pause, activate and reply once approved."""

from __future__ import annotations

import asyncio
import html
import re
from typing import Any

import httpx

from app.connectors import ConnectorError, path_id
from app.settings import get_settings

RETRIES_429 = 2
MAX_WAIT_S = 8.0


def _retry_after(r: httpx.Response) -> float:
    try:
        wait = float(r.headers.get("retry-after") or 3)
    except ValueError:
        wait = 3.0
    return min(max(wait, 1.0), MAX_WAIT_S)


async def _request(
    method: str, path: str, *, params: dict | None = None, json: Any = None, retries: int = RETRIES_429
) -> Any:
    s = get_settings()
    if s.INSTANTLY_API_KEY is None:
        raise ConnectorError("Instantly is not connected: add INSTANTLY_API_KEY on the Integrations page.")
    headers = {"Authorization": f"Bearer {s.INSTANTLY_API_KEY.get_secret_value()}"}
    clean = {k: v for k, v in (params or {}).items() if v not in (None, "")}
    try:
        async with httpx.AsyncClient(base_url=s.INSTANTLY_BASE_URL, timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            for attempt in range(retries + 1):
                r = await c.request(method, path, params=clean, json=json, headers=headers)
                if r.status_code != 429 or attempt == retries:
                    break
                # Some endpoints are rate limited (the email list: 20 a minute): wait as asked, then retry.
                await asyncio.sleep(_retry_after(r))
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Instantly could not be reached ({type(exc).__name__}).") from exc
    if r.status_code == 429:
        raise ConnectorError("Instantly is busy (too many requests this minute). Try again in a minute.")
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


async def analytics_overview() -> Any:
    """Workspace totals, including what only Instantly tracks (meetings booked, leads marked interested)."""
    return await _request("GET", "/campaigns/analytics/overview")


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


async def email_page(params: dict[str, Any], *, retries: int = RETRIES_429) -> Any:
    """One page of the Unibox (GET /emails) with any of its filters: email_type, search, campaign_id, ...
    `retries`: how many times to wait out a 429 (0 when the caller has a saved copy to show instead)."""
    limit = min(int(params.get("limit") or 100), 100)
    return await _request("GET", "/emails", params={**params, "limit": limit}, retries=retries)


async def get_email(email_id: str) -> Any:
    return await _request("GET", f"/emails/{path_id(email_id)}")


async def mark_thread_read(thread_id: str) -> Any:
    return await _request("POST", f"/emails/threads/{path_id(thread_id)}/mark-as-read")


async def set_email_unread(email_id: str, unread: bool) -> Any:
    """Marks one email unread (or read) in the Unibox."""
    return await _request("PATCH", f"/emails/{path_id(email_id)}", json={"is_unread": 1 if unread else 0})


async def campaign_steps(campaign_id: str) -> Any:
    """Sent, opened, replies and clicks per step and variant of one campaign."""
    return await _request("GET", "/campaigns/analytics/steps", params={"campaign_id": campaign_id})


async def list_accounts(starting_after: str | None = None, limit: int = 100) -> Any:
    return await _request(
        "GET", "/accounts", params={"limit": min(limit, 100), "starting_after": starting_after}
    )


async def create_webhook(*, name: str, url: str, event_type: str, headers: dict[str, str]) -> Any:
    """Ask Instantly to POST each `event_type` event to `url`, with these extra headers."""
    body = {"name": name, "target_hook_url": url, "event_type": event_type, "headers": headers}
    return await _request("POST", "/webhooks", json=body)


async def delete_webhook(webhook_id: str) -> Any:
    return await _request("DELETE", f"/webhooks/{path_id(webhook_id)}")


async def reply_to_email(sending_account: str, reply_to_uuid: str, subject: str, body: str) -> Any:
    if not get_settings().OUTBOUND_SEND_ENABLED:
        raise ConnectorError(
            "Sending is switched off on the server (OUTBOUND_SEND_ENABLED is false). Nothing was sent."
        )
    payload = {
        "eaccount": sending_account,
        "reply_to_uuid": reply_to_uuid,
        "subject": subject,
        "body": {"text": body, "html": text_to_html(body)},
    }
    return await _request("POST", "/emails/reply", json=payload)


_URL = re.compile(r"https?://[^\s<>\"']+")


def _line_html(line: str) -> str:
    out, last = [], 0
    for m in _URL.finditer(line):
        url = m.group(0).rstrip(".,;:!?)")
        out.append(html.escape(line[last : m.start()]))
        out.append(f'<a href="{html.escape(url, quote=True)}">{html.escape(url)}</a>')
        last = m.start() + len(url)
    out.append(html.escape(line[last:]))
    return "".join(out)


def text_to_html(text: str) -> str:
    """Plain text as Instantly's own email HTML: one <div> per line, an empty line as <div><br /></div>.

    Sent as text only, Instantly runs the lines together, so a reply arrives as one block."""
    lines = text.replace("\r\n", "\n").replace("\r", "\n").strip("\n").split("\n")
    return "".join(f"<div>{_line_html(x)}</div>" if x.strip() else "<div><br /></div>" for x in lines)
