"""A custom connector for Claude (claude.ai, the Claude apps): the Brain's tools over MCP.

Someone on the team adds https://<site>/api/mcp in Claude under Settings -> Connectors. Claude then signs in
with OAuth 2.1 (dynamic client registration and PKCE). The sign-in itself is the website's: /api/mcp/authorize
sends the browser to the website's "Allow Claude" page (#/connect-claude), which a signed-in team member
approves. Claude then gets a short-lived access token and a refresh token, both signed by this server.

Everything is stateless (signed with itsdangerous), so it works across serverless instances: the client id
carries its redirect addresses, and codes and tokens carry the person's email. Access tokens last an hour;
each refresh checks again that the person is still on the team list.

The tools are the Brain's own (app/brain/tools.py): reads, `remember`, and `propose_action`, which only
queues an action for the Approval Center. Nothing is sent from here.
"""

from __future__ import annotations

import base64
import hashlib
import secrets
from typing import Annotated, Any
from urllib.parse import urlencode, urlparse

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from itsdangerous import BadSignature, URLSafeTimedSerializer

from app.auth import User, _in_members_table, _team, require_member
from app.brain import tools as brain_tools
from app.paths import ON_VERCEL
from app.settings import get_settings

router = APIRouter()

ACCESS_TTL_S = 3600
REFRESH_TTL_S = 30 * 24 * 3600
CODE_TTL_S = 300
REQUEST_TTL_S = 900
PROTOCOLS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
SERVER_INFO = {"name": "F&F Cold Email System", "version": "1.0"}
INSTRUCTIONS = (
    "Tools for the F&F cold email system: Instantly campaigns, replies and leads, Luma events, Gmail, "
    "Google Calendar, Google Sheets, Slack, the team's shared memory and the agents' setup. To send, "
    "post or change anything, use propose_action: it waits for a person in the Approval Center."
)


def _signer(salt: str) -> URLSafeTimedSerializer:
    s = get_settings()
    if s.SESSION_SECRET is not None:
        secret = s.SESSION_SECRET.get_secret_value()
    else:  # derived from a server-only secret, so every instance signs alike
        secret = hashlib.sha256(f"mcp-connector|{s.DATABASE_URL}".encode()).hexdigest()
    return URLSafeTimedSerializer(secret, salt=f"mcp-{salt}")


def _load(salt: str, value: str, max_age: int | None) -> Any:
    try:
        return _signer(salt).loads(value, max_age=max_age)
    except BadSignature:
        return None


def _base(request: Request) -> str:
    host = request.headers.get("x-forwarded-host") or request.url.netloc
    local = host.split(":")[0] in ("localhost", "127.0.0.1", "testserver")
    scheme = "http" if local and not ON_VERCEL else "https"
    return f"{scheme}://{host}"


def _oauth_error(error: str, description: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"error": error, "error_description": description}, status_code=status)


def _redirect_ok(uri: str) -> bool:
    u = urlparse(uri)
    if u.scheme == "https" and u.netloc:
        return True
    return u.scheme == "http" and (u.hostname or "") in ("localhost", "127.0.0.1")


# ---- Discovery ---------------------------------------------------------------------------------------


@router.get("/.well-known/oauth-protected-resource")
@router.get("/.well-known/oauth-protected-resource/api/mcp")
async def protected_resource(request: Request) -> dict[str, Any]:
    base = _base(request)
    return {
        "resource": f"{base}/api/mcp",
        "authorization_servers": [base],
        "bearer_methods_supported": ["header"],
        "resource_name": SERVER_INFO["name"],
    }


@router.get("/.well-known/oauth-authorization-server")
@router.get("/.well-known/oauth-authorization-server/api/mcp")
@router.get("/.well-known/openid-configuration")
async def authorization_server(request: Request) -> dict[str, Any]:
    base = _base(request)
    return {
        "issuer": base,
        "authorization_endpoint": f"{base}/api/mcp/authorize",
        "token_endpoint": f"{base}/api/mcp/token",
        "registration_endpoint": f"{base}/api/mcp/register",
        "response_types_supported": ["code"],
        "grant_types_supported": ["authorization_code", "refresh_token"],
        "code_challenge_methods_supported": ["S256"],
        "token_endpoint_auth_methods_supported": ["none"],
        "scopes_supported": ["brain"],
    }


# ---- OAuth ---------------------------------------------------------------------------------------------


