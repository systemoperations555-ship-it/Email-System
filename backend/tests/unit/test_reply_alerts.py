"""Reply alerts: the Instantly webhook receiver, the workflow runner and turning alerts on and off."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.api import reply_alerts as ra
from app.connectors import ConnectorError, instantly, slack
from app.settings import get_settings

HOOK = "/api/hooks/instantly"
SECRET = "test-webhook-secret-not-real"

REPLY = {
    "event_type": "reply_received",
    "timestamp": "2026-12-18T10:00:00.000Z",
    "email_id": "em_1",
    "lead_email": "Founder@Acme.com",
    "campaign_id": "c1",
    "campaign_name": "JAN27 SF",
    "reply_subject": "Re: Jan 27 dinner",
    "reply_text": "Yes,  count me in.\nSend the link.",
    "firstName": "Dana",
    "companyName": "Acme",
    "unibox_url": "https://app.instantly.ai/unibox?x=1",
}

SLACK_STEP = {
    "id": "s1",
    "type": "slack",
    "config": {
        "channel": "#outbound",
        "message": "{{contact.first_name}} at {{contact.company}} replied: {{reply.text}}",
    },
}


def _wf(
    steps: list[dict[str, Any]], *, status: str = "published", campaign: str = "", wid: str = "wf_1"
) -> dict:
    trig = {"id": "t1", "type": "reply_received", "config": {"campaign": campaign}}
    return {"id": wid, "name": "Tell Slack", "status": status, "triggers": [trig], "steps": steps}


SYNCED: list[bool] = []  # follow-up syncs the webhook asked for


@pytest.fixture
def posted(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []

    async def fake_post(channel: str, text: str) -> dict:
        out.append((channel, text))
        return {"channel": channel, "ts": "1"}

    SYNCED.clear()

    async def fake_sync() -> None:
        SYNCED.append(True)

    monkeypatch.setattr(slack, "post_message", fake_post)
    monkeypatch.setattr(ra.outreach, "sync_after_reply", fake_sync)  # never reads the real Instantly
    monkeypatch.setattr(ra, "ENV_FILE", tmp_path / ".env")  # never the real backend/.env
    return out


def _client(monkeypatch: pytest.MonkeyPatch, secret: str | None = SECRET) -> TestClient:
    monkeypatch.delenv("INSTANTLY_WEBHOOK_SECRET", raising=False)
    monkeypatch.delenv("INSTANTLY_WEBHOOK_ID", raising=False)
    if secret:
        monkeypatch.setenv("INSTANTLY_WEBHOOK_SECRET", secret)
    get_settings.cache_clear()
    from app.api.main import create_app

    return TestClient(create_app())


async def _save(*wfs: dict) -> None:
    for wf in wfs:
        await ra.WORKFLOWS.put(wf)


def test_hook_refuses_without_the_secret(monkeypatch: pytest.MonkeyPatch, posted: list) -> None:
    assert _client(monkeypatch, secret=None).post(HOOK, json=REPLY).status_code == 503
    c = _client(monkeypatch)
    assert c.post(HOOK, json=REPLY).status_code == 401
    assert c.post(HOOK, json=REPLY, headers={ra.HEADER: "wrong"}).status_code == 401
    assert posted == []


async def test_reply_runs_published_workflows_and_posts_to_slack(
    monkeypatch: pytest.MonkeyPatch, posted: list
) -> None:
    await _save(
        _wf([SLACK_STEP]),
        _wf([SLACK_STEP], status="draft", wid="wf_draft"),
        _wf([SLACK_STEP], campaign="other", wid="wf_other"),
    )
    c = _client(monkeypatch)
    r = c.post(HOOK, json=REPLY, headers={ra.HEADER: SECRET})
    assert r.status_code == 200 and r.json()["workflows"] == 1
    assert posted == [("#outbound", "Dana at Acme replied: Yes, count me in. Send the link.")]
    saved = await ra.REPLIES.get("em_1")
    assert saved["from_email"] == "founder@acme.com" and saved["auto"] is False
    runs = await ra.RUNS.list()
    assert len(runs) == 1 and runs[0]["ok"] and runs[0]["steps"][0]["detail"] == "Posted in #outbound"

    # Instantly retries: the same reply is handled once.
    again = c.post(HOOK, json=REPLY, headers={ra.HEADER: SECRET})
    assert again.json()["duplicate"] is True and len(posted) == 1
    assert SYNCED == [True]  # Follow-ups updated once, not again for the duplicate


async def test_auto_replies_are_saved_but_start_nothing(
    monkeypatch: pytest.MonkeyPatch, posted: list
) -> None:
    await _save(_wf([SLACK_STEP]))
    body = {
        **REPLY,
        "email_id": "em_ooo",
        "reply_subject": "Automatic reply: away",
        "reply_text": "",
        "reply_html": "<p>Back Monday</p>",
    }
    r = _client(monkeypatch).post(HOOK, json=body, headers={ra.HEADER: SECRET})
    assert r.json() == {"ok": True, "auto": True, "workflows": 0}
    assert posted == []
    assert (await ra.REPLIES.get("em_ooo"))["text"] == "Back Monday"


def test_other_events_and_bad_bodies(monkeypatch: pytest.MonkeyPatch, posted: list) -> None:
    c = _client(monkeypatch)
    h = {ra.HEADER: SECRET}
    assert c.post(HOOK, json={"event_type": "email_sent"}, headers=h).json()["ignored"] == "email_sent"
    assert c.post(HOOK, content=b"not json", headers=h).status_code == 400
    assert c.post(HOOK, json=[1, 2], headers=h).status_code == 400
    assert c.post(HOOK, content=b"x" * (ra.MAX_BODY + 1), headers=h).status_code == 413


async def test_if_else_skips_unsupported_steps_and_records_slack_errors(
    monkeypatch: pytest.MonkeyPatch, posted: list
) -> None:
    asks = [{"field": "reply.text", "op": "contains", "value": "LINK"}]
    branch = {
        "id": "b",
        "type": "if_else",
        "config": {},
        "branches": [
            {
                "name": "Asks for link",
                "match": "all",
                "conditions": asks,
                "steps": [{"id": "d", "type": "draft_reply"}, SLACK_STEP],
            },
            {"name": "None", "else": True, "steps": [{"id": "e", "type": "end", "config": {}}]},
        ],
    }
    await _save(_wf([branch]))
    _client(monkeypatch).post(HOOK, json=REPLY, headers={ra.HEADER: SECRET})
    steps = (await ra.RUNS.list())[0]["steps"]
    assert [s["status"] for s in steps] == ["done", "skipped", "done"]
    assert steps[0]["detail"] == "Took “Asks for link”" and len(posted) == 1

    async def broken(channel: str, text: str) -> dict:
        raise ConnectorError("Slack refused chat.postMessage: not_in_channel")

    monkeypatch.setattr(slack, "post_message", broken)
    _client(monkeypatch).post(HOOK, json={**REPLY, "email_id": "em_2"}, headers={ra.HEADER: SECRET})
    run = next(r for r in await ra.RUNS.list() if r["reply_id"] == "em_2")
    assert run["ok"] is False and "not_in_channel" in run["steps"][-1]["detail"]


def test_check_matches_the_website_rules() -> None:
    d = {"reply.text": "yes please", "n": "5"}
    assert ra.check({"field": "reply.text", "op": "contains", "value": "YES"}, d)
    assert ra.check({"field": "reply.text", "op": "not_contains", "value": "no"}, d)
    assert ra.check({"field": "n", "op": "gt", "value": "4"}, d)
    assert not ra.check({"field": "reply.text", "op": "gt", "value": "4"}, d)  # not a number
    assert ra.check({"field": "missing", "op": "empty"}, d)
    assert not ra.check({"field": "n", "op": "bogus", "value": "5"}, d)


def test_turn_on_and_off(monkeypatch: pytest.MonkeyPatch, posted: list) -> None:
    made: list[dict] = []
    deleted: list[str] = []

    async def create(**kw: Any) -> dict:
        made.append(kw)
        return {"id": f"hook_{len(made)}"}

    async def delete(hook_id: str) -> dict:
        deleted.append(hook_id)
        return {}

    monkeypatch.setattr(instantly, "create_webhook", create)
    monkeypatch.setattr(instantly, "delete_webhook", delete)
    c = _client(monkeypatch, secret=None)

    assert c.post("/api/reply-alerts").status_code == 400  # http://testserver: Instantly couldn't reach it
    live = {"x-forwarded-proto": "https", "x-forwarded-host": "dash.example.com"}
    r = c.post("/api/reply-alerts", headers=live)
    assert r.status_code == 200 and r.json()["on"] is True
    assert made[0]["url"] == "https://dash.example.com/api/hooks/instantly"
    assert made[0]["event_type"] == "reply_received"
    secret = made[0]["headers"][ra.HEADER]
    assert len(secret) >= 32 and secret not in r.text  # the secret is never sent back

    # The new secret works, turning on again replaces the old webhook, and off deletes it.
    assert c.post(HOOK, json={"event_type": "x"}, headers={ra.HEADER: secret}).status_code == 200
    c.post("/api/reply-alerts", headers=live)
    assert deleted == ["hook_1"]
    off = c.delete("/api/reply-alerts")
    assert off.json()["on"] is False and deleted == ["hook_1", "hook_2"]
    assert c.post(HOOK, json=REPLY, headers={ra.HEADER: made[1]["headers"][ra.HEADER]}).status_code == 503


def test_turn_on_reports_instantly_errors(monkeypatch: pytest.MonkeyPatch, posted: list) -> None:
    async def create(**_: Any) -> dict:
        raise ConnectorError("Instantly answered 403: missing scope webhooks:create")

    monkeypatch.setattr(instantly, "create_webhook", create)
    live = {"x-forwarded-proto": "https", "x-forwarded-host": "d.example.com"}
    r = _client(monkeypatch, secret=None).post("/api/reply-alerts", headers=live)
    assert r.status_code == 502 and "webhooks:create" in r.json()["detail"]
    assert get_settings().INSTANTLY_WEBHOOK_SECRET is None


async def test_create_webhook_calls_instantly(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple] = []

    async def fake(method: str, path: str, **kw: Any) -> Any:
        calls.append((method, path, kw.get("json")))
        return {"id": "h"}

    monkeypatch.setattr(instantly, "_request", fake)
    await instantly.create_webhook(
        name="n", url="https://x/y", event_type="reply_received", headers={"A": "b"}
    )
    await instantly.delete_webhook("h")
    body = {
        "name": "n",
        "target_hook_url": "https://x/y",
        "event_type": "reply_received",
        "headers": {"A": "b"},
    }
    assert calls[0] == ("POST", "/webhooks", body)
    assert calls[1][:2] == ("DELETE", "/webhooks/h")
    await instantly.delete_webhook("../campaigns")
    assert calls[2][1] == "/webhooks/..%2Fcampaigns"  # stays one path segment
    with pytest.raises(ConnectorError):
        await instantly.delete_webhook("..")
