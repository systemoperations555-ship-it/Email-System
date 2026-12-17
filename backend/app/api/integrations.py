"""Integrations: which services have credentials set, plus third-party integrations the admin adds.

Booleans only: no key, token or URL ever leaves the server. A custom integration stores its name, what it is
for, an optional HTTPS address and the NAME of the environment variable that holds its key.

Keys can be pasted on the Integrations page: `PUT /api/integrations/keys/{NAME}` writes them to
backend/.env (git-ignored) and the running process, only from this machine and only for known key names.
Nothing ever reads a key back out.
"""

from __future__ import annotations

import json
import os
import re
from typing import Literal

import dotenv
from dotenv import dotenv_values
from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from agents.skills import _write_atomic
from app import private_store
from app.ai.providers import INTEGRATION_KEY, PROVIDER_KEY_NAMES, PROVIDERS
from app.ai.providers import configured as provider_configured
from app.auth import require_admin
from app.paths import BACKEND_DIR, ON_VERCEL, STATE_DIR
from app.settings import get_settings

router = APIRouter(prefix="/api/integrations", tags=["integrations"])

CUSTOM_FILE = STATE_DIR / "integrations" / "custom.json"
ENV_FILE = BACKEND_DIR / ".env"
MAX_CUSTOM = 50
# Only key-like variable names, so this endpoint can't be used to probe arbitrary environment variables.
KEY_ENV = re.compile(r"^[A-Z][A-Z0-9_]{1,60}_(KEY|TOKEN|SECRET)$")
BUILTIN_KEYS = {
    "claude",
    "instantly",
    "luma",
    "google",
    "slack",
    "database",
    "storage",
    *INTEGRATION_KEY.values(),
}
# Keys the Integrations page may set for the built-in services (AI providers included: app/ai/providers.py).
BUILTIN_KEY_NAMES = {
    "ANTHROPIC_API_KEY",
    "INSTANTLY_API_KEY",
    "LUMA_API_KEY",
    "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET",
    "SLACK_BOT_TOKEN",
    *PROVIDER_KEY_NAMES,
}

Category = Literal[
    "Email", "CRM", "Events", "Data & enrichment", "Messaging", "Calendar", "Analytics", "AI", "Other"
]


class IntegrationStatus(BaseModel):
    key: str
    configured: bool


class CustomIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    category: Category = "Other"
    purpose: str = Field(min_length=3, max_length=240)
    base_url: str | None = Field(None, max_length=300)
    key_env: str | None = Field(None, max_length=64)

    @field_validator("name", "purpose")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("is too short")
        return v

    @field_validator("base_url")
    @classmethod
    def _https(cls, v: str | None) -> str | None:
        v = (v or "").strip() or None
        if v and not re.match(r"^https://[A-Za-z0-9.-]+(:\d+)?(/[^\s]*)?$", v):
            raise ValueError("must be an https:// address")
        if v and re.search(r"[?&](key|token|secret|api_key|apikey)=", v, re.I):
            raise ValueError("must not contain a key; put the key in backend/.env")
        return v

    @field_validator("key_env")
    @classmethod
    def _env_name(cls, v: str | None) -> str | None:
        v = (v or "").strip().upper() or None
        if v and not KEY_ENV.match(v):
            raise ValueError(
                "must be a variable name ending in _KEY, _TOKEN or _SECRET, like HUBSPOT_API_KEY"
            )
        return v


class CustomOut(CustomIn):
    id: str
    configured: bool


def _slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:40] or "integration"


