"""The Claude connector (app/api/mcp.py): OAuth sign-in through the website, then the Brain's tools over MCP."""

from __future__ import annotations

import asyncio
import base64
import hashlib
from types import SimpleNamespace
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.api import mcp
from app.api.main import create_app
from app.brain import approvals
from app.settings import get_settings
from app.shared_store import StoreError

CALLBACK = "https://claude.ai/api/mcp/auth_callback"
VERIFIER = "a-long-random-code-verifier-for-pkce-0123456789"
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
MEMBER = {"Authorization": "Bearer member"}
ADMIN = {"Authorization": "Bearer admin"}


@pytest.fixture
def site(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("VIEWER_EMAILS", "member@example.com")
    monkeypatch.setenv("ADMIN_EMAILS", "admin@example.com")
    get_settings.cache_clear()
    people = {"member": "member@example.com", "admin": "admin@example.com", "stranger": "x@example.com"}

    async def verify(token: str, apikey: str | None) -> tuple[str, bool]:
        if token not in people:
            raise auth.HTTPException(401, "Your sign-in has expired. Sign in again.")
        return people[token], people[token] in auth._team(get_settings())

    monkeypatch.setattr(auth, "_verify", verify)
    return TestClient(create_app(), client=("203.0.113.9", 4000), follow_redirects=False)


def _authorize(site: TestClient, client_id: str, redirect_uri: str = CALLBACK, **extra: str) -> Any:
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": redirect_uri,
        "code_challenge": CHALLENGE,
        "code_challenge_method": "S256",
        "state": "xyz",
    }
    params.update(extra)
    return site.get("/api/mcp/authorize", params=params)


def _register(site: TestClient) -> str:
    reg = site.post("/api/mcp/register", json={"client_name": "Claude", "redirect_uris": [CALLBACK]})
    assert reg.status_code == 201
    return reg.json()["client_id"]


def _req(location: str) -> str:
    return parse_qs(location.split("#/connect-claude?")[1])["req"][0]


def _code(site: TestClient) -> tuple[str, str]:
    """(client_id, code) after a member presses Allow."""
    client_id = _register(site)
    r = _authorize(site, client_id)
    assert r.status_code == 302
    req = _req(r.headers["location"])
    info = site.get("/api/mcp/request", params={"req": req}, headers=MEMBER)
    assert info.json() == {"client": "Claude", "redirect_host": "claude.ai", "email": "member@example.com"}
    back = urlparse(site.post("/api/mcp/approve", json={"req": req, "allow": True}, headers=MEMBER).json()["redirect"])
    q = parse_qs(back.query)
    assert back.netloc == "claude.ai" and q["state"] == ["xyz"]
    return client_id, q["code"][0]


def _exchange(site: TestClient, client_id: str, code: str, /, **override: str | None) -> Any:
    data: dict[str, str | None] = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": CALLBACK,
        "client_id": client_id,
        "code_verifier": VERIFIER,
    }
    data.update(override)
    return site.post("/api/mcp/token", data={k: v for k, v in data.items() if v is not None})


def _sign_in(site: TestClient) -> dict[str, Any]:
    client_id, code = _code(site)
    t = _exchange(site, client_id, code)
    assert t.status_code == 200, t.text
    return t.json()


def _refresh(site: TestClient, refresh_token: str) -> Any:
    return site.post("/api/mcp/token", data={"grant_type": "refresh_token", "refresh_token": refresh_token})


def _post_rpc(site: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> Any:
    return site.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
        headers={"Authorization": f"Bearer {token}"},
    )


def _rpc(site: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    r = _post_rpc(site, token, method, params)
    assert r.status_code == 200, r.text
    return r.json()


def test_discovery_points_claude_at_the_sign_in(site: TestClient) -> None:
    r = site.post("/api/mcp", json={"jsonrpc": "2.0", "id": 1, "method": "initialize"})
    assert r.status_code == 401
    assert "/.well-known/oauth-protected-resource" in r.headers["www-authenticate"]
    assert site.get("/.well-known/oauth-protected-resource").json()["resource"].endswith("/api/mcp")
    server = site.get("/.well-known/oauth-authorization-server").json()
    assert server["registration_endpoint"].endswith("/api/mcp/register")
    assert server["code_challenge_methods_supported"] == ["S256"]


def test_a_member_signs_in_and_uses_the_tools(site: TestClient) -> None:
    tokens = _sign_in(site)
    access = tokens["access_token"]
    init = _rpc(site, access, "initialize", {"protocolVersion": "2025-06-18"})
    assert init["result"]["protocolVersion"] == "2025-06-18"
    names = {t["name"] for t in _rpc(site, access, "tools/list")["result"]["tools"]}
    assert {"list_agents", "search_memory", "propose_action"} <= names
    out = _rpc(site, access, "tools/call", {"name": "list_agents", "arguments": {}})["result"]
    assert out["isError"] is False and out["content"][0]["type"] == "text"
    assert _rpc(site, access, "nope")["error"]["code"] == -32601
    assert _rpc(site, access, "tools/call", {"name": "nope", "arguments": {}})["error"]["code"] == -32602
    note = site.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
        headers={"Authorization": f"Bearer {access}"},
    )
    assert note.status_code == 202
    again = _refresh(site, tokens["refresh_token"])
    assert again.status_code == 200 and again.json()["access_token"]


