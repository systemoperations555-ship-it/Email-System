"""The HTTP layer of the Instantly, Luma and Slack connectors, against a mock transport (nothing is sent)."""

from __future__ import annotations

import json
from collections.abc import Iterator
from typing import Any

import httpx
import pytest

from app.connectors import ConnectorError, instantly, luma, slack
from app.settings import get_settings

_RealAsyncClient = httpx.AsyncClient
KEYS = ("INSTANTLY_API_KEY", "LUMA_API_KEY", "SLACK_BOT_TOKEN", "OUTBOUND_SEND_ENABLED")


@pytest.fixture(autouse=True)
def _clean(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    for k in KEYS:
        monkeypatch.delenv(k, raising=False)
    get_settings.cache_clear()
    yield
    get_settings.cache_clear()


def _env(monkeypatch: pytest.MonkeyPatch, **env: str) -> None:
    for k, v in env.items():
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


# ---------------------------------------------------------------- Instantly


async def test_instantly_needs_a_key() -> None:
    with pytest.raises(ConnectorError, match="Instantly is not connected"):
        await instantly.get_campaign("c1")


async def test_instantly_sends_the_key_and_drops_empty_params(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"items": []}))
    assert await instantly.list_campaigns(search="", limit=500) == {"items": []}
    req = seen[0]
    assert req.headers["Authorization"] == "Bearer i-secret"
    assert str(req.url).startswith(get_settings().INSTANTLY_BASE_URL)
    assert dict(req.url.params) == {"limit": "100"}  # capped, and blank search left out


async def test_instantly_read_calls_build_the_right_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={}))
    await instantly.get_campaign("c1")
    await instantly.campaign_analytics("c1", start_date="2026-01-01")
    await instantly.list_emails(campaign_id="c1", limit=999)
    await instantly.list_emails(received_only=False)
    await instantly.list_leads(search="ada", limit=5)
    assert [(r.method, r.url.path.rsplit("/v2", 1)[-1]) for r in seen] == [
        ("GET", "/campaigns/c1"),
        ("GET", "/campaigns/analytics"),
        ("GET", "/emails"),
        ("GET", "/emails"),
        ("POST", "/leads/list"),
    ]
    assert dict(seen[1].url.params) == {"id": "c1", "start_date": "2026-01-01"}
    assert dict(seen[2].url.params) == {"campaign_id": "c1", "limit": "100", "email_type": "received"}
    assert "email_type" not in seen[3].url.params
    assert json.loads(seen[4].content) == {"search": "ada", "limit": 5}


async def test_instantly_pause_and_activate(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200))
    assert await instantly.pause_campaign("c1") == {}  # empty body
    await instantly.activate_campaign("c1")
    assert [r.url.path.rsplit("/", 1)[-1] for r in seen] == ["pause", "activate"]


async def test_instantly_errors_are_safe_to_show(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    _route(monkeypatch, lambda _r: httpx.Response(401, text="unauthorized " * 100))
    with pytest.raises(ConnectorError, match="Instantly answered 401") as exc:
        await instantly.get_campaign("c1")
    assert len(str(exc.value)) < 340 and "i-secret" not in str(exc.value)
    _route(monkeypatch, _down)
    with pytest.raises(ConnectorError, match=r"could not be reached \(ConnectError\)"):
        await instantly.get_campaign("c1")


async def test_reply_is_refused_while_sending_is_switched_off(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "e1"}))
    with pytest.raises(ConnectorError, match="Sending is switched off"):
        await instantly.reply_to_email("me@x.test", "u1", "Re: hi", "Hey")
    assert seen == []  # nothing left the process


async def test_reply_sends_when_switched_on(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret", OUTBOUND_SEND_ENABLED="true")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "e1"}))
    assert await instantly.reply_to_email("me@x.test", "u1", "Re: hi", "Hey") == {"id": "e1"}
    assert seen[0].url.path.endswith("/emails/reply")
    assert json.loads(seen[0].content) == {
        "eaccount": "me@x.test",
        "reply_to_uuid": "u1",
        "subject": "Re: hi",
        "body": {"text": "Hey", "html": "<div>Hey</div>"},
    }


async def test_set_email_unread_patches_the_email(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"id": "e1"}))
    await instantly.set_email_unread("e1", True)
    assert seen[0].method == "PATCH" and seen[0].url.path.endswith("/emails/e1")
    assert json.loads(seen[0].content) == {"is_unread": 1}


def test_reply_html_keeps_lines_blank_lines_and_links() -> None:
    got = instantly.text_to_html("Hi Steve,\r\n\nSee https://lu.ma/x?a=1&b=2.\n<Jeff>\n")
    assert got == (
        "<div>Hi Steve,</div><div><br /></div>"
        '<div>See <a href="https://lu.ma/x?a=1&amp;b=2">https://lu.ma/x?a=1&amp;b=2</a>.</div>'
        "<div>&lt;Jeff&gt;</div>"
    )


# ---------------------------------------------------------------- Luma


async def test_luma_needs_a_key() -> None:
    with pytest.raises(ConnectorError, match="Luma is not connected"):
        await luma.list_events()


