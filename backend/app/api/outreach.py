"""Email Outreach pages, read live from Instantly: Inbox, Follow-ups, Sequences & A/B and Deliverability.

Inbox
- GET  /api/outreach/inbox: every conversation a lead answered (all received emails, out-of-office
  included), newest first, with a category, whether we answered, and the team's own labels.
- GET  /api/outreach/inbox/thread/{thread_id}: the whole conversation, oldest first, as plain text.
- PUT  /api/outreach/inbox/state/{thread_id}: the team's category, archived or done mark for a conversation.
- POST /api/outreach/inbox/thread/{thread_id}/read: mark it read in Instantly.
- POST /api/outreach/inbox/reply: answer a lead. Sent at once through Instantly (a person wrote or read it
  and pressed Send; it never waits in the Approval Center), and logged in Agent Activity. Sending still needs
  OUTBOUND_SEND_ENABLED=true; while it is off nothing is sent or kept, and the reason is shown.
Follow-ups
- POST /api/outreach/followups/sync: turn conversations that wait on us into rows of the "followups" list the
  Follow-ups page shows (and close the ones answered in Instantly). Edits made on that page are kept.
Sequences & A/B
- GET  /api/outreach/sequences: every campaign's steps and variants (subject, opening line, body) with sent,
  reply and auto-reply numbers per step and variant, from Instantly's step analytics.
Deliverability
- GET  /api/outreach/accounts: every sending account with status, warm-up score and daily limit.

Read-only towards Instantly except "mark read" and an approved reply. Answers are kept for a minute per
server instance (?refresh=true skips that).
"""

from __future__ import annotations

import asyncio
import hashlib
import html
import re
import time
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.auth import User, current_user
from app.brain.store import record_activity
from app.connectors import ConnectorError, instantly
from app.logging import get_logger
from app.settings import get_settings
from app.shared_store import Collection, StoreError

log = get_logger(__name__)
router = APIRouter(prefix="/api/outreach", tags=["outreach"])

CACHE_S = 60.0
MAX_PAGES = {"received": 60, "manual": 30}  # 100 emails a page
MIN_SYNC_S = 45.0  # at most one Instantly check per kind this often
NAMES_S = 300.0  # campaign names are read from Instantly at most this often
FULL_SYNC_S = 6 * 3600.0
# Read marks made in Instantly (opened in its Unibox, or answered there) are checked this often.
UNREAD_SYNC_S = 90.0
UNREAD_PAGES = 3  # 100 unread emails a page
KEEP_EMAILS = 10_000
TEXT_KEPT = 3000
PREVIEW = 300
ROW_TEXT = 1500  # the newest reply's text kept on each Inbox row
INBOX_STATE = Collection("inbox_state", "inbox_state.json", 5000, order="updated")
FOLLOWUPS = Collection("followups", "followups.json", 5000, order="synced_at")
SNAPSHOTS = Collection("instantly_emails", "instantly_emails.json", 10, order="synced")
THREADS = Collection("instantly_threads", "instantly_threads.json", 3000, order="saved")
CATEGORIES = (
    "interested",
    "meeting_requested",
    "question",
    "not_interested",
    "wrong_person",
    "out_of_office",
    "auto_reply",
    "other",
)
UE_SENT, UE_RECEIVED, UE_MANUAL = 1, 2, 3
THREAD_ID = re.compile(r"[A-Za-z0-9_\-:.]{1,200}")

_cache: dict[str, tuple[float, Any]] = {}
_locks: dict[str, asyncio.Lock] = {}


def _key(name: str) -> str:
    s = get_settings()
    secret = s.INSTANTLY_API_KEY.get_secret_value() if s.INSTANTLY_API_KEY else ""
    return f"{name}:{hashlib.sha256(secret.encode()).hexdigest()[:16]}"


async def _cached(name: str, refresh: bool, make: Any) -> Any:
    """One fetch at a time per name; the answer is reused for CACHE_S seconds."""
    if get_settings().INSTANTLY_API_KEY is None:
        raise HTTPException(409, "Instantly isn't connected. Add the API key on the Integrations page.")
    key = _key(name)
    hit = _cache.get(key)
    if hit and not refresh and time.monotonic() - hit[0] < CACHE_S:
        return hit[1]
    lock = _locks.setdefault(key, asyncio.Lock())
    async with lock:
        hit = _cache.get(key)
        if hit and not refresh and time.monotonic() - hit[0] < CACHE_S:
            return hit[1]
        try:
            value = await make()
        except ConnectorError as exc:
            raise HTTPException(502, str(exc)) from exc
        if len(_cache) > 50:
            _cache.clear()
        _cache[key] = (time.monotonic(), value)
        return value


def forget() -> None:
    """Drop this instance's cached answers (a reply was sent or marked read)."""
    _cache.clear()


async def mark_stale() -> None:
    """A new reply arrived (reply alerts): every server instance checks Instantly on its next read."""
    forget()
    await SNAPSHOTS.put({"id": "stale", "at": time.time(), "synced": time.time()})


def _check_thread(thread_id: str) -> None:
    if not THREAD_ID.fullmatch(thread_id):
        raise HTTPException(422, "Bad thread id.")


# ---------------------------------------------------------------- text

_BLOCK = re.compile(r"<\s*(br|/p|/div|/li|/tr|/h[1-6])\s*/?>", re.I)
_DROP = re.compile(r"<(script|style|head)[^>]*>.*?</\1>", re.I | re.S)
_TAG = re.compile(r"<[^>]+>")
_QUOTE = re.compile(
    r"(\n\s*On [^\n]{0,300}?(\n[^\n]{0,200}?)?wrote:"
    r"|\n\s*Le [^\n]{0,300}?a écrit|\n\s*Am [^\n]{0,300}?schrieb"
    r"|\n\s*-{2,}\s*Original Message|\n\s*From:\s[^\n]+\n\s*(Sent|Date):|\n\s*_{8,}\s*\n\s*From:)",
    re.I | re.S,
)


