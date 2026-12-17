"""Live checks on connected services, for the Integrations page and the Event Map.

- GET  /api/connections/instantly/campaigns: every campaign in the connected Instantly workspace
  (id, name, status), for the Event Map's campaign picker.
- POST /api/connections/{claude|instantly}/test: does the saved key work? Claude is checked by looking up
  the configured model (no tokens are used); Instantly by reading its campaigns.

Nothing here returns a key.
"""

from __future__ import annotations

from typing import Any

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.ai import providers
from app.connectors import ConnectorError, instantly
from app.settings import get_settings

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
