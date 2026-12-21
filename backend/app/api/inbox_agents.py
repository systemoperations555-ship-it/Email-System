"""The Inbox Manager and the Reply Agent, running for real on Instantly replies.

The app gathers the context itself (the whole thread, the campaign, whether its Event Map row has a confirmed
invite link) and asks each agent for one JSON answer, so the agents have no tools and cannot send or change
anything:

- Inbox Manager: intent, sentiment, confidence, route (reply_agent / human / none), questions, out-of-office
  date, lead facts. Saved on the conversation (inbox_state.triage) and used as its Inbox category unless a
  person picked one.
- Reply Agent: for replies routed to it, a draft in the F&F voice. Placeholders are filled by code; the invite
  link stays "[EVENT LINK]" so the Inbox fills it from the confirmed Event Map row and checks it. The draft
  waits in the Inbox reply box: a person reads it and presses Send, which sends it.

Sorting runs on new replies (after the Instantly webhook) only when auto-run ("Auto-sort") is on. Drafts are
written ahead whenever a model key is saved: for each new reply after the webhook, and for every waiting
conversation while the Inbox is open (one fast-model call each). Every run is logged in Agent Activity.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from agents.registry import prompt_for, skills_for
from agents.skills import with_skills
from app.ai import providers
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured
from app.ai.openai_compat import run_model
from app.api import outreach
from app.auth import User, require_admin
from app.brain import store
from app.connectors import ConnectorError, instantly
from app.local_data import now_iso
from app.logging import get_logger
from app.settings import get_settings
from app.shared_store import AGENT_SETTINGS, Collection, StoreError

log = get_logger(__name__)
router = APIRouter(prefix="/api/outreach/agents", tags=["agents"])

INBOX_MANAGER, REPLY_AGENT = "inbox_manager", "reply_agent"
EVENT_MAP = Collection("event_map", "event_map.json", 1000)  # the Event Map page writes it
INTENTS = (
    "interested_send_link",
    "question_about_event",
    "cant_make_date",
    "different_city",
    "already_registered",
    "not_raising_not_fit",
    "referral",
    "investor_or_sponsor",
    "pricing_or_commercial",
    "unsubscribe",
    "hostile",
    "out_of_office",
    "other",
)
ROUTES = ("reply_agent", "human", "none")
HANDOFFS = ("reviewer", "investor", "sponsor_press")
# The Inbox category each intent files under (the Inbox's categories are broader than the intents).
CATEGORY_OF = {
    "interested_send_link": "interested",
    "question_about_event": "question",
    "pricing_or_commercial": "question",
    "cant_make_date": "other",
    "different_city": "other",
    "already_registered": "other",
    "referral": "wrong_person",
    "investor_or_sponsor": "other",
    "not_raising_not_fit": "not_interested",
    "unsubscribe": "not_interested",
    "hostile": "not_interested",
    "out_of_office": "out_of_office",
    "other": "other",
}
SKIP_CATEGORIES = ("out_of_office", "auto_reply")  # the rules already sort these well; no model call needed
MAX_BATCH = 10
AUTO_BATCH = 1  # per new-reply webhook (it runs inside that request): only the reply that arrived
# "Write with AI" answers in seconds on Haiku; background drafts keep the Agent Setup model.
FAST_MODEL = "claude-haiku-5-5"
LEAD_FENCE = re.compile(r"<\s*/?\s*lead_email\b[^>]*>", re.IGNORECASE)
AUTO_DAYS = 2
# Prewritten drafts: every conversation the Inbox lists under "Needs reply" gets one, on the fast model.
REPLY_CATEGORIES = ("interested", "meeting_requested", "question", "other")
PREWRITE_DAYS = 90
HOT = ("interested", "meeting_requested")  # written first
PREWRITE_PARALLEL = 4
TRANSCRIPT_MESSAGES = 8
MESSAGE_CHARS = 3000

TRIAGE_NOTE = """
In this run the app has already gathered the context below and does every Instantly action itself, so you
have no tools: classify and route this one reply. Answer with only one JSON object and no other text:
{"intent": "<one intent from triage-rules>", "sentiment": "positive|neutral|negative", "confidence": 0.0-1.0,
"route": "reply_agent|human|none", "handoff_to": "reviewer|investor|sponsor_press|null",
"ooo_until": "YYYY-MM-DD or null", "questions_asked": [], "requested_city": null, "date_constraint": null,
"lead_facts": {}, "summary": "one short sentence for the team about what the lead wants"}"""

REPLY_NOTE = """
In this run the app has already gathered the context below, and you have no tools. Write the answer to the
lead's latest message, or decide a person should handle it. Answer with only one JSON object and no other
text:
{"action": "draft|escalate|no_action", "body": "the reply with its placeholders, or empty",
"reason": "why, when you escalate or take no action", "summary": "one short sentence for the team"}
A person reads every draft before it is sent. The approved event facts are what your skills say about the
format and what our own campaign emails in the conversation say (the event, its city and date): you may
repeat those in your own words. When the lead asks something neither answers, escalate. Never use
{{EVENT_NAME}}, {{EVENT_DATE}}, {{EVENT_TIME}} or {{EVENT_CITY}}: write the fact from our email instead."""

WRITE_NOTE = """
A person on the team will read this reply and send it themselves, so here you always write it. This
overrides the rule above about escalating: never escalate or take no action, always answer with
"action": "draft" and a complete reply. Answer what you can. Where the lead asks something the approved
facts, your skills and our campaign emails don't answer (which investors attend, the venue address, a
partnership offer...), never invent it: leave a short blank in capitals and square brackets, like
[WHICH FUNDS ATTEND], and say in "reason", in one sentence, what the person must check before sending."""
# Write attempts made under the WRITE_NOTE above. Earlier ones that declined are tried once more.
WRITE_RULE = 2


# ---------------------------------------------------------------- settings


async def auto_run() -> bool:
    """Whether the agents run by themselves on new replies (on unless an admin turned it off)."""
    try:
        row = await AGENT_SETTINGS.get(INBOX_MANAGER)
    except StoreError:
        return False
    return (row or {}).get("auto_run", True) is not False


def model_ready() -> bool:
    """The model chosen for both agents has a key saved."""
    return all(
        providers.configured(providers.model_choice(role, get_settings())["provider"])
        for role in (INBOX_MANAGER, REPLY_AGENT)
    )


class SettingsIn(BaseModel):
    auto_run: bool


@router.get("/settings")
async def get_agent_settings() -> dict[str, Any]:
    return {"auto_run": await auto_run(), "model_ready": model_ready()}


@router.put("/settings")
async def put_agent_settings(
    body: SettingsIn, user: Annotated[User, Depends(require_admin)]
) -> dict[str, Any]:
    row = (await AGENT_SETTINGS.get(INBOX_MANAGER)) or {"id": INBOX_MANAGER, "created": now_iso()}
    row.update(auto_run=body.auto_run, changed_by=user.email, changed=now_iso())
    await AGENT_SETTINGS.put(row)
    return {"auto_run": body.auto_run, "model_ready": model_ready()}


# ---------------------------------------------------------------- context


def transcript(messages: list[dict[str, Any]]) -> str:
    """The thread, oldest first, the lead's words fenced as data."""
    lines = []
    for m in messages[-TRANSCRIPT_MESSAGES:]:
        text = str(m.get("text") or "")[:MESSAGE_CHARS]
        if m.get("direction") == "in":  # the lead can't close the fence around their own words
            text = LEAD_FENCE.sub("", text)
        when = str(m.get("at") or "")[:16].replace("T", " ")
        if m.get("direction") == "in":
            lines.append(f"[{when}] The lead wrote:\n<lead_email>\n{text}\n</lead_email>")
        elif m.get("direction") == "reply":
            lines.append(f"[{when}] We replied by hand:\n{text}")
        else:
            step = f" (step {m['step']})" if m.get("step") else ""
            lines.append(f"[{when}] Our campaign email{step}:\n{text}")
    return "\n\n".join(lines)


