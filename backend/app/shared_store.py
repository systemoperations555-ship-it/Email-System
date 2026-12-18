"""Team-shared lists: Brain memory, chats, agent activity and approvals.

When DATABASE_URL points at Supabase they are rows in public.app_store (collection, id, data jsonb), the same
table the web app reads with live updates, so every teammate sees the same memory as soon as it changes.
Otherwise (local Postgres, tests, SHARED_STORE=local) each list is a JSON file under backend/data/.

Each collection keeps only its newest `cap` rows, ordered by a timestamp field inside the row.
"""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from app.local_data import read_json, write_json
from app.settings import get_settings

TABLE = "public.app_store"


class StoreError(RuntimeError):
    """The shared store could not be reached."""


def use_cloud() -> bool:
    s = get_settings()
    if s.SHARED_STORE == "local":
        return False
    return s.SHARED_STORE == "supabase" or ".supabase." in s.DATABASE_URL


_pools: dict[int, Any] = {}
_SESSION_POOLER = re.compile(r"(\.pooler\.supabase\.com):5432(?=/|$|\?)")


def connect_url(url: str) -> str:
    """The address to connect to. Supabase's pooler on port 5432 is session mode: every connection holds
    one of a few slots, so a few serverless copies of the backend use them all up and the rest fail
    ("InternalServerError", seen as 403/503s on the website). Port 6543 is its transaction mode, made for
    serverless; statement_cache_size=0 below keeps asyncpg compatible with it. The setting itself is left
    as it is (other secrets are derived from it)."""
    return _SESSION_POOLER.sub(r"\1:6543", url.replace("+asyncpg", ""))


async def _pool() -> Any:
    import asyncpg

    loop = asyncio.get_running_loop()
    pool = _pools.get(id(loop))
    if pool is None:
        url = connect_url(get_settings().DATABASE_URL)
        try:
            pool = await asyncpg.create_pool(url, min_size=0, max_size=4, statement_cache_size=0, timeout=15)
        except Exception as exc:
            raise StoreError(f"Shared storage (Supabase) is unreachable: {type(exc).__name__}") from exc
        _pools[id(loop)] = pool
    return pool


async def _sql(method: str, query: str, *args: Any) -> Any:
    pool = await _pool()
    try:
        async with pool.acquire() as conn:
            return await getattr(conn, method)(query, *args)
    except Exception as exc:
        raise StoreError(f"Shared storage (Supabase) failed: {type(exc).__name__}") from exc


def _row(data: Any) -> dict[str, Any]:
    return json.loads(data) if isinstance(data, str) else dict(data)


