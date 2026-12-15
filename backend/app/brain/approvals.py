"""Actions the Brain proposes. Nothing runs until a person approves it in the Approval Center.

Each kind has a strict parameter model, so the Brain can only propose actions this file knows how to do.
Sending a reply also needs OUTBOUND_SEND_ENABLED=true, as everywhere else in the system.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from app.brain.store import record_activity
from app.connectors import ConnectorError, google, instantly
from app.local_data import new_id, now_iso, read_json, write_json

APPROVALS_FILE = "approvals.json"
MAX_APPROVALS = 300

Status = Literal["pending", "done", "failed", "rejected"]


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


KINDS: dict[str, tuple[type[BaseModel], str]] = {
    "instantly_pause_campaign": (CampaignParams, "Pause an Instantly campaign"),
    "instantly_activate_campaign": (CampaignParams, "Start or resume an Instantly campaign"),
    "instantly_reply": (ReplyParams, "Send a reply to a lead's email through Instantly"),
    "sheets_append_row": (SheetRowParams, "Add a row to a Google Sheet"),
}


class ApprovalError(ValueError):
    pass


def approvals(status: str | None = None) -> list[dict[str, Any]]:
    rows = read_json(APPROVALS_FILE, [])
    return [r for r in rows if r.get("status") == status] if status else rows


def _save(rows: list[dict[str, Any]]) -> None:
    write_json(APPROVALS_FILE, rows[:MAX_APPROVALS])


def propose(kind: str, params: dict[str, Any], reason: str, proposed_by: str = "brain") -> dict[str, Any]:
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
    rows = approvals()
    rows.insert(0, row)
    _save(rows)
    return row


def _find(rows: list[dict[str, Any]], action_id: str) -> dict[str, Any]:
    for row in rows:
        if row["id"] == action_id:
            if row["status"] != "pending":
                raise ApprovalError(f"This action is already {row['status']}.")
            return row
    raise KeyError(action_id)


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
    raise ApprovalError(f"Unknown action {kind!r}.")


async def approve(action_id: str) -> dict[str, Any]:
    rows = approvals()
    row = _find(rows, action_id)
    started = now_iso()
    try:
        await _run(row["kind"], row["params"])
        row.update(status="done", result="Done.")
    except ConnectorError as exc:
        row.update(status="failed", result=str(exc))
    row["decided"] = now_iso()
    _save(rows)
    record_activity(
        row["proposed_by"],
        "action",
        f"{row['label']} (approved)",
        status="ok" if row["status"] == "done" else "failed",
        error=None if row["status"] == "done" else row["result"],
        started=started,
    )
    return row


def reject(action_id: str) -> dict[str, Any]:
    rows = approvals()
    row = _find(rows, action_id)
    row.update(status="rejected", decided=now_iso(), result="Rejected.")
    _save(rows)
    return row