def to_text(body: Any) -> str:
    """An Instantly email body ({text, html}) as plain text, without the quoted earlier messages."""
    if isinstance(body, dict):
        text = str(body.get("text") or "")
        if not text.strip() and body.get("html"):
            raw = _DROP.sub(" ", str(body["html"]))
            text = html.unescape(_TAG.sub("", _BLOCK.sub("\n", raw)))
    else:
        text = str(body or "")
    text = text.replace("\r\n", "\n").replace("\xa0", " ")
    cut = _QUOTE.search("\n" + text)
    if cut:
        text = ("\n" + text)[: cut.start()]
    lines = [ln.rstrip() for ln in text.split("\n")]
    out = re.sub(r"\n{3,}", "\n\n", "\n".join(ln for ln in lines if not ln.lstrip().startswith(">")))
    return out.strip()


def preview(text: str, n: int = PREVIEW) -> str:
    one = re.sub(r"\s+", " ", text).strip()
    return one if len(one) <= n else one[: n - 1].rstrip() + "…"


_OOO = re.compile(
    r"automatic reply|auto[- ]?reply|autoreply|out of (the )?office|\booo\b|away from (the|my) (office|desk)"
    r"|on (vacation|holiday|leave|pto)|annual leave|maternity|paternity|parental leave"
    r"|limited access to (my )?email|currently (away|out|traveling|travelling)"
    r"|i am out|i'm out|i will be out|i'll be out|returning on|back in the office|will return"
    r"|sabbatical|travel(l)?ing (for business|this week|until)|slow to respond|response times? will be"
    r"|may not respond|unavailable|new baby|bereavement|medical leave|fuera de la oficina|abwesend|urlaub",
    re.I,
)
_GONE = re.compile(
    r"no longer (with|at|working|employed|part of|a part of|on the)|(have|has) left (the company|\w+)"
    r"|left the company"
    r"|(mailbox|inbox|email|address|account) (is )?(no longer|not|isn'?t) (being )?(monitored|active|in use)"
    r"|no longer (being )?monitored|no longer in use|no longer active|e-?mail address (change|has changed)"
    r"|(don'?t|do not|no longer) work (there|for|at|with)|haven'?t worked (with|for|at)|not with \w+ anymore"
    r"|no longer have access|retire(d|ment)|step(ped|ping)? (down|away)|wrong contact|wrong (email|address)"
    r"|(has|have) moved on|moved on(to)? (to )?(a|another|my|his|her|their|the next)|career change"
    r"|last day (with|at|was)|came to an end|transitioned (from|out of)|new contacts? at"
    r"|(has|have) (closed|shut down)|closed (on|its doors)|ceased (operations|trading|business)"
    r"|permanently (ceased|closed)|to reach [^.\n]{0,60}, please (email|contact)",
    re.I,
)
_STOP_LINE = re.compile(r"^\W*(please )?(stop|remove|remove me|unsubscribe|no|no thanks)\W*$", re.I)
_AUTO = re.compile(
    r"automated (message|response|reply|email)|this is an automatic|auto-?generated|do not reply to this"
    r"|(we'?ve|we have) received your (message|email|request|inquiry)|received your (message|email|request)"
    r"|(will|we'?ll) (get back|respond|be in touch)[^.\n]{0,30} (shortly|soon|within|as soon)"
    r"|type your reply above this line|request received|message received|ticket (number|#)"
    r"|thanks? (you )?for (contacting|reaching out to) (?-i:[A-Z])[\w&' ]{1,40}[!.]"
    r"|view (this email )?in (your )?browser|was waitlisted|guest list",
    re.I,
)
_STOP = re.compile(
    r"unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (contact|email)"
    r"|don'?t (contact|email)|opt[- ]?out|spam"
    r"|remove (me |us )?from (your|the|this|all) (list|mailing|email)",
    re.I,
)
_WRONG = re.compile(
    r"wrong person|not the right (person|contact)|no longer (with|at|work)|left the company|isn'?t the right"
    r"|not responsible for|reach out to .{0,40} instead"
    r"|(mailbox|inbox|email|address) (is )?(no longer|not|isn'?t) (being )?monitored"
    r"|no longer (being )?monitored|no longer in use|no longer active"
    r"|please contact .{0,60} (instead|going forward)",
    re.I,
)
_NO = re.compile(
    r"not interested|no thanks|no thank you|not a (good )?fit|we'?re (good|all set)"
    r"|not (looking|right now|at this time)|pass on this|not for us|no need",
    re.I,
)
# Real meeting phrases: a bare "call" or "teams" also matches phone numbers and "sales teams".
_MEET = re.compile(
    r"\b(meeting|meet (up|next|this|on)|calendar|calendly|book a (time|call|slot)|demo|zoom"
    r"|(a|quick|short|brief|intro|discovery|15[- ]min(ute)?|30[- ]min(ute)?) call"
    r"|call (next|this|on|tomorrow|later)|jump on|hop on|set up (a|some) time|schedule (a|some|time)"
    r"|teams (call|meeting|link)|chat (on|this|next)|available (on|at|this|next)|let'?s talk)\b",
    re.I,
)
_YES = re.compile(
    r"\b(interested|sounds (good|great|interesting)|tell me more|send (me )?(more|the|over|it|info|details)"
    r"|love to|happy to|keen|curious|breakdown|estimate|how much|pricing|yes|sure|let'?s do)\b",
    re.I,
)


def classify(subject: str, text: str) -> str:
    subject, text = subject.replace("\u2019", "'"), text.replace("\u2019", "'")
    head = f"{subject}\n{text[:1500]}"
    if _STOP_LINE.match(text.strip().split("\n")[0] if text.strip() else ""):
        return "not_interested"
    if _GONE.search(head):
        return "wrong_person"
    if _AUTO.search(head) or len(re.findall(r"\]\(https?://", text)) >= 3:
        return "auto_reply"
    if _OOO.search(head):
        return "out_of_office"
    if _STOP.search(head):
        return "not_interested"
    if _WRONG.search(head):
        return "wrong_person"
    if _NO.search(head):
        return "not_interested"
    if _MEET.search(text):
        return "meeting_requested"
    if _YES.search(text):
        return "interested"
    if "?" in text:
        return "question"
    return "other"


