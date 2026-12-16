"""Ask the Brain with tools: memory, chats, activity, approvals, pasted keys and Google Sheets sign-in."""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app.ai import claude as claude_mod
from app.api import integrations
from app import auth
from app.api.main import create_app
from app.brain import approvals, store
from app.brain import tools as brain_tools
from app.connectors import ConnectorError, google, instantly
from app.settings import Settings, get_settings


def _settings(**kw: Any) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "k")
    monkeypatch.delenv("INSTANTLY_API_KEY", raising=False)
    get_settings.cache_clear()
    return TestClient(create_app())


async def _call_tool(name: str, args: dict[str, Any]) -> dict[str, Any]:
    t = next(t for t in brain_tools.build_tools() if t.name == name)
    return await t.handler(args)


# ---- The Brain's tools ---------------------------------------------------------------------------------


def _reply(text: str | None, calls: tuple[str, ...] = (), tokens: tuple[int, ...] = (100, 10, 0, 0)) -> Any:
    content: list[Any] = [SimpleNamespace(type="text", text=text)] if text else []
    content += [SimpleNamespace(type="tool_use", id=f"t{i}", name=n, input={}) for i, n in enumerate(calls)]
    i, o, cr, cw = tokens
    usage = SimpleNamespace(
        input_tokens=i, output_tokens=o, cache_read_input_tokens=cr, cache_creation_input_tokens=cw
    )
    stop = "tool_use" if calls else "end_turn"
    return SimpleNamespace(content=content, stop_reason=stop, model="claude-opus-5-5", usage=usage)


def _fake_claude(monkeypatch: pytest.MonkeyPatch, *replies: Any, cap: dict[str, Any] | None = None) -> None:
    queue = list(replies)

    async def fake(client: Any, **params: Any) -> Any:
        if cap is not None:
            cap["prompt"] = params["messages"][0]["content"]
            cap["tools"] = [t["name"] for t in params.get("tools", [])]
        return queue.pop(0) if len(queue) > 1 else queue[0]

    monkeypatch.setattr(claude_mod, "_create", fake)


def test_tools_have_unique_names_and_object_schemas() -> None:
    tools = brain_tools.build_tools()
    names = [t.name for t in tools]
    assert len(names) == len(set(names)) and "propose_action" in names
    assert all(t.schema["type"] == "object" and t.description for t in tools)


# ---- Ask: memory in, chat and activity out --------------------------------------------------------------


