"""Actions the Brain proposes. Nothing runs until a person approves it in the Approval Center.

Each kind has a strict parameter model, so the Brain can only propose actions this file knows how to do.
Sending a reply or email, or inviting people to a calendar event, also needs OUTBOUND_SEND_ENABLED=true, as
everywhere else in the system.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from app.brain.store import record_activity
from app.connectors import ConnectorError, google, instantly, slack
from app.local_data import new_id, now_iso
from app.logging import get_logger
from app.settings import get_settings
from app.shared_store import AGENT_SETTINGS, APPROVALS, StoreError

log = get_logger(__name__)

Status = Literal["pending", "running", "done", "failed", "rejected"]


class CampaignParams(BaseModel):
    campaign_id: str = Field(min_length=1, max_length=100)
    campaign_name: str | None = Field(None, max_length=200)


class ReplyParams(BaseModel):
    sending_account: str = Field(
        min_length=3, max_length=200, description="The Instantly inbox that sends it"
    )
    reply_to_uuid: str = Field(min_length=1, max_length=100, description="The id of the email being answered")
    to: str | None = Field(None, max_length=200)
    subject: str = Field(min_length=1, max_length=300)
    body: str = Field(min_length=1, max_length=5000)


class SheetRowParams(BaseModel):
    spreadsheet_id: str = Field(min_length=10, max_length=200)
    range: str = Field(min_length=1, max_length=100, description="Sheet name, e.g. Sheet1")
    values: list[str | int | float | bool | None] = Field(min_length=1, max_length=50)


EMAIL = r"^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$"


class GmailSendParams(BaseModel):
    to: str = Field(min_length=3, max_length=200, pattern=EMAIL)
    subject: str = Field(min_length=1, max_length=300)
    body: str = Field(min_length=1, max_length=5000)
    thread_id: str | None = Field(
        None, max_length=100, description="Gmail thread, to reply in the same thread"
    )
    in_reply_to: str | None = Field(
        None, max_length=300, description="Message-ID header of the email answered"
    )


class CalendarEventParams(BaseModel):
    summary: str = Field(min_length=1, max_length=200)
    start: str = Field(min_length=10, max_length=40, description="ISO date-time with offset")
    end: str = Field(min_length=10, max_length=40)
    attendees: list[str] = Field(default_factory=list, max_length=20)
    description: str | None = Field(None, max_length=3000)


class SlackPostParams(BaseModel):
    channel: str = Field(min_length=1, max_length=100, description="Channel id, e.g. C0123")
    text: str = Field(min_length=1, max_length=3000)


KINDS: dict[str, tuple[type[BaseModel], str]] = {
    "instantly_pause_campaign": (CampaignParams, "Pause an Instantly campaign"),
    "instantly_activate_campaign": (CampaignParams, "Start or resume an Instantly campaign"),
    "instantly_reply": (ReplyParams, "Send a reply to a lead's email through Instantly"),
    "sheets_append_row": (SheetRowParams, "Add a row to a Google Sheet"),
    "gmail_send": (GmailSendParams, "Send an email from the connected Gmail"),
    "calendar_create_event": (CalendarEventParams, "Add an event to the connected Google Calendar"),
    "slack_post": (SlackPostParams, "Post a message in a Slack channel"),
}


class ApprovalError(ValueError):
    pass


# The Reply Agent's replies can go out on their own when an admin picks "Auto response" (Agent Setup).
# Only proposals made with proposed_by=REPLY_AGENT qualify. The Reply Agent is not built yet (planned, M6), so
# nothing does that today and every reply still waits. It must be set by server code, never from tool arguments.
REPLY_AGENT = "reply_agent"
REPLY_KINDS = frozenset({"instantly_reply"})
REPLY_MODES = ("manual", "auto")


async def reply_mode() -> str:
    """'manual' (a person approves every reply, the default) or 'auto' (sent without waiting)."""
    row = await AGENT_SETTINGS.get(REPLY_AGENT)
    mode = (row or {}).get("reply_mode")
    return mode if mode in REPLY_MODES else "manual"


async def _reply_mode_or_manual() -> str:
    """reply_mode(), but if the setting can't be read the action is already saved, so leave it for a person."""
    try:
        return await reply_mode()
    except StoreError:
        log.warning("reply_mode_unreadable")
        return "manual"