def hook_of(text: str) -> str:
    """The opening line after the greeting: what a lead reads first."""
    for line in (ln.strip() for ln in text.split("\n")):
        if not line or re.match(r"^(hi|hey|hello|dear|good (morning|afternoon))\b.{0,40}[,!]?$", line, re.I):
            continue
        return preview(line, 220)
    return ""


# ---------------------------------------------------------------- Instantly reads


async def _pages(params: dict[str, Any], max_pages: int) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    cursor = None
    for _ in range(max_pages):
        page = await instantly.email_page({**params, "limit": 100, "starting_after": cursor})
        items = page.get("items") if isinstance(page, dict) else None
        out.extend(i for i in items or [] if isinstance(i, dict))
        cursor = page.get("next_starting_after") if isinstance(page, dict) else None
        if not items or not cursor:
            break
    return out


def _at(e: dict[str, Any]) -> str:
    return str(e.get("timestamp_email") or e.get("timestamp_created") or "")


_names: tuple[float, dict[str, str]] = (0.0, {})


async def _campaign_names() -> dict[str, str]:
    """Campaign id -> name. Saved for every server instance, so a new instance doesn't ask Instantly, and the
    Inbox still loads (with the last names) when Instantly is busy."""
    global _names
    if _names[1] and time.monotonic() - _names[0] < NAMES_S:
        return _names[1]
    try:
        saved = await SNAPSHOTS.get("names") or {}
    except StoreError:
        saved = {}
    if saved.get("names") and time.time() - float(saved.get("synced") or 0) < NAMES_S:
        _names = (time.monotonic(), saved["names"])
        return saved["names"]
    names: dict[str, str] = {}
    cursor = None
    try:
        for _ in range(10):
            page = await instantly.list_campaigns(limit=100, starting_after=cursor)
            for c in (page or {}).get("items") or []:
                if c.get("id"):
                    names[str(c["id"])] = str(c.get("name") or "")
            cursor = (page or {}).get("next_starting_after")
            if not cursor:
                break
    except ConnectorError as exc:
        old = _names[1] or saved.get("names")
        if old is None:
            raise
        log.warning("campaign_names_skipped", error=str(exc)[:200])
        return old
    _names = (time.monotonic(), names)
    try:
        await SNAPSHOTS.put({"id": "names", "names": names, "synced": time.time()})
    except StoreError:
        pass
    return names


def _name_from(e: dict[str, Any]) -> str:
    for who in e.get("from_address_json") or []:
        if isinstance(who, dict) and who.get("name"):
            return str(who["name"])[:120]
    return ""


def compact(e: dict[str, Any]) -> dict[str, Any]:
    """The parts of an Instantly email this app keeps: small enough to save every reply."""
    lead = str(e.get("lead") or e.get("from_address_email") or "").lower()
    return {
        "id": str(e.get("id") or ""),
        "thread_id": str(e.get("thread_id") or e.get("id") or ""),
        "at": _at(e),
        "lead": lead,
        "name": _name_from(e),
        "from_email": e.get("from_address_email"),
        "subject": str(e.get("subject") or ""),
        "text": to_text(e.get("body") or e.get("content_preview"))[:TEXT_KEPT],
        "preview": str(e.get("content_preview") or "")[:PREVIEW],
        "campaign_id": e.get("campaign_id"),
        "account": e.get("eaccount"),
        "step": e.get("step"),
        "unread": bool(e.get("is_unread")),
        # 2 = the lead's email, 3 = one of ours sent by hand (from this Inbox or Instantly's Unibox).
        # Instantly's "manual" list holds the lead's emails too, so only this tells our replies apart.
        "ue": e.get("ue_type"),
    }


async def synced(kind: str, *, force: bool = False) -> list[dict[str, Any]]:
    """Every saved email of one kind ("received" or "manual"), newest first, after fetching what is new.

    Instantly allows 20 email-list requests a minute per workspace, so the emails are saved (shared by every
    server instance) and each sync reads only the pages that hold emails not seen before: usually one request.
    The whole list is read again every FULL_SYNC_S, to pick up read marks and deleted emails."""
    snap = await SNAPSHOTS.get(kind) or {"id": kind, "emails": [], "synced": 0.0, "full_at": 0.0}
    now = time.time()
    stale = await SNAPSHOTS.get("stale") or {}
    fresh_enough = now - float(snap.get("synced") or 0) < MIN_SYNC_S
    if (
        snap["emails"]
        and not force
        and fresh_enough
        and float(stale.get("at") or 0) <= float(snap.get("synced") or 0)
    ):
        return snap["emails"]
    untyped = any("ue" not in e for e in snap["emails"])  # saved before the email type was kept
    full = not snap["emails"] or untyped or now - float(snap.get("full_at") or 0) > FULL_SYNC_S
    known = {e["id"] for e in snap["emails"]}
    fresh: list[dict[str, Any]] = []
    cursor = None
    pages = MAX_PAGES[kind]
    try:
        for _ in range(pages):
            # With a saved copy to show, a busy Instantly (429) is answered at once instead of waited out.
            page = await instantly.email_page(
                {"email_type": kind, "limit": 100, "starting_after": cursor},
                # The saved copy without email types can't tell our replies apart: worth the wait.
                retries=0 if snap["emails"] and not untyped else instantly.RETRIES_429,
            )
            listed = page.get("items") if isinstance(page, dict) else None
            items = [i for i in listed or [] if isinstance(i, dict)]
            new = [i for i in items if full or str(i.get("id") or "") not in known]
            fresh += [compact(i) for i in new]
            cursor = page.get("next_starting_after") if isinstance(page, dict) else None
            if not items or not cursor or (not full and len(new) < len(items)):
                break
    except ConnectorError as exc:
        if not snap["emails"]:
            raise
        # Instantly busy or unreachable: show the saved emails, and let every server instance wait
        # MIN_SYNC_S before asking again (new emails are still picked up then: they're found by id).
        log.warning("instantly_sync_skipped", kind=kind, error=str(exc)[:200])
        snap["synced"] = now
        try:
            await SNAPSHOTS.put(snap)
        except StoreError:
            pass
        return snap["emails"]
    if full:
        emails = fresh
        snap["full_at"] = now
    else:
        ids = {e["id"] for e in fresh}
        emails = fresh + [e for e in snap["emails"] if e["id"] not in ids]
    emails = sorted((e for e in emails if e["id"]), key=lambda e: e["at"], reverse=True)[:KEEP_EMAILS]
    snap.update(emails=emails, synced=now)
    await SNAPSHOTS.put(snap)
    return emails