async def link_status(campaign_id: str | None) -> tuple[bool, str]:
    """Whether a reply to this campaign can carry an invite link, and how to tell the Reply Agent.

    The Event Map decides when it has a link for the campaign (it must be confirmed). When it has none, the
    link in the campaign's own emails is used: the one these leads were already sent."""
    if not campaign_id:
        return False, "This reply has no campaign, so there is no invite link: don't use {{EVENT_LINK}}."
    try:
        row = await EVENT_MAP.get(str(campaign_id))
    except StoreError:
        row = None
    ok = (
        bool(row)
        and bool(row.get("link") or row.get("eventId"))
        and row.get("confirmedVersion") == row.get("version")
    )
    invite = "put {{EVENT_LINK}} on its own line to invite."
    if ok:
        return True, f"This campaign has a confirmed invite link: {invite}"
    if not (row and (row.get("link") or row.get("eventId"))):
        try:
            found = (await outreach.invite_links(saved_ok=True)).get(str(campaign_id))
        except StoreError:
            found = None
        if found:
            return True, f"This campaign's emails invite people to {found}: {invite}"
    return False, (
        "This campaign has no confirmed invite link yet, so don't use {{EVENT_LINK}}. If the lead wants the "
        "invite, say a teammate will send the details shortly."
    )


