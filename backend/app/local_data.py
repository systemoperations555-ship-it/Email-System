"""Small JSON files under backend/data/ (git-ignored): Brain memory, chats, agent activity, approvals and the
Google connection. Every write is atomic; a missing or broken file reads as empty."""

from __future__ import annotations

import json
import secrets
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from fastapi import HTTPException, Request

from agents.skills import _write_atomic

BACKEND_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND_DIR / "data"


def now_iso() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(6)}"


def read_json(name: str, default: Any) -> Any:
    path = DATA_DIR / name
    if not path.is_file():
        return default
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default
    return data if isinstance(data, type(default)) else default


def write_json(name: str, data: Any) -> None:
    _write_atomic(DATA_DIR / name, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def delete_file(name: str) -> None:
    (DATA_DIR / name).unlink(missing_ok=True)


def prepend_capped(name: str, row: dict[str, Any], cap: int) -> None:
    """Add a row to the front of a JSON list file, keeping the newest `cap` rows."""
    rows = read_json(name, [])
    rows.insert(0, row)
    write_json(name, rows[:cap])


_LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


def require_local(request: Request) -> None:
    """Endpoints that store keys or carry out actions answer only to this machine.

    The backend has no sign-in yet (see docs/architecture.md), so it must not act on a request that
    came from anywhere else, even if it is ever started on a public address by mistake.
    """
    host = request.client.host if request.client else ""
    if host not in _LOCAL_HOSTS:
        raise HTTPException(403, "This action is only allowed from the computer running the backend.")
