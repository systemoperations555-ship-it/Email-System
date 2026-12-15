"""The Brain's memory and chats, the agent activity log, and the approval queue for proposed actions.

All of it is team-shared (Supabase when configured, see app/shared_store.py); the web app also reads it live.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from app.auth import require_approver
from app.brain import approvals, store

router = APIRouter(prefix="/api", tags=["brain"])


class MemoryIn(BaseModel):
    text: str = Field(min_length=3, max_length=store.MAX_FACT_CHARS)


@router.get("/brain/memory")
async def list_memory() -> list[dict[str, Any]]:
    return await store.memories()


@router.post("/brain/memory", status_code=201)
async def add_memory(body: MemoryIn) -> dict[str, Any]:
    return await store.remember(body.text, source="you")


@router.delete("/brain/memory/{memory_id}", status_code=204)
async def delete_memory(memory_id: str) -> Response:
    if not await store.forget(memory_id):
        raise HTTPException(404, "No such memory.")
    return Response(status_code=204)


@router.get("/brain/chats")
async def list_chats(limit: int = Query(50, ge=1, le=200)) -> list[dict[str, Any]]:
    return await store.chats(limit)


@router.delete("/brain/chats", status_code=204)
async def clear_chats() -> Response:
    await store.clear_chats()
    return Response(status_code=204)


@router.get("/activity")
async def list_activity(
    agent: str | None = None, limit: int = Query(100, ge=1, le=500)
) -> list[dict[str, Any]]:
    return await store.activity(agent, limit)


@router.get("/usage")
async def list_usage(limit: int = Query(5000, ge=1, le=5000)) -> list[dict[str, Any]]:
    """Claude calls with their tokens and dollars, newest first."""
    return await store.usage(limit)


@router.get("/approvals")
async def list_approvals(status: approvals.Status | None = None) -> list[dict[str, Any]]:
    return await approvals.approvals(status)


async def _decide(action_id: str, approve: bool) -> dict[str, Any]:
    try:
        return await (approvals.approve(action_id) if approve else approvals.reject(action_id))
    except KeyError as exc:
        raise HTTPException(404, "No such action.") from exc
    except approvals.ApprovalError as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/approvals/{action_id}/approve", dependencies=[Depends(require_approver)])
async def approve(action_id: str) -> dict[str, Any]:
    return await _decide(action_id, True)


@router.post("/approvals/{action_id}/reject", dependencies=[Depends(require_approver)])
async def reject(action_id: str) -> dict[str, Any]:
    return await _decide(action_id, False)