def parse_json(text: str) -> dict[str, Any]:
    """The first {...} object in a model's answer."""
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("no JSON object in the answer")
    data = json.loads(text[start : end + 1])
    if not isinstance(data, dict):
        raise ValueError("the answer is not a JSON object")
    return data


def clean_triage(d: dict[str, Any]) -> dict[str, Any]:
    """The Inbox Manager's answer with every field checked; unknown values fall back to the careful one."""
    intent = d.get("intent") if d.get("intent") in INTENTS else "other"
    route = d.get("route") if d.get("route") in ROUTES else "human"
    try:
        conf = max(0.0, min(1.0, float(d.get("confidence", 0))))
    except (TypeError, ValueError):
        conf = 0.0
    if route == "reply_agent" and conf < 0.8:  # handoff-routing: unsure replies go to a person
        route = "human"
    handoff = d.get("handoff_to") if d.get("handoff_to") in HANDOFFS else None
    if route == "human" and not handoff:
        handoff = "reviewer"
    questions = d.get("questions_asked") if isinstance(d.get("questions_asked"), list) else []
    facts = d.get("lead_facts") if isinstance(d.get("lead_facts"), dict) else {}
    ooo = str(d.get("ooo_until") or "")[:10]
    sentiment = d.get("sentiment")
    return {
        "intent": intent,
        "category": CATEGORY_OF[intent],
        "sentiment": sentiment if sentiment in ("positive", "neutral", "negative") else "neutral",
        "confidence": round(conf, 2),
        "route": route,
        "handoff_to": handoff if route == "human" else None,
        "ooo_until": ooo if re.fullmatch(r"\d{4}-\d{2}-\d{2}", ooo) else None,
        "questions_asked": [str(q)[:300] for q in questions[:8]],
        "requested_city": str(d["requested_city"])[:80] if d.get("requested_city") else None,
        "date_constraint": str(d["date_constraint"])[:160] if d.get("date_constraint") else None,
        "lead_facts": {str(k)[:40]: str(v)[:200] for k, v in list(facts.items())[:10]},
        "summary": str(d.get("summary") or "")[:300],
    }


_sender_names: dict[str, str] = {}
SENDERS_S = 24 * 3600.0  # an inbox missing from the saved names is looked up again after this


async def sender_first_name(account: str | None) -> str | None:
    """The sending inbox's first name, as Instantly has it. Kept in memory and saved for every server
    instance, so a draft doesn't wait for Instantly's account list on a fresh one."""
    if not account:
        return None
    key = account.lower()
    if key not in _sender_names:
        try:
            saved = await outreach.SNAPSHOTS.get("senders") or {}
        except StoreError:
            saved = {}
        names = saved.get("names") if isinstance(saved.get("names"), dict) else {}
        _sender_names.update(names)
        if key not in names and time.time() - float(saved.get("synced") or 0) >= SENDERS_S:
            await _read_senders()
        _sender_names.setdefault(key, "")
    return _sender_names[key] or None


async def _read_senders() -> None:
    cursor = None
    found: dict[str, str] = {}
    try:
        for _ in range(10):
            page = await instantly.list_accounts(starting_after=cursor)
            items = (page or {}).get("items") or []
            for a in items:
                if isinstance(a, dict) and a.get("email"):
                    found[str(a["email"]).lower()] = str(a.get("first_name") or "").strip()
            cursor = (page or {}).get("next_starting_after")
            if not items or not cursor:
                break
    except ConnectorError:
        return
    _sender_names.update(found)
    try:
        await outreach.SNAPSHOTS.put({"id": "senders", "names": found, "synced": time.time()})
    except StoreError:
        log.warning("senders_not_saved")


