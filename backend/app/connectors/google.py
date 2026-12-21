"""Google sign-in (OAuth 2.0, offline access) for Gmail, Google Calendar and Google Sheets, and small clients.

The OAuth client ID and secret come from settings. After "Connect with Google", the refresh token is kept in
data/google.json under app/paths.py STATE_DIR (git-ignored; copied to Supabase's server-only table when the
backend uses Supabase, see app/private_store.py) and is never sent to the browser.

The sign-in `state` is signed, not remembered, so the callback may land on a different server instance (Vercel).
It carries the page to return to and the callback address used, which must be the same when the code is
exchanged.
Sending email and calendar invitations also needs OUTBOUND_SEND_ENABLED=true, like every send in the system.
"""

from __future__ import annotations

import base64
import hashlib
import secrets
import time
from datetime import UTC, datetime, timedelta
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlencode

import httpx
from itsdangerous import BadSignature, URLSafeTimedSerializer

from app.connectors import ConnectorError, path_id
from app.local_data import delete_file, now_iso, read_json, write_json
from app.settings import get_settings

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"  # noqa: S105 - a URL, not a password
REVOKE_URL = "https://oauth2.googleapis.com/revoke"
USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets"
GMAIL_URL = "https://gmail.googleapis.com/gmail/v1/users/me"
CALENDAR_URL = "https://www.googleapis.com/calendar/v3"
# Each Google service and the permission it needs. One sign-in asks for all of them.
SERVICE_SCOPES = {
    "gmail": ("https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"),
    "calendar": ("https://www.googleapis.com/auth/calendar.events",),
    "sheets": ("https://www.googleapis.com/auth/spreadsheets",),
}
SERVICE_NAMES = {"gmail": "Gmail", "calendar": "Google Calendar", "sheets": "Google Sheets"}
SCOPES = ("openid", "email", *(sc for group in SERVICE_SCOPES.values() for sc in group))
TOKEN_FILE = "google.json"  # noqa: S105 - a file name, not a password
STATE_TTL_S = 600

# Nonces of states already used by this instance, so the same callback link can't be replayed here.
_used: dict[str, float] = {}


def _signer() -> URLSafeTimedSerializer:
    s = get_settings()
    if s.SESSION_SECRET is not None:
        secret = s.SESSION_SECRET.get_secret_value()
    else:  # derived from server-only secrets, so it is the same on every instance
        client = s.GOOGLE_OAUTH_CLIENT_SECRET.get_secret_value() if s.GOOGLE_OAUTH_CLIENT_SECRET else ""
        secret = hashlib.sha256(f"google-state|{s.DATABASE_URL}|{client}".encode()).hexdigest()
    return URLSafeTimedSerializer(secret, salt="google-oauth-state")


def client_configured() -> bool:
    s = get_settings()
    return bool(s.GOOGLE_OAUTH_CLIENT_ID) and s.GOOGLE_OAUTH_CLIENT_SECRET is not None


def connection() -> dict[str, Any]:
    return read_json(TOKEN_FILE, {})


def granted() -> dict[str, bool]:
    """Which Google services the current sign-in allows (an older sign-in may cover only some)."""
    c = connection()
    have = set(str(c.get("scopes", "")).split()) if c.get("refresh_token") else set()
    return {svc: all(sc in have for sc in scopes) for svc, scopes in SERVICE_SCOPES.items()}


def status() -> dict[str, Any]:
    c = connection()
    return {
        "configured": client_configured(),
        "connected": bool(c.get("refresh_token")),
        "services": granted(),
        "email": c.get("email"),
        "connected_at": c.get("connected_at"),
        "redirect_uri": get_settings().GOOGLE_OAUTH_REDIRECT_URI,
    }