async def test_luma_reads_events_and_guests(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, LUMA_API_KEY="l-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"entries": []}))
    assert await luma.list_events(limit=500) == {"entries": []}
    await luma.event_guests("evt-1", limit=10)
    assert seen[0].headers["x-luma-api-key"] == "l-secret"
    assert seen[0].url.path == "/v1/calendar/list-events"
    assert dict(seen[0].url.params) == {"pagination_limit": "100"}
    assert dict(seen[1].url.params) == {"event_api_id": "evt-1", "pagination_limit": "10"}


async def test_luma_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, LUMA_API_KEY="l-secret")
    _route(monkeypatch, lambda _r: httpx.Response(403, text="forbidden"))
    with pytest.raises(ConnectorError, match="Luma answered 403: forbidden"):
        await luma.list_events()
    _route(monkeypatch, _down)
    with pytest.raises(ConnectorError, match="Luma could not be reached"):
        await luma.list_events()


# ---------------------------------------------------------------- Slack


async def test_slack_needs_a_token() -> None:
    with pytest.raises(ConnectorError, match="Slack is not connected"):
        await slack.channels()


async def test_slack_lists_channels_and_history(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SLACK_BOT_TOKEN="xoxb-secret")
    replies = {
        "conversations.list": {
            "ok": True,
            "channels": [
                {"id": "C1", "name": "general", "is_member": True, "topic": {"value": "hi"}},
                {"id": "C2"},
            ],
        },
        "conversations.history": {
            "ok": True,
            "messages": [{"ts": "1", "user": "U1", "text": "x" * 3000}, {"ts": "2", "bot_id": "B1"}],
        },
    }
    seen = _route(monkeypatch, lambda r: httpx.Response(200, json=replies[r.url.path.rsplit("/", 1)[-1]]))
    assert await slack.channels(limit=999) == [
        {"id": "C1", "name": "general", "is_member": True, "topic": "hi"},
        {"id": "C2", "name": None, "is_member": None, "topic": None},
    ]
    msgs = await slack.history("C1", limit=500)
    assert len(msgs[0]["text"]) == 2000 and msgs[1] == {"ts": "2", "user": "B1", "text": ""}
    assert seen[0].headers["Authorization"] == "Bearer xoxb-secret"
    assert seen[0].url.params["limit"] == "200" and seen[1].url.params["limit"] == "100"


async def test_slack_posts_a_message(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SLACK_BOT_TOKEN="xoxb-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={"ok": True, "channel": "C1", "ts": "9"}))
    assert await slack.post_message("C1", "hello") == {"channel": "C1", "ts": "9"}
    assert seen[0].method == "POST" and json.loads(seen[0].content) == {"channel": "C1", "text": "hello"}


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(200, json={"ok": False, "error": "not_in_channel"}), "not_in_channel"),
        (httpx.Response(500), "500"),
    ],
)
async def test_slack_errors(monkeypatch: pytest.MonkeyPatch, response: httpx.Response, message: str) -> None:
    _env(monkeypatch, SLACK_BOT_TOKEN="xoxb-secret")
    _route(monkeypatch, lambda _r: response)
    with pytest.raises(ConnectorError, match=f"Slack refused conversations.list: {message}"):
        await slack.channels()


async def test_slack_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    _env(monkeypatch, SLACK_BOT_TOKEN="xoxb-secret")
    _route(monkeypatch, _down)
    with pytest.raises(ConnectorError, match="Slack could not be reached"):
        await slack.post_message("C1", "hi")


# ---------------------------------------------------------------- IDs can't walk out of their endpoint


@pytest.mark.parametrize("bad", ["../accounts", "../../api-keys", "a/b", "x?y=1", "c1#frag"])
async def test_instantly_ids_stay_one_path_segment(monkeypatch: pytest.MonkeyPatch, bad: str) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={}))
    await instantly.get_campaign(bad)
    await instantly.pause_campaign(bad)
    for req in seen:
        parts = req.url.raw_path.decode().split("?")[0].split("/")
        assert parts[-2:] in (["campaigns", parts[-1]], [parts[-2], "pause"]), req.url
        assert "/campaigns/" in req.url.raw_path.decode() and not req.url.query


@pytest.mark.parametrize("bad", ["..", ".", "", "  "])
async def test_dot_and_empty_ids_are_refused_before_sending(
    monkeypatch: pytest.MonkeyPatch, bad: str
) -> None:
    _env(monkeypatch, INSTANTLY_API_KEY="i-secret")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json={}))
    with pytest.raises(ConnectorError, match="not a valid ID"):
        await instantly.activate_campaign(bad)
    assert seen == []


def test_google_ids_stay_one_path_segment() -> None:
    from app.connectors import path_id

    assert path_id("../../drive/v3/files") == "..%2F..%2Fdrive%2Fv3%2Ffiles"
    assert path_id("Sheet1!A1:B2") == "Sheet1%21A1%3AB2"
    assert path_id(" 1AbC_d-9 ") == "1AbC_d-9"