async def set_reply_mode(mode: str, by: str) -> dict[str, Any]:
    if mode not in REPLY_MODES:
        raise ApprovalError(f"reply_mode must be one of: {', '.join(REPLY_MODES)}.")
    row = (await AGENT_SETTINGS.get(REPLY_AGENT)) or {"id": REPLY_AGENT, "created": now_iso()}
    row.update(reply_mode=mode, changed_by=by, changed=now_iso())
    return await AGENT_SETTINGS.put(row)


async def approvals(status: str | None = None) -> list[dict[str, Any]]:
    rows = await APPROVALS.list()
    return [r for r in rows if r.get("status") == status] if status else rows


async def propose(
    kind: str, params: dict[str, Any], reason: str, proposed_by: str = "brain"
) -> dict[str, Any]:
    if kind not in KINDS:
        raise ApprovalError(f"Unknown action {kind!r}. Allowed: {', '.join(KINDS)}.")
    model, label = KINDS[kind]
    try:
        clean = model(**params).model_dump()
    except ValidationError as exc:
        raise ApprovalError(f"Invalid details for {kind}: {exc.errors()[0]['msg']}") from exc
    row = {
        "id": new_id("act"),
        "kind": kind,
        "label": label,
        "params": clean,
        "reason": " ".join(reason.split())[:600] or label,
        "status": "pending",
        "proposed_by": proposed_by,
        "created": now_iso(),
        "decided": None,
        "result": None,
    }
    row = await APPROVALS.put(row)
    if proposed_by == REPLY_AGENT and kind in REPLY_KINDS and await _reply_mode_or_manual() == "auto":
        if not get_settings().OUTBOUND_SEND_ENABLED:
            row["note"] = "Auto response is on, but sending is switched off, so this waits for a person."
            return await APPROVALS.put(row)
        row = await approve(row["id"], decided_by="auto response (Reply Agent setting)")
    return row


async def _claim(action_id: str, to: str) -> dict[str, Any]:
    """Take a pending action for deciding; only one caller can win."""
    row = await APPROVALS.claim(action_id, "status", "pending", to)
    if row is not None:
        return row
    current = await APPROVALS.get(action_id)
    if current is None:
        raise KeyError(action_id)
    raise ApprovalError(f"This action is already {current['status']}.")


async def _run(kind: str, p: dict[str, Any]) -> Any:
    if kind == "instantly_pause_campaign":
        return await instantly.pause_campaign(p["campaign_id"])
    if kind == "instantly_activate_campaign":
        return await instantly.activate_campaign(p["campaign_id"])
    if kind == "instantly_reply":
        return await instantly.reply_to_email(
            p["sending_account"], p["reply_to_uuid"], p["subject"], p["body"]
        )
    if kind == "sheets_append_row":
        return await google.append_row(p["spreadsheet_id"], p["range"], p["values"])
    if kind == "gmail_send":
        return await google.gmail_send(p["to"], p["subject"], p["body"], p["thread_id"], p["in_reply_to"])
    if kind == "calendar_create_event":
        return await google.calendar_create_event(
            p["summary"], p["start"], p["end"], p["attendees"], p["description"]
        )
    if kind == "slack_post":
        return await slack.post_message(p["channel"], p["text"])
    raise ApprovalError(f"Unknown action {kind!r}.")


async def approve(action_id: str, decided_by: str | None = None) -> dict[str, Any]:
    row = await _claim(action_id, "running")
    if decided_by:
        row["decided_by"] = decided_by
    started = now_iso()
    try:
        await _run(row["kind"], row["params"])
        row.update(status="done", result="Done.")
    except ConnectorError as exc:
        row.update(status="failed", result=str(exc))
    except Exception as exc:  # never leave an action stuck as "running"
        row.update(status="failed", result=f"Unexpected error ({type(exc).__name__}).")
    row["decided"] = now_iso()
    await APPROVALS.put(row)
    await record_activity(
        row["proposed_by"],
        "action",
        f"{row['label']} ({'auto response' if decided_by else 'approved'})",
        status="ok" if row["status"] == "done" else "failed",
        error=None if row["status"] == "done" else row["result"],
        started=started,
    )
    return row


async def reject(action_id: str) -> dict[str, Any]:
    row = await _claim(action_id, "rejected")
    row.update(decided=now_iso(), result="Rejected.")
    return await APPROVALS.put(row)