def test_propose_action_over_mcp_only_queues(site: TestClient) -> None:
    access = _sign_in(site)["access_token"]
    args = {"kind": "slack_post", "params": {"channel": "C1", "text": "Hi"}, "reason": "Asked."}
    out = _rpc(site, access, "tools/call", {"name": "propose_action", "arguments": args})["result"]
    assert out["isError"] is False and "waiting for approval" in out["content"][0]["text"]
    pending = asyncio.run(approvals.approvals("pending"))
    assert len(pending) == 1 and pending[0]["proposed_by"] == "brain"


def test_wrong_verifier_stranger_and_bad_redirect_are_refused(site: TestClient) -> None:
    client_id = _register(site)
    assert _authorize(site, client_id, "https://other.example/cb").status_code == 400
    req = _req(_authorize(site, client_id).headers["location"])
    stranger = {"Authorization": "Bearer stranger"}
    assert site.post("/api/mcp/approve", json={"req": req, "allow": True}, headers=stranger).status_code == 403
    redirect = site.post("/api/mcp/approve", json={"req": req, "allow": True}, headers=MEMBER).json()["redirect"]
    code = parse_qs(urlparse(redirect).query)["code"][0]
    for verifier in ("wrong", None):
        bad = _exchange(site, client_id, code, code_verifier=verifier)
        assert bad.status_code == 400 and bad.json()["error"] == "invalid_grant"
    assert site.post("/api/mcp", json={}, headers={"Authorization": "Bearer forged"}).status_code == 401
    denied = site.post("/api/mcp/approve", json={"req": req, "allow": False}, headers=MEMBER).json()
    assert "error=access_denied" in denied["redirect"]


def test_allow_must_be_answered(site: TestClient) -> None:
    req = _req(_authorize(site, _register(site)).headers["location"])
    for body in ({"req": req}, {"req": req, "allow": None}, {"req": req, "allow": "maybe"}):
        assert site.post("/api/mcp/approve", json=body, headers=MEMBER).status_code == 422


def test_only_claude_redirects_are_accepted(site: TestClient) -> None:
    for uri in (
        "https://evil.example/cb",
        "http://claude.ai/api/mcp/auth_callback",
        "https://claude.ai.evil.example/cb",
        "https://user@claude.ai/cb",
    ):
        r = site.post("/api/mcp/register", json={"client_name": "Claude", "redirect_uris": [uri]})
        assert r.status_code == 400, uri
    for uri in ("https://claude.com/api/mcp/auth_callback", "http://localhost:3118/callback"):
        assert site.post("/api/mcp/register", json={"redirect_uris": [uri]}).status_code == 201, uri
    # A client id signed before the allowlist existed still can't send a code elsewhere.
    old = mcp._signer("client").dumps({"r": ["https://evil.example/cb"], "n": "Claude"})
    assert _authorize(site, old, "https://evil.example/cb").status_code == 400


def test_authorize_requires_pkce_s256(site: TestClient) -> None:
    client_id = _register(site)
    for extra in ({"code_challenge_method": "plain"}, {"code_challenge": ""}, {"response_type": "token"}):
        r = _authorize(site, client_id, **extra)
        assert r.status_code == 302
        q = parse_qs(urlparse(r.headers["location"]).query)
        assert q["error"][0] in ("invalid_request", "unsupported_response_type") and q["state"] == ["xyz"]


def test_code_cannot_be_reused(site: TestClient) -> None:
    client_id, code = _code(site)
    assert _exchange(site, client_id, code).status_code == 200
    again = _exchange(site, client_id, code)
    assert again.status_code == 400 and again.json()["error"] == "invalid_grant"