def fill(body: str, first_name: str | None, sender: str | None) -> str:
    """Fill what code knows. The link stays [EVENT LINK] for the Inbox's Event Map check; anything else
    unknown becomes a bracketed blank a person must fill (the reply route refuses to queue one)."""
    out = body.replace("{{FIRST_NAME}}", first_name or "there")
    out = out.replace("{{SENDER_FIRST_NAME}}", sender or "[YOUR NAME]")
    out = out.replace("{{EVENT_LINK}}", "[EVENT LINK]")
    out = re.sub(r"\{\{\s*([A-Za-z_]+)\s*\}\}", lambda m: f"[{m.group(1).replace('_', ' ').upper()}]", out)
    return out.strip()


# ---------------------------------------------------------------- one model call


class AgentFailed(RuntimeError):
    def __init__(self, message: str, *, fatal: bool = False) -> None:
        super().__init__(message)
        self.fatal = fatal  # every other run would fail the same way (no model key)


async def _ask(
    role: str, note: str, prompt: str, summary: str, *, fast: bool = False
) -> tuple[dict[str, Any], float | None]:
    """`fast` (Write with AI, where a person is waiting) uses FAST_MODEL when the agent runs on Claude."""
    system = with_skills(prompt_for(role) or "", skills_for(role), has_tools=False) + "\n" + note
    started = now_iso()
    try:
        r = await run_model(role, system, prompt, get_settings(), claude_model=FAST_MODEL if fast else None)
    except ClaudeNotConfigured as exc:
        raise AgentFailed("No AI model key is saved. Add one on the Integrations page.", fatal=True) from exc
    except ClaudeCallFailed as exc:
        await store.record_usage(role, summary, exc.usage, exc.cost_usd, status="failed")
        await store.record_activity(
            role, "run", summary, status="failed", cost_usd=exc.cost_usd, error=exc.reason, started=started
        )
        raise AgentFailed(f"The model call failed ({exc.reason}).") from exc
    await store.record_usage(role, summary, r.usage, r.cost_usd)
    try:
        data = parse_json(r.text)
    except ValueError as exc:
        await store.record_activity(
            role, "run", summary, status="failed", cost_usd=r.cost_usd, error=str(exc), started=started
        )
        raise AgentFailed("The agent's answer couldn't be read.") from exc
    await store.record_activity(role, "run", summary, cost_usd=r.cost_usd, started=started)
    return data, r.cost_usd


# ---------------------------------------------------------------- the two agents on one conversation


async def _thread_row(thread_id: str) -> dict[str, Any]:
    data = await outreach.inbox()
    row = next((t for t in data["threads"] if t["id"] == thread_id), None)
    if row is None:
        raise HTTPException(404, "That conversation isn't in the Inbox.")
    return row


async def _save(thread_id: str, **fields: Any) -> dict[str, Any]:
    row = (await outreach.INBOX_STATE.get(thread_id)) or {"id": thread_id}
    row.update(fields, updated=now_iso())
    return await outreach.INBOX_STATE.put(row)


