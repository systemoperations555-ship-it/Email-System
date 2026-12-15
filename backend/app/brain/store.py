"""Brain memory (facts it was told or learned), chat history and the agent activity log.

Shared by the whole team: kept in Supabase (public.app_store) when the backend uses it, so the web app shows
changes live, otherwise as JSON under backend/data/ (see app/shared_store.py). Each list keeps only its newest
rows.
"""

from __future__ import annotations

import re
from typing import Any

from app.local_data import new_id, now_iso
from app.shared_store import ACTIVITY, CHATS, MEMORY, USAGE

MAX_FACT_CHARS = 1000


# ---- Memory -------------------------------------------------------------------------------------------


async def memories() -> list[dict[str, Any]]:
    return await MEMORY.list()


async def remember(text: str, source: str = "brain", by: str | None = None) -> dict[str, Any]:
    text = " ".join(text.split())[:MAX_FACT_CHARS]
    if not text:
        raise ValueError("A memory needs some text.")
    for row in await memories():
        if row.get("text", "").lower() == text.lower():
            return row
    row = {"id": new_id("mem"), "text": text, "source": source, "by": by, "created": now_iso()}
    return await MEMORY.put(row)


async def forget(memory_id: str) -> bool:
    return await MEMORY.delete(memory_id)


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2}


async def search_memory(query: str, limit: int = 15) -> list[dict[str, Any]]:
    """Memories sharing the most words with the query; the newest ones when the query is empty."""
    rows = await memories()
    words = _words(query)
    if not words:
        return rows[:limit]
    scored = [(len(words & _words(r.get("text", ""))), i, r) for i, r in enumerate(rows)]
    return [r for score, _, r in sorted(scored, key=lambda t: (-t[0], t[1])) if score > 0][:limit]


# ---- Chats --------------------------------------------------------------------------------------------


async def chats(limit: int = 50) -> list[dict[str, Any]]:
    return await CHATS.list(limit)


async def save_chat(question: str, answer: str, tools: list[str], cost_usd: float | None) -> dict[str, Any]:
    row = {
        "id": new_id("chat"),
        "question": question,
        "answer": answer,
        "tools": tools,
        "cost_usd": cost_usd,
        "created": now_iso(),
    }
    return await CHATS.put(row)


async def clear_chats() -> None:
    await CHATS.clear()


# ---- Activity -----------------------------------------------------------------------------------------


async def activity(agent: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    rows = await ACTIVITY.list()
    if agent:
        rows = [r for r in rows if r.get("agent") == agent]
    return rows[:limit]


async def record_activity(
    agent: str,
    kind: str,
    summary: str,
    *,
    status: str = "ok",
    tools: list[str] | None = None,
    cost_usd: float | None = None,
    error: str | None = None,
    started: str | None = None,
) -> dict[str, Any]:
    row = {
        "id": new_id("run"),
        "agent": agent,
        "kind": kind,
        "summary": summary[:300],
        "status": status,
        "tools": tools or [],
        "cost_usd": cost_usd,
        "error": error,
        "started": started or now_iso(),
        "ended": now_iso(),
    }
    return await ACTIVITY.put(row)


# ---- Claude usage -------------------------------------------------------------------------------------


async def record_usage(
    agent: str, summary: str, by_model: dict[str, dict[str, Any]], cost_usd: float | None, status: str = "ok"
) -> dict[str, Any] | None:
    """One row per Claude call: tokens and dollars per model, as Claude Code reported them."""
    if not by_model and cost_usd is None:
        return None
    total = {
        k: sum(int(m.get(k, 0)) for m in by_model.values())
        for k in ("input", "output", "cache_read", "cache_write")
    }
    row = {
        "id": new_id("use"),
        "agent": agent,
        "summary": summary[:200],
        "status": status,
        "models": by_model,
        **total,
        "cost_usd": round(
            float(cost_usd if cost_usd is not None else sum(m.get("cost_usd", 0) for m in by_model.values())),
            6,
        ),
        "created": now_iso(),
    }
    return await USAGE.put(row)


async def usage(limit: int = 5000) -> list[dict[str, Any]]:
    return await USAGE.list(limit)