class Collection:
    def __init__(self, name: str, file: str, cap: int, order: str = "created") -> None:
        # `order` is placed into SQL text (as a JSON key), so it must be a plain identifier; values never are.
        if not re.fullmatch(r"[a-z_]+", order):
            raise ValueError(f"Bad order field {order!r}")
        self.name, self.file, self.cap, self.order = name, file, cap, order

    # ---- local file ----------------------------------------------------------------------------------

    def _load(self) -> list[dict[str, Any]]:
        return read_json(self.file, [])

    def _dump(self, rows: list[dict[str, Any]]) -> None:
        rows.sort(key=lambda r: str(r.get(self.order) or ""), reverse=True)
        write_json(self.file, rows[: self.cap])

    # ---- API -----------------------------------------------------------------------------------------

    async def list(self, limit: int | None = None) -> list[dict[str, Any]]:
        """Rows, newest first."""
        n = min(limit or self.cap, self.cap)
        if not use_cloud():
            rows = self._load()
            rows.sort(key=lambda r: str(r.get(self.order) or ""), reverse=True)
            return rows[:n]
        recs = await _sql(
            "fetch",
            f"select data from {TABLE} where collection = $1 "  # noqa: S608 - fixed table/field names; values are bound
            f"order by data->>'{self.order}' desc nulls last limit $2",
            self.name,
            n,
        )
        return [_row(r["data"]) for r in recs]

    async def get(self, row_id: str) -> dict[str, Any] | None:
        if not use_cloud():
            return next((r for r in self._load() if r.get("id") == row_id), None)
        data = await _sql(
            "fetchval", f"select data from {TABLE} where collection = $1 and id = $2", self.name, row_id  # noqa: S608 - fixed table/field names; values are bound
        )
        return _row(data) if data is not None else None

    async def put(self, row: dict[str, Any]) -> dict[str, Any]:
        """Insert or replace a row (by its id), then drop rows past the cap."""
        if not use_cloud():
            rows = [r for r in self._load() if r.get("id") != row["id"]]
            rows.append(row)
            self._dump(rows)
            return row
        await _sql(
            "execute",
            f"insert into {TABLE} (collection, id, data, updated_at) values ($1, $2, $3::jsonb, now()) "  # noqa: S608 - fixed table/field names; values are bound
            "on conflict (collection, id) do update set data = excluded.data, updated_at = now()",
            self.name,
            row["id"],
            json.dumps(row, ensure_ascii=False),
        )
        await _sql(
            "execute",
            f"delete from {TABLE} where collection = $1 and id in (select id from {TABLE} "  # noqa: S608 - fixed table/field names; values are bound
            f"where collection = $1 order by data->>'{self.order}' desc nulls last offset $2)",
            self.name,
            self.cap,
        )
        return row

    async def delete(self, row_id: str) -> bool:
        if not use_cloud():
            rows = self._load()
            kept = [r for r in rows if r.get("id") != row_id]
            if len(kept) == len(rows):
                return False
            self._dump(kept)
            return True
        status = await _sql(
            "execute", f"delete from {TABLE} where collection = $1 and id = $2", self.name, row_id  # noqa: S608 - fixed table/field names; values are bound
        )
        return status != "DELETE 0"

    async def clear(self) -> None:
        if not use_cloud():
            write_json(self.file, [])
            return
        await _sql("execute", f"delete from {TABLE} where collection = $1", self.name)  # noqa: S608 - fixed table/field names; values are bound

    async def claim(self, row_id: str, field: str, frm: str, to: str) -> dict[str, Any] | None:
        """Atomically move a row's `field` from `frm` to `to`; None if it was not `frm`.

        Two people pressing Approve at the same moment can't both run the action.
        """
        if not use_cloud():
            rows = self._load()
            for r in rows:
                if r.get("id") == row_id and r.get(field) == frm:
                    r[field] = to
                    self._dump(rows)
                    return r
            return None
        data = await _sql(
            "fetchval",
            f"update {TABLE} set data = jsonb_set(data, $3::text[], to_jsonb($5::text)), updated_at = now() "  # noqa: S608 - fixed table/field names; values are bound
            "where collection = $1 and id = $2 and data->>$4 = $6 returning data",
            self.name,
            row_id,
            [field],
            field,
            to,
            frm,
        )
        return _row(data) if data is not None else None


MEMORY = Collection("brain_memory", "memory.json", 500)
CHATS = Collection("brain_chats", "chats.json", 200)
ACTIVITY = Collection("agent_activity", "activity.json", 1000, order="ended")
APPROVALS = Collection("agent_approvals", "approvals.json", 300)
# One row per Claude call: tokens and dollars per model (Settings > Usage & cost).
USAGE = Collection("ai_usage", "usage.json", 5000)
# Team-wide agent settings, one row per agent key (e.g. the Reply Agent's reply_mode).
AGENT_SETTINGS = Collection("agent_settings", "agent_settings.json", 50)
# Claude connector (app/api/mcp.py): one row per sign-in code (used once) and per signed-in Claude session.
MCP_CODES = Collection("mcp_codes", "mcp_codes.json", 500)
MCP_SESSIONS = Collection("mcp_sessions", "mcp_sessions.json", 500)
