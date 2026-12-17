"""Google connector: sign-in state, tokens, Sheets, Gmail and Calendar (mock transport, nothing sent)."""

from __future__ import annotations

import base64
import json
import time
from collections.abc import Iterator
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import pytest

from app.connectors import ConnectorError, google
from app.local_data import read_json, write_json
from app.settings import get_settings

_RealAsyncClient = httpx.AsyncClient
ALL_SCOPES = " ".join(google.SCOPES)


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for k in (
        "GOOGLE_OAUTH_CLIENT_ID",
        "GOOGLE_OAUTH_CLIENT_SECRET",
        "SESSION_SECRET",
        "OUTBOUND_SEND_ENABLED",
    ):
        monkeypatch.delenv(k, raising=False)
    google._used.clear()
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _client(monkeypatch: pytest.MonkeyPatch, **extra: str) -> None:
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "cid.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "csecret")
    for k, v in extra.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()


def _route(monkeypatch: pytest.MonkeyPatch, handler: Any) -> list[httpx.Request]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: _RealAsyncClient(transport=httpx.MockTransport(record), **kw)
    )
    return seen


def _down(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("no route", request=request)


def _connected(scopes: str = ALL_SCOPES, *, fresh: bool = True) -> None:
    write_json(
        google.TOKEN_FILE,
        {
            "email": "me@example.com",
            "refresh_token": "r-tok",
            "access_token": "a-tok",
            "expires_at": time.time() + (3600 if fresh else -10),
            "scopes": scopes,
        },
    )


def _b64(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode()).decode().rstrip("=")


# ---------------------------------------------------------------- status and sign-in state


def test_status_when_nothing_is_set_up() -> None:
    st = google.status()
    assert st["configured"] is False and st["connected"] is False
    assert st["services"] == {"gmail": False, "calendar": False, "sheets": False}


def test_consent_url_needs_a_client() -> None:
    with pytest.raises(ConnectorError, match="client ID and secret"):
        google.consent_url("/settings")


def test_consent_url_round_trips_through_take_state_once(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)
    url = google.consent_url("/integrations", "https://app.example/cb")
    q = parse_qs(urlparse(url).query)
    assert q["client_id"] == ["cid.apps.googleusercontent.com"]
    assert q["redirect_uri"] == ["https://app.example/cb"]
    assert q["access_type"] == ["offline"]
    state = q["state"][0]
    assert google.take_state(state) == ("/integrations", "https://app.example/cb")
    assert google.take_state(state) is None  # a replayed callback link is refused


def test_take_state_refuses_forged_and_foreign_states(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch, SESSION_SECRET="one-secret")
    state = parse_qs(urlparse(google.consent_url("/x")).query)["state"][0]
    assert google.take_state("not-a-state") is None
    monkeypatch.setenv("SESSION_SECRET", "another-secret")
    get_settings.cache_clear()
    assert google.take_state(state) is None


def test_take_state_without_nonce_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)
    assert google.take_state(google._signer().dumps({"back": "/"})) is None


def test_take_state_defaults_and_expired_nonces_are_forgotten(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)
    google._used["old"] = time.time() - 1
    got = google.take_state(google._signer().dumps({"n": "abc"}))
    assert got == ("/", get_settings().GOOGLE_OAUTH_REDIRECT_URI)
    assert "old" not in google._used


# ---------------------------------------------------------------- finishing sign-in, refresh, disconnect


async def test_finish_sign_in_saves_the_token_and_email(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)

    def handler(r: httpx.Request) -> httpx.Response:
        if r.url.host == "oauth2.googleapis.com":
            form = parse_qs(r.content.decode())
            assert form["grant_type"] == ["authorization_code"] and form["client_secret"] == ["csecret"]
            body = {"access_token": "a1", "refresh_token": "r1", "expires_in": 3600, "scope": ALL_SCOPES}
            return httpx.Response(200, json=body)
        return httpx.Response(200, json={"email": "Founder@Example.com"})

    _route(monkeypatch, handler)
    st = await google.finish_sign_in("code-1")
    assert st["connected"] is True and st["email"] == "Founder@Example.com"
    assert all(st["services"].values())
    assert read_json(google.TOKEN_FILE, {})["refresh_token"] == "r1"


