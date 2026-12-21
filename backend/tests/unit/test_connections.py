from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.connectors import ConnectorError, instantly
from app.settings import get_settings

SECRET = "sk-test-not-a-real-key"


def _client(monkeypatch: pytest.MonkeyPatch, **env: str) -> TestClient:
    for k in ("ANTHROPIC_API_KEY", "INSTANTLY_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    from app.api.main import create_app

    return TestClient(create_app())


def test_campaigns_need_instantly_key(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch).get("/api/connections/instantly/campaigns")
    assert r.status_code == 409
    assert "Integrations page" in r.json()["detail"]


def test_campaigns_follow_pages_sort_and_name_statuses(monkeypatch: pytest.MonkeyPatch) -> None:
    pages = {
        None: {"items": [{"id": "b", "name": "Zeta NYC", "status": 1}], "next_starting_after": "b"},
        "b": {
            "items": [{"id": "a", "name": "alpha SF", "status": 2}, {"name": "no id"}],
            "next_starting_after": None,
        },
    }
    seen: list[Any] = []

    async def fake(search: Any = None, limit: int = 50, starting_after: Any = None) -> Any:
        seen.append(starting_after)
        return pages[starting_after]

    monkeypatch.setattr(instantly, "list_campaigns", fake)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/campaigns")
    assert r.status_code == 200
    assert r.json() == [
        {"id": "a", "name": "alpha SF", "status": "Paused"},
        {"id": "b", "name": "Zeta NYC", "status": "Active"},
    ]
    assert seen == [None, "b"]
    assert SECRET not in r.text


def test_campaigns_report_instantly_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken(**_: Any) -> Any:
        raise ConnectorError("Instantly answered 401: bad key")

    monkeypatch.setattr(instantly, "list_campaigns", broken)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/campaigns")
    assert r.status_code == 502
    assert "401" in r.json()["detail"]


def test_instantly_test_counts_campaigns(monkeypatch: pytest.MonkeyPatch) -> None:
    async def one(**_: Any) -> Any:
        return {"items": [{"id": "x", "name": "Only", "status": 0}]}

    monkeypatch.setattr(instantly, "list_campaigns", one)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).post("/api/connections/instantly/test")
    assert r.json() == {"ok": True, "detail": "Key works. 1 campaign found."}


def test_claude_test_without_key_spends_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch).post("/api/connections/claude/test")
    assert r.status_code == 200
    assert r.json() == {"ok": False, "detail": "No Claude key is saved."}


def test_unknown_service_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _client(monkeypatch).post("/api/connections/luma/test").status_code == 422


# ---------------------------------------------------------------- dashboard overview (read-only)

ANALYTICS = [
    {
        "campaign_name": "lookalike 1",
        "campaign_id": "c1",
        "campaign_status": 1,
        "leads_count": 1785,
        "contacted_count": 1014,
        "emails_sent_count": 1987,
        "reply_count": 2,
        "reply_count_unique": 1,
        "reply_count_automatic_unique": 7,
        "bounced_count": 19,
        "total_opportunities": 0,
        "open_count_unique": "3",
    },
    {"campaign_id": "c9", "campaign_name": "Only in analytics", "campaign_status": 3, "emails_sent_count": 5},
    {"campaign_id": "", "emails_sent_count": 99},
    "not a row",
]
DAILY = [
    {
        "date": "2026-12-16",
        "sent": 994,
        "contacted": 994,
        "new_leads_contacted": 994,
        "replies": 1,
        "unique_replies": 1,
        "replies_automatic": 5,
        "unique_replies_automatic": 5,
        "opportunities": 1,
    },
    {"date": "2026-12-10", "sent": 962, "replies": 3, "unique_replies": 3, "opportunities": None},
    {"date": "1999-01-01", "sent": 1},
    {"date": "bad", "sent": 1},
]


