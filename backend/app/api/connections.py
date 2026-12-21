"""Live checks on connected services, for the Integrations page and the Event Map.

- GET  /api/connections/instantly/campaigns: every campaign in the connected Instantly workspace
  (id, name, status), for the Event Map's campaign picker.
- GET  /api/connections/instantly/overview: per-campaign totals and a per-day series from Instantly,
  for the Overview, Analytics and Event Map pages. Read-only, kept for a few minutes per server instance.
- POST /api/connections/{claude|instantly}/test: does the saved key work? Claude is checked by looking up
  the configured model (no tokens are used); Instantly by reading its campaigns.

Nothing here returns a key.
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

from app.ai import providers
from app.api import outreach
from app.connectors import ConnectorError, instantly
from app.logging import get_logger
from app.settings import get_settings
from app.shared_store import Collection, StoreError

log = get_logger(__name__)
router = APIRouter(prefix="/api/connections", tags=["connections"])

MAX_PAGES = 10  # 1,000 campaigns is plenty for a picker
ANTHROPIC_MODELS_URL = "https://api.anthropic.com/v1/models"
# Instantly API v2 campaign status codes.
INSTANTLY_STATUS = {
    0: "Draft",
    1: "Active",
    2: "Paused",
    3: "Completed",
    4: "Running subsequences",
    -1: "Accounts unhealthy",
    -2: "Bounce protect",
    -99: "Suspended",
}


class Campaign(BaseModel):
    id: str
    name: str
    status: str


class CampaignStats(BaseModel):
    id: str
    name: str
    status: str
    leads: int = 0
    contacted: int = 0  # people contacted
    completed: int = 0  # people who got every step
    sent: int = 0
    replies: int = 0
    auto_replies: int = 0
    bounces: int = 0
    unsubscribed: int = 0
    opportunities: int = 0
    opened: int = 0
    clicks: int = 0


class DayStats(BaseModel):
    day: str
    sent: int = 0
    contacted: int = 0
    new_contacted: int = 0
    replies: int = 0
    auto_replies: int = 0
    opportunities: int = 0
    opened: int = 0
    clicks: int = 0


class Reply(BaseModel):
    id: str
    from_email: str | None = None
    subject: str | None = None
    preview: str = ""
    campaign_id: str | None = None
    campaign_name: str | None = None
    received_at: str | None = None
    unread: bool = False
    auto: bool = False


class Overview(BaseModel):
    start: str
    end: str
    fetched_at: float
    campaigns: list[CampaignStats]
    daily: list[DayStats]
    replies: list[Reply] = []
    replies_error: str | None = None
    meetings_booked: int | None = None  # Instantly's own count; None when it couldn't be read
    stale: bool = False  # Instantly couldn't be read just now: this is the last saved answer
    error: str | None = None  # why, when stale


class TestOut(BaseModel):
    ok: bool
    detail: str


def _status(code: Any) -> str:
    if isinstance(code, int):
        return INSTANTLY_STATUS.get(code, str(code))
    return str(code or "Unknown")


async def _all_campaigns() -> list[Campaign]:
    out: list[Campaign] = []
    after: str | None = None
    for _ in range(MAX_PAGES):
        page = await instantly.list_campaigns(limit=100, starting_after=after)
        items = page.get("items", []) if isinstance(page, dict) else []
        out += [
            Campaign(
                id=str(c["id"]),
                name=str(c.get("name") or "Untitled campaign"),
                status=_status(c.get("status")),
            )
            for c in items
            if isinstance(c, dict) and c.get("id")
        ]
        after = page.get("next_starting_after") if isinstance(page, dict) else None
        if not after or not items:
            break
    return out


@router.get("/instantly/campaigns")
async def instantly_campaigns() -> list[Campaign]:
    if get_settings().INSTANTLY_API_KEY is None:
        raise HTTPException(409, "Instantly is not connected. Add its API key on the Integrations page.")
    try:
        rows = await _all_campaigns()
    except ConnectorError as exc:
        raise HTTPException(502, str(exc)) from exc
    return sorted(rows, key=lambda c: c.name.lower())


OVERVIEW_TTL_S = 60.0  # short, so the dashboard follows Instantly closely
# The last good overview, shared by every server instance: a new instance answers from it, and a busy or
# unreachable Instantly shows it (marked stale) instead of an error that the pages read as disconnected.
OVERVIEWS = Collection("instantly_overview", "instantly_overview.json", 5, order="saved")
REPLIES_SHOWN = 20
_AUTO_SUBJECT = re.compile(r"^\s*(automatic reply|auto[- ]?reply|autoreply|out of (the )?office|ooo\b)", re.I)
_TAGS = re.compile(r"<(script|style)[^>]*>.*?</\1>|<[^>]+>", re.I | re.S)
_overview_cache: dict[str, tuple[float, Overview]] = {}


def _n(value: Any) -> int:
    """A count from Instantly, or 0 when it is missing or not a number."""
    if isinstance(value, bool):
        return 0
    if isinstance(value, (int, float)):
        return max(0, int(value))
    if isinstance(value, str) and value.strip().isdigit():
        return int(value.strip())
    return 0


def _rows(data: Any) -> list[dict[str, Any]]:
    rows = data.get("items", data.get("result", [])) if isinstance(data, dict) else data
    return [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []


def _campaign_stats(listed: list[Campaign], analytics: Any) -> list[CampaignStats]:
    """Every listed campaign with its all-time numbers (zeros for one Instantly has no numbers for)."""
    out = {c.id: CampaignStats(id=c.id, name=c.name, status=c.status) for c in listed}
    for r in _rows(analytics):
        cid = str(r.get("campaign_id") or "")
        if not cid:
            continue
        base = out.get(cid) or CampaignStats(
            id=cid,
            name=str(r.get("campaign_name") or "Untitled campaign"),
            status=_status(r.get("campaign_status")),
        )
        out[cid] = base.model_copy(
            update={
                "leads": _n(r.get("leads_count")),
                # contacted_count counts emails; new_leads_contacted_count is people (what reply rates use)
                "contacted": _n(r.get("new_leads_contacted_count", r.get("contacted_count"))),
                "completed": _n(r.get("completed_count")),
                "sent": _n(r.get("emails_sent_count")),
                "replies": _n(r.get("reply_count_unique", r.get("reply_count"))),
                "auto_replies": _n(r.get("reply_count_automatic_unique", r.get("reply_count_automatic"))),
                "bounces": _n(r.get("bounced_count")),
                "unsubscribed": _n(r.get("unsubscribed_count")),
                "opportunities": _n(r.get("total_opportunities")),
                "opened": _n(r.get("open_count_unique", r.get("open_count"))),
                "clicks": _n(r.get("link_click_count_unique", r.get("link_click_count"))),
            }
        )
    return sorted(out.values(), key=lambda c: c.name.lower())


def _day_stats(daily: Any, start: str, end: str) -> list[DayStats]:
    days: dict[str, DayStats] = {}
    for r in _rows(daily):
        day = str(r.get("date") or "")[:10]
        if len(day) != 10 or not (start <= day <= end):
            continue
        days[day] = DayStats(
            day=day,
            sent=_n(r.get("sent")),
            contacted=_n(r.get("contacted")),
            new_contacted=_n(r.get("new_leads_contacted")),
            replies=_n(r.get("unique_replies", r.get("replies"))),
            auto_replies=_n(r.get("unique_replies_automatic", r.get("replies_automatic"))),
            opportunities=_n(r.get("unique_opportunities", r.get("opportunities"))),
            opened=_n(r.get("unique_opened", r.get("opened"))),
            clicks=_n(r.get("unique_clicks", r.get("clicks"))),
        )
    return [days[d] for d in sorted(days)]


def _replies(data: Any, names: dict[str, str]) -> list[Reply]:
    """The newest received emails, newest first, as short previews (no full bodies)."""
    out: list[Reply] = []
    for r in _rows(data):
        rid = str(r.get("id") or "")
        if not rid:
            continue
        body = r.get("body") if isinstance(r.get("body"), dict) else {}
        text = str(r.get("content_preview") or body.get("text") or "").strip()
        if not text and isinstance(body.get("html"), str):
            text = html.unescape(_TAGS.sub(" ", body["html"]))
        subject = str(r.get("subject") or "")
        cid = str(r.get("campaign_id") or "") or None
        out.append(
            Reply(
                id=rid,
                from_email=str(r.get("from_address_email") or "") or None,
                subject=subject or None,
                preview=" ".join(str(text).split())[:240],
                campaign_id=cid,
                campaign_name=names.get(cid or ""),
                received_at=str(r.get("timestamp_email") or r.get("timestamp_created") or "") or None,
                unread=bool(r.get("is_unread")),
                auto=bool(_AUTO_SUBJECT.match(subject)),
            )
        )
    out.sort(key=lambda x: x.received_at or "", reverse=True)
    return out[:REPLIES_SHOWN]


async def _latest_emails() -> tuple[Any, str | None]:
    """The newest received emails, or why they could not be read (the numbers still show without them).

    Read from the saved copy the Inbox keeps (app/api/outreach.py), which fetches only new emails, because
    Instantly allows 20 email-list requests a minute."""
    try:
        emails = await outreach.synced("received")
    except (ConnectorError, StoreError) as exc:
        return [], str(exc)
    return [
        {
            "id": e["id"],
            "subject": e.get("subject"),
            "content_preview": e.get("text") or e.get("preview"),
            "campaign_id": e.get("campaign_id"),
            "from_address_email": e.get("from_email") or e.get("lead"),
            "timestamp_email": e.get("at"),
            "is_unread": e.get("unread"),
        }
        for e in emails[:REPLIES_SHOWN]
    ], None


async def _meetings_booked() -> int | None:
    """Leads marked "meeting booked" in Instantly. Optional: the rest of the overview shows without it."""
    try:
        data = await instantly.analytics_overview()
    except ConnectorError:
        return None
    if not isinstance(data, dict) or "total_meeting_booked" not in data:
        return None
    return _n(data.get("total_meeting_booked"))


@router.get("/instantly/overview")
async def instantly_overview(days: int = Query(360, ge=1, le=730), refresh: bool = False) -> Overview:
    """All-time numbers per campaign, a per-day series for the last N days and the newest replies.

    Only reads Instantly."""
    key = get_settings().INSTANTLY_API_KEY
    if key is None:
        raise HTTPException(409, "Instantly is not connected. Add its API key on the Integrations page.")
    cache_key = f"{hashlib.sha256(key.get_secret_value().encode()).hexdigest()[:16]}:{days}"
    hit = _overview_cache.get(cache_key)
    if hit and not refresh and hit[0] > time.time():
        return hit[1]
    try:
        saved = await OVERVIEWS.get(cache_key)
    except StoreError:
        saved = None
    if saved and not refresh and time.time() - float(saved.get("saved") or 0) < OVERVIEW_TTL_S:
        out = Overview(**saved["overview"])
        _overview_cache[cache_key] = (float(saved["saved"]) + OVERVIEW_TTL_S, out)
        return out
    end = datetime.now(UTC).date()
    start = end - timedelta(days=days - 1)
    try:
        listed, analytics, daily, (emails, emails_error), meetings = await asyncio.gather(
            _all_campaigns(),
            instantly.campaign_analytics(),
            instantly.daily_analytics(start_date=start.isoformat(), end_date=end.isoformat()),
            _latest_emails(),
            _meetings_booked(),
        )
    except ConnectorError as exc:
        if not saved:
            raise HTTPException(502, str(exc)) from exc
        log.warning("instantly_overview_stale", error=str(exc)[:200])
        return Overview(**{**saved["overview"], "stale": True, "error": str(exc)})
    campaigns = _campaign_stats(listed, analytics)
    out = Overview(
        start=start.isoformat(),
        end=end.isoformat(),
        fetched_at=time.time(),
        campaigns=campaigns,
        daily=_day_stats(daily, start.isoformat(), end.isoformat()),
        replies=_replies(emails, {c.id: c.name for c in campaigns}),
        replies_error=emails_error,
        meetings_booked=meetings,
    )
    if len(_overview_cache) > 20:
        _overview_cache.clear()
    _overview_cache[cache_key] = (time.time() + OVERVIEW_TTL_S, out)
    try:
        await OVERVIEWS.put({"id": cache_key, "saved": time.time(), "overview": out.model_dump()})
    except StoreError as exc:
        log.warning("instantly_overview_unsaved", error=str(exc)[:200])
    return out


async def _test_claude() -> TestOut:
    s = get_settings()
    if s.ANTHROPIC_API_KEY is None:
        return TestOut(ok=False, detail="No Claude key is saved.")
    headers = {"x-api-key": s.ANTHROPIC_API_KEY.get_secret_value(), "anthropic-version": "2023-06-01"}
    try:
        async with httpx.AsyncClient(timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            r = await c.get(f"{ANTHROPIC_MODELS_URL}/{s.DEFAULT_MODEL}", headers=headers)
    except httpx.HTTPError as exc:
        return TestOut(ok=False, detail=f"Claude could not be reached ({type(exc).__name__}).")
    if r.status_code == 200:
        name = r.json().get("display_name") or s.DEFAULT_MODEL
        return TestOut(ok=True, detail=f"Key works. {name} is available.")
    if r.status_code in (401, 403):
        return TestOut(ok=False, detail="Claude refused the key. Paste a new one from console.anthropic.com.")
    if r.status_code == 404:
        return TestOut(ok=False, detail=f"The key works, but this account can't use {s.DEFAULT_MODEL}.")
    return TestOut(ok=False, detail=f"Claude answered {r.status_code}. Try again in a moment.")


async def _test_instantly() -> TestOut:
    if get_settings().INSTANTLY_API_KEY is None:
        return TestOut(ok=False, detail="No Instantly key is saved.")
    try:
        rows = await _all_campaigns()
    except ConnectorError as exc:
        return TestOut(ok=False, detail=str(exc))
    n = len(rows)
    return TestOut(ok=True, detail=f"Key works. {n} campaign{'' if n == 1 else 's'} found.")


async def _test_provider(provider: str) -> TestOut:
    """Any other AI provider: ask it which models the saved key can use (costs nothing)."""
    name = providers.PROVIDERS[provider].name
    try:
        models = await providers.list_models(provider)
    except providers.ProviderUnavailable as exc:
        return TestOut(ok=False, detail=str(exc))
    n = len(models)
    return TestOut(ok=True, detail=f"Key works. {name} offers {n} model{'' if n == 1 else 's'} to this key.")


@router.post("/{service}/test")
async def test_connection(service: str) -> TestOut:
    if service == "claude":
        return await _test_claude()
    if service == "instantly":
        return await _test_instantly()
    if service in providers.PROVIDERS and service != "anthropic":
        return await _test_provider(service)
    raise HTTPException(422, f"There is no connection test for {service}.")