@router.post("/api/mcp/register")
async def register(request: Request) -> JSONResponse:
    """Dynamic client registration: the client id is a signed note of its name and redirect addresses."""
    try:
        body = await request.json()
    except ValueError:
        return _oauth_error("invalid_client_metadata", "Send the registration as JSON.")
    uris = body.get("redirect_uris") if isinstance(body, dict) else None
    if not isinstance(uris, list) or not uris or not all(isinstance(u, str) and _redirect_ok(u) for u in uris):
        return _oauth_error("invalid_redirect_uri", "redirect_uris must be https addresses (or http on localhost).")
    name = str(body.get("client_name") or "Claude")[:80]
    client_id = _signer("client").dumps({"r": uris, "n": name})
    return JSONResponse(
        {
            "client_id": client_id,
            "client_name": name,
            "redirect_uris": uris,
            "token_endpoint_auth_method": "none",
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
        },
        status_code=201,
    )


def _client(client_id: str) -> dict[str, Any] | None:
    data = _load("client", client_id, None)
    return data if isinstance(data, dict) and isinstance(data.get("r"), list) else None


@router.get("/api/mcp/authorize")
async def authorize(request: Request) -> Response:
    q = request.query_params
    client = _client(q.get("client_id", ""))
    redirect_uri = q.get("redirect_uri", "")
    if client is None:
        return _oauth_error("invalid_client", "Unknown client. Remove the connector in Claude and add it again.")
    if redirect_uri not in client["r"]:
        return _oauth_error("invalid_request", "redirect_uri was not registered for this client.")

    def fail(error: str, description: str) -> RedirectResponse:
        params = {"error": error, "error_description": description}
        if q.get("state"):
            params["state"] = q["state"]
        return RedirectResponse(_with(redirect_uri, params), status_code=302)

    if q.get("response_type") != "code":
        return fail("unsupported_response_type", "Only response_type=code is supported.")
    if q.get("code_challenge_method") != "S256" or not q.get("code_challenge"):
        return fail("invalid_request", "PKCE with S256 is required.")
    req = _signer("request").dumps(
        {"c": q["client_id"], "r": redirect_uri, "cc": q["code_challenge"], "s": q.get("state"), "n": client["n"]}
    )
    return RedirectResponse(f"{_base(request)}/#/connect-claude?{urlencode({'req': req})}", status_code=302)


def _request(req: str) -> dict[str, Any]:
    data = _load("request", req, REQUEST_TTL_S)
    if not isinstance(data, dict):
        raise HTTPException(400, "This sign-in link has expired. Start again from Claude.")
    return data


def _with(uri: str, params: dict[str, str]) -> str:
    return f"{uri}{'&' if '?' in uri else '?'}{urlencode(params)}"


@router.get("/api/mcp/request")
async def describe_request(req: str, user: Annotated[User, Depends(require_member)]) -> dict[str, Any]:
    """What the website's Allow page shows: who is asking, and where the answer goes."""
    data = _request(req)
    return {"client": data["n"], "redirect_host": urlparse(data["r"]).netloc, "email": user.email}


@router.post("/api/mcp/approve")
async def approve(body: dict[str, Any], user: Annotated[User, Depends(require_member)]) -> dict[str, str]:
    data = _request(str(body.get("req", "")))
    state = {"state": data["s"]} if data.get("s") else {}
    if body.get("allow") is False:
        return {"redirect": _with(data["r"], {"error": "access_denied", **state})}
    code = _signer("code").dumps(
        {"e": user.email, "c": data["c"], "r": data["r"], "cc": data["cc"], "n": secrets.token_urlsafe(8)}
    )
    return {"redirect": _with(data["r"], {"code": code, **state})}


async def _is_member(email: str) -> bool:
    return email in _team(get_settings()) or await _in_members_table(email)


def _tokens(email: str) -> dict[str, Any]:
    return {
        "access_token": _signer("access").dumps({"e": email}),
        "token_type": "Bearer",
        "expires_in": ACCESS_TTL_S,
        "refresh_token": _signer("refresh").dumps({"e": email, "n": secrets.token_urlsafe(8)}),
        "scope": "brain",
    }


