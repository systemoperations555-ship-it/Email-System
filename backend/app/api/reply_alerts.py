"""Reply alerts: Instantly tells us about each reply the moment it arrives, and published workflows run on it.

- POST /api/hooks/instantly (no sign-in; Instantly calls it). Must carry the X-FF-Webhook-Secret header that
  was given to Instantly when the webhook was made. Saves the reply and runs every published workflow whose
  trigger is "Reply received" and whose campaign matches. Automatic replies (out of office) are saved but
  start no workflow. A reply Instantly sends twice is handled once.
- GET    /api/reply-alerts: is it on, the newest saved replies and the newest workflow runs (team).
- POST   /api/reply-alerts: turn it on. Makes a secret, keeps it on the server, and creates the webhook in the
  connected Instantly account (admin). Replaces an earlier one made here.
- DELETE /api/reply-alerts: turn it off: deletes that webhook in Instantly and forgets the secret (admin).

Workflow steps that run here: "Slack: post message", "If / Else", "End". Every other step is recorded as
skipped ("not automatic yet"); nothing here sends an email. The secret is never returned.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
from datetime import UTC, datetime
from typing import Any

import dotenv
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from app import private_store
from app.api import inbox_agents, outreach
from app.auth import require_admin, require_member
from app.connectors import ConnectorError, instantly, slack
from app.logging import get_logger
from app.paths import BACKEND_DIR, ON_VERCEL
from app.settings import get_settings
from app.shared_store import Collection, StoreError

log = get_logger(__name__)

hooks = APIRouter(prefix="/api/hooks", tags=["hooks"])
router = APIRouter(prefix="/api/reply-alerts", tags=["reply-alerts"], dependencies=[Depends(require_member)])

SECRET_ENV = "INSTANTLY_WEBHOOK_SECRET"  # noqa: S105 - the variable's name, not a secret
HOOK_ID_ENV = "INSTANTLY_WEBHOOK_ID"
HEADER = "X-FF-Webhook-Secret"
HOOK_NAME = "F&F dashboard: reply alerts"
ENV_FILE = BACKEND_DIR / ".env"
MAX_BODY = 512_000  # bytes; a reply with a long HTML body still fits
MAX_STEPS = 60

REPLIES = Collection("instantly_replies", "instantly_replies.json", 1000, order="received_at")
RUNS = Collection("workflow_runs", "workflow_runs.json", 500, order="at")
WORKFLOWS = Collection("workflows", "workflows.json", 500)  # written by the Workflows page; only read here

AUTO_SUBJECT = re.compile(r"^\s*(automatic reply|auto[- ]?reply|autoreply|out of (the )?office|ooo\b)", re.I)
_TAGS = re.compile(r"<(script|style)[^>]*>.*?</\1>|<[^>]+>", re.I | re.S)
_VAR = re.compile(r"\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}")


# ---------------------------------------------------------------- secret


def _secret() -> str | None:
    s = get_settings()
    return s.INSTANTLY_WEBHOOK_SECRET.get_secret_value() if s.INSTANTLY_WEBHOOK_SECRET else None


async def _save_env(name: str, value: str | None) -> None:
    """Keep a server-only value the same way pasted keys are kept (app/api/integrations.py)."""
    if private_store.enabled():
        if value is None:
            await private_store.delete_env(name)
        else:
            await private_store.set_env(name, value)
    elif not ON_VERCEL:
        ENV_FILE.parent.mkdir(parents=True, exist_ok=True)
        ENV_FILE.touch(exist_ok=True)
        if value is None:
            dotenv.unset_key(ENV_FILE, name, quote_mode="never")
        else:
            dotenv.set_key(ENV_FILE, name, value, quote_mode="never")
    if value is None:
        os.environ.pop(name, None)
    else:
        os.environ[name] = value
    get_settings.cache_clear()


# ---------------------------------------------------------------- reply


def _text(v: Any, limit: int = 4000) -> str:
    return re.sub(r"\s+", " ", str(v or "")).strip()[:limit]


def reply_from_hook(p: dict[str, Any]) -> dict[str, Any]:
    """Instantly's reply_received payload, in the shape this app keeps."""
    body = _text(p.get("reply_text") or p.get("reply_text_snippet"))
    if not body and isinstance(p.get("reply_html"), str):
        body = _text(_TAGS.sub(" ", p["reply_html"]))
    subject = _text(p.get("reply_subject") or p.get("email_subject"), 300)
    lead = _text(p.get("lead_email") or p.get("email"), 320).lower()
    received = _text(p.get("timestamp"), 40) or datetime.now(UTC).isoformat()
    key = _text(p.get("email_id") or p.get("reply_email_id") or p.get("id"), 200)
    rid = key or hashlib.sha256(f"{lead}|{received}|{subject}".encode()).hexdigest()[:32]
    return {
        "id": rid,
        "received_at": received,
        "from_email": lead or None,
        "subject": subject or None,
        "text": body,
        "campaign_id": _text(p.get("campaign_id"), 100) or None,
        "campaign_name": _text(p.get("campaign_name"), 200) or None,
        "first_name": _text(p.get("firstName") or p.get("first_name"), 100),
        "last_name": _text(p.get("lastName") or p.get("last_name"), 100),
        "company": _text(p.get("companyName") or p.get("company_name") or p.get("company"), 200),
        "title": _text(p.get("jobTitle") or p.get("job_title") or p.get("title"), 200),
        "account": _text(p.get("email_account"), 320) or None,
        "unibox_url": _text(p.get("unibox_url"), 500) or None,
        "auto": bool(AUTO_SUBJECT.match(subject)),
    }


