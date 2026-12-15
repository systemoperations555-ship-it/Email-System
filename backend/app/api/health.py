"""Liveness now; the full /health (DB, queue lag, Luma staleness, sync age, worker heartbeat) lands in M12."""

from __future__ import annotations

from fastapi import APIRouter

from app.settings import get_settings
from app.shared_store import use_cloud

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
