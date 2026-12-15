"""Luma public API: events and registrations (read only)."""

from __future__ import annotations

from typing import Any

import httpx

from app.connectors import ConnectorError
from app.settings import get_settings


async def _get(path: str, params: dict | None = None) -> Any:
    s = get_settings()
    if s.LUMA_API_KEY is None:
        raise ConnectorError("Luma is not connected: add LUMA_API_KEY on the Integrations page.")
    headers = {"x-luma-api-key": s.LUMA_API_KEY.get_secret_value()}
    clean = {k: v for k, v in (params or {}).items() if v not in (None, "")}
    try:
        async with httpx.AsyncClient(base_url=s.LUMA_BASE_URL, timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            r = await c.get(path, params=clean, headers=headers)
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Luma could not be reached ({type(exc).__name__}).") from exc
    if r.status_code >= 400:
        raise ConnectorError(f"Luma answered {r.status_code}: {r.text[:300]}")
    return r.json()


async def list_events(limit: int = 30) -> Any:
    return await _get("/v1/calendar/list-events", {"pagination_limit": min(limit, 100)})


async def event_guests(event_api_id: str, limit: int = 50) -> Any:
    return await _get(
        "/v1/event/get-guests", {"event_api_id": event_api_id, "pagination_limit": min(limit, 100)}
    )