def consent_url(return_to: str, redirect_uri: str | None = None) -> str:
    if not client_configured():
        raise ConnectorError("Add the Google OAuth client ID and secret first.")
    s = get_settings()
    redirect_uri = redirect_uri or s.GOOGLE_OAUTH_REDIRECT_URI
    state = _signer().dumps({"n": secrets.token_urlsafe(12), "back": return_to, "cb": redirect_uri})
    query = {
        "client_id": s.GOOGLE_OAUTH_CLIENT_ID,
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": " ".join(SCOPES),
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{AUTH_URL}?{urlencode(query)}"


def take_state(state: str) -> tuple[str, str] | None:
    """(page to return to, callback address) if `state` was signed by this backend, is under ten minutes
    old and was not used here before."""
    try:
        data = _signer().loads(state, max_age=STATE_TTL_S)
    except BadSignature:
        return None
    now = time.time()
    for k in [k for k, exp in _used.items() if exp < now]:
        _used.pop(k, None)
    nonce = str(data.get("n", ""))
    if not nonce or nonce in _used:
        return None
    _used[nonce] = now + STATE_TTL_S
    return str(data.get("back") or "/"), str(data.get("cb") or get_settings().GOOGLE_OAUTH_REDIRECT_URI)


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


async def finish_sign_in(code: str, redirect_uri: str | None = None) -> dict[str, Any]:
    tok = await _post_token(
        {
            "code": code,
            "grant_type": "authorization_code",
            "redirect_uri": redirect_uri or get_settings().GOOGLE_OAUTH_REDIRECT_URI,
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
        raise ConnectorError("Google is not connected: press Connect with Google on the Integrations page.")
    if c.get("access_token") and float(c.get("expires_at", 0)) > time.time():
        return str(c["access_token"])
    if not client_configured():
        raise ConnectorError("The Google OAuth client ID or secret was removed. Add them again.")
    tok = await _post_token({"refresh_token": c["refresh_token"], "grant_type": "refresh_token"})
    c["access_token"] = tok["access_token"]
    c["expires_at"] = time.time() + float(tok.get("expires_in", 0)) - 60
    write_json(TOKEN_FILE, c)
    return str(c["access_token"])


async def _api(service: str, method: str, url: str, *, params: dict | None = None, json: Any = None) -> Any:
    if connection().get("refresh_token") and not granted()[service]:
        raise ConnectorError(
            f"{SERVICE_NAMES[service]} is not allowed by the current Google sign-in. "
            "Press Connect with Google again on the Integrations page."
        )
    headers = {"Authorization": f"Bearer {await _access_token()}"}
    try:
        async with httpx.AsyncClient(timeout=get_settings().HTTP_TIMEOUT_SECONDS) as c:
            r = await c.request(method, url, params=params, json=json, headers=headers)
    except httpx.HTTPError as exc:
        raise ConnectorError(
            f"{SERVICE_NAMES[service]} could not be reached ({type(exc).__name__})."
        ) from exc
    if r.status_code >= 400:
        raise ConnectorError(f"{SERVICE_NAMES[service]} answered {r.status_code}: {r.text[:300]}")
    return r.json() if r.content else {}


def _require_sending() -> None:
    if not get_settings().OUTBOUND_SEND_ENABLED:
        raise ConnectorError(
            "Sending is switched off on the server (OUTBOUND_SEND_ENABLED is false). Nothing was sent."
        )


# ---- Sheets -------------------------------------------------------------------------------------------


async def _sheets(method: str, path: str, *, params: dict | None = None, json: Any = None) -> Any:
    return await _api("sheets", method, f"{SHEETS_URL}/{path}", params=params, json=json)


async def sheet_info(spreadsheet_id: str) -> Any:
    return await _sheets(
        "GET", path_id(spreadsheet_id), params={"fields": "properties.title,sheets.properties"}
    )


async def read_range(spreadsheet_id: str, cell_range: str) -> Any:
    return await _sheets("GET", f"{path_id(spreadsheet_id)}/values/{path_id(cell_range)}")


async def append_row(spreadsheet_id: str, cell_range: str, values: list[Any]) -> Any:
    return await _sheets(
        "POST",
        f"{path_id(spreadsheet_id)}/values/{path_id(cell_range)}:append",
        params={"valueInputOption": "USER_ENTERED", "insertDataOption": "INSERT_ROWS"},
        json={"values": [values]},
    )


# ---- Gmail --------------------------------------------------------------------------------------------


def _headers(msg: dict[str, Any]) -> dict[str, str]:
    return {h["name"].lower(): h["value"] for h in msg.get("payload", {}).get("headers", [])}


def _plain_text(part: dict[str, Any]) -> str:
    """The text/plain body of a Gmail message part, searching nested parts."""
    if part.get("mimeType") == "text/plain" and part.get("body", {}).get("data"):
        raw = part["body"]["data"]
        return base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4)).decode("utf-8", "replace")
    for sub in part.get("parts", []) or []:
        text = _plain_text(sub)
        if text:
            return text
    return ""


async def gmail_search(query: str = "", limit: int = 10) -> list[dict[str, Any]]:
    """Messages matching a Gmail search (same syntax as the Gmail search box), newest first."""
    found = await _api(
        "gmail",
        "GET",
        f"{GMAIL_URL}/messages",
        params={"maxResults": min(limit, 25), **({"q": query} if query else {})},
    )
    out = []
    for m in found.get("messages", []):
        msg = await _api(
            "gmail",
            "GET",
            f"{GMAIL_URL}/messages/{path_id(m['id'])}",
            params={"format": "metadata", "metadataHeaders": ["From", "To", "Subject", "Date"]},
        )
        h = _headers(msg)
        out.append(
            {
                "id": msg["id"],
                "thread_id": msg.get("threadId"),
                "from": h.get("from"),
                "to": h.get("to"),
                "subject": h.get("subject"),
                "date": h.get("date"),
                "snippet": msg.get("snippet"),
                "labels": msg.get("labelIds", []),
            }
        )
    return out


async def gmail_read(message_id: str) -> dict[str, Any]:
    msg = await _api("gmail", "GET", f"{GMAIL_URL}/messages/{path_id(message_id)}", params={"format": "full"})
    h = _headers(msg)
    return {
        "id": msg["id"],
        "thread_id": msg.get("threadId"),
        "message_id_header": h.get("message-id"),
        "from": h.get("from"),
        "to": h.get("to"),
        "subject": h.get("subject"),
        "date": h.get("date"),
        "body": _plain_text(msg.get("payload", {}))[:8000] or msg.get("snippet", ""),
    }


async def gmail_send(
    to: str, subject: str, body: str, thread_id: str | None = None, in_reply_to: str | None = None
) -> Any:
    _require_sending()
    mail = EmailMessage()
    mail["To"] = to
    mail["Subject"] = subject
    if in_reply_to:
        mail["In-Reply-To"] = in_reply_to
        mail["References"] = in_reply_to
    mail.set_content(body)
    payload: dict[str, Any] = {"raw": base64.urlsafe_b64encode(mail.as_bytes()).decode()}
    if thread_id:
        payload["threadId"] = thread_id
    return await _api("gmail", "POST", f"{GMAIL_URL}/messages/send", json=payload)


# ---- Calendar -----------------------------------------------------------------------------------------


async def calendar_events(days: int = 14, limit: int = 25) -> list[dict[str, Any]]:
    """Events on the primary calendar from now until `days` ahead."""
    now = datetime.now(UTC)
    data = await _api(
        "calendar",
        "GET",
        f"{CALENDAR_URL}/calendars/primary/events",
        params={
            "timeMin": now.isoformat(),
            "timeMax": (now + timedelta(days=min(days, 90))).isoformat(),
            "singleEvents": "true",
            "orderBy": "startTime",
            "maxResults": min(limit, 100),
        },
    )
    return [
        {
            "id": e.get("id"),
            "summary": e.get("summary"),
            "start": e.get("start", {}).get("dateTime") or e.get("start", {}).get("date"),
            "end": e.get("end", {}).get("dateTime") or e.get("end", {}).get("date"),
            "attendees": [a.get("email") for a in e.get("attendees", [])],
            "link": e.get("htmlLink"),
        }
        for e in data.get("items", [])
    ]


async def calendar_create_event(
    summary: str, start: str, end: str, attendees: list[str], description: str | None = None
) -> Any:
    """Create an event. Inviting attendees emails them, so that needs sending switched on."""
    if attendees:
        _require_sending()
    body = {
        "summary": summary,
        "description": description or "",
        "start": {"dateTime": start},
        "end": {"dateTime": end},
        "attendees": [{"email": a} for a in attendees],
    }
    return await _api(
        "calendar",
        "POST",
        f"{CALENDAR_URL}/calendars/primary/events",
        params={"sendUpdates": "all" if attendees else "none"},
        json=body,
    )