async def test_finish_sign_in_keeps_going_when_userinfo_is_down(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)

    def handler(r: httpx.Request) -> httpx.Response:
        if r.url.host == "oauth2.googleapis.com":
            return httpx.Response(200, json={"access_token": "a", "refresh_token": "r"})
        raise httpx.ConnectError("down", request=r)

    _route(monkeypatch, handler)
    st = await google.finish_sign_in("c")
    assert st["connected"] is True and st["email"] is None


async def test_finish_sign_in_without_offline_access_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)
    _route(monkeypatch, lambda _r: httpx.Response(200, json={"access_token": "a"}))
    with pytest.raises(ConnectorError, match="offline access"):
        await google.finish_sign_in("c")
    assert read_json(google.TOKEN_FILE, {}) == {}


@pytest.mark.parametrize(
    ("handler", "msg"),
    [
        (lambda _r: httpx.Response(400, text="invalid_grant"), r"refused the sign-in \(400\)"),
        (_down, "reached"),
    ],
)
async def test_token_errors_are_readable(monkeypatch: pytest.MonkeyPatch, handler: Any, msg: str) -> None:
    _client(monkeypatch)
    _route(monkeypatch, handler)
    with pytest.raises(ConnectorError, match=msg):
        await google.finish_sign_in("c")


async def test_expired_access_token_is_refreshed_and_saved(monkeypatch: pytest.MonkeyPatch) -> None:
    _client(monkeypatch)
    _connected(fresh=False)

    def handler(r: httpx.Request) -> httpx.Response:
        if r.url.host == "oauth2.googleapis.com":
            assert parse_qs(r.content.decode())["grant_type"] == ["refresh_token"]
            return httpx.Response(200, json={"access_token": "new-a", "expires_in": 3600})
        assert r.headers["authorization"] == "Bearer new-a"
        return httpx.Response(200, json={"properties": {"title": "Leads"}})

    _route(monkeypatch, handler)
    assert (await google.sheet_info("sheet1"))["properties"]["title"] == "Leads"
    assert read_json(google.TOKEN_FILE, {})["access_token"] == "new-a"


async def test_not_connected_and_removed_client_are_explained() -> None:
    with pytest.raises(ConnectorError, match="not connected"):
        await google.read_range("s", "A1:B2")
    _connected(fresh=False)
    with pytest.raises(ConnectorError, match="was removed"):
        await google.read_range("s", "A1:B2")


async def test_disconnect_revokes_and_forgets_even_if_google_is_down(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    seen = _route(monkeypatch, _down)
    await google.disconnect()
    assert seen and seen[0].url.path == "/revoke"
    assert google.status()["connected"] is False


async def test_disconnect_when_not_connected_sends_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    seen = _route(monkeypatch, lambda _r: httpx.Response(200))
    await google.disconnect()
    assert seen == []


# ---------------------------------------------------------------- API calls


async def test_service_not_in_the_sign_in_is_refused_before_calling(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected(scopes="openid email https://www.googleapis.com/auth/spreadsheets")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={}))
    with pytest.raises(ConnectorError, match="Gmail is not allowed"):
        await google.gmail_search("x")
    assert seen == []


@pytest.mark.parametrize(
    ("handler", "msg"),
    [(lambda _r: httpx.Response(403, text="forbidden"), "answered 403"), (_down, "could not be reached")],
)
async def test_api_errors_name_the_service(monkeypatch: pytest.MonkeyPatch, handler: Any, msg: str) -> None:
    _connected()
    _route(monkeypatch, handler)
    with pytest.raises(ConnectorError, match=f"Google Sheets {msg}"):
        await google.read_range("s", "A1")


async def test_empty_answer_becomes_an_empty_dict(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    _route(monkeypatch, lambda _r: httpx.Response(204))
    assert await google.read_range("s", "A1") == {}


async def test_append_row_posts_one_row(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"updates": {"updatedRows": 1}}))
    out = await google.append_row("sid", "Sheet1!A:C", ["a", 2, True])
    assert out["updates"]["updatedRows"] == 1
    req = seen[0]
    assert req.method == "POST"
    assert req.url.raw_path.decode().startswith("/v4/spreadsheets/sid/values/Sheet1%21A%3AC:append")
    assert req.url.params["valueInputOption"] == "USER_ENTERED"
    assert json.loads(req.content) == {"values": [["a", 2, True]]}