def build_threads(received: list[dict], manual: list[dict], names: dict[str, str]) -> list[dict[str, Any]]:
    """One row per conversation: its newest received email, and whether we answered after it."""
    ours: dict[str, str] = {}
    for e in manual:
        t = e["thread_id"]
        if e.get("ue") != UE_MANUAL:
            continue  # the lead's own email, which Instantly lists as "manual" too
        if t and e["at"] > ours.get(t, ""):
            ours[t] = e["at"]
    threads: dict[str, dict[str, Any]] = {}
    for e in received:
        t = e["thread_id"]
        if not t:
            continue
        cur = threads.get(t)
        if cur is None or e["at"] > cur["received_at"]:
            lead = e["lead"]
            threads[t] = {
                "id": t,
                "email_id": e["id"],
                "lead": lead,
                "name": e.get("name") or "",
                "company": lead.split("@")[-1] if "@" in lead else "",
                "subject": e["subject"],
                "preview": preview(e["text"] or e.get("preview") or ""),
                # The reply itself, line breaks kept, so it reads at once when the conversation opens.
                "text": (e["text"] or e.get("preview") or "")[:ROW_TEXT],
                "received_at": e["at"],
                "campaign_id": e.get("campaign_id"),
                "campaign": names.get(str(e.get("campaign_id") or ""), "") or None,
                "account": e.get("account"),
                "step": e.get("step"),
                "unread": bool((cur or {}).get("unread")),
                "category": classify(e["subject"], e["text"] or e.get("preview") or ""),
                "replies": (cur or {}).get("replies", 0),
            }
        threads[t]["replies"] += 1
        threads[t]["unread"] = threads[t]["unread"] or bool(e.get("unread"))
    for t, row in threads.items():
        row["our_reply_at"] = ours.get(t)
        row["answered"] = bool(ours.get(t) and ours[t] > row["received_at"])
        if row["answered"]:
            row["unread"] = False  # answered (here or in Instantly) after the lead's last email: it was read
    return sorted(threads.values(), key=lambda r: r["received_at"], reverse=True)


