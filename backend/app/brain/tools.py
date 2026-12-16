"""The Brain's tools: Python functions Claude can call during an answer (app/ai/claude.py runs the loop).

Read tools cover every agent's setup and activity, memory, chats, Instantly, Luma, Gmail, Google Calendar,
Google Sheets and Slack. The only
writes are `remember` (its own memory) and `propose_action`, which queues an action for a person to approve;
nothing here sends or changes anything outside this app by itself.
"""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from typing import Any

from app.ai.claude import Tool
from app.brain import approvals, store
from app.connectors import ConnectorError, google, instantly, luma, slack
from app.shared_store import StoreError

MAX_RESULT_CHARS = 15000


def _ok(data: Any) -> dict[str, Any]:
    text = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False, default=str)
    if len(text) > MAX_RESULT_CHARS:
        text = text[:MAX_RESULT_CHARS] + "\n…(cut short; ask for less, e.g. a smaller limit or a search)"
    return {"content": [{"type": "text", "text": text}]}


def _err(message: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": message}], "is_error": True}


def _schema(props: dict[str, Any], required: tuple[str, ...] = ()) -> dict[str, Any]:
    return {"type": "object", "properties": props, "required": list(required)}


STR = {"type": "string"}
INT = {"type": "integer", "minimum": 1, "maximum": 100}
BOOL = {"type": "boolean"}


def _agents_summary() -> list[dict[str, Any]]:
    from agents.registry import DEFINITIONS, default_prompt, prompt_for, skills_for

    return [
        {
            "key": d.key,
            "name": d.name,
            "kind": d.kind,
            "status": d.status,
            "role": d.role,
            "tools": [t.name for t in d.tools],
            "skills": list(skills_for(d.key)),
            "instructions_edited": prompt_for(d.key) != default_prompt(d.key),
        }
        for d in DEFINITIONS
    ]


def _agent_detail(key: str) -> dict[str, Any]:
    from agents.registry import describe
    from app.settings import get_settings

    for row in describe(get_settings()):
        if row["key"] == key:
            row = dict(row)
            row["skills"] = [{"name": s["name"], "description": s["description"]} for s in row["skills"]]
            row.pop("default_prompt", None)
            return row
    raise KeyError(key)


def _integrations() -> dict[str, Any]:
    from app.api.integrations import _key_is_set, _load
    from app.settings import get_settings

    s = get_settings()
    return {
        "claude": s.ANTHROPIC_API_KEY is not None,
        "instantly": s.INSTANTLY_API_KEY is not None,
        "luma": s.LUMA_API_KEY is not None,
        "google": google.status()["services"],
        "slack": s.SLACK_BOT_TOKEN is not None,
        "custom": [
            {"name": r["name"], "purpose": r["purpose"], "key_set": _key_is_set(r.get("key_env"))}
            for r in _load()
        ],
    }


Handler = Callable[[dict[str, Any]], Awaitable[Any]]


def _guard(fn: Handler) -> Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]:
    async def run(args: dict[str, Any]) -> dict[str, Any]:
        try:
            return _ok(await fn(args))
        except ConnectorError as exc:
            return _err(str(exc))
        except (ValueError, KeyError) as exc:
            return _err(f"Could not do that: {exc}")
        except StoreError:
            return _err("The team's database can't be reached right now. Try again in a minute.")

    return run


