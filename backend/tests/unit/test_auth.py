"""Sign-in checks: whose Supabase token it is and what they may do (mock transport, no real Supabase)."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import time

import httpx
import pytest
from fastapi import HTTPException
from starlette.requests import Request

from app import auth
from app.settings import get_settings
from app.shared_store import StoreError

_RealAsyncClient = httpx.AsyncClient
ENV = (
    "SUPABASE_URL",
    "VITE_SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "ADMIN_EMAILS",
    "APPROVER_EMAILS",
    "DATABASE_URL",
)


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for k in ENV:
        monkeypatch.delenv(k, raising=False)
    auth._tokens.clear()
    get_settings.cache_clear()
    yield
    auth._tokens.clear()
    get_settings.cache_clear()


def _env(monkeypatch: pytest.MonkeyPatch, **env: str) -> None:
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()


def _supabase(monkeypatch: pytest.MonkeyPatch, handler: Any) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: _RealAsyncClient(transport=httpx.MockTransport(record), **kw)
    )
    return seen


def _request(headers: dict[str, str] | None = None, host: str = "203.0.113.9") -> Request:
    raw = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    return Request({"type": "http", "headers": raw, "client": (host, 1234), "method": "GET", "path": "/"})


REF = "abcdefghijklmnopqrst"


# ---------------------------------------------------------------- the Supabase project address


def test_supabase_url_prefers_the_setting_then_the_website_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, VITE_SUPABASE_URL="https://web.supabase.co/")
    assert auth.supabase_url(get_settings()) == "https://web.supabase.co"
    _env(monkeypatch, SUPABASE_URL="https://own.supabase.co")
    assert auth.supabase_url(get_settings()) == "https://own.supabase.co"


@pytest.mark.parametrize(
    "db",
    [
        f"postgresql://postgres.{REF}:pw@aws-0-eu.pooler.supabase.com:6543/postgres",
        f"postgresql://postgres:pw@db.{REF}.supabase.co:5432/postgres",
    ],
)
def test_supabase_url_is_worked_out_from_the_database_address(
    monkeypatch: pytest.MonkeyPatch, db: str
) -> None:
    _env(monkeypatch, DATABASE_URL=db)
    assert auth.supabase_url(get_settings()) == f"https://{REF}.supabase.co"


def test_supabase_url_unknown_for_other_databases(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, DATABASE_URL="postgresql+asyncpg://ff:ff@localhost:5432/ff")
    assert auth.supabase_url(get_settings()) is None


# ---------------------------------------------------------------- checking a token


async def test_valid_token_is_checked_once_then_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co", ADMIN_EMAILS="boss@ff.com")
    seen = _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "Boss@FF.com"}))
    assert await auth._verify("tok", "anon") == ("boss@ff.com", True)
    assert await auth._verify("tok", "anon") == ("boss@ff.com", True)
    assert len(seen) == 1
    assert seen[0].headers["authorization"] == "Bearer tok" and seen[0].headers["apikey"] == "anon"
    assert "tok" not in auth._tokens  # cached by hash, never the raw token


async def test_cache_is_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co")
    auth._tokens.update({str(i): (0.0, "x", False) for i in range(501)})
    _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "a@b.com"}))
    await auth._verify("t", "anon")
    assert len(auth._tokens) == 1


@pytest.mark.parametrize(
    ("answer", "code", "msg"),
    [
        (lambda _r: httpx.Response(401, json={}), 401, "expired"),
        (lambda _r: httpx.Response(200, json={"email": ""}), 401, "no email"),
        (lambda r: (_ for _ in ()).throw(httpx.ConnectError("x", request=r)), 503, "could not be reached"),
    ],
)
async def test_bad_tokens_and_outages(
    monkeypatch: pytest.MonkeyPatch, answer: Any, code: int, msg: str
) -> None:
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co")
    _supabase(monkeypatch, answer)
    with pytest.raises(HTTPException) as e:
        await auth._verify("t", "anon")
    assert e.value.status_code == code and msg in str(e.value.detail)


async def test_team_list_outage_is_a_503_and_not_remembered(monkeypatch: pytest.MonkeyPatch) -> None:
    """A busy database used to be cached as "not on the team list" for 5 minutes: real members got 403s."""
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co")
    _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "member@ff.com"}))
    monkeypatch.setattr(auth, "use_cloud", lambda: True)
    up = {"now": False}

    async def sql(*_a: Any) -> Any:
        if not up["now"]:
            raise StoreError("too many clients")
        return True

    monkeypatch.setattr(auth, "_sql", sql)
    with pytest.raises(HTTPException) as e:
        await auth._verify("t", "anon")
    assert e.value.status_code == 503 and not auth._tokens
    up["now"] = True
    assert await auth._verify("t", "anon") == ("member@ff.com", True)  # asked again, not a cached "no"


async def test_a_no_is_kept_briefly(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co")
    _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "new@ff.com"}))

    async def no(*_a: Any) -> Any:
        return False

    monkeypatch.setattr(auth, "_sql", no)
    assert await auth._verify("t", "anon") == ("new@ff.com", False)
    ((expires, _, _),) = auth._tokens.values()
    assert expires - time.time() <= auth.NOT_MEMBER_TTL_S


async def test_unknown_project_is_a_503_not_a_pass(monkeypatch: pytest.MonkeyPatch) -> None:
    seen = _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "a@b.com"}))
    with pytest.raises(HTTPException) as e:
        await auth._verify("t", None)
    assert e.value.status_code == 503 and seen == []


async def test_members_table_outage_counts_as_not_a_member(monkeypatch: pytest.MonkeyPatch) -> None:
    async def down(*_a: Any) -> Any:
        raise StoreError("down")

    monkeypatch.setattr(auth, "_sql", down)
    assert await auth.is_member("stranger@x.com") is False


async def test_strict_membership_raises_on_outage_in_cloud_mode(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    async def down(*a: Any) -> Any:
        calls.append(a[1])
        raise StoreError("down")

    monkeypatch.setattr(auth, "_sql", down)
    monkeypatch.setattr(auth, "use_cloud", lambda: True)
    with pytest.raises(StoreError):
        await auth.is_member("someone@x.com", strict=True)
    assert calls


async def test_members_table_row_makes_a_member(monkeypatch: pytest.MonkeyPatch) -> None:
    async def yes(*_a: Any) -> Any:
        return True

    monkeypatch.setattr(auth, "_sql", yes)
    assert await auth.is_member("Row@X.com") is True


# ---------------------------------------------------------------- who is calling


async def test_bearer_roles(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(
        monkeypatch,
        SUPABASE_URL="https://p.supabase.co",
        SUPABASE_ANON_KEY="anon",
        ADMIN_EMAILS="admin@ff.com",
        APPROVER_EMAILS="appr@ff.com",
    )
    emails = {"A": "admin@ff.com", "B": "appr@ff.com"}
    _supabase(
        monkeypatch, lambda r: httpx.Response(200, json={"email": emails[r.headers["authorization"][-1]]})
    )
    admin = await auth.current_user(_request({"Authorization": "Bearer A"}))
    approver = await auth.current_user(_request({"Authorization": "bearer   B"}))
    assert (admin.admin, admin.approver) == (True, True)
    assert (approver.admin, approver.approver) == (False, True)
    assert await auth.require_approver(approver) is approver
    with pytest.raises(HTTPException) as e:
        await auth.require_admin(approver)
    assert e.value.status_code == 403


async def test_signed_in_stranger_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SUPABASE_URL="https://p.supabase.co", SUPABASE_ANON_KEY="anon")

    async def no(*_a: Any) -> Any:
        return False

    monkeypatch.setattr(auth, "_sql", no)
    _supabase(monkeypatch, lambda _r: httpx.Response(200, json={"email": "x@evil.com"}))
    with pytest.raises(HTTPException) as e:
        await auth.current_user(_request({"Authorization": "Bearer t"}))
    assert e.value.status_code == 403 and "not on the team list" in e.value.detail


async def test_no_token_from_outside_is_refused_but_this_computer_is_admin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with pytest.raises(HTTPException) as e:
        await auth.current_user(_request())
    assert e.value.status_code == 401
    local = _request(host="127.0.0.1")
    assert await auth.current_user(local) is auth.LOCAL_USER
    assert local.state.user is auth.LOCAL_USER


async def test_this_computer_rule_is_off_on_vercel(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth, "ON_VERCEL", True)
    with pytest.raises(HTTPException):
        await auth.current_user(_request(host="127.0.0.1"))


async def test_viewer_is_not_an_approver() -> None:
    viewer = auth.User("v@ff.com", admin=False, approver=False)
    assert await auth.require_member(viewer) is viewer
    with pytest.raises(HTTPException) as e:
        await auth.require_approver(viewer)
    assert e.value.status_code == 403