async def sync_unread(emails: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Read marks made in Instantly reach the Inbox within UNREAD_SYNC_S: one request for the unread
    emails, instead of reading every email again. Instantly busy: the saved marks stay."""
    snap = await SNAPSHOTS.get("received")
    if not snap or not snap.get("emails") or time.time() - float(snap.get("unread_at") or 0) < UNREAD_SYNC_S:
        return emails
    unread: set[str] = set()
    complete, cursor = False, None
    try:
        for _ in range(UNREAD_PAGES):
            page = await instantly.email_page(
                {"email_type": "received", "is_unread": "true", "limit": 100, "starting_after": cursor},
                retries=0,
            )
            listed = page.get("items") if isinstance(page, dict) else None
            items = [i for i in listed or [] if isinstance(i, dict)]
            unread |= {str(i.get("id") or "") for i in items if i.get("is_unread")}
            cursor = page.get("next_starting_after") if isinstance(page, dict) else None
            if not items or not cursor:
                complete = True
                break
    except ConnectorError as exc:
        log.warning("instantly_unread_skipped", error=str(exc)[:200])
        return emails
    for e in snap["emails"]:
        # With more unread emails than the pages read, only marks found are added: none is cleared.
        e["unread"] = e["id"] in unread or (not complete and bool(e.get("unread")))
    snap["unread_at"] = time.time()
    try:
        await SNAPSHOTS.put(snap)
    except StoreError as exc:
        log.warning("instantly_unread_unsaved", error=str(exc)[:200])
    return snap["emails"]


async def _threads(force: bool = False) -> dict[str, Any]:
    received = await sync_unread(await synced("received", force=force))
    manual = await synced("manual", force=force)
    names = await _campaign_names()
    return {
        "fetched_at": time.time(),
        "threads": build_threads(received, manual, names),
        "received": len(received),
    }


# ---------------------------------------------------------------- Inbox


class InboxOut(BaseModel):
    fetched_at: float
    received: int
    threads: list[dict[str, Any]]


async def _with_state(data: dict[str, Any]) -> dict[str, Any]:
    try:
        state = {r["id"]: r for r in await INBOX_STATE.list()}
    except StoreError as exc:
        log.warning("inbox_state_unreadable", error=str(exc))
        state = {}
    rows = []
    for r in data["threads"]:
        s = state.get(r["id"]) or {}
        cat = s.get("category") if s.get("category") in CATEGORIES else None
        # The Inbox Manager's reading of this reply (app/api/inbox_agents.py), if it read the newest one.
        triage = s.get("triage") if (s.get("triage") or {}).get("email_id") == r["email_id"] else None
        draft = s.get("draft") if (s.get("draft") or {}).get("email_id") == r["email_id"] else None
        ai = (triage or {}).get("category")
        # The agent has no "meeting" intent: keep the rules' meeting_requested over interested/question.
        meeting = r["category"] == "meeting_requested" and ai in ("interested", "question")
        if ai not in CATEGORIES or meeting:
            ai = None
        rows.append(
            {
                **r,
                "auto_category": r["category"],
                "category": cat or ai or r["category"],
                "category_set": bool(cat),
                "triage": triage,
                "draft": draft,
                "archived": bool(s.get("archived")),
                "done": bool(s.get("done")) and str(s.get("done_at") or "") >= r["received_at"],
            }
        )
    return {"fetched_at": data["fetched_at"], "received": data["received"], "threads": rows}


@router.get("/inbox", response_model=InboxOut)
async def inbox(refresh: bool = False) -> dict[str, Any]:
    return await _with_state(await _cached("threads", refresh, lambda: _threads(force=refresh)))


class ThreadMessage(BaseModel):
    id: str
    at: str
    direction: str  # "in" (the lead), "out" (campaign step), "reply" (sent from the inbox)
    from_email: str | None
    to: str | None
    subject: str | None
    text: str
    step: str | None = None
    account: str | None = None


def _message(e: dict[str, Any]) -> dict[str, Any]:
    ue = e.get("ue_type")
    return {
        "id": str(e.get("id") or ""),
        "at": _at(e),
        "direction": "in" if ue == UE_RECEIVED else "reply" if ue == UE_MANUAL else "out",
        "from_email": e.get("from_address_email"),
        "to": e.get("to_address_email_list"),
        "subject": e.get("subject"),
        "text": to_text(e.get("body") or e.get("content_preview"))[:20_000],
        "step": e.get("step"),
        "account": e.get("eaccount"),
    }


async def _saved_messages(thread_id: str) -> list[dict[str, Any]]:
    out = []
    for kind, direction in (("received", "in"), ("manual", "reply")):
        snap = await SNAPSHOTS.get(kind) or {}
        for e in snap.get("emails") or []:
            if kind == "manual" and e.get("ue") != UE_MANUAL:
                continue  # the lead's email, already among the received ones
            if e.get("thread_id") == thread_id:
                out.append(
                    {
                        "id": e["id"],
                        "at": e["at"],
                        "direction": direction,
                        "from_email": e.get("from_email"),
                        "to": None,
                        "subject": e.get("subject"),
                        "text": e.get("text") or e.get("preview") or "",
                        "step": e.get("step"),
                        "account": e.get("account"),
                    }
                )
    return sorted(out, key=lambda m: m["at"])


async def saved_thread(thread_id: str) -> list[dict[str, Any]]:
    """The conversation as already saved here, without asking Instantly: the last full copy, else the
    lead's replies and ours. For background work, so it never spends Instantly's per-minute allowance."""
    saved = await THREADS.get(thread_id)
    if saved and saved.get("messages"):
        return saved["messages"]
    return await _saved_messages(thread_id)


def _newest_from_inbox(thread_id: str) -> str | None:
    """The conversation's newest email time from the Inbox list this server already holds, so opening a
    conversation doesn't read every saved email again. None when the list isn't held or lacks it."""
    hit = _cache.get(_key("threads"))
    if not hit or time.monotonic() - hit[0] >= CACHE_S:
        return None
    row = next((t for t in hit[1]["threads"] if t["id"] == thread_id), None)
    if row is None:
        return None
    return max(row["received_at"], row.get("our_reply_at") or "")


@router.get("/inbox/thread/{thread_id}", response_model=list[ThreadMessage])
async def thread(thread_id: str, refresh: bool = False) -> list[dict[str, Any]]:
    """The whole conversation. Saved, and fetched again only when a newer email arrived in it."""
    _check_thread(thread_id)
    if get_settings().INSTANTLY_API_KEY is None:
        raise HTTPException(409, "Instantly isn't connected. Add the API key on the Integrations page.")
    newest = _newest_from_inbox(thread_id)
    if newest is None:  # the Inbox list isn't in memory here: read the saved emails (slower)
        newest = ""
        for kind in ("received", "manual"):
            snap = await SNAPSHOTS.get(kind) or {}
            newest = max(
                [newest, *(e["at"] for e in snap.get("emails") or [] if e.get("thread_id") == thread_id)]
            )
    saved = await THREADS.get(thread_id)
    if saved and not refresh and saved.get("newest", "") >= newest and saved.get("messages"):
        return saved["messages"]
    try:
        rows = await _pages({"search": f"thread:{thread_id}"}, 3)
    except ConnectorError as exc:
        if saved and saved.get("messages"):
            return saved["messages"]  # Instantly busy: show the copy we have
        known = await _saved_messages(thread_id)
        if known:
            return known  # the lead's replies and ours, without the campaign emails, until Instantly answers
        raise HTTPException(502, str(exc)) from exc
    rows = [r for r in rows if str(r.get("thread_id") or "") == thread_id] or rows
    messages = [_message(e) for e in sorted(rows, key=_at)]
    await THREADS.put(
        {
            "id": thread_id,
            "messages": messages,
            "newest": max([newest, *(m["at"] for m in messages)]),
            "saved": _now(),
        }
    )
    return messages


def _now() -> str:
    return datetime.now(UTC).isoformat()


class StateIn(BaseModel):
    category: str | None = Field(None, max_length=40)
    archived: bool | None = None
    done: bool | None = None


@router.put("/inbox/state/{thread_id}")
async def set_state(
    thread_id: str, body: StateIn, user: Annotated[User, Depends(current_user)]
) -> dict[str, Any]:
    _check_thread(thread_id)
    if body.category is not None and body.category not in ("", *CATEGORIES):
        raise HTTPException(
            422, f"category must be one of: {', '.join(CATEGORIES)} (or empty for automatic)."
        )
    row = (await INBOX_STATE.get(thread_id)) or {"id": thread_id}
    now = datetime.now(UTC).isoformat()
    if body.category is not None:
        row["category"] = body.category or None
    if body.archived is not None:
        row["archived"] = body.archived
    if body.done is not None:
        row["done"] = body.done
        row["done_at"] = now
    row.update(updated=now, by=user.email)
    return await INBOX_STATE.put(row)


@router.post("/inbox/thread/{thread_id}/read")
async def mark_read(thread_id: str) -> dict[str, bool]:
    """Marks the conversation read here and in Instantly's Unibox."""
    _check_thread(thread_id)
    try:
        await instantly.mark_thread_read(thread_id)
    except ConnectorError as exc:
        raise HTTPException(502, str(exc)) from exc
    snap = await SNAPSHOTS.get("received")
    if snap and any(e.get("thread_id") == thread_id and e.get("unread") for e in snap.get("emails") or []):
        for e in snap["emails"]:
            if e.get("thread_id") == thread_id:
                e["unread"] = False
        await SNAPSHOTS.put(snap)
    forget()
    return {"ok": True}


@router.post("/inbox/thread/{thread_id}/unread")
async def mark_unread(thread_id: str) -> dict[str, bool]:
    """Marks the lead's newest email in the conversation unread, here and in Instantly's Unibox."""
    _check_thread(thread_id)
    snap = await SNAPSHOTS.get("received") or {}
    if not snap.get("emails"):  # this server hasn't read the emails yet
        try:
            await synced("received")
        except ConnectorError as exc:
            raise HTTPException(502, str(exc)) from exc
        snap = await SNAPSHOTS.get("received") or {}
    mine = [e for e in snap.get("emails") or [] if e.get("thread_id") == thread_id]
    if not mine:
        raise HTTPException(404, "This conversation has no email from the lead to mark unread.")
    newest = max(mine, key=lambda e: e["at"])
    try:
        await instantly.set_email_unread(newest["id"], True)
    except ConnectorError as exc:
        raise HTTPException(502, str(exc)) from exc
    newest["unread"] = True
    try:
        await SNAPSHOTS.put(snap)
    except StoreError as exc:
        log.warning("unread_mark_unsaved", error=str(exc)[:200])
    forget()
    return {"ok": True}


# A blank the Reply Agent's draft leaves for a person ([YOUR NAME], [EVENT DATE]) or a raw {{placeholder}}.
# Any all-caps [WORDS] blank, which is how inbox_agents.fill() writes every placeholder it can't fill.
UNFILLED = re.compile(r"\[[A-Z][A-Z0-9]+(?: [A-Z0-9]+)*\]|\{\{\s*\w+\s*\}\}")


class ReplyIn(BaseModel):
    email_id: str = Field(min_length=1, max_length=100, description="The lead's email being answered")
    body: str = Field(min_length=1, max_length=5000)


async def _received_email(email_id: str) -> dict[str, Any]:
    """The lead's email being answered: from the saved received emails (no Instantly round trip, so Send is
    quick), else read from Instantly. Only an email a lead sent can be answered."""
    try:
        saved = await SNAPSHOTS.get("received") or {}
    except StoreError:
        saved = {}
    e = next((x for x in saved.get("emails") or [] if x.get("id") == email_id), None)
    if e and e.get("account") and e.get("from_email"):
        return {"subject": e.get("subject"), "eaccount": e["account"], "from_address_email": e["from_email"]}
    try:
        email = await instantly.get_email(email_id)
    except ConnectorError as exc:
        raise HTTPException(502, str(exc)) from exc
    if not isinstance(email, dict) or email.get("ue_type") != UE_RECEIVED:
        raise HTTPException(422, "Only an email a lead sent can be answered.")
    return email


@router.post("/inbox/reply")
async def reply(body: ReplyIn, user: Annotated[User, Depends(current_user)]) -> dict[str, Any]:
    blank = UNFILLED.search(body.body)
    if blank:
        raise HTTPException(422, f"Fill in {blank.group(0)} before sending.")
    email = await _received_email(body.email_id)
    subject = str(email.get("subject") or "").strip() or "(no subject)"
    if not subject.lower().startswith("re:"):
        subject = f"Re: {subject}"
    params = {
        "sending_account": str(email.get("eaccount") or ""),
        "reply_to_uuid": body.email_id,
        "to": email.get("from_address_email"),
        "subject": subject[:300],
        "body": body.body,
    }
    if not get_settings().OUTBOUND_SEND_ENABLED:
        raise HTTPException(
            409,
            "Sending is switched off on the server (OUTBOUND_SEND_ENABLED is false). Nothing was sent; "
            "your reply is still in the box.",
        )
    if not params["sending_account"]:
        raise HTTPException(422, "This email has no sending account to reply from.")
    started = datetime.now(UTC).isoformat()
    who = params["to"] or "a lead"
    try:
        await instantly.reply_to_email(
            params["sending_account"], params["reply_to_uuid"], params["subject"], params["body"]
        )
    except ConnectorError as exc:
        await _log_send(user, who, started, str(exc))
        return {"status": "failed", "result": str(exc)}
    forget()
    await _log_send(user, who, started, None)
    return {"status": "done", "result": "Sent."}


async def _log_send(user: User, who: str, started: str, error: str | None) -> None:
    """Agent Activity keeps a line for every reply sent from the Inbox. Never stops the answer."""
    try:
        await record_activity(
            f"inbox:{user.email}",
            "action",
            f"Reply to {who} sent from the Inbox" if error is None else f"Reply to {who} not sent",
            status="ok" if error is None else "failed",
            error=error,
            started=started,
        )
    except StoreError:
        log.warning("inbox_send_log_failed")


# ---------------------------------------------------------------- Follow-ups

WAITING = {"interested", "meeting_requested", "question", "other"}
# Older than this, the conversation is left out of Follow-ups (the person is long back, or it went cold).
MAX_AGE = {"out_of_office": timedelta(days=21), "other": timedelta(days=45)}
REASONS = {
    "interested": "Interested reply",
    "meeting_requested": "Asked for a meeting",
    "question": "Asked a question",
}


def followup_for(t: dict[str, Any], now: datetime) -> dict[str, Any] | None:
    """The follow-up a conversation needs, or None. Statuses as the Follow-ups page stores them."""
    cat = t["category"]
    if t.get("archived") or cat in ("not_interested", "wrong_person"):
        return None
    try:
        got = datetime.fromisoformat(t["received_at"].replace("Z", "+00:00"))
    except ValueError:
        got = now
    if cat in MAX_AGE and now - got > MAX_AGE[cat]:
        return None
    who = t.get("name") or t["lead"]
    base = {
        "id": f"fu_{hashlib.sha256(t['id'].encode()).hexdigest()[:20]}",
        "lead": who,
        "email": t["lead"],
        "company": t.get("company") or "",
        "campaign": t.get("campaign") or "",
        "thread": t["id"],
        "step": t.get("step"),
        "owner": t.get("account"),
        "prevSubject": t.get("subject") or "",
        "prevSentAt": t.get("our_reply_at"),
        "lastInteraction": t.get("preview") or "",
        "lastInteractionAt": t["received_at"],
        "source": "instantly",
    }
    if cat == "out_of_office":
        return {
            **base,
            "status": "scheduled",
            "nextAt": (got + timedelta(days=5)).isoformat(),
            "action": f"Check back with {who} after their out-of-office",
            "reason": "Automatic out-of-office reply",
            "priority": "low",
        }
    if cat in WAITING:
        hot = cat in ("interested", "meeting_requested")
        return {
            **base,
            "status": "needs_attention" if hot else "pending",
            "nextAt": (got + timedelta(hours=4 if hot else 24)).isoformat(),
            "action": f"Reply to {who}" + (" (asked to meet)" if cat == "meeting_requested" else ""),
            "reason": REASONS.get(cat, "Replied"),
            "priority": "high" if hot else "medium" if cat == "question" else "low",
        }
    return None


async def sync_followups(threads: list[dict[str, Any]]) -> dict[str, int]:
    """Write the follow-ups the conversations need; close ones answered in Instantly. Keeps people's edits."""
    now = datetime.now(UTC)
    existing = {r["id"]: r for r in await FOLLOWUPS.list() if r.get("source") == "instantly"}
    sem = asyncio.Semaphore(8)
    counts = {"created": 0, "updated": 0, "closed": 0}

    async def put(row: dict[str, Any], kind: str) -> None:
        async with sem:
            await FOLLOWUPS.put(row)
        counts[kind] += 1

    jobs = []
    for t in threads:
        want = followup_for(t, now)
        if want is None:
            continue
        key = f"{t['email_id']}|{t.get('our_reply_at') or ''}|{t['category']}|{t.get('done')}"
        cur = existing.get(want["id"])
        if cur and cur.get("sync_key") == key:
            continue
        stamp = now.isoformat()
        if t.get("answered") or t.get("done"):
            if cur and cur.get("status") != "completed":
                jobs.append(
                    put(
                        {
                            **cur,
                            "status": "completed",
                            "completedAt": stamp,
                            "sync_key": key,
                            "synced_at": stamp,
                        },
                        "closed",
                    )
                )
            continue
        if cur is None:
            jobs.append(put({**want, "sync_key": key, "synced_at": stamp, "updatedAt": stamp}, "created"))
        else:
            # A newer reply from the lead reopens it; otherwise a person's status, action and date are kept.
            newer = t["received_at"] > str(cur.get("lastInteractionAt") or "")
            keep = (
                {}
                if newer
                else {k: cur[k] for k in ("status", "action", "nextAt", "completedAt") if k in cur}
            )
            jobs.append(put({**cur, **want, **keep, "sync_key": key, "synced_at": stamp}, "updated"))
    await asyncio.gather(*jobs)
    return counts


async def sync_after_reply() -> None:
    """A new reply arrived (Instantly webhook): update Follow-ups with every page closed. Best effort."""
    try:
        data = await _with_state(await _threads())
        await sync_followups(data["threads"])
    except (ConnectorError, StoreError, HTTPException) as exc:
        log.warning("followups_sync_failed", error=str(exc)[:200])


@router.post("/followups/sync")
async def followups_sync(refresh: bool = False) -> dict[str, int]:
    data = await _with_state(await _cached("threads", refresh, lambda: _threads(force=refresh)))
    try:
        return await sync_followups(data["threads"])
    except StoreError as exc:
        raise HTTPException(503, f"Couldn't save follow-ups: {exc}") from exc


# ---------------------------------------------------------------- Sequences & A/B

STEP_FIELDS = (
    "sent",
    "unique_opened",
    "unique_replies",
    "unique_replies_automatic",
    "unique_clicks",
)


def variant_stats(rows: Any) -> dict[tuple[str, str], dict[str, int]]:
    out: dict[tuple[str, str], dict[str, int]] = {}
    for r in rows if isinstance(rows, list) else (rows or {}).get("result") or []:
        if not isinstance(r, dict) or r.get("step") is None:
            continue
        k = (str(r.get("step")), str(r.get("variant") if r.get("variant") is not None else "0"))
        out[k] = {f: max(0, int(r.get(f) or 0)) for f in STEP_FIELDS}
    return out


def sequence_of(cid: str, name: str, camp: dict[str, Any], steps: Any) -> dict[str, Any]:
    stats = variant_stats(steps)
    out_steps = []
    for seq in (camp or {}).get("sequences") or []:
        for i, step in enumerate(seq.get("steps") or []):
            variants = []
            for j, v in enumerate(step.get("variants") or []):
                body = to_text({"html": v.get("body") or ""})
                s = stats.get((str(i), str(j)), {})
                variants.append(
                    {
                        "variant": chr(65 + j) if j < 26 else str(j),
                        "subject": str(v.get("subject") or ""),
                        "hook": hook_of(body),
                        "body": body[:6000],
                        "disabled": bool(v.get("v_disabled")),
                        "sent": s.get("sent", 0),
                        "replies": s.get("unique_replies", 0),
                        "auto_replies": s.get("unique_replies_automatic", 0),
                        "opened": s.get("unique_opened", 0),
                        "clicks": s.get("unique_clicks", 0),
                    }
                )
            out_steps.append(
                {
                    "step": i + 1,
                    "delay": step.get("delay"),
                    "delay_unit": step.get("delay_unit") or "days",
                    "variants": variants,
                }
            )
        break  # Instantly campaigns have one sequence
    return {
        "id": cid,
        "name": name,
        "status": (camp or {}).get("status"),
        "steps": out_steps,
        "settings": settings_of(camp or {}),
    }


def settings_of(camp: dict[str, Any]) -> dict[str, Any]:
    """The campaign settings worth showing next to its numbers. Missing fields stay None."""
    sched = (camp.get("campaign_schedule") or {}).get("schedules") or [{}]
    first = sched[0] if isinstance(sched[0], dict) else {}
    timing = first.get("timing") or {}
    days = first.get("days") or {}
    names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    accounts = camp.get("email_list")
    return {
        "created": camp.get("timestamp_created"),
        "daily_limit": camp.get("daily_limit"),
        "inboxes": len(accounts) if isinstance(accounts, list) else None,
        "stop_on_reply": camp.get("stop_on_reply"),
        "open_tracking": camp.get("open_tracking"),
        "link_tracking": camp.get("link_tracking"),
        "text_only": camp.get("text_only"),
        "timezone": first.get("timezone"),
        "hours": f"{timing['from']}-{timing['to']}" if timing.get("from") and timing.get("to") else None,
        "days": [
            names[int(k)] for k in sorted(days, key=str) if days.get(k) and str(k).isdigit() and int(k) < 7
        ]
        or None,
    }


async def _sequence(cid: str, name: str, sem: asyncio.Semaphore) -> dict[str, Any] | None:
    async with sem:
        try:
            camp, steps = await asyncio.gather(instantly.get_campaign(cid), instantly.campaign_steps(cid))
        except ConnectorError as exc:
            log.warning("sequence_unreadable", error=str(exc)[:200])
            return None
    return sequence_of(cid, name, camp, steps)


@router.get("/sequences")
async def sequences(refresh: bool = False) -> dict[str, Any]:
    async def load() -> dict[str, Any]:
        names = await _campaign_names()
        sem = asyncio.Semaphore(6)
        rows = await asyncio.gather(*(_sequence(cid, n, sem) for cid, n in names.items()))
        found = [r for r in rows if r]
        return {"fetched_at": time.time(), "campaigns": found, "missing": len(rows) - len(found)}

    return await _cached("sequences", refresh, load)


LUMA_LINK = re.compile(r"https?://(?:www\.)?(?:luma\.com|lu\.ma)/([A-Za-z0-9_-]{2,100})", re.IGNORECASE)
LINKS_TTL_S = 3600.0


def invite_link_of(campaign: dict[str, Any]) -> str | None:
    """The Luma invite link a campaign's own emails send people to, when they all use exactly one."""
    slugs = {
        m.group(1)
        for step in campaign.get("steps") or []
        for v in step.get("variants") or []
        if not v.get("disabled")
        for m in LUMA_LINK.finditer(f"{v.get('subject') or ''}\n{v.get('body') or ''}")
    }
    return f"https://luma.com/{slugs.pop()}" if len(slugs) == 1 else None


async def invite_links(refresh: bool = False, *, saved_ok: bool = False) -> dict[str, str]:
    """Campaign id -> the invite link in that campaign's emails. Saved for an hour (shared by every server
    instance), because reading every campaign's emails takes a request per campaign. `saved_ok` (Write with
    AI, where a person waits) takes the saved copy whatever its age; the Inbox page refreshes it."""
    snap = await SNAPSHOTS.get("invite_links") or {}
    fresh = saved_ok or time.time() - float(snap.get("at") or 0) < LINKS_TTL_S
    if isinstance(snap.get("links"), dict) and fresh and not refresh:
        return snap["links"]
    try:
        data = await sequences()
    except HTTPException:
        return snap.get("links") or {}  # Instantly busy or not connected: the last copy, or none
    links = {c["id"]: link for c in data["campaigns"] if (link := invite_link_of(c))}
    await SNAPSHOTS.put({"id": "invite_links", "at": time.time(), "synced": time.time(), "links": links})
    return links


@router.get("/invite-links")
async def invite_links_route(refresh: bool = False) -> dict[str, Any]:
    """The invite link found in each campaign's own emails, for replies when the Event Map has none."""
    return {"links": await invite_links(refresh)}


DAILY_DAYS = 120


@router.get("/campaign/{campaign_id}/daily")
async def campaign_daily(campaign_id: str, refresh: bool = False) -> dict[str, Any]:
    """One campaign's numbers per day (the last DAILY_DAYS days), for its analysis page."""
    _check_thread(campaign_id)  # same safe-id rule as thread ids
    from app.api.connections import _day_stats  # connections imports this module

    async def load() -> dict[str, Any]:
        end = datetime.now(UTC).date()
        start = end - timedelta(days=DAILY_DAYS - 1)
        raw = await instantly.daily_analytics(
            start_date=start.isoformat(), end_date=end.isoformat(), campaign_id=campaign_id
        )
        days = [d.model_dump() for d in _day_stats(raw, start.isoformat(), end.isoformat())]
        return {"fetched_at": time.time(), "start": start.isoformat(), "end": end.isoformat(), "days": days}

    return await _cached(f"daily:{campaign_id}", refresh, load)


# ---------------------------------------------------------------- Deliverability

ACCOUNT_STATUS = {
    1: "Active",
    2: "Paused",
    -1: "Connection error",
    -2: "Soft bounce error",
    -3: "Sending error",
}


def account_of(a: dict[str, Any]) -> dict[str, Any]:
    email = str(a["email"])
    return {
        "email": email,
        "domain": email.split("@")[-1],
        "status": ACCOUNT_STATUS.get(a.get("status"), f"Status {a.get('status')}"),
        "ok": a.get("status") == 1,
        "warmup_on": a.get("warmup_status") == 1,
        "warmup_score": a.get("stat_warmup_score"),
        "daily_limit": a.get("daily_limit"),
        "tracking_domain": a.get("tracking_domain_name"),
        "tracking_ok": a.get("tracking_domain_status") in (None, "", "CTD_ACTIVE"),
    }


@router.get("/accounts")
async def accounts(refresh: bool = False) -> dict[str, Any]:
    async def load() -> dict[str, Any]:
        rows: list[dict[str, Any]] = []
        cursor = None
        for _ in range(20):
            page = await instantly.list_accounts(starting_after=cursor)
            items = (page or {}).get("items") or []
            rows.extend(account_of(a) for a in items if isinstance(a, dict) and a.get("email"))
            cursor = (page or {}).get("next_starting_after")
            if not items or not cursor:
                break
        return {"fetched_at": time.time(), "accounts": rows}

    return await _cached("accounts", refresh, load)