async def test_gmail_search_and_read(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    headers = [
        {"name": "From", "value": "lead@acme.com"},
        {"name": "Subject", "value": "Re: hello"},
        {"name": "Message-ID", "value": "<m1@acme>"},
    ]
    payload = {
        "headers": headers,
        "mimeType": "multipart/alternative",
        "parts": [
            {"mimeType": "text/html", "body": {"data": _b64("<b>hi</b>")}},
            {
                "mimeType": "multipart/mixed",
                "parts": [{"mimeType": "text/plain", "body": {"data": _b64("hi")}}],
            },
        ],
    }

    def handler(r: httpx.Request) -> httpx.Response:
        if r.url.path.endswith("/messages"):
            assert r.url.params["maxResults"] == "25" and r.url.params["q"] == "from:acme"
            return httpx.Response(200, json={"messages": [{"id": "m1"}]})
        full = r.url.params.get("format") == "full"
        body = {
            "id": "m1",
            "threadId": "t1",
            "snippet": "hi…",
            "payload": payload if full else {"headers": headers},
        }
        return httpx.Response(200, json=body)

    _route(monkeypatch, handler)
    found = await google.gmail_search("from:acme", limit=500)
    assert found == [
        {
            "id": "m1",
            "thread_id": "t1",
            "from": "lead@acme.com",
            "to": None,
            "subject": "Re: hello",
            "date": None,
            "snippet": "hi…",
            "labels": [],
        }
    ]
    msg = await google.gmail_read("m1")
    assert msg["body"] == "hi" and msg["message_id_header"] == "<m1@acme>"


async def test_gmail_read_falls_back_to_the_snippet(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "m", "snippet": "short", "payload": {}}))
    assert (await google.gmail_read("m"))["body"] == "short"


async def test_gmail_send_is_blocked_while_sending_is_off(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={}))
    with pytest.raises(ConnectorError, match="Sending is switched off"):
        await google.gmail_send("lead@acme.com", "Hi", "Body")
    assert seen == []


async def test_gmail_send_builds_a_threaded_reply_when_sending_is_on(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "true")
    get_settings.cache_clear()
    _connected()
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "sent"}))
    out = await google.gmail_send("a@b.com", "Re: x", "Thanks", thread_id="t1", in_reply_to="<m1@x>")
    assert out == {"id": "sent"}
    body = json.loads(seen[0].content)
    raw = base64.urlsafe_b64decode(body["raw"]).decode()
    assert body["threadId"] == "t1" and "In-Reply-To: <m1@x>" in raw and "To: a@b.com" in raw


async def test_calendar_events_are_flattened_and_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    _connected()
    items = [
        {
            "id": "e1",
            "summary": "Call",
            "start": {"dateTime": "2026-12-18T10:00:00Z"},
            "end": {"date": "2026-12-18"},
            "attendees": [{"email": "x@y.com"}],
            "htmlLink": "https://cal/e1",
        },
        {"id": "e2"},
    ]
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"items": items}))
    events = await google.calendar_events(days=400, limit=1000)
    assert events[0] == {
        "id": "e1",
        "summary": "Call",
        "start": "2026-12-18T10:00:00Z",
        "end": "2026-12-18",
        "attendees": ["x@y.com"],
        "link": "https://cal/e1",
    }
    assert events[1]["start"] is None and events[1]["attendees"] == []
    assert seen[0].url.params["maxResults"] == "100"


async def test_calendar_invites_need_sending_but_private_events_do_not(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _connected()
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "ev"}))
    with pytest.raises(ConnectorError, match="Sending is switched off"):
        await google.calendar_create_event(
            "Demo", "2026-12-20T10:00:00Z", "2026-12-20T10:30:00Z", ["l@a.com"]
        )
    assert seen == []
    await google.calendar_create_event("Focus", "2026-12-20T10:00:00Z", "2026-12-20T11:00:00Z", [])
    assert seen[0].url.params["sendUpdates"] == "none"
