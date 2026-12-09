"""Agent setup for the admin UI: every agent's role, tasks, tools, skills, output and limits. Read-only."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter

from agents.registry import describe
from app.settings import get_settings

router = APIRouter(prefix="/api/agents", tags=["agents"])


@router.get("")
async def list_agents() -> list[dict[str, Any]]:
    return describe(get_settings())