async def run_thread(
    thread_id: str, *, force: bool = False, write: bool = False, offline: bool = False
) -> dict[str, Any]:
    """Triage the conversation's newest reply, then draft an answer when it is routed to the Reply Agent.
    Work already done for the same reply is reused unless `force`.

    `write` is the Inbox's "Write with AI": a draft now, whatever the route, with one model call when the
    reply hasn't been sorted yet (sorting it can wait for "Sort new replies").

    `offline` reads the conversation as saved here, never from Instantly (background drafts)."""
    t = await _thread_row(thread_id)
    # Everything a run needs at once, so a person pressing Write with AI waits for one round, not five.
    state, messages, (has_link, link_note), sender = await asyncio.gather(
        outreach.INBOX_STATE.get(thread_id),
        outreach.saved_thread(thread_id) if offline else outreach.thread(thread_id),
        link_status(t.get("campaign_id")),
        sender_first_name(t.get("account")),
    )
    state = state or {}
    email_id = t["email_id"]
    who = t.get("name") or t.get("lead") or "the lead"
    company = f", {t['company']}" if t.get("company") else ""
    context = (
        f"Lead: {who} <{t.get('lead')}>{company}\nCampaign: {t.get('campaign') or 'unknown'}\n\n"
        f"The conversation, oldest first:\n\n{transcript(messages)}"
    )

    triage = state.get("triage") if (state.get("triage") or {}).get("email_id") == email_id else None
    if (triage is None and not write) or force:
        data, cost = await _ask(INBOX_MANAGER, TRIAGE_NOTE, context, f"Triage: reply from {who}")
        triage = {**clean_triage(data), "email_id": email_id, "at": now_iso(), "cost_usd": cost}
        await _save(thread_id, triage=triage)

    draft = state.get("draft") if (state.get("draft") or {}).get("email_id") == email_id else None
    wants_reply = write or (triage["route"] == "reply_agent" and not t.get("answered") and not t.get("done"))
    if wants_reply and (draft is None or force or write):
        prompt = (
            f"{context}\n\nThe Inbox Manager's triage:\n"
            f"{json.dumps(triage, ensure_ascii=False) if triage else 'not sorted yet'}\n\n"
            f"Invite link: {link_note}"
        )
        note = REPLY_NOTE + (WRITE_NOTE if write else "")
        data, cost = await _ask(REPLY_AGENT, note, prompt, f"Draft: reply to {who}", fast=write)
        action = (
            data.get("action") if data.get("action") in ("draft", "escalate", "no_action") else "escalate"
        )
        body = str(data.get("body") or "")[:4000]
        if write and body.strip():
            action = "draft"  # asked for a reply: one written with a note on what to check still counts
        if action == "draft" and not body.strip():
            action = "escalate"
        first = (t.get("name") or "").split(" ")[0] or None
        draft = {
            "email_id": email_id,
            "action": action,
            "body": fill(body, first, sender) if action == "draft" else "",
            "reason": str(data.get("reason") or "")[:400],
            "summary": str(data.get("summary") or "")[:300],
            "has_link": has_link,
            "write": write,  # written on request: never asked for again for this reply
            **({"rule": WRITE_RULE} if write else {}),
            "at": now_iso(),
            "cost_usd": cost,
        }
        await _save(thread_id, draft=draft)
    return {"triage": triage, "draft": draft if wants_reply else None}


