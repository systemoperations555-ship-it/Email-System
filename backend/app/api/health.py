"""Liveness now; the full /health (DB, queue lag, Luma staleness, sync age, worker heartbeat) lands in M12."""

from __future__ import annotations

import re

from fastapi import APIRouter

from app.settings import get_settings
from app.shared_store import StoreError, _sql, use_cloud

router = APIRouter()


@router.get("/health/live")
async def live() -> dict[str, object]:
    s = get_settings()
    return {
        "status": "ok",
        "environment": s.ENVIRONMENT,
        "outbound_send_enabled": s.OUTBOUND_SEND_ENABLED,
        "shared_storage": "supabase" if use_cloud() else "local files",
    }


def _database_kind(url: str) -> str:
    """What kind of address DATABASE_URL is, without any of its parts."""
    if "pooler.supabase.com" in url:
        port = re.search(r":(\d+)/", url)
        return f"supabase pooler (port {port.group(1) if port else '?'})"
    if re.search(r"@db\.[a-z0-9]+\.supabase\.co", url):
        return "supabase direct (db.<project>.supabase.co, IPv6 only)"
    if url.startswith(("postgresql", "postgres")):
        return "other postgres"
    return "not a postgres address"


@router.get("/health/db")
async def db() -> dict[str, object]:
    """Can the backend reach its database and read the team list? Never shows the address or the emails."""
    s = get_settings()
    out: dict[str, object] = {"database": _database_kind(s.DATABASE_URL.strip())}
    try:
        out["team_list_rows"] = await _sql("fetchval", "select count(*) from public.app_members")
        out["reachable"] = True
    except StoreError as exc:
        out["reachable"] = False
        out["error"] = str(exc)
        if exc.__cause__ is not None:
            out["cause"] = type(exc.__cause__).__name__
    return out
