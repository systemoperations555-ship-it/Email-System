"""Server-only storage in Supabase: keys and the backend's run-time files, shared by every server instance.

Table public.app_private (kind, name, value). Row level security is on and the browser roles (anon,
authenticated) have no access at all, so nothing here can be read from the web app, unlike public.app_store.
Only the backend, connecting as the table owner through DATABASE_URL, reads and writes it.

Two kinds of rows:
- "env": keys and settings pasted on the Integrations page (ANTHROPIC_API_KEY, ...). They are applied to this
  process's environment, so get_settings() sees them, and they win over backend/.env.
- "file": the files under app/paths.py STATE_DIR that the backend writes (agent instructions, uploaded and
  edited skills, custom integrations, the Google sign-in). `refresh()` copies them from Supabase into STATE_DIR
  before a request; `push()` copies back whatever the request changed.

Only used when the shared store is Supabase (app/shared_store.py `use_cloud`). Otherwise the files and
backend/.env are the only copy, as before.
"""

from __future__ import annotations

import asyncio
import hashlib
import os
import time
from pathlib import Path

from app.logging import get_logger
from app.paths import STATE_DIR
from app.settings import get_settings
from app.shared_store import _sql, use_cloud

log = get_logger(__name__)

TABLE = "public.app_private"
REFRESH_EVERY_S = 15.0
# Run-time files kept in Supabase, relative to STATE_DIR. A folder means every file under it.
PERSISTED = (
    "agents/behavior",
    "agents/skill_edits",
    "agents/uploaded_skills",
    "agents/models.json",
    "integrations/custom.json",
    "data/google.json",
)

_ready = False
_loaded_at = 0.0
_lock: asyncio.Lock | None = None
_known: dict[str, str] = {}  # file path -> hash of the content Supabase has
_env_applied: dict[str, str | None] = {}  # env name -> the value the process had before we set it


def enabled() -> bool:
    return use_cloud()


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


async def _ensure_table() -> None:
    global _ready
    if _ready:
        return
    await _sql(
        "execute",
        f"""
        create table if not exists {TABLE} (
            kind text not null,
            name text not null,
            value text not null,
            updated_at timestamptz not null default now(),
            primary key (kind, name)
        );
        alter table {TABLE} enable row level security;
        revoke all on {TABLE} from anon, authenticated;
        """,
    )
    _ready = True


# ---------------------------------------------------------------- environment


def _set_env(name: str, value: str | None) -> bool:
    """Set (or with None, undo) one overlaid variable. True if the process environment changed."""
    if value is None:
        if name not in _env_applied:
            return False
        before = _env_applied.pop(name)
        if before is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = before
        return True
    if name not in _env_applied:
        _env_applied[name] = os.environ.get(name)
    if os.environ.get(name) == value:
        return False
    os.environ[name] = value
    return True


def _apply_env(env: dict[str, str]) -> None:
    changed = False
    for name in [n for n in _env_applied if n not in env]:
        changed |= _set_env(name, None)
    for name, value in env.items():
        changed |= _set_env(name, value)
    if changed:
        get_settings.cache_clear()


async def set_env(name: str, value: str) -> None:
    await _ensure_table()
    await _sql(
        "execute",
        f"insert into {TABLE} (kind, name, value, updated_at) values ('env', $1, $2, now()) "  # noqa: S608
        "on conflict (kind, name) do update set value = excluded.value, updated_at = now()",
        name,
        value,
    )
    if _set_env(name, value):
        get_settings.cache_clear()


async def delete_env(name: str) -> None:
    await _ensure_table()
    await _sql("execute", f"delete from {TABLE} where kind = 'env' and name = $1", name)  # noqa: S608
    if _set_env(name, None):
        get_settings.cache_clear()


async def env_names() -> set[str]:
    await _ensure_table()
    rows = await _sql("fetch", f"select name from {TABLE} where kind = 'env'")  # noqa: S608
    return {r["name"] for r in rows}


# ---------------------------------------------------------------- files


def _local_files() -> dict[str, str]:
    out: dict[str, str] = {}
    for rel in PERSISTED:
        root = STATE_DIR / rel
        paths = [p for p in root.rglob("*") if p.is_file()] if root.is_dir() else [root] if root.is_file() else []
        for p in paths:
            if p.name.startswith(".tmp-"):
                continue
            try:
                out[p.relative_to(STATE_DIR).as_posix()] = p.read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError):
                continue
    return out


def _write_file(rel: str, text: str) -> None:
    from agents.skills import _write_atomic

    _write_atomic(STATE_DIR / rel, text)


def _remove_file(rel: str) -> None:
    path = STATE_DIR / rel
    path.unlink(missing_ok=True)
    parent = path.parent
    while parent != STATE_DIR and parent.is_dir() and not any(parent.iterdir()):
        parent.rmdir()
        parent = parent.parent


def _persisted(rel: str) -> bool:
    return any(rel == p or rel.startswith(p + "/") for p in PERSISTED) and ".." not in Path(rel).parts


async def refresh(force: bool = False) -> None:
    """Bring keys and files up to date from Supabase (at most every REFRESH_EVERY_S seconds)."""
    global _loaded_at, _lock
    if not enabled():
        return
    if not force and time.monotonic() - _loaded_at < REFRESH_EVERY_S:
        return
    _lock = _lock or asyncio.Lock()
    async with _lock:
        if not force and time.monotonic() - _loaded_at < REFRESH_EVERY_S:
            return
        await _ensure_table()
        rows = await _sql("fetch", f"select kind, name, value from {TABLE}")  # noqa: S608
        _apply_env({r["name"]: r["value"] for r in rows if r["kind"] == "env"})
        remote = {r["name"]: r["value"] for r in rows if r["kind"] == "file" and _persisted(r["name"])}
        local = _local_files()
        for rel, text in remote.items():
            if local.get(rel) != text:
                _write_file(rel, text)
            _known[rel] = _hash(text)
        for rel in [r for r in _known if r not in remote]:
            # Deleted in Supabase: remove our copy, unless it was changed here since (push will send it).
            if rel in local and _hash(local[rel]) == _known[rel]:
                _remove_file(rel)
            _known.pop(rel, None)
        _loaded_at = time.monotonic()


async def push() -> None:
    """Send files this instance created, changed or deleted to Supabase."""
    if not enabled():
        return
    await _ensure_table()
    local = _local_files()
    for rel, text in local.items():
        digest = _hash(text)
        if _known.get(rel) != digest:
            await _sql(
                "execute",
                f"insert into {TABLE} (kind, name, value, updated_at) values ('file', $1, $2, now()) "  # noqa: S608
                "on conflict (kind, name) do update set value = excluded.value, updated_at = now()",
                rel,
                text,
            )
            _known[rel] = digest
    for rel in [r for r in _known if r not in local]:
        await _sql("execute", f"delete from {TABLE} where kind = 'file' and name = $1", rel)  # noqa: S608
        _known.pop(rel, None)
