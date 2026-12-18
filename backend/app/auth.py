"""Who is calling the API.

The web app signs people in with Supabase Auth and sends the session's access token as
`Authorization: Bearer <token>` (plus the project's public anon key as `apikey`). The backend asks Supabase
whose token it is, then checks the email:

- member: in public.app_members (the team list that also guards the shared data), or in any *_EMAILS setting.
  Members can use the app: ask the Brain, read everything, propose actions.
- approver: in ADMIN_EMAILS or APPROVER_EMAILS. Can approve or reject queued actions.
- admin: in ADMIN_EMAILS. Can also change keys, Google, agent instructions, skills and integrations.

Requests without a token are refused, except on a developer's own computer (not on Vercel) when they come
from that same computer: those act as an admin, as before sign-in existed.
"""

from __future__ import annotations

import hashlib
import os
import re
import time
from dataclasses import dataclass
from typing import Annotated

import httpx
from fastapi import Depends, HTTPException, Request

from app.logging import get_logger
from app.paths import ON_VERCEL
from app.settings import Settings, get_settings
from app.shared_store import StoreError, _sql, use_cloud

log = get_logger(__name__)

_LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}
TOKEN_TTL_S = 300.0
NOT_MEMBER_TTL_S = 30.0  # a "no" is asked again soon, so someone just added gets in quickly
_tokens: dict[str, tuple[float, str, bool]] = {}  # sha256(token) -> (expires, email, member)


@dataclass(frozen=True)
class User:
    email: str
    admin: bool
    approver: bool


LOCAL_USER = User("this computer", admin=True, approver=True)


def supabase_url(s: Settings) -> str | None:
    """SUPABASE_URL (or VITE_SUPABASE_URL), else worked out from DATABASE_URL (pooler user postgres.<ref>, or db.<ref>.supabase.co)."""
    # The website's own setting, when the backend runs in the same Vercel project.
    url = s.SUPABASE_URL or os.environ.get("VITE_SUPABASE_URL")
    if url:
        return url.rstrip("/")
    m = re.search(r"//postgres\.([a-z0-9]{20})[:@]", s.DATABASE_URL) or re.search(
        r"@db\.([a-z0-9]{20})\.supabase\.co", s.DATABASE_URL
    )
    return f"https://{m.group(1)}.supabase.co" if m else None


def _team(s: Settings) -> set[str]:
    return {
        e.lower()
        for e in (*s.ADMIN_EMAILS, *s.APPROVER_EMAILS, *s.EDITOR_EMAILS, *s.REVIEWER_EMAILS, *s.VIEWER_EMAILS)
    }


async def _in_members_table(email: str) -> bool:
    try:
        return bool(
            await _sql(
                "fetchval",
                "select exists(select 1 from public.app_members where email = $1)",
                email,
            )
        )
    except StoreError:
        return False  # no team table (or no database): only the *_EMAILS settings count


async def is_member(email: str, *, strict: bool = False) -> bool:
    """On the team list (any *_EMAILS setting, or public.app_members).

    strict: when the shared database is in use but can't be reached, raise StoreError instead of answering
    "not a member", so a short outage isn't mistaken for someone being removed from the team.
    """
    email = email.lower()
    if email in _team(get_settings()):
        return True
    if strict and use_cloud():
        return bool(
            await _sql("fetchval", "select exists(select 1 from public.app_members where email = $1)", email)
        )
    return await _in_members_table(email)


async def _verify(token: str, apikey: str | None) -> tuple[str, bool]:
    """(email, is_member) for a Supabase access token. Raises 401 if Supabase does not accept it."""
    key = hashlib.sha256(token.encode()).hexdigest()
    hit = _tokens.get(key)
    if hit and hit[0] > time.time():
        return hit[1], hit[2]
    s = get_settings()
    url = supabase_url(s)
    anon = s.SUPABASE_ANON_KEY or apikey
    if not url or not anon:
        raise HTTPException(503, "Sign-in can't be checked: the backend does not know the Supabase project.")
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(f"{url}/auth/v1/user", headers={"Authorization": f"Bearer {token}", "apikey": anon})
    except httpx.HTTPError as exc:
        raise HTTPException(503, "Supabase could not be reached to check your sign-in.") from exc
    if r.status_code != 200:
        raise HTTPException(401, "Your sign-in has expired. Sign in again.")
    email = str(r.json().get("email") or "").lower()
    if not email:
        raise HTTPException(401, "Your sign-in has no email address.")
    try:
        # Strict: a team list that can't be read right now is not a "no". Answering "not a member" (and
        # keeping that answer) shut real members out with 403s whenever the database was briefly busy.
        member = await is_member(email, strict=True)
    except StoreError as exc:
        log.warning("team_list_unreachable", error=str(exc)[:200])
        msg = "The team list couldn't be checked just now. Try again in a moment."
        raise HTTPException(503, msg) from exc
    if len(_tokens) > 500:
        _tokens.clear()
    _tokens[key] = (time.time() + (TOKEN_TTL_S if member else NOT_MEMBER_TTL_S), email, member)
    return email, member


def _is_local(request: Request) -> bool:
    host = request.client.host if request.client else ""
    return not ON_VERCEL and host in _LOCAL_HOSTS


async def current_user(request: Request) -> User:
    header = request.headers.get("authorization", "")
    if header[:7].lower() == "bearer ":
        email, member = await _verify(header[7:].strip(), request.headers.get("apikey"))
        if not member:
            raise HTTPException(403, f"{email} is not on the team list. Ask an admin to add you.")
        s = get_settings()
        admins = {e.lower() for e in s.ADMIN_EMAILS}
        approvers = admins | {e.lower() for e in s.APPROVER_EMAILS}
        user = User(email, admin=email in admins, approver=email in approvers)
    elif _is_local(request):
        user = LOCAL_USER
    else:
        raise HTTPException(401, "Sign in to use this.")
    request.state.user = user
    return user


async def require_member(user: Annotated[User, Depends(current_user)]) -> User:
    return user


async def require_approver(user: Annotated[User, Depends(current_user)]) -> User:
    if not user.approver:
        raise HTTPException(403, "Only approvers can do this. Ask an admin.")
    return user


async def require_admin(user: Annotated[User, Depends(current_user)]) -> User:
    if not user.admin:
        raise HTTPException(403, "Only admins can change this.")
    return user