def variables(r: dict[str, Any]) -> dict[str, str]:
    """The {{variables}} a "Reply received" workflow can use (see CONTACT_VARS etc. in lib/workflows.js)."""
    return {
        "contact.email": r.get("from_email") or "",
        "contact.first_name": r.get("first_name") or "",
        "contact.last_name": r.get("last_name") or "",
        "contact.company": r.get("company") or "",
        "contact.title": r.get("title") or "",
        "campaign.name": r.get("campaign_name") or "",
        "campaign.id": r.get("campaign_id") or "",
        "reply.text": r.get("text") or "",
        "reply.subject": r.get("subject") or "",
        "reply.received_at": r.get("received_at") or "",
        "reply.link": r.get("unibox_url") or "",
    }


def render(template: str, data: dict[str, str]) -> str:
    return _VAR.sub(lambda m: data.get(m.group(1), ""), str(template or ""))


def check(cond: dict[str, Any], data: dict[str, str]) -> bool:
    """Same rules as check() in lib/workflows.js."""
    v = str(data.get(str(cond.get("field") or ""), "")).lower()
    x = str(cond.get("value") or "").lower()
    rules = {
        "is": lambda: v == x,
        "is_not": lambda: v != x,
        "contains": lambda: x in v,
        "not_contains": lambda: x not in v,
        "empty": lambda: not v,
        "not_empty": lambda: bool(v),
        "gt": lambda: float(v) > float(x),
        "lt": lambda: float(v) < float(x),
    }
    try:
        return bool(rules.get(str(cond.get("op")), lambda: False)())
    except ValueError:
        return False


# ---------------------------------------------------------------- workflows


def matches(wf: dict[str, Any], reply: dict[str, Any]) -> bool:
    if wf.get("status") != "published":
        return False
    for t in wf.get("triggers") or []:
        if t.get("type") != "reply_received":
            continue
        cfg = t.get("config") or {}
        if cfg.get("campaign") and cfg["campaign"] != reply.get("campaign_id"):
            continue
        return True
    return False


def _branch(step: dict[str, Any], data: dict[str, str]) -> dict[str, Any] | None:
    for b in step.get("branches") or []:
        conds = b.get("conditions") or []
        if b.get("else"):
            return b
        hit = (
            any(check(c, data) for c in conds)
            if b.get("match") == "any"
            else all(check(c, data) for c in conds)
        )
        if conds and hit:
            return b
    return None


async def _run_steps(steps: list[dict[str, Any]], data: dict[str, str], out: list[dict[str, Any]]) -> bool:
    """Run a list of steps, adding one record per step to `out`. False once the workflow should stop."""
    for s in steps:
        if len(out) >= MAX_STEPS:
            out.append({"type": "stop", "status": "error", "detail": f"Stopped after {MAX_STEPS} steps."})
            return False
        kind = s.get("type")
        cfg = s.get("config") or {}
        if kind == "if_else":
            hit = _branch(s, data)
            out.append(
                {"type": kind, "status": "done", "detail": f"Took “{(hit or {}).get('name', 'none')}”"}
            )
            return await _run_steps(hit.get("steps") or [], data, out) if hit else True
        if kind == "end":
            out.append({"type": kind, "status": "done", "detail": "Workflow ended"})
            return False
        if kind == "slack":
            channel = str(cfg.get("channel") or "").strip()
            text = render(cfg.get("message") or "", data).strip()
            if not channel or not text:
                out.append(
                    {"type": kind, "status": "error", "detail": "Set the channel and message on this step."}
                )
                continue
            try:
                await slack.post_message(channel, text[:3500])
                out.append({"type": kind, "status": "done", "detail": f"Posted in {channel}"})
            except ConnectorError as exc:
                out.append({"type": kind, "status": "error", "detail": str(exc)[:300]})
            continue
        out.append({"type": kind, "status": "skipped", "detail": "Not automatic yet"})
    return True


