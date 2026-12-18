"""Liveness now; the full /health (DB, queue lag, Luma staleness, sync age, worker heartbeat) lands in M12."""

from __future__ import annotations

import re

from fastapi import APIRouter

from app.settings import get_settings
from app.shared_store import StoreError, _sql, connect_url, use_cloud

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
        used = re.search(r":(\d+)/", connect_url(url))
        via = f", connects on {used.group(1)}" if used and port and used.group(1) != port.group(1) else ""
        return f"supabase pooler (port {port.group(1) if port else '?'}{via})"
    if re.search(r"@db\.[a-z0-9]+\.supabase\.co", url):
        return "supabase direct (db.<project>.supabase.co, IPv6 only)"
    if url.startswith(("postgresql", "postgres")):
        host = re.search(r"@([^/:?]+)", url)
        tail = ".".join(host.group(1).split(".")[-2:]) if host else "no @host part"
        return f"other postgres (host ends in {tail}, {len(url)} characters)"
    hints = []
    if url[:1] in "\"'":
        hints.append("starts with a quote")
    if "DATABASE_URL" in url:
        hints.append("contains the name DATABASE_URL")
    if any(c.isspace() for c in url):
        hints.append("contains spaces or line breaks")
    if "supabase" in url and "://" not in url:
        hints.append("has no postgresql:// at the start")
    return "not a postgres address" + (f" ({', '.join(hints)})" if hints else "")


@router.get("/health/db")
async def db() -> dict[str, object]:
    """Can the backend reach its database and read the team list? Never shows the address or the emails."""
    s = get_settings()
    out: dict[str, object] = {"database": _database_kind(s.DATABASE_URL)}
    try:
        out["team_list_rows"] = await _sql("fetchval", "select count(*) from public.app_members")
        out["reachable"] = True
    except StoreError as exc:
        out["reachable"] = False
        out["error"] = str(exc)
        if exc.__cause__ is not None:
            out["cause"] = type(exc.__cause__).__name__
    return out
