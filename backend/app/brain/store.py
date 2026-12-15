"""Brain memory (facts it was told or learned), chat history and the agent activity log.

Stored as JSON under backend/data/ (git-ignored). Each list keeps only its newest rows.
"""

from __future__ import annotations

import re
from typing import Any

from app.local_data import new_id, now_iso, prepend_capped, read_json, write_json

MEMORY_FILE, CHATS_FILE, ACTIVITY_FILE = "memory.json", "chats.json", "activity.json"
MAX_MEMORY, MAX_CHATS, MAX_ACTIVITY = 500, 200, 1000
MAX_FACT_CHARS = 1000


# ---- Memory -------------------------------------------------------------------------------------------


def memories() -> list[dict[str, Any]]:
    return read_json(MEMORY_FILE, [])


def remember(text: str, source: str = "brain") -> dict[str, Any]:
    text = " ".join(text.split())[:MAX_FACT_CHARS]
    if not text:
        raise ValueError("A memory needs some text.")
    rows = memories()
    for row in rows:
        if row["text"].lower() == text.lower():
            return row
    row = {"id": new_id("mem"), "text": text, "source": source, "created": now_iso()}
    rows.insert(0, row)
    write_json(MEMORY_FILE, rows[:MAX_MEMORY])
    return row


def forget(memory_id: str) -> bool:
    rows = memories()
    kept = [r for r in rows if r["id"] != memory_id]
    if len(kept) == len(rows):
        return False
    write_json(MEMORY_FILE, kept)
    return True


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 2}


def search_memory(query: str, limit: int = 15) -> list[dict[str, Any]]:
    """Memories sharing the most words with the query; the newest ones when the query is empty."""
    rows = memories()
    words = _words(query)
    if not words:
        return rows[:limit]
    scored = [(len(words & _words(r["text"])), i, r) for i, r in enumerate(rows)]
    return [r for score, _, r in sorted(scored, key=lambda t: (-t[0], t[1])) if score > 0][:limit]


# ---- Chats --------------------------------------------------------------------------------------------


def chats(limit: int = 50) -> list[dict[str, Any]]:
    return read_json(CHATS_FILE, [])[:limit]


def save_chat(question: str, answer: str, tools: list[str], cost_usd: float | None) -> dict[str, Any]:
    row = {
        "id": new_id("chat"),
        "question": question,
        "answer": answer,
        "tools": tools,
        "cost_usd": cost_usd,
        "created": now_iso(),
    }
    prepend_capped(CHATS_FILE, row, MAX_CHATS)
    return row


def clear_chats() -> None:
    write_json(CHATS_FILE, [])


# ---- Activity -----------------------------------------------------------------------------------------


def activity(agent: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
    rows = read_json(ACTIVITY_FILE, [])
    if agent:
        rows = [r for r in rows if r.get("agent") == agent]
    return rows[:limit]


def record_activity(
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
    prepend_capped(ACTIVITY_FILE, row, MAX_ACTIVITY)
    return row
