"""The Claude connector (app/api/mcp.py): OAuth sign-in through the website, then the Brain's tools over MCP."""

from __future__ import annotations

import base64
import hashlib
from typing import Any
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.api.main import create_app
from app.settings import get_settings

CALLBACK = "https://claude.ai/api/mcp/auth_callback"
VERIFIER = "a-long-random-code-verifier-for-pkce-0123456789"
CHALLENGE = base64.urlsafe_b64encode(hashlib.sha256(VERIFIER.encode()).digest()).rstrip(b"=").decode()
MEMBER = {"Authorization": "Bearer member"}


@pytest.fixture
def site(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("VIEWER_EMAILS", "member@example.com")
    get_settings.cache_clear()
    people = {"member": "member@example.com", "stranger": "x@example.com"}

    async def verify(token: str, apikey: str | None) -> tuple[str, bool]:
        if token not in people:
            raise auth.HTTPException(401, "Your sign-in has expired. Sign in again.")
        return people[token], people[token] in auth._team(get_settings())

    monkeypatch.setattr(auth, "_verify", verify)
    return TestClient(create_app(), client=("203.0.113.9", 4000), follow_redirects=False)


def _authorize(site: TestClient, client_id: str, redirect_uri: str = CALLBACK) -> Any:
    return site.get(
        "/api/mcp/authorize",
        params={
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "code_challenge": CHALLENGE,
            "code_challenge_method": "S256",
            "state": "xyz",
        },
    )


def _register(site: TestClient) -> str:
    reg = site.post("/api/mcp/register", json={"client_name": "Claude", "redirect_uris": [CALLBACK]})
    assert reg.status_code == 201
    return reg.json()["client_id"]


def _req(location: str) -> str:
    return parse_qs(location.split("#/connect-claude?")[1])["req"][0]


def _sign_in(site: TestClient) -> dict[str, Any]:
    client_id = _register(site)
    r = _authorize(site, client_id)
    assert r.status_code == 302
    req = _req(r.headers["location"])
    info = site.get("/api/mcp/request", params={"req": req}, headers=MEMBER)
    assert info.json() == {"client": "Claude", "redirect_host": "claude.ai", "email": "member@example.com"}
    back = urlparse(site.post("/api/mcp/approve", json={"req": req}, headers=MEMBER).json()["redirect"])
    q = parse_qs(back.query)
    assert back.netloc == "claude.ai" and q["state"] == ["xyz"]
    t = site.post(
        "/api/mcp/token",
        data={
            "grant_type": "authorization_code",
            "code": q["code"][0],
            "redirect_uri": CALLBACK,
            "client_id": client_id,
            "code_verifier": VERIFIER,
        },
    )
    assert t.status_code == 200, t.text
    return t.json()


def _rpc(site: TestClient, token: str, method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    r = site.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params or {}},
        headers={"Authorization": f"Bearer {token}"},
    )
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
    note = site.post(
        "/api/mcp",
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
        headers={"Authorization": f"Bearer {access}"},
    )
    assert note.status_code == 202
    again = site.post(
        "/api/mcp/token", data={"grant_type": "refresh_token", "refresh_token": tokens["refresh_token"]}
    )
    assert again.status_code == 200 and again.json()["access_token"]


def test_wrong_verifier_stranger_and_bad_redirect_are_refused(site: TestClient) -> None:
    assert site.post("/api/mcp/register", json={"redirect_uris": ["http://evil.example/cb"]}).status_code == 400
    client_id = _register(site)
    assert _authorize(site, client_id, "https://other.example/cb").status_code == 400
    req = _req(_authorize(site, client_id).headers["location"])
    stranger = {"Authorization": "Bearer stranger"}
    assert site.post("/api/mcp/approve", json={"req": req}, headers=stranger).status_code == 403
    redirect = site.post("/api/mcp/approve", json={"req": req}, headers=MEMBER).json()["redirect"]
    code = parse_qs(urlparse(redirect).query)["code"][0]
    bad = site.post(
        "/api/mcp/token", data={"grant_type": "authorization_code", "code": code, "code_verifier": "wrong"}
    )
    assert bad.status_code == 400 and bad.json()["error"] == "invalid_grant"
    assert site.post("/api/mcp", json={}, headers={"Authorization": "Bearer forged"}).status_code == 401
    denied = site.post("/api/mcp/approve", json={"req": req, "allow": False}, headers=MEMBER).json()
    assert "error=access_denied" in denied["redirect"]
