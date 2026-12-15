"""Connect Google Sheets: the browser visits Google's consent screen and back; the token stays here."""

from __future__ import annotations

from html import escape
from typing import Any
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.responses import HTMLResponse, RedirectResponse

from app.connectors import ConnectorError, google
from app.local_data import require_local
from app.settings import get_settings

router = APIRouter(prefix="/api/google", tags=["google"])


def _safe_return(url: str | None) -> str:
    """Only send the browser back to this app (localhost or an allowed admin origin)."""
    if not url:
        return "/"
    p = urlparse(url)
    origin = f"{p.scheme}://{p.netloc}"
    allowed = {o.rstrip("/") for o in get_settings().ADMIN_APP_ORIGINS}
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


@router.get("/status")
async def status() -> dict[str, Any]:
    return google.status()


@router.get("/connect", dependencies=[Depends(require_local)])
async def connect(return_to: str | None = None) -> RedirectResponse:
    try:
        return RedirectResponse(google.consent_url(_safe_return(return_to)), status_code=302)
    except ConnectorError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/callback", dependencies=[Depends(require_local)], response_model=None)
async def callback(
    state: str = "", code: str | None = None, error: str | None = None
) -> RedirectResponse | HTMLResponse:
    back = google.take_state(state)
    if back is None:
        return _page(
            "Sign-in expired", "This Google sign-in link is old or was already used. Try again.", "/"
        )
    if error or not code:
        return _page("Google sign-in cancelled", f"Google said: {error or 'no code returned'}.", back)
    try:
        await google.finish_sign_in(code)
    except ConnectorError as exc:
        return _page("Could not connect Google Sheets", str(exc), back)
    return RedirectResponse(back, status_code=302)


@router.delete("", dependencies=[Depends(require_local)], status_code=204)
async def disconnect() -> Response:
    await google.disconnect()
    return Response(status_code=204)