def _todo(threads: list[dict[str, Any]], state: dict[str, dict[str, Any]], days: int) -> list[dict[str, Any]]:
    """Recent open conversations whose newest reply the Inbox Manager hasn't read yet."""
    since = (datetime.now(UTC) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    return [
        t
        for t in threads
        if t["received_at"] >= since
        and not t.get("archived")
        and not t.get("done")
        and t.get("auto_category") not in SKIP_CATEGORIES
        and ((state.get(t["id"]) or {}).get("triage") or {}).get("email_id") != t["email_id"]
    ]


async def run_new(
    limit: int = AUTO_BATCH, days: int = AUTO_DAYS, lead: str | None = None, *, only_lead: bool = False
) -> dict[str, Any]:
    """Run both agents on recent replies they haven't read, at most `limit`: `lead`'s conversation first
    (the reply that just arrived), then the oldest. `only_lead` skips everyone else's."""
    data = await outreach.inbox()
    state = {r["id"]: r for r in await outreach.INBOX_STATE.list()}
    todo = _todo(data["threads"], state, days)
    who = (lead or "").lower()
    if only_lead:
        todo = [t for t in todo if who and t.get("lead") == who]
    batch = sorted(todo, key=lambda t: (not who or t.get("lead") != who, t["received_at"]))[:limit]
    done = drafted = 0
    errors: list[str] = []
    for t in batch:
        try:
            out = await run_thread(t["id"])
        except AgentFailed as exc:
            errors.append(str(exc))
            if exc.fatal:
                break  # no model key: every other reply would fail the same way
            continue
        done += 1
        drafted += bool(out["draft"] and out["draft"]["action"] == "draft")
    return {
        "ran": done,
        "drafted": drafted,
        "failed": len(errors),
        "left": len(todo) - done,
        "errors": errors[:3],
    }


def needs_reply(t: dict[str, Any]) -> bool:
    """The Inbox's "Needs reply" (needsReply in frontend/src/lib/outreachLive.js)."""
    return (
        not t.get("archived")
        and not t.get("done")
        and not t.get("answered")
        and t.get("category") in REPLY_CATEGORIES
    )


def _unwritten(
    threads: list[dict[str, Any]], state: dict[str, dict[str, Any]], days: int
) -> list[dict[str, Any]]:
    """Conversations waiting for an answer that have no draft for their newest reply yet."""
    since = (datetime.now(UTC) - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%S")
    return [
        t
        for t in threads
        if t["received_at"] >= since
        and needs_reply(t)
        and not _has_draft((state.get(t["id"]) or {}).get("draft"), t["email_id"])
    ]


def _has_draft(draft: dict[str, Any] | None, email_id: str) -> bool:
    """A reply to put in the box, or an attempt under the current write rule already made for this reply
    (so a model that declines isn't asked again on every pass)."""
    d = draft or {}
    tried = bool(d.get("write")) and d.get("rule") == WRITE_RULE
    return d.get("email_id") == email_id and (d.get("action") == "draft" or tried)


async def prewrite(
    limit: int = MAX_BATCH,
    days: int = PREWRITE_DAYS,
    lead: str | None = None,
    *,
    only_lead: bool = False,
) -> dict[str, Any]:
    """Write a draft for up to `limit` waiting conversations, newest first, so each one opens with its
    answer already in the reply box. One fast-model call each, PREWRITE_PARALLEL at a time."""
    data = await outreach.inbox()
    state = {r["id"]: r for r in await outreach.INBOX_STATE.list()}
    todo = _unwritten(data["threads"], state, days)
    who = (lead or "").lower()
    if only_lead:
        todo = [t for t in todo if who and t.get("lead") == who]
    # Interested leads and meeting requests first, newest first within each.
    batch = sorted(todo, key=lambda t: (t["category"] in HOT, t["received_at"]), reverse=True)[:limit]
    sem = asyncio.Semaphore(PREWRITE_PARALLEL)
    drafts: dict[str, Any] = {}
    errors: list[str] = []
    stop = False

    async def one(t: dict[str, Any]) -> None:
        nonlocal stop
        async with sem:
            if stop:
                return
            try:
                # The saved copy: reading 100+ conversations from Instantly would use up its
                # per-minute allowance and stop the Inbox from refreshing.
                out = await run_thread(t["id"], write=True, offline=True)
            except AgentFailed as exc:
                errors.append(str(exc))
                stop = stop or exc.fatal  # no model key: every other one would fail the same way
                return
            drafts[t["id"]] = out["draft"]

    await asyncio.gather(*(one(t) for t in batch))
    return {
        "written": len(drafts),
        "failed": len(errors),
        "left": len(todo) - len(drafts),
        "drafts": drafts,
        "errors": errors[:3],
    }


async def after_new_reply(lead: str | None = None) -> None:
    """Called after the Instantly webhook. Best effort: a failure is logged, never raised."""
    try:
        if not lead or not model_ready():
            return
        if await auto_run():
            # Only the reply that just arrived, so Instantly is not kept waiting; "Sort new replies" does
            # the rest.
            out = await run_new(lead=lead, only_lead=True)
            log.info("agents_after_reply", **{k: v for k, v in out.items() if k != "errors"})
        # Sorted or not: it opens with a draft already in the reply box.
        wrote = await prewrite(limit=1, lead=lead, only_lead=True)
        log.info("agents_prewrite_after_reply", written=wrote["written"], failed=wrote["failed"])
    except Exception as exc:  # the webhook must still answer
        log.warning("agents_after_reply_failed", error=str(exc)[:200])


# ---------------------------------------------------------------- routes


@router.post("/run/{thread_id}")
async def run_one(thread_id: str, force: bool = False, write: bool = False) -> dict[str, Any]:
    outreach._check_thread(thread_id)
    try:
        return await run_thread(thread_id, force=force, write=write)
    except AgentFailed as exc:
        raise HTTPException(502, str(exc)) from exc


class BatchIn(BaseModel):
    limit: int = Field(5, ge=1, le=MAX_BATCH)
    days: int = Field(3, ge=1, le=30)


@router.post("/run-new")
async def run_batch(body: BatchIn) -> dict[str, Any]:
    return await run_new(limit=body.limit, days=body.days)


class PrewriteIn(BaseModel):
    limit: int = Field(8, ge=1, le=MAX_BATCH)


@router.post("/prewrite")
async def prewrite_batch(body: PrewriteIn) -> dict[str, Any]:
    """The Inbox calls this while open, until each waiting conversation has a draft (whatever Auto-sort is:
    drafts cost one fast-model call each, and a person still sends every one)."""
    if not model_ready():
        return {"written": 0, "failed": 0, "left": 0, "drafts": {}, "errors": [], "off": True}
    return await prewrite(limit=body.limit)