def build_tools() -> list[Tool]:
    specs: list[tuple[str, str, dict[str, Any], Handler]] = []

    def add(name: str, description: str, schema: dict[str, Any]) -> Callable[[Handler], Handler]:
        def deco(fn: Handler) -> Handler:
            specs.append((name, description, schema, fn))
            return fn

        return deco

    @add("list_agents", "Every agent in the system: role, status, tools, skills.", _schema({}))
    async def _list_agents(a: dict[str, Any]) -> Any:
        return _agents_summary()

    @add(
        "get_agent",
        "One agent's full setup: instructions, skills, tools and limits. key e.g. reply_agent.",
        _schema({"key": STR}, ("key",)),
    )
    async def _get_agent(a: dict[str, Any]) -> Any:
        return _agent_detail(a["key"])

    @add("get_skill", "The full text of a skill by name.", _schema({"name": STR}, ("name",)))
    async def _get_skill(a: dict[str, Any]) -> Any:
        from agents.skills import resolve_skill

        s = resolve_skill(a["name"])
        return {"name": s.name, "description": s.description, "body": s.body}

    @add(
        "agent_activity",
        "Recent work done by agents (newest first): questions answered, actions approved, failures.",
        _schema({"agent": STR, "limit": INT}),
    )
    async def _activity(a: dict[str, Any]) -> Any:
        return await store.activity(a.get("agent"), a.get("limit", 30))

    @add("integration_status", "Which services are connected.", _schema({}))
    async def _integration_status(a: dict[str, Any]) -> Any:
        return _integrations()

    @add(
        "search_memory",
        "Search what you have been told or saved before. Empty query lists the newest memories.",
        _schema({"query": STR, "limit": INT}),
    )
    async def _search_memory(a: dict[str, Any]) -> Any:
        return await store.search_memory(a.get("query", ""), a.get("limit", 15))

    @add(
        "remember",
        "Save a lasting fact or preference the team told you, so you can use it in later chats. One fact per "
        "call, in a plain sentence. Never save keys, passwords or personal data beyond a work email.",
        _schema({"fact": STR}, ("fact",)),
    )
    async def _remember(a: dict[str, Any]) -> Any:
        row = await store.remember(a["fact"], source="brain")
        return {"saved": row["text"], "id": row["id"]}

    @add("recent_chats", "Earlier questions and your answers, newest first.", _schema({"limit": INT}))
    async def _recent_chats(a: dict[str, Any]) -> Any:
        return [
            {"question": c["question"], "answer": c["answer"][:800], "when": c["created"]}
            for c in await store.chats(a.get("limit", 10))
        ]

    @add(
        "instantly_campaigns",
        "Instantly campaigns (id, name, status). Optional search by name.",
        _schema({"search": STR, "limit": INT}),
    )
    async def _campaigns(a: dict[str, Any]) -> Any:
        return await instantly.list_campaigns(a.get("search"), a.get("limit", 50))

    @add(
        "instantly_campaign",
        "One Instantly campaign's settings and sequence.",
        _schema({"campaign_id": STR}, ("campaign_id",)),
    )
    async def _campaign(a: dict[str, Any]) -> Any:
        return await instantly.get_campaign(a["campaign_id"])

    @add(
        "instantly_analytics",
        "Campaign analytics: sent, opens, replies, bounces, opportunities. Omit campaign_id for all. "
        "Dates as YYYY-MM-DD.",
        _schema({"campaign_id": STR, "start_date": STR, "end_date": STR}),
    )
    async def _analytics(a: dict[str, Any]) -> Any:
        return await instantly.campaign_analytics(
            a.get("campaign_id"), a.get("start_date"), a.get("end_date")
        )

    @add(
        "instantly_emails",
        "Emails in Instantly, newest first. received_only (default true) gives lead replies. Each has an id "
        "and the sending account (eaccount) needed to propose a reply.",
        _schema({"campaign_id": STR, "search": STR, "received_only": BOOL, "limit": INT}),
    )
    async def _emails(a: dict[str, Any]) -> Any:
        return await instantly.list_emails(
            a.get("campaign_id"), a.get("search"), a.get("received_only", True), a.get("limit", 20)
        )

    @add(
        "instantly_leads",
        "Find leads by email, name or company.",
        _schema({"search": STR, "campaign_id": STR, "limit": INT}),
    )
    async def _leads(a: dict[str, Any]) -> Any:
        return await instantly.list_leads(a.get("search"), a.get("campaign_id"), a.get("limit", 20))

    @add("luma_events", "Upcoming and past Luma events.", _schema({"limit": INT}))
    async def _events(a: dict[str, Any]) -> Any:
        return await luma.list_events(a.get("limit", 30))

    @add(
        "luma_guests",
        "Registrations for one Luma event.",
        _schema({"event_api_id": STR, "limit": INT}, ("event_api_id",)),
    )
    async def _guests(a: dict[str, Any]) -> Any:
        return await luma.event_guests(a["event_api_id"], a.get("limit", 50))

    @add(
        "sheets_info",
        "A Google Sheet's title and tab names. spreadsheet_id is the long id in the sheet's link.",
        _schema({"spreadsheet_id": STR}, ("spreadsheet_id",)),
    )
    async def _sheet_info(a: dict[str, Any]) -> Any:
        return await google.sheet_info(a["spreadsheet_id"])

    @add(
        "sheets_read",
        "Read cells from a Google Sheet. range like Sheet1!A1:F50.",
        _schema({"spreadsheet_id": STR, "range": STR}, ("spreadsheet_id", "range")),
    )
    async def _sheet_read(a: dict[str, Any]) -> Any:
        return await google.read_range(a["spreadsheet_id"], a["range"])

    @add(
        "gmail_search",
        "Search the connected Gmail inbox (Gmail search syntax, e.g. 'from:x@y.com newer_than:7d')."
        " Returns id, thread_id, from, subject, date and a snippet.",
        _schema({"query": STR, "limit": INT}),
    )
    async def _gmail_search(a: dict[str, Any]) -> Any:
        return await google.gmail_search(a.get("query", ""), a.get("limit", 10))

    @add(
        "gmail_read",
        "Read one Gmail message in full: headers, body text, thread_id and message_id_header (for replies).",
        _schema({"message_id": STR}, ("message_id",)),
    )
    async def _gmail_read(a: dict[str, Any]) -> Any:
        return await google.gmail_read(a["message_id"])

    @add(
        "calendar_events",
        "Upcoming events on the connected Google Calendar.",
        _schema({"days": INT, "limit": INT}),
    )
    async def _calendar(a: dict[str, Any]) -> Any:
        return await google.calendar_events(a.get("days", 14), a.get("limit", 25))

    @add("slack_channels", "Slack channels the bot can see (id, name, whether it is a member).", _schema({}))
    async def _slack_channels(a: dict[str, Any]) -> Any:
        return await slack.channels()

    @add(
        "slack_read",
        "Recent messages in a Slack channel (by channel id), newest first.",
        _schema({"channel": STR, "limit": INT}, ("channel",)),
    )
    async def _slack_read(a: dict[str, Any]) -> Any:
        return await slack.history(a["channel"], a.get("limit", 20))

    kinds = {k: label for k, (_, label) in approvals.KINDS.items()}

    @add(
        "propose_action",
        "Ask a person to approve an action; it does NOT run now. It waits in the Approval Center. Kinds and "
        f"their params: {json.dumps(kinds)}. instantly_pause_campaign / instantly_activate_campaign: "
        "{campaign_id, campaign_name}. instantly_reply: {sending_account, reply_to_uuid, to, subject, body}. "
        "sheets_append_row: {spreadsheet_id, range, values: [..]}. gmail_send: {to, subject, body, "
        "thread_id, in_reply_to}. calendar_create_event: {summary, start, end (ISO with offset), "
        "attendees: [emails], description}. slack_post: {channel (id), text}. Give a one-sentence reason.",
        _schema(
            {"kind": {"type": "string", "enum": list(kinds)}, "params": {"type": "object"}, "reason": STR},
            ("kind", "params", "reason"),
        ),
    )
    async def _propose(a: dict[str, Any]) -> Any:
        try:
            row = await approvals.propose(a["kind"], a.get("params") or {}, a.get("reason", ""))
        except approvals.ApprovalError as exc:
            raise ValueError(str(exc)) from exc
        outcome = {
            "pending": "waiting for approval in the Approval Center",
            "done": "sent without waiting (auto response is on)",
            "failed": "tried to send without waiting (auto response is on), but it failed",
        }
        out = {"queued": row["id"], "status": outcome.get(row["status"], row["status"])}
        if row.get("note"):
            out["note"] = row["note"]
        if row["status"] in ("done", "failed") and row.get("result"):
            out["result"] = row["result"]
        return out

    @add(
        "list_approvals",
        "Actions waiting for approval, or with status done/failed/rejected.",
        _schema({"status": STR}),
    )
    async def _list_approvals(a: dict[str, Any]) -> Any:
        return (await approvals.approvals(a.get("status")))[:30]

    return [Tool(name, desc, schema, _guard(fn)) for name, desc, schema, fn in specs]
