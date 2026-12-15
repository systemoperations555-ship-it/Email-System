"""Google sign-in (OAuth 2.0, offline access) for Google Sheets, and a small Sheets client.

The OAuth client ID and secret come from settings. After "Connect Google Sheets", the refresh token is kept in
backend/data/google.json (git-ignored) and is never sent to the browser.
"""

from __future__ import annotations

import secrets
import time
from typing import Any
from urllib.parse import quote, urlencode

import httpx

from app.connectors import ConnectorError
from app.local_data import delete_file, now_iso, read_json, write_json
from app.settings import get_settings

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - a URL, not a password
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets"
SCOPES = ("openid", "email", "https://www.googleapis.com/auth/spreadsheets")
TOKEN_FILE = "google.json"  # noqa: S105 - a file name, not a password
STATE_TTL_S = 600

# state -> (return_to, expires_at). One backend process, so memory is enough for a ten-minute sign-in.
_pending: dict[str, tuple[str, float]] = {}


def client_configured() -> bool:
    s = get_settings()
    return bool(s.GOOGLE_OAUTH_CLIENT_ID) and s.GOOGLE_OAUTH_CLIENT_SECRET is not None


def connection() -> dict[str, Any]:
    return read_json(TOKEN_FILE, {})


def status() -> dict[str, Any]:
    c = connection()
    return {
        "configured": client_configured(),
        "connected": bool(c.get("refresh_token")),
        "email": c.get("email"),
        "connected_at": c.get("connected_at"),
        "redirect_uri": get_settings().GOOGLE_OAUTH_REDIRECT_URI,
    }


def consent_url(return_to: str) -> str:
    if not client_configured():
        raise ConnectorError("Add the Google OAuth client ID and secret first.")
    now = time.time()
    for k in [k for k, (_, exp) in _pending.items() if exp < now]:
        _pending.pop(k, None)
    state = secrets.token_urlsafe(24)
    _pending[state] = (return_to, now + STATE_TTL_S)
    s = get_settings()
    query = {
        "client_id": s.GOOGLE_OAUTH_CLIENT_ID,
        "redirect_uri": s.GOOGLE_OAUTH_REDIRECT_URI,
        "response_type": "code",
        "scope": " ".join(SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{AUTH_URL}?{urlencode(query)}"


def take_state(state: str) -> str | None:
    """The page to return to, if `state` is one this process issued and it has not expired."""
    entry = _pending.pop(state, None)
    if entry is None or entry[1] < time.time():
        return None
    return entry[0]


async def _post_token(data: dict[str, str]) -> dict[str, Any]:
    s = get_settings()
    assert s.GOOGLE_OAUTH_CLIENT_SECRET is not None
    form = {
        **data,
        "client_id": s.GOOGLE_OAUTH_CLIENT_ID or "",
        "client_secret": s.GOOGLE_OAUTH_CLIENT_SECRET.get_secret_value(),
    }
    try:
        async with httpx.AsyncClient(timeout=s.HTTP_TIMEOUT_SECONDS) as c:
            r = await c.post(TOKEN_URL, data=form)
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Google could not be reached ({type(exc).__name__}).") from exc
    if r.status_code >= 400:
        raise ConnectorError(f"Google refused the sign-in ({r.status_code}): {r.text[:200]}")
    return r.json()


async def finish_sign_in(code: str) -> dict[str, Any]:
    tok = await _post_token(
        {
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": get_settings().GOOGLE_OAUTH_REDIRECT_URI,
        }
    )
    if not tok.get("refresh_token"):
        raise ConnectorError(
            "Google did not grant offline access. Remove the app's access in Google and retry."
        )
    email = None
    try:
        async with httpx.AsyncClient(timeout=get_settings().HTTP_TIMEOUT_SECONDS) as c:
            r = await c.get(USERINFO_URL, headers={"Authorization": f"Bearer {tok['access_token']}"})
            if r.status_code == 200:
                email = r.json().get("email")
    except httpx.HTTPError:
        pass
    data = {
        "email": email,
        "refresh_token": tok["refresh_token"],
        "access_token": tok.get("access_token"),
        "expires_at": time.time() + float(tok.get("expires_in", 0)) - 60,
        "scopes": tok.get("scope", ""),
        "connected_at": now_iso(),
    }
    write_json(TOKEN_FILE, data)
    return status()


async def disconnect() -> None:
    c = connection()
    token = c.get("refresh_token")
    if token:
        try:
            async with httpx.AsyncClient(timeout=get_settings().HTTP_TIMEOUT_SECONDS) as client:
                await client.post(REVOKE_URL, data={"token": token})
        except httpx.HTTPError:
            pass  # forgetting the token locally still disconnects this app
    delete_file(TOKEN_FILE)


async def _access_token() -> str:
    c = connection()
    if not c.get("refresh_token"):
        raise ConnectorError("Google Sheets is not connected: press Connect on the Integrations page.")
    if c.get("access_token") and float(c.get("expires_at", 0)) > time.time():
        return str(c["access_token"])
    if not client_configured():
        raise ConnectorError("The Google OAuth client ID or secret was removed. Add them again.")
    tok = await _post_token({"refresh_token": c["refresh_token"], "grant_type": "refresh_token"})
    c["access_token"] = tok["access_token"]
    c["expires_at"] = time.time() + float(tok.get("expires_in", 0)) - 60
    write_json(TOKEN_FILE, c)
    return str(c["access_token"])


async def _sheets(method: str, path: str, *, params: dict | None = None, json: Any = None) -> Any:
    headers = {"Authorization": f"Bearer {await _access_token()}"}
    try:
        async with httpx.AsyncClient(timeout=get_settings().HTTP_TIMEOUT_SECONDS) as c:
            r = await c.request(method, f"{SHEETS_URL}/{path}", params=params, json=json, headers=headers)
    except httpx.HTTPError as exc:
        raise ConnectorError(f"Google Sheets could not be reached ({type(exc).__name__}).") from exc
    if r.status_code >= 400:
        raise ConnectorError(f"Google Sheets answered {r.status_code}: {r.text[:300]}")
    return r.json()


async def sheet_info(spreadsheet_id: str) -> Any:
    return await _sheets(
        "GET", quote(spreadsheet_id), params={"fields": "properties.title,sheets.properties"}
    )


async def read_range(spreadsheet_id: str, cell_range: str) -> Any:
    return await _sheets("GET", f"{quote(spreadsheet_id)}/values/{quote(cell_range)}")


async def append_row(spreadsheet_id: str, cell_range: str, values: list[Any]) -> Any:
    return await _sheets(
        "POST",
        f"{quote(spreadsheet_id)}/values/{quote(cell_range)}:append",
        params={"valueInputOption": "USER_ENTERED", "insertDataOption": "INSERT_ROWS"},
        json={"values": [values]},
    )