@router.post("/api/mcp/token")
async def token(request: Request) -> JSONResponse:
    form = await request.form()
    grant = form.get("grant_type")
    headers = {"Cache-Control": "no-store"}
    if grant == "authorization_code":
        data = _load("code", str(form.get("code", "")), CODE_TTL_S)
        if not isinstance(data, dict):
            return _oauth_error("invalid_grant", "The code is wrong or has expired.")
        if form.get("redirect_uri") and form.get("redirect_uri") != data["r"]:
            return _oauth_error("invalid_grant", "redirect_uri does not match.")
        if form.get("client_id") and form.get("client_id") != data["c"]:
            return _oauth_error("invalid_grant", "client_id does not match.")
        verifier = str(form.get("code_verifier", ""))
        digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        if not verifier or not secrets.compare_digest(digest, data["cc"]):
            return _oauth_error("invalid_grant", "PKCE check failed.")
        return JSONResponse(_tokens(data["e"]), headers=headers)
    if grant == "refresh_token":
        data = _load("refresh", str(form.get("refresh_token", "")), REFRESH_TTL_S)
        if not isinstance(data, dict):
            return _oauth_error("invalid_grant", "Sign in again from Claude.")
        if not await _is_member(data["e"]):
            return _oauth_error("invalid_grant", f"{data['e']} is no longer on the team list.")
        return JSONResponse(_tokens(data["e"]), headers=headers)
    return _oauth_error("unsupported_grant_type", "Use authorization_code or refresh_token.")


# ---- MCP (streamable HTTP, stateless, JSON answers) ---------------------------------------------------------


def _unauthorized(request: Request, message: str) -> JSONResponse:
    meta = f"{_base(request)}/.well-known/oauth-protected-resource"
    return JSONResponse(
        {"error": "invalid_token", "error_description": message},
        status_code=401,
        headers={"WWW-Authenticate": f'Bearer resource_metadata="{meta}", error="invalid_token"'},
    )


def _rpc_error(id_: Any, code: int, message: str) -> dict[str, Any]:
    return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}


async def _answer(msg: dict[str, Any]) -> dict[str, Any] | None:
    method, id_ = msg.get("method"), msg.get("id")
    if id_ is None:  # a notification: nothing to answer
        return None
    params = msg.get("params") or {}
    if method == "initialize":
        asked = params.get("protocolVersion")
        return {
            "jsonrpc": "2.0",
            "id": id_,
            "result": {
                "protocolVersion": asked if asked in PROTOCOLS else PROTOCOLS[1],
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": SERVER_INFO,
                "instructions": INSTRUCTIONS,
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": id_, "result": {}}
    if method == "tools/list":
        tools = [
            {"name": t.name, "description": t.description, "inputSchema": t.schema}
            for t in brain_tools.build_tools()
        ]
        return {"jsonrpc": "2.0", "id": id_, "result": {"tools": tools}}
    if method == "tools/call":
        tool = next((t for t in brain_tools.build_tools() if t.name == params.get("name")), None)
        if tool is None:
            return _rpc_error(id_, -32602, f"Unknown tool: {params.get('name')}")
        out = await tool.handler(params.get("arguments") or {})
        return {
            "jsonrpc": "2.0",
            "id": id_,
            "result": {"content": out.get("content", []), "isError": bool(out.get("is_error"))},
        }
    return _rpc_error(id_, -32601, f"Method not found: {method}")


@router.post("/api/mcp")
async def mcp(request: Request) -> Response:
    header = request.headers.get("authorization", "")
    if header[:7].lower() != "bearer ":
        return _unauthorized(request, "Sign in from Claude.")
    data = _load("access", header[7:].strip(), ACCESS_TTL_S)
    if not isinstance(data, dict):
        return _unauthorized(request, "The access token is wrong or has expired.")
    if not await _is_member(data["e"]):
        return JSONResponse({"error": "forbidden", "error_description": "Not on the team list."}, status_code=403)
    try:
        body = await request.json()
    except ValueError:
        return JSONResponse(_rpc_error(None, -32700, "Parse error"), status_code=400)
    if isinstance(body, list):  # older clients may batch
        answers = [a for m in body if isinstance(m, dict) and (a := await _answer(m)) is not None]
        return JSONResponse(answers) if answers else Response(status_code=202)
    if not isinstance(body, dict):
        return JSONResponse(_rpc_error(None, -32600, "Invalid request"), status_code=400)
    answer = await _answer(body)
    return JSONResponse(answer) if answer is not None else Response(status_code=202)


@router.get("/api/mcp")
@router.delete("/api/mcp")
async def mcp_other() -> Response:
    return Response(status_code=405, headers={"Allow": "POST"})