def _load() -> list[dict]:
    if not CUSTOM_FILE.is_file():
        return []
    try:
        data = json.loads(CUSTOM_FILE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [d for d in data if isinstance(d, dict) and d.get("id")] if isinstance(data, list) else []


def _save(rows: list[dict]) -> None:
    _write_atomic(CUSTOM_FILE, json.dumps(rows, indent=2) + "\n")


def _key_is_set(name: str | None) -> bool:
    if not name:
        return False
    if os.environ.get(name):
        return True
    try:
        return bool(dotenv_values(ENV_FILE).get(name)) if ENV_FILE.is_file() else False
    except OSError:
        return False


def _out(row: dict) -> CustomOut:
    return CustomOut(**row, configured=_key_is_set(row.get("key_env")))


@router.get("")
async def list_integrations() -> list[IntegrationStatus]:
    s = get_settings()
    return [
        IntegrationStatus(key="claude", configured=s.ANTHROPIC_API_KEY is not None),
        IntegrationStatus(key="instantly", configured=s.INSTANTLY_API_KEY is not None),
        IntegrationStatus(key="luma", configured=s.LUMA_API_KEY is not None),
        IntegrationStatus(
            key="google",
            configured=bool(s.GOOGLE_OAUTH_CLIENT_ID) and s.GOOGLE_OAUTH_CLIENT_SECRET is not None,
        ),
        IntegrationStatus(key="slack", configured=s.SLACK_BOT_TOKEN is not None),
        IntegrationStatus(key="database", configured=bool(s.DATABASE_URL)),
        *(
            IntegrationStatus(key=INTEGRATION_KEY[p], configured=provider_configured(p))
            for p in PROVIDERS
            if p != "anthropic"
        ),
    ]


@router.get("/custom")
async def list_custom() -> list[CustomOut]:
    return [_out(r) for r in _load()]


@router.post("/custom", status_code=201, dependencies=[Depends(require_admin)])
async def add_custom(body: CustomIn) -> CustomOut:
    rows = _load()
    if len(rows) >= MAX_CUSTOM:
        raise HTTPException(422, f"At most {MAX_CUSTOM} custom integrations.")
    slug = _slug(body.name)
    if slug in BUILTIN_KEYS or any(r["id"] == slug or r["name"].lower() == body.name.lower() for r in rows):
        raise HTTPException(409, f"An integration called {body.name} already exists.")
    row = {"id": slug, **body.model_dump()}
    rows.append(row)
    _save(rows)
    return _out(row)


class KeyIn(BaseModel):
    value: str = Field(min_length=1, max_length=4096)

    @field_validator("value")
    @classmethod
    def _plain(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("is empty")
        if re.search(r"[\s\"'\\`$]|[\x00-\x1f\x7f]", v):
            raise ValueError("must be a single key with no spaces, quotes or line breaks")
        return v


def _settable_keys() -> set[str]:
    """Built-in key names plus the key name of every custom integration. Nothing else can be written."""
    return BUILTIN_KEY_NAMES | {r["key_env"] for r in _load() if r.get("key_env")}


def _check_key_name(name: str) -> None:
    if name not in _settable_keys():
        raise HTTPException(404, f"{name} is not a key this page manages. Add the integration first.")


@router.get("/keys")
async def key_status() -> dict[str, bool]:
    """Which managed keys are set. Names and booleans only."""
    return {name: _key_is_set(name) for name in sorted(_settable_keys())}


@router.put("/keys/{name}", dependencies=[Depends(require_admin)])
async def set_key(name: str, body: KeyIn) -> dict[str, bool]:
    _check_key_name(name)
    if private_store.enabled():
        # Shared through Supabase (server-only table), so the website's backend and this one both see it.
        await private_store.set_env(name, body.value)
        return {"configured": True}
    ENV_FILE.parent.mkdir(parents=True, exist_ok=True)
    ENV_FILE.touch(exist_ok=True)
    dotenv.set_key(ENV_FILE, name, body.value, quote_mode="never")
    os.environ[name] = body.value
    get_settings.cache_clear()
    return {"configured": True}


@router.delete("/keys/{name}", dependencies=[Depends(require_admin)])
async def remove_key(name: str) -> dict[str, bool]:
    _check_key_name(name)
    if private_store.enabled():
        await private_store.delete_env(name)
    if ENV_FILE.is_file() and not ON_VERCEL:
        dotenv.unset_key(ENV_FILE, name, quote_mode="never")
    os.environ.pop(name, None)
    get_settings.cache_clear()
    return {"configured": _key_is_set(name)}


@router.delete("/custom/{integration_id}", status_code=204, dependencies=[Depends(require_admin)])
async def remove_custom(integration_id: str) -> Response:
    rows = _load()
    kept = [r for r in rows if r["id"] != integration_id]
    if len(kept) == len(rows):
        raise HTTPException(404, "No such custom integration.")
    _save(kept)
    return Response(status_code=204)