def test_token_requires_matching_redirect_and_client(site: TestClient) -> None:
    client_id, code = _code(site)
    other = site.post("/api/mcp/register", json={"client_name": "Other", "redirect_uris": [CALLBACK]}).json()["client_id"]
    assert other != client_id
    for override in (
        {"redirect_uri": "https://claude.com/api/mcp/auth_callback"},
        {"redirect_uri": None},
        {"client_id": other},
        {"client_id": None},
    ):
        bad = _exchange(site, client_id, code, **override)
        assert bad.status_code == 400 and bad.json()["error"] == "invalid_grant", override
    assert _exchange(site, client_id, code).status_code == 200  # the failed tries didn't use the code up


def test_refresh_rotates_and_a_reused_refresh_token_disconnects(site: TestClient) -> None:
    first = _sign_in(site)
    second = _refresh(site, first["refresh_token"]).json()
    assert second["refresh_token"] != first["refresh_token"]
    reused = _refresh(site, first["refresh_token"])  # the old one again: maybe stolen
    assert reused.status_code == 400 and reused.json()["error"] == "invalid_grant"
    # The whole session is now disconnected, including the newer tokens.
    assert _refresh(site, second["refresh_token"]).status_code == 400
    assert _post_rpc(site, second["access_token"], "ping").status_code == 401


def test_tokens_of_one_kind_do_not_work_as_another(site: TestClient) -> None:
    tokens = _sign_in(site)
    assert _post_rpc(site, tokens["refresh_token"], "ping").status_code == 401
    assert _refresh(site, tokens["access_token"]).status_code == 400


def test_someone_removed_from_the_team_loses_access(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    tokens = _sign_in(site)
    monkeypatch.setenv("VIEWER_EMAILS", "")
    get_settings.cache_clear()
    assert _refresh(site, tokens["refresh_token"]).json()["error"] == "invalid_grant"
    assert _post_rpc(site, tokens["access_token"], "ping").status_code == 403


def test_an_admin_sees_and_disconnects_sessions(site: TestClient) -> None:
    tokens = _sign_in(site)
    assert site.get("/api/mcp/sessions", headers=MEMBER).status_code == 403
    sessions = site.get("/api/mcp/sessions", headers=ADMIN).json()
    assert [(s["email"], s["client"], s["active"]) for s in sessions] == [("member@example.com", "Claude", True)]
    assert site.post(f"/api/mcp/sessions/{sessions[0]['id']}/revoke", headers=MEMBER).status_code == 403
    assert site.post(f"/api/mcp/sessions/{sessions[0]['id']}/revoke", headers=ADMIN).json()["active"] is False
    assert _post_rpc(site, tokens["access_token"], "ping").status_code == 401
    assert _refresh(site, tokens["refresh_token"]).status_code == 400
    assert site.post("/api/mcp/sessions/nope/revoke", headers=ADMIN).status_code == 404


def test_a_database_outage_is_temporary_not_a_sign_out(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    tokens = _sign_in(site)

    async def down(email: str, *, strict: bool = False) -> bool:
        raise StoreError("Shared storage (Supabase) failed: TimeoutError")

    monkeypatch.setattr(mcp, "is_member", down)
    r = _refresh(site, tokens["refresh_token"])
    assert r.status_code == 503 and r.json()["error"] == "temporarily_unavailable"
    assert _post_rpc(site, tokens["access_token"], "ping").status_code == 503


def test_a_crashing_tool_still_gets_a_json_rpc_answer(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    access = _sign_in(site)["access_token"]

    async def boom(args: dict[str, Any]) -> dict[str, Any]:
        raise RuntimeError("bug")

    tool = SimpleNamespace(name="boom", description="", schema={}, handler=boom)
    monkeypatch.setattr(mcp.brain_tools, "build_tools", lambda: [tool])
    out = _rpc(site, access, "tools/call", {"name": "boom", "arguments": {}})
    assert out["id"] == 1 and out["result"]["isError"] is True


def test_signing_needs_session_secret_on_vercel(site: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    get_settings.cache_clear()
    monkeypatch.setattr(mcp, "ON_VERCEL", True)
    assert site.post("/api/mcp/register", json={"redirect_uris": [CALLBACK]}).status_code == 503
    monkeypatch.setenv("SESSION_SECRET", "s" * 32)
    get_settings.cache_clear()
    assert site.post("/api/mcp/register", json={"redirect_uris": [CALLBACK]}).status_code == 201