async def run_workflows(reply: dict[str, Any]) -> list[dict[str, Any]]:
    data = variables(reply)
    runs = []
    for wf in await WORKFLOWS.list():
        if not matches(wf, reply):
            continue
        steps: list[dict[str, Any]] = []
        await _run_steps(wf.get("steps") or [], data, steps)
        run = {
            "id": f"{wf.get('id')}:{reply['id']}"[:200],
            "at": datetime.now(UTC).isoformat(),
            "workflow_id": wf.get("id"),
            "workflow": str(wf.get("name") or "Workflow")[:200],
            "reply_id": reply["id"],
            "from_email": reply.get("from_email"),
            "steps": steps,
            "ok": not any(x["status"] == "error" for x in steps),
        }
        await RUNS.put(run)
        runs.append(run)
    return runs


# ---------------------------------------------------------------- receiver


@hooks.post("/instantly")
async def instantly_hook(request: Request) -> dict[str, Any]:
    expected = _secret()
    if not expected:
        raise HTTPException(503, "Reply alerts are off.")
    if not hmac.compare_digest(request.headers.get(HEADER, "").encode(), expected.encode()):
        raise HTTPException(401, "Wrong or missing webhook secret.")
    raw = await request.body()
    if len(raw) > MAX_BODY:
        raise HTTPException(413, "Too large.")
    try:
        payload = await request.json()
    except ValueError as exc:
        raise HTTPException(400, "Send JSON.") from exc
    if not isinstance(payload, dict):
        raise HTTPException(400, "Send a JSON object.")
    if payload.get("event_type") != "reply_received":
        return {"ok": True, "ignored": str(payload.get("event_type"))[:60]}
    reply = reply_from_hook(payload)
    try:
        if await REPLIES.get(reply["id"]):
            return {"ok": True, "duplicate": True}
        await REPLIES.put(reply)
        await outreach.mark_stale()  # the Inbox and Follow-ups read Instantly afresh next time
        runs = [] if reply["auto"] else await run_workflows(reply)
    except StoreError as exc:
        log.warning("reply_alert_store_failed", error=str(exc))
        raise HTTPException(503, "Couldn't save the reply; Instantly will try again.") from exc
    await outreach.sync_after_reply()  # after Slack, so a slow sync never delays the alert
    if not reply["auto"]:
        await inbox_agents.after_new_reply(reply["from_email"])  # sort it and draft an answer
    log.info("reply_alert", auto=reply["auto"], workflows=len(runs))
    return {"ok": True, "auto": reply["auto"], "workflows": len(runs)}


# ---------------------------------------------------------------- on / off


class AlertsStatus(BaseModel):
    on: bool
    replies: list[dict[str, Any]] = []
    runs: list[dict[str, Any]] = []


def _public_url(request: Request) -> str:
    proto = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    return f"{proto}://{host}/api/hooks/instantly"


@router.get("", response_model=AlertsStatus)
async def status() -> AlertsStatus:
    keep = ("id", "received_at", "from_email", "subject", "campaign_name", "auto")
    return AlertsStatus(
        on=bool(_secret() and os.environ.get(HOOK_ID_ENV)),
        replies=[{k: r.get(k) for k in keep} for r in await REPLIES.list(10)],
        runs=await RUNS.list(20),
    )


@router.post("", response_model=AlertsStatus, dependencies=[Depends(require_admin)])
async def turn_on(request: Request) -> AlertsStatus:
    url = _public_url(request)
    if not url.startswith("https://") or "localhost" in url or "127.0.0.1" in url:
        raise HTTPException(
            400, "Turn this on from the live website: Instantly can only reach a public https address."
        )
    old = os.environ.get(HOOK_ID_ENV)
    secret = secrets.token_urlsafe(32)
    try:
        made = await instantly.create_webhook(
            name=HOOK_NAME, url=url, event_type="reply_received", headers={HEADER: secret}
        )
    except ConnectorError as exc:
        raise HTTPException(502, str(exc)) from exc
    hook_id = str((made or {}).get("id") or "")
    if not hook_id:
        raise HTTPException(502, "Instantly didn't return the new webhook's id.")
    await _save_env(SECRET_ENV, secret)
    await _save_env(HOOK_ID_ENV, hook_id)
    if old and old != hook_id:
        try:
            await instantly.delete_webhook(old)
        except (ConnectorError, ValueError) as exc:
            log.warning("old_webhook_not_deleted", error=str(exc)[:200])
    return await status()


@router.delete("", response_model=AlertsStatus, dependencies=[Depends(require_admin)])
async def turn_off() -> AlertsStatus:
    hook_id = os.environ.get(HOOK_ID_ENV)
    if hook_id:
        try:
            await instantly.delete_webhook(hook_id)
        except ConnectorError as exc:
            if "404" not in str(exc):
                raise HTTPException(502, str(exc)) from exc
    for name in (SECRET_ENV, HOOK_ID_ENV):
        if os.environ.get(name):  # only clear what is set, so turning off twice writes nothing
            await _save_env(name, None)
    return await status()