EMAILS = [
    {
        "id": "e1",
        "timestamp_email": "2026-12-17T16:29:04.000Z",
        "subject": "Automatic reply: visitors",
        "from_address_email": "ooo@lead.com",
        "campaign_id": "c1",
        "body": {"text": "\n\n", "html": "<html><style>p{}</style><p>I am away &amp; back Monday</p></html>"},
        "is_unread": 0,
    },
    {
        "id": "e2",
        "timestamp_email": "2026-12-17T18:00:00.000Z",
        "subject": "Re: Jan 27 dinner",
        "from_address_email": "founder@acme.com",
        "campaign_id": "c1",
        "body": {"text": "Yes,   I'd love to come.\nSend the link."},
        "is_unread": 1,
    },
    {"subject": "no id, skipped"},
]


@pytest.fixture
def overview(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    from app.api import connections, outreach

    connections._overview_cache.clear()
    outreach.forget()
    monkeypatch.setattr(outreach, "_names", (0.0, {}))
    calls: dict[str, Any] = {"analytics": 0, "daily": []}

    async def listed(search: Any = None, limit: int = 50, starting_after: Any = None) -> Any:
        return {
            "items": [
                {"id": "c1", "name": "lookalike 1", "status": 1},
                {"id": "c2", "name": "Draft one", "status": 0},
            ]
        }

    async def analytics(**_: Any) -> Any:
        calls["analytics"] += 1
        return ANALYTICS

    async def emails(params: dict[str, Any], **_: Any) -> Any:
        calls["emails"] = params
        return {"items": EMAILS if params.get("email_type") == "received" else []}

    async def daily(**kw: Any) -> Any:
        calls["daily"].append(kw)
        return {"result": DAILY}

    monkeypatch.setattr(instantly, "list_campaigns", listed)
    monkeypatch.setattr(instantly, "campaign_analytics", analytics)
    monkeypatch.setattr(instantly, "daily_analytics", daily)
    monkeypatch.setattr(instantly, "email_page", emails)

    async def totals() -> Any:
        return calls.get("totals", {"total_meeting_booked": 3, "total_opportunities": 7})

    monkeypatch.setattr(instantly, "analytics_overview", totals)
    return calls


def test_overview_carries_instantlys_meetings_booked(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    c = _client(monkeypatch, INSTANTLY_API_KEY=SECRET)
    assert c.get("/api/connections/instantly/overview").json()["meetings_booked"] == 3


def test_overview_shows_unknown_meetings_rather_than_zero(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    async def broken() -> Any:
        raise ConnectorError("Instantly is busy")

    monkeypatch.setattr(instantly, "analytics_overview", broken)
    body = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview").json()
    assert body["meetings_booked"] is None and body["campaigns"]  # the rest still shows


def test_overview_without_a_meetings_field_is_unknown(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    overview["totals"] = {"total_opportunities": 7}
    body = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview").json()
    assert body["meetings_booked"] is None


def test_overview_needs_instantly(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch).get("/api/connections/instantly/overview")
    assert r.status_code == 409


def test_overview_merges_campaigns_and_numbers(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview?days=3650")
    assert r.status_code == 422  # range capped
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview?days=730")
    assert r.status_code == 200
    body = r.json()
    by_id = {c["id"]: c for c in body["campaigns"]}
    assert set(by_id) == {"c1", "c2", "c9"}
    c1 = by_id["c1"]
    assert (
        c1["status"],
        c1["leads"],
        c1["sent"],
        c1["replies"],
        c1["auto_replies"],
        c1["bounces"],
        c1["opened"],
    ) == (
        "Active",
        1785,
        1987,
        1,
        7,
        19,
        3,
    )
    assert by_id["c2"]["sent"] == 0 and by_id["c2"]["status"] == "Draft"
    assert by_id["c9"]["status"] == "Completed"
    days = body["daily"]
    assert [d["day"] for d in days] == [
        "2026-12-10",
        "2026-12-16",
    ]  # sorted, out-of-range and bad dates dropped
    assert days[1]["replies"] == 1 and days[1]["auto_replies"] == 5 and days[0]["opportunities"] == 0
    assert (
        overview["daily"][0]["start_date"] == body["start"]
        and overview["daily"][0]["end_date"] == body["end"]
    )
    assert SECRET not in r.text


def test_overview_is_cached_until_refresh(monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]) -> None:
    c = _client(monkeypatch, INSTANTLY_API_KEY=SECRET)
    c.get("/api/connections/instantly/overview")
    c.get("/api/connections/instantly/overview")
    assert overview["analytics"] == 1
    c.get("/api/connections/instantly/overview?refresh=true")
    assert overview["analytics"] == 2


def test_overview_reports_instantly_errors(monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]) -> None:
    async def broken(**_: Any) -> Any:
        raise ConnectorError("Instantly answered 429: slow down")

    monkeypatch.setattr(instantly, "daily_analytics", broken)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview")
    assert r.status_code == 502 and "429" in r.json()["detail"]


async def test_daily_analytics_calls_the_daily_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx

    seen: list[httpx.Request] = []
    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: real(
            transport=httpx.MockTransport(lambda r: seen.append(r) or httpx.Response(200, json=[])), **kw
        ),
    )
    monkeypatch.setenv("INSTANTLY_API_KEY", SECRET)
    get_settings.cache_clear()
    await instantly.daily_analytics(start_date="2026-12-01", end_date="2026-12-17")
    assert seen[0].url.path.endswith("/campaigns/analytics/daily")
    assert seen[0].url.params["start_date"] == "2026-12-01" and "campaign_id" not in seen[0].url.params


def test_overview_includes_newest_replies(monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]) -> None:
    body = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview").json()
    assert overview["emails"]["email_type"] == "received"
    replies = body["replies"]
    assert [r["id"] for r in replies] == ["e2", "e1"]  # newest first, rows without an id dropped
    assert replies[0]["preview"] == "Yes, I'd love to come. Send the link."
    assert (
        replies[0]["campaign_name"] == "lookalike 1"
        and replies[0]["unread"] is True
        and replies[0]["auto"] is False
    )
    assert replies[1]["auto"] is True and replies[1]["preview"] == "I am away & back Monday"
    assert body["replies_error"] is None


def test_numbers_still_show_when_replies_fail(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    async def broken(_params: dict[str, Any], **_: Any) -> Any:
        raise ConnectorError("Instantly answered 403: no access to emails")

    monkeypatch.setattr(instantly, "email_page", broken)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/overview")
    assert r.status_code == 200
    assert r.json()["replies"] == [] and "403" in r.json()["replies_error"]
    assert r.json()["campaigns"]


def test_contacted_means_people_not_emails() -> None:
    """Instantly's contacted_count equals emails sent; reply rates need people (new_leads_contacted_count)."""
    from app.api import connections as conn

    row = {
        "campaign_id": "c1",
        "campaign_name": "Apollo",
        "leads_count": 2965,
        "contacted_count": 10900,
        "emails_sent_count": 10900,
        "new_leads_contacted_count": 2960,
        "completed_count": 2539,
    }
    (c,) = conn._campaign_stats([], [row])
    assert (c.contacted, c.sent, c.completed) == (2960, 10900, 2539)
    (old,) = conn._campaign_stats([], [{"campaign_id": "c2", "contacted_count": 50}])
    assert old.contacted == 50  # older rows without the people count still work


def test_a_new_server_instance_answers_from_the_saved_overview(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    from app.api import connections

    c = _client(monkeypatch, INSTANTLY_API_KEY=SECRET)
    first = c.get("/api/connections/instantly/overview").json()
    connections._overview_cache.clear()  # another serverless copy: nothing in its memory
    again = c.get("/api/connections/instantly/overview").json()
    assert overview["analytics"] == 1  # Instantly was asked once
    assert again["campaigns"] == first["campaigns"] and again["stale"] is False


def test_a_busy_instantly_shows_the_last_overview_instead_of_an_error(
    monkeypatch: pytest.MonkeyPatch, overview: dict[str, Any]
) -> None:
    from app.api import connections

    c = _client(monkeypatch, INSTANTLY_API_KEY=SECRET)
    first = c.get("/api/connections/instantly/overview").json()

    async def busy(**_: Any) -> Any:
        raise ConnectorError("Instantly is busy (too many requests this minute). Try again in a minute.")

    monkeypatch.setattr(instantly, "campaign_analytics", busy)
    connections._overview_cache.clear()
    r = c.get("/api/connections/instantly/overview?refresh=true")
    assert r.status_code == 200
    assert r.json()["stale"] is True and "busy" in r.json()["error"]
    assert r.json()["campaigns"] == first["campaigns"]