def test_ask_uses_memory_and_records_chat_and_activity(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    asyncio.run(store.remember("Our ICP is seed-stage fintech founders in New York.", source="you"))
    cap: dict[str, Any] = {}
    _fake_claude(
        monkeypatch, _reply("x", ("search_memory",)), _reply("Fintech founders in New York."), cap=cap
    )
    r = client.post("/api/ai/ask", json={"question": "Who is our ICP fintech?"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["tools"] == ["search_memory"] and body["actions"] == []
    assert "seed-stage fintech" in cap["prompt"]
    assert client.get("/api/brain/chats").json()[0]["question"] == "Who is our ICP fintech?"
    run = client.get("/api/activity").json()[0]
    assert run["agent"] == "brain" and run["status"] == "ok" and run["tools"] == ["search_memory"]
    assert "Who is our ICP" not in cap["prompt"].split("Question:")[0]  # a new chat carries no history
    client.post("/api/ai/ask", json={"question": "And in Boston?", "follow_up": True})
    assert "Q: Who is our ICP fintech?" in cap["prompt"]


def test_memory_api(client: TestClient) -> None:
    row = client.post("/api/brain/memory", json={"text": "Call them founders, never prospects."}).json()
    assert row["source"] == "you"
    assert [m["id"] for m in client.get("/api/brain/memory").json()] == [row["id"]]
    assert client.delete(f"/api/brain/memory/{row['id']}").status_code == 204
    assert client.delete(f"/api/brain/memory/{row['id']}").status_code == 404


# ---- Tools ------------------------------------------------------------------------------------------------


async def test_remember_and_search_tools() -> None:
    await _call_tool("remember", {"fact": "The NYC brunch is our best converting event."})
    out = await _call_tool("search_memory", {"query": "which event converts best in NYC"})
    assert "NYC brunch" in out["content"][0]["text"]


async def test_service_tools_explain_when_not_connected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("INSTANTLY_API_KEY", raising=False)
    get_settings.cache_clear()
    out = await _call_tool("instantly_campaigns", {})
    assert out.get("is_error") and "Integrations page" in out["content"][0]["text"]


async def test_agent_tools_cover_every_agent() -> None:
    out = await _call_tool("list_agents", {})
    for key in ("orchestrator", "reply_agent", "campaign_analyzer", "brain"):
        assert f'"{key}"' in out["content"][0]["text"]
    detail = await _call_tool("get_agent", {"key": "reply_agent"})
    assert "send_reply" in detail["content"][0]["text"]


async def test_propose_action_only_queues() -> None:
    out = await _call_tool(
        "propose_action",
        {"kind": "instantly_pause_campaign", "params": {"campaign_id": "c1"}, "reason": "Bounce rate is 9%."},
    )
    assert "waiting for approval" in out["content"][0]["text"]
    assert [a["status"] for a in await approvals.approvals()] == ["pending"]
    bad = await _call_tool("propose_action", {"kind": "delete_everything", "params": {}, "reason": "x"})
    assert bad.get("is_error")


# ---- Approvals --------------------------------------------------------------------------------------------


def test_approve_runs_the_action_once(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    async def fake_pause(cid: str) -> dict:
        calls.append(cid)
        return {}

    monkeypatch.setattr(instantly, "pause_campaign", fake_pause)
    row = asyncio.run(
        approvals.propose("instantly_pause_campaign", {"campaign_id": "c1"}, "Too many bounces.")
    )
    r = client.post(f"/api/approvals/{row['id']}/approve")
    assert r.status_code == 200 and r.json()["status"] == "done" and calls == ["c1"]
    assert client.post(f"/api/approvals/{row['id']}/approve").status_code == 409
    assert client.get("/api/activity").json()[0]["kind"] == "action"


def test_reply_is_blocked_while_sending_is_off(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INSTANTLY_API_KEY", "x")
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "false")
    get_settings.cache_clear()
    params = {"sending_account": "a@b.co", "reply_to_uuid": "e1", "subject": "Re: hi", "body": "Thanks!"}
    row = asyncio.run(approvals.propose("instantly_reply", params, "Lead asked for times."))
    out = client.post(f"/api/approvals/{row['id']}/approve").json()
    assert out["status"] == "failed" and "Sending is switched off" in out["result"]


REPLY = {"sending_account": "a@b.co", "reply_to_uuid": "e1", "subject": "Re: hi", "body": "Thanks!"}


def test_reply_agent_mode_manual_or_auto(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    sent: list[str] = []

    async def fake_reply(account: str, uuid: str, subject: str, body: str) -> dict:
        sent.append(uuid)
        return {}

    monkeypatch.setattr(instantly, "reply_to_email", fake_reply)
    assert client.get("/api/agents/reply_agent/settings").json()["reply_mode"] == "manual"
    manual = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked for times.", proposed_by="reply_agent"))
    assert manual["status"] == "pending" and sent == []

    assert client.put("/api/agents/reply_agent/settings", json={"reply_mode": "nope"}).status_code == 422
    assert client.put("/api/agents/reply_agent/settings", json={"reply_mode": "auto"}).json()["reply_mode"] == "auto"
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "false")
    get_settings.cache_clear()
    held = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked for times.", proposed_by="reply_agent"))
    assert held["status"] == "pending" and "switched off" in held["note"] and sent == []

    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "true")
    get_settings.cache_clear()
    auto = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked for times.", proposed_by="reply_agent"))
    assert auto["status"] == "done" and auto["decided_by"].startswith("auto response") and sent == ["e1"]
    # Only the Reply Agent's replies go out on their own: the Brain's proposals still wait for a person.
    brain = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked for times."))
    assert brain["status"] == "pending" and sent == ["e1"]


def test_auto_response_only_covers_replies_and_reports_failures(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    activated: list[str] = []

    async def fake_activate(cid: str) -> dict:
        activated.append(cid)
        return {}

    async def broken_reply(account: str, uuid: str, subject: str, body: str) -> dict:
        raise ConnectorError("Instantly said no.")

    monkeypatch.setattr(instantly, "activate_campaign", fake_activate)
    monkeypatch.setattr(instantly, "reply_to_email", broken_reply)
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "true")
    get_settings.cache_clear()
    assert client.put("/api/agents/reply_agent/settings", json={"reply_mode": "auto"}).status_code == 200
    assert client.get("/api/agents/reply_agent/settings").json()["reply_mode"] == "auto"
    # Anything but a reply waits for a person, even from the Reply Agent.
    other = asyncio.run(
        approvals.propose("instantly_activate_campaign", {"campaign_id": "c9"}, "Go.", proposed_by="reply_agent")
    )
    assert other["status"] == "pending" and activated == []
    failed = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked.", proposed_by="reply_agent"))
    assert failed["status"] == "failed" and "Instantly said no." in failed["result"]
    # Back to manual: replies wait again.
    client.put("/api/agents/reply_agent/settings", json={"reply_mode": "manual"})
    again = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked.", proposed_by="reply_agent"))
    assert again["status"] == "pending"


def test_auto_response_stays_manual_if_the_setting_cannot_be_read(monkeypatch: pytest.MonkeyPatch) -> None:
    async def unreadable() -> str:
        raise approvals.StoreError("Shared storage (Supabase) failed: TimeoutError")

    monkeypatch.setattr(approvals, "reply_mode", unreadable)
    row = asyncio.run(approvals.propose("instantly_reply", REPLY, "Asked.", proposed_by="reply_agent"))
    assert row["status"] == "pending"


async def test_propose_action_reports_what_really_happened(monkeypatch: pytest.MonkeyPatch) -> None:
    async def sent_and_failed(kind: str, params: dict, reason: str) -> dict:
        return {"id": "act_1", "status": "failed", "result": "Instantly said no."}

    monkeypatch.setattr(approvals, "propose", sent_and_failed)
    out = await _call_tool("propose_action", {"kind": "instantly_reply", "params": REPLY, "reason": "x"})
    text = out["content"][0]["text"]
    assert "failed" in text and "Instantly said no." in text and "waiting for approval" not in text


def test_only_admins_change_the_reply_mode(team: TestClient) -> None:
    assert team.get("/api/agents/reply_agent/settings", headers=_as("member")).status_code == 200
    assert team.put("/api/agents/reply_agent/settings", json={"reply_mode": "auto"}, headers=_as("member")).status_code == 403
    assert team.put("/api/agents/reply_agent/settings", json={"reply_mode": "auto"}, headers=_as("admin")).status_code == 200


def test_reject_and_remote_callers() -> None:
    row = asyncio.run(approvals.propose("instantly_activate_campaign", {"campaign_id": "c2"}, "Ready."))
    remote = TestClient(create_app(), client=("203.0.113.9", 4000))
    assert remote.post(f"/api/approvals/{row['id']}/approve").status_code == 401
    assert remote.put("/api/integrations/keys/LUMA_API_KEY", json={"value": "abc"}).status_code == 401
    assert remote.get("/api/brain/memory").status_code == 401
    assert remote.get("/health/live").status_code == 200
    local = TestClient(create_app())
    assert local.post(f"/api/approvals/{row['id']}/reject").json()["status"] == "rejected"


# ---- Signed-in team members --------------------------------------------------------------------------------


@pytest.fixture
def team(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    """A remote client; tokens 'admin', 'approver', 'member' and 'stranger' belong to those people."""
    monkeypatch.setenv("ADMIN_EMAILS", "boss@example.com")
    monkeypatch.setenv("APPROVER_EMAILS", "ok@example.com")
    monkeypatch.setenv("VIEWER_EMAILS", "member@example.com")
    get_settings.cache_clear()
    emails = {
        "admin": "boss@example.com",
        "approver": "ok@example.com",
        "member": "member@example.com",
        "stranger": "x@example.com",
    }

    async def verify(token: str, apikey: str | None) -> tuple[str, bool]:
        if token not in emails:
            raise auth.HTTPException(401, "Your sign-in has expired. Sign in again.")
        email = emails[token]
        return email, email in auth._team(get_settings())

    monkeypatch.setattr(auth, "_verify", verify)
    return TestClient(create_app(), client=("203.0.113.9", 4000))


def _as(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_roles_decide_who_may_do_what(team: TestClient) -> None:
    assert team.get("/api/brain/memory", headers=_as("member")).status_code == 200
    assert team.get("/api/brain/memory", headers=_as("stranger")).status_code == 403
    assert team.get("/api/brain/memory", headers=_as("forged")).status_code == 401
    row = asyncio.run(approvals.propose("instantly_activate_campaign", {"campaign_id": "c3"}, "Ready."))
    assert team.post(f"/api/approvals/{row['id']}/reject", headers=_as("member")).status_code == 403
    assert team.post(f"/api/approvals/{row['id']}/reject", headers=_as("approver")).status_code == 200
    put = team.put("/api/agents/brain/behavior", json={"text": "Be brief."}, headers=_as("approver"))
    assert put.status_code == 403
    assert team.delete("/api/integrations/keys/LUMA_API_KEY", headers=_as("member")).status_code == 403


def test_supabase_url_comes_from_the_database_url() -> None:
    pooler = "postgresql://postgres.abcdefghijklmnopqrst:pw@aws-0-x.pooler.supabase.com:5432/postgres"
    assert auth.supabase_url(_settings(DATABASE_URL=pooler)) == "https://abcdefghijklmnopqrst.supabase.co"
    direct = "postgresql://postgres:pw@db.abcdefghijklmnopqrst.supabase.co:5432/postgres"
    assert auth.supabase_url(_settings(DATABASE_URL=direct)) == "https://abcdefghijklmnopqrst.supabase.co"
    assert auth.supabase_url(_settings(DATABASE_URL="postgresql://u:p@localhost/db")) is None


# ---- Pasted keys -------------------------------------------------------------------------------------------


@pytest.fixture
def key_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setattr(integrations, "ENV_FILE", tmp_path / ".env")
    monkeypatch.setattr(integrations, "CUSTOM_FILE", tmp_path / "custom.json")
    return tmp_path


def test_paste_and_remove_a_key(client: TestClient, key_files: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("LUMA_API_KEY", raising=False)
    r = client.put("/api/integrations/keys/LUMA_API_KEY", json={"value": "  luma-123  "})
    assert r.status_code == 200 and r.json() == {"configured": True}
    assert "LUMA_API_KEY=luma-123" in (key_files / ".env").read_text(encoding="utf-8")
    assert get_settings().LUMA_API_KEY is not None
    assert "luma-123" not in client.get("/api/integrations/keys").text
    assert client.delete("/api/integrations/keys/LUMA_API_KEY").json() == {"configured": False}
    assert get_settings().LUMA_API_KEY is None


@pytest.mark.parametrize(
    ("name", "value", "code"),
    [
        ("PATH", "x", 404),
        ("LUMA_API_KEY", "two words", 422),
        ("LUMA_API_KEY", "a\nB=1", 422),
        ("LUMA_API_KEY", "q'x", 422),
    ],
)
def test_bad_keys_are_refused(client: TestClient, key_files: Path, name: str, value: str, code: int) -> None:
    assert client.put(f"/api/integrations/keys/{name}", json={"value": value}).status_code == code


def test_custom_integration_key_can_be_pasted(
    client: TestClient, key_files: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("HUBSPOT_API_KEY", raising=False)
    body = {"name": "HubSpot", "purpose": "CRM sync", "key_env": "HUBSPOT_API_KEY"}
    client.post("/api/integrations/custom", json=body)
    assert client.put("/api/integrations/keys/HUBSPOT_API_KEY", json={"value": "hs-1"}).status_code == 200
    assert client.get("/api/integrations/custom").json()[0]["configured"] is True
    monkeypatch.delenv("HUBSPOT_API_KEY", raising=False)


# ---- Google Sheets sign-in ---------------------------------------------------------------------------------


def _google_client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_ID", "cid.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_OAUTH_CLIENT_SECRET", "csecret")
    get_settings.cache_clear()
    return TestClient(create_app(), follow_redirects=False)


def test_google_needs_a_client_first(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("GOOGLE_OAUTH_CLIENT_ID", raising=False)
    get_settings.cache_clear()
    c = TestClient(create_app(), follow_redirects=False)
    assert c.get("/api/google/status").json()["configured"] is False
    assert c.get("/api/google/connect").status_code == 422


def test_google_sign_in_round_trip(monkeypatch: pytest.MonkeyPatch) -> None:
    c = _google_client(monkeypatch)
    back = "http://localhost:5191/#/settings/integrations"
    r = c.get("/api/google/connect", params={"return_to": back})
    assert r.status_code == 302
    url = urlparse(r.headers["location"])
    q = parse_qs(url.query)
    assert url.netloc == "accounts.google.com"
    for scope in ("spreadsheets", "gmail.readonly", "gmail.send", "calendar.events"):
        assert scope in q["scope"][0]
    assert q["access_type"] == ["offline"]

    async def fake_finish(code: str, redirect_uri: str | None = None) -> dict:
        assert code == "abc" and redirect_uri == get_settings().GOOGLE_OAUTH_REDIRECT_URI
        return {}

    monkeypatch.setattr(google, "finish_sign_in", fake_finish)
    done = c.get("/api/google/callback", params={"state": q["state"][0], "code": "abc"})
    assert done.status_code == 302 and done.headers["location"] == back
    # A state works once only.
    assert c.get("/api/google/callback", params={"state": q["state"][0], "code": "abc"}).status_code == 400


def test_google_never_redirects_elsewhere(monkeypatch: pytest.MonkeyPatch) -> None:
    c = _google_client(monkeypatch)
    r = c.get("/api/google/connect", params={"return_to": "https://evil.example/steal"})
    state = parse_qs(urlparse(r.headers["location"]).query)["state"][0]
    assert google.take_state(state) == ("/", get_settings().GOOGLE_OAUTH_REDIRECT_URI)
    assert google.take_state(state + "x") is None  # a forged state


def test_google_may_return_to_the_site_the_request_came_to(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api.google import _safe_return

    req = SimpleNamespace(url=SimpleNamespace(netloc="site.example.app"))
    assert _safe_return("https://site.example.app/#/x", req) == "https://site.example.app/#/x"  # type: ignore[arg-type]
    assert _safe_return("https://evil.example/#/x", req) == "/"  # type: ignore[arg-type]
    assert _safe_return("http://site.example.app/#/x", req) == "/"  # type: ignore[arg-type]


def test_google_callback_on_the_website_uses_the_website_address(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_APP_ORIGINS", "https://team.example.app")
    c = _google_client(monkeypatch)
    r = c.post("/api/google/connect", json={"return_to": "https://team.example.app/#/settings/integrations"})
    q = parse_qs(urlparse(r.json()["url"]).query)
    assert q["redirect_uri"] == ["https://team.example.app/api/google/callback"]
    back, callback = google.take_state(q["state"][0]) or ("", "")
    assert back.startswith("https://team.example.app/") and callback == q["redirect_uri"][0]


async def test_sheets_need_a_connection() -> None:
    with pytest.raises(ConnectorError, match="not connected"):
        await google.read_range("sheet-id-1234567", "Sheet1!A1:B2")


# ---- Gmail, Calendar, Slack -----------------------------------------------------------------------


def _connect_google(scopes: str) -> None:
    from app.local_data import write_json

    write_json(
        google.TOKEN_FILE, {"refresh_token": "r", "access_token": "a", "expires_at": 9e12, "scopes": scopes}
    )


async def test_an_older_sheets_only_sign_in_asks_to_reconnect_for_gmail() -> None:
    _connect_google("openid email https://www.googleapis.com/auth/spreadsheets")
    assert google.granted() == {"gmail": False, "calendar": False, "sheets": True}
    with pytest.raises(ConnectorError, match="Connect with Google again"):
        await google.gmail_search("is:unread")


async def test_gmail_send_and_invites_are_blocked_while_sending_is_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "false")
    get_settings.cache_clear()
    _connect_google(" ".join(google.SCOPES))
    with pytest.raises(ConnectorError, match="Sending is switched off"):
        await google.gmail_send("a@b.co", "Hi", "Hello")
    with pytest.raises(ConnectorError, match="Sending is switched off"):
        await google.calendar_create_event("Call", "2027-01-05T10:00:00Z", "2027-01-05T10:30:00Z", ["a@b.co"])


async def test_new_actions_are_validated_and_only_queued() -> None:
    with pytest.raises(approvals.ApprovalError):
        await approvals.propose("gmail_send", {"to": "not-an-email", "subject": "s", "body": "b"}, "x")
    row = await approvals.propose("slack_post", {"channel": "C1", "text": "Weekly numbers are in."}, "Asked.")
    assert row["status"] == "pending"


async def test_slack_tools_explain_when_not_connected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SLACK_BOT_TOKEN", raising=False)
    get_settings.cache_clear()
    out = await _call_tool("slack_channels", {})
    assert out.get("is_error") and "SLACK_BOT_TOKEN" in out["content"][0]["text"]


# ---- Usage and cost ------------------------------------------------------------------------------------


def test_each_call_records_tokens_and_dollars_per_model(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    _fake_claude(monkeypatch, _reply("Fine.", tokens=(1200, 300, 5000, 800)))
    assert client.post("/api/ai/ask", json={"question": "How are bounces?"}).status_code == 200
    row = client.get("/api/usage").json()[0]
    assert row["agent"] == "brain" and row["status"] == "ok"
    # Opus 5.5 list prices: $4 in, $20 out, $0.20 cache read, $5 cache write per million tokens.
    assert row["cost_usd"] == pytest.approx((1200 * 4 + 300 * 20 + 5000 * 0.2 + 800 * 5) / 1e6)
    assert (row["input"], row["output"], row["cache_read"], row["cache_write"]) == (1200, 300, 5000, 800)
    assert row["models"]["claude-opus-5-5"]["output"] == 300
