"""Small operational modules: process roles, Sentry scrubbing, the database health check, the DB session."""

from __future__ import annotations

from typing import Any

import pytest

from app import roles, sentry
from app.api import health
from app.settings import Settings, get_settings
from app.shared_store import StoreError

# ---------------------------------------------------------------- roles


@pytest.fixture
def started(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    calls: list[Any] = []
    monkeypatch.setattr(roles, "init_sentry", lambda s, role: calls.append(("sentry", role)))
    monkeypatch.setattr(roles.subprocess, "call", lambda cmd: calls.append(("call", cmd)) or 0)
    import uvicorn

    monkeypatch.setattr(uvicorn, "run", lambda app, **kw: calls.append(("uvicorn", app, kw)))
    return calls


def test_migrate_role_runs_alembic(started: list[Any]) -> None:
    assert roles.main(["x", "migrate"]) == 0
    cmd = started[-1][1]
    assert cmd[-3:] == ["alembic", "upgrade", "head"]


def test_web_is_the_default_role(started: list[Any]) -> None:
    assert roles.main(["x"]) == 0
    assert started[-1][0] == "uvicorn" and started[-1][1] == "app.api.main:app"
    assert ("sentry", "web") in started


@pytest.mark.parametrize("role", ["worker", "scheduler"])
def test_unbuilt_roles_exit_3(started: list[Any], role: str) -> None:
    assert roles.main(["x", role]) == 3


# ---------------------------------------------------------------- sentry


def test_scrub_redacts_secrets_and_drops_bodies() -> None:
    event = {
        "request": {
            "cookies": {"s": "1"},
            "data": {"email": "lead@acme.com"},
            "headers": {"Authorization": "Bearer t", "X-CSRF-Token": "c", "Accept": "json"},
        }
    }
    out = sentry._scrub(event, None)
    req = out["request"]
    assert "cookies" not in req and "data" not in req
    assert req["headers"] == {"Authorization": "<redacted>", "X-CSRF-Token": "<redacted>", "Accept": "json"}
    assert sentry._scrub("not a dict", None) == "not a dict"
    assert sentry._scrub({"request": {"headers": "x"}}, None) == {"request": {"headers": "x"}}


def test_sentry_is_off_without_a_dsn_and_never_sends_pii(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}
    monkeypatch.setattr(sentry.sentry_sdk, "init", lambda **kw: seen.update(kw))
    assert sentry.init_sentry(Settings(SENTRY_DSN=None), "web") is False
    assert seen == {}
    assert sentry.init_sentry(Settings(SENTRY_DSN="https://k@sentry.example/1"), "worker") is True
    assert seen["server_name"] == "worker" and seen["before_send"] is sentry._scrub
    assert seen["data_collection"]["user_info"] is False and seen["data_collection"]["http_bodies"] == []


# ---------------------------------------------------------------- /health/db


@pytest.mark.parametrize(
    ("url", "kind"),
    [
        (
            "postgresql://postgres.ref:pw@aws-0.pooler.supabase.com:6543/postgres",
            "supabase pooler (port 6543)",
        ),
        ("postgresql://u:pw@aws-0.pooler.supabase.com/postgres", "supabase pooler (port ?)"),
        ("postgresql://postgres:pw@db.abc123.supabase.co:5432/postgres", "supabase direct"),
        ("postgresql+asyncpg://ff:ff@localhost:5432/ff", "other postgres (host ends in localhost"),
        ("postgres://nohost", "no @host part"),
        ('"postgresql://x"', "starts with a quote"),
        ("DATABASE_URL=x", "contains the name DATABASE_URL"),
        ("a b", "contains spaces"),
        ("db.supabase.co", "has no postgresql://"),
        ("mysql", "not a postgres address"),
    ],
)
def test_database_kind_never_shows_the_password(url: str, kind: str) -> None:
    out = health._database_kind(url)
    assert kind in out
    assert "pw" not in out


async def test_health_db_reachable(monkeypatch: pytest.MonkeyPatch) -> None:
    async def count(*_a: Any) -> int:
        return 3

    monkeypatch.setattr(health, "_sql", count)
    out = await health.db()
    assert out["reachable"] is True and out["team_list_rows"] == 3


async def test_health_db_unreachable_names_the_cause(monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any) -> int:
        try:
            raise TimeoutError
        except TimeoutError as exc:
            raise StoreError("Shared storage (Supabase) is unreachable") from exc

    monkeypatch.setattr(health, "_sql", down)
    out = await health.db()
    assert out["reachable"] is False and out["cause"] == "TimeoutError"


async def test_health_db_error_without_cause(monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any) -> int:
        raise StoreError("no")

    monkeypatch.setattr(health, "_sql", down)
    out = await health.db()
    assert out["reachable"] is False and "cause" not in out


# ---------------------------------------------------------------- db session


class _Session:
    def __init__(self, log: list[str]) -> None:
        self.log = log

    async def __aenter__(self) -> _Session:
        return self

    async def __aexit__(self, *_a: Any) -> None:
        self.log.append("closed")

    async def commit(self) -> None:
        self.log.append("commit")

    async def rollback(self) -> None:
        self.log.append("rollback")


async def test_session_scope_commits_on_success_and_rolls_back_on_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.db import session as db

    log: list[str] = []
    monkeypatch.setattr(db, "get_sessionmaker", lambda: lambda: _Session(log))

    gen = db.session_scope()
    await gen.__anext__()
    with pytest.raises(StopAsyncIteration):
        await gen.__anext__()
    assert log == ["commit", "closed"]

    log.clear()
    gen = db.session_scope()
    await gen.__anext__()
    with pytest.raises(ValueError):
        await gen.athrow(ValueError("boom"))
    assert log == ["rollback", "closed"]


def test_engine_and_sessionmaker_are_built_once_without_connecting() -> None:
    from app.db import session as db

    db.get_engine.cache_clear()
    db.get_sessionmaker.cache_clear()
    get_settings.cache_clear()
    try:
        engine = db.get_engine()
        assert db.get_engine() is engine
        assert db.get_sessionmaker() is db.get_sessionmaker()
        assert engine.url.drivername == "postgresql+asyncpg"
    finally:
        db.get_engine.cache_clear()
        db.get_sessionmaker.cache_clear()
