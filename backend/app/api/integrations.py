"""Integrations: which services have credentials set, plus third-party integrations the admin adds.

Booleans only: no key, token or URL ever leaves the server. A custom integration stores its name, what it is
for, an optional HTTPS address and the NAME of the environment variable that holds its key. The key itself
goes in backend/.env, never through this API.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Literal

from dotenv import dotenv_values
from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field, field_validator

from agents.skills import _write_atomic
from app.settings import get_settings

router = APIRouter(prefix="/api/integrations", tags=["integrations"])

BACKEND_DIR = Path(__file__).resolve().parents[2]
CUSTOM_FILE = BACKEND_DIR / "integrations" / "custom.json"
ENV_FILE = BACKEND_DIR / ".env"
MAX_CUSTOM = 50
# Only key-like variable names, so this endpoint can't be used to probe arbitrary environment variables.
KEY_ENV = re.compile(r"^[A-Z][A-Z0-9_]{1,60}_(KEY|TOKEN|SECRET)$")
BUILTIN_KEYS = {"claude", "instantly", "luma", "google", "database", "storage"}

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
        IntegrationStatus(key="database", configured=bool(s.DATABASE_URL)),
    ]


@router.get("/custom")
async def list_custom() -> list[CustomOut]:
    return [_out(r) for r in _load()]


@router.post("/custom", status_code=201)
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


@router.delete("/custom/{integration_id}", status_code=204)
async def remove_custom(integration_id: str) -> Response:
    rows = _load()
    kept = [r for r in rows if r["id"] != integration_id]
    if len(kept) == len(rows):
        raise HTTPException(404, "No such custom integration.")
    _save(kept)
    return Response(status_code=204)
