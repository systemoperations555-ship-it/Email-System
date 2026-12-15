"""Connect Google (Gmail, Calendar, Sheets): the browser visits Google's consent screen and back; the token
stays on the server."""

from __future__ import annotations

from html import escape
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel

from app.auth import require_admin, require_member
from app.connectors import ConnectorError, google
from app.settings import get_settings

router = APIRouter(prefix="/api/google", tags=["google"])


def _safe_return(url: str | None, request: Request | None = None) -> str:
    """Only send the browser back to this app: localhost, an allowed admin origin, or the site this request
    came to (on Vercel the website and the backend share one address)."""
    if not url:
        return "/"
    p = urlparse(url)
    origin = f"{p.scheme}://{p.netloc}"
    allowed = {o.rstrip("/") for o in get_settings().ADMIN_APP_ORIGINS}
    if request is not None:
        allowed.add(f"https://{request.url.netloc}")
    if p.scheme in {"http", "https"} and (p.hostname in {"localhost", "127.0.0.1"} or origin in allowed):
        return url
    return "/"


def _page(title: str, message: str, back: str) -> HTMLResponse:
    body = (
        f"<!doctype html><meta charset='utf-8'><title>{escape(title)}</title>"
        "<body style='font-family:system-ui;max-width:520px;margin:15vh auto;line-height:1.5'>"
        f"<h2>{escape(title)}</h2><p>{escape(message)}</p>"
        f"<p><a href='{escape(back, quote=True)}'>Back to the dashboard</a></p></body>"
    )
    return HTMLResponse(body, status_code=400)


def _callback_for(back: str) -> str | None:
    """The Google callback address for the app the person is using: the setting on localhost, else the app's
    own origin (the website forwards /api to this backend), e.g. https://example.vercel.app/api/google/callback.
    """
    p = urlparse(back)
    if p.hostname in {None, "localhost", "127.0.0.1"}:
        return None
    return f"{p.scheme}://{p.netloc}/api/google/callback"


@router.get("/status", dependencies=[Depends(require_member)])
async def status() -> dict[str, Any]:
    return google.status()


class ConnectIn(BaseModel):
    return_to: str | None = None


@router.post("/connect", dependencies=[Depends(require_admin)])
async def connect_url(body: ConnectIn, request: Request) -> dict[str, str]:
    """The Google consent address. The web app sends the browser there (it can't add a sign-in header to a
    plain link, so this is a POST)."""
    back = _safe_return(body.return_to, request)
    try:
        return {"url": google.consent_url(back, _callback_for(back))}
    except ConnectorError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/connect", dependencies=[Depends(require_admin)])
async def connect(return_to: str | None = None) -> RedirectResponse:
    back = _safe_return(return_to)
    try:
        return RedirectResponse(google.consent_url(back, _callback_for(back)), status_code=302)
    except ConnectorError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/callback", response_model=None)
async def callback(
    state: str = "", code: str | None = None, error: str | None = None
) -> RedirectResponse | HTMLResponse:
    """Google sends the browser here. No sign-in header comes with it: the signed `state` is the proof."""
    taken = google.take_state(state)
    if taken is None:
        return _page(
            "Sign-in expired", "This Google sign-in link is old or was already used. Try again.", "/"
        )
    back, callback_uri = taken
    if error or not code:
        return _page("Google sign-in cancelled", f"Google said: {error or 'no code returned'}.", back)
    try:
        await google.finish_sign_in(code, callback_uri)
    except ConnectorError as exc:
        return _page("Could not connect Google", str(exc), back)
    return RedirectResponse(back, status_code=302)


@router.delete("", dependencies=[Depends(require_admin)], status_code=204)
async def disconnect() -> Response:
    await google.disconnect()
    return Response(status_code=204)
