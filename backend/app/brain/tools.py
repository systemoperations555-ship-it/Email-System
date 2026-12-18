"""The Brain's tools: Python functions Claude can call during an answer (app/ai/claude.py runs the loop).

Read tools cover every agent's setup and activity, memory, chats, Instantly, Luma, Gmail, Google Calendar,
Google Sheets and Slack. The only
writes are `remember` (its own memory) and `propose_action`, which queues an action for a person to approve;
nothing here sends or changes anything outside this app by itself.
"""

from __future__ import annotations

import json
import re
import uuid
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
    from app.ai import providers
    from app.api.integrations import _key_is_set, _load
    from app.settings import get_settings

    s = get_settings()
    return {
        "claude": s.ANTHROPIC_API_KEY is not None,
        "ai_providers": {p["name"]: p["configured"] for p in providers.providers_status()},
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

WAITING = ("interested", "meeting_requested", "question", "other")


async def _inbox_summary(a: dict[str, Any]) -> dict[str, Any]:
    """The Inbox's sorted replies for the Brain: counts, plus the conversations that match the filters."""
    from fastapi import HTTPException

    from app.api import outreach  # imported here: outreach imports the approvals module this one uses

    try:
        data = await outreach.inbox()
    except HTTPException as exc:
        raise ConnectorError(str(exc.detail)) from exc
    threads = data["threads"]
    by_category: dict[str, int] = {}
    by_campaign: dict[str, dict[str, int]] = {}
    for t in threads:
        cat = t.get("category") or "other"
        by_category[cat] = by_category.get(cat, 0) + 1
        camp = by_campaign.setdefault(t.get("campaign") or "(no campaign)", {})
        camp[cat] = camp.get(cat, 0) + 1
    cat_f, camp_f = a.get("category"), str(a.get("campaign") or "").lower()
    rows = [
        t
        for t in threads
        if (not cat_f or t.get("category") == cat_f)
        and (not camp_f or camp_f in str(t.get("campaign") or "").lower())
        and (
            not a.get("needs_reply")
            or (
                not t.get("archived")
                and not t.get("done")
                and not t.get("answered")
                and t.get("category") in WAITING
            )
        )
    ]
    keep = (
        "name",
        "lead",
        "company",
        "campaign",
        "category",
        "received_at",
        "subject",
        "preview",
        "answered",
    )
    return {
        "conversations": len(threads),
        "by_category": by_category,
        "by_campaign": by_campaign,
        "matching": len(rows),
        "rows": [{k: t.get(k) for k in keep} for t in rows[: a.get("limit", 25)]],
    }


async def _follow_up_list(a: dict[str, Any]) -> dict[str, Any]:
    from app.api import outreach

    rows = await outreach.FOLLOWUPS.list()
    status = a.get("status")
    rows = [r for r in rows if (r.get("status") == status if status else r.get("status") != "completed")]
    rows.sort(key=lambda r: str(r.get("nextAt") or "9999"))
    keep = (
        "lead",
        "email",
        "company",
        "campaign",
        "status",
        "priority",
        "action",
        "reason",
        "nextAt",
        "lastInteraction",
        "lastInteractionAt",
    )
    return {
        "open" if not status else status: len(rows),
        "rows": [{k: r.get(k) for k in keep} for r in rows[: a.get("limit", 25)]],
    }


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


def build_tools(admin: bool = False, proposals: list[dict[str, Any]] | None = None) -> list[Tool]:
    """The Brain's tools. `admin=True` adds the setup tools (skills, agent instructions, agent models); they
    are never given to the Claude connector (app/api/mcp.py) or to a non-admin.

    Setup tools that change something only propose the change: it is appended to `proposals` and applies when
    the admin clicks Approve in the chat (POST /api/ai/setup/apply → apply_setup_change)."""
    if admin and proposals is None:
        proposals = []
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

    @add(
        "inbox_replies",
        "Every lead reply from Instantly, sorted into categories (interested, meeting_requested, question, "
        "not_interested, wrong_person, out_of_office, auto_reply, other) the way the Inbox shows "
        "them. Returns counts per category and per campaign, and the matching conversations (newest first). "
        "Filter by "
        "category, campaign (name contains), needs_reply (a person wrote and nobody answered yet) and limit.",
        _schema({"category": STR, "campaign": STR, "needs_reply": BOOL, "limit": INT}),
    )
    async def _inbox_replies(a: dict[str, Any]) -> Any:
        return await _inbox_summary(a)

    @add(
        "follow_ups",
        "The team's follow-up list (filled from the Inbox): who to answer or chase, why, and when. "
        "Open ones by default, soonest first; status is one of"
        " needs_attention, pending, scheduled or completed.",
        _schema({"status": STR, "limit": INT}),
    )
    async def _follow_ups(a: dict[str, Any]) -> Any:
        return await _follow_up_list(a)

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

    if admin:
        _add_setup_tools(add, proposals)
    return [Tool(name, desc, schema, _guard(_validated(schema, fn))) for name, desc, schema, fn in specs]


_TYPES: dict[str, tuple[type, ...]] = {
    "string": (str,),
    "integer": (int,),
    "number": (int, float),
    "boolean": (bool,),
    "object": (dict,),
    "array": (list,),
}


def _valid_args(schema: dict[str, Any], args: Any) -> dict[str, Any]:
    """The model's arguments, checked against the tool's schema before the tool runs.

    Models (Claude less often, other providers more) sometimes send extra fields, nulls or the wrong type:
    extras and nulls are dropped, numbers are kept inside their range, and anything else wrong becomes a
    readable error the model can fix, instead of a crash inside the tool."""
    if not isinstance(args, dict):
        raise ValueError("the arguments must be an object")
    props: dict[str, Any] = schema.get("properties", {})
    out: dict[str, Any] = {}
    for k, v in args.items():
        rule = props.get(k)
        if rule is None or v is None:
            continue
        want = rule.get("type")
        ok_types = _TYPES.get(want)
        if ok_types and (
            not isinstance(v, ok_types) or (want in ("integer", "number") and isinstance(v, bool))
        ):
            if want == "integer" and isinstance(v, float) and v.is_integer():
                v = int(v)
            else:
                raise ValueError(f"{k} must be {'a whole number' if want == 'integer' else want}")
        if want == "array" and rule.get("items", {}).get("type") == "string":
            if not all(isinstance(x, str) for x in v):
                raise ValueError(f"{k} must be a list of text")
        if "enum" in rule and v not in rule["enum"]:
            raise ValueError(f"{k} must be one of {', '.join(map(str, rule['enum']))}")
        if want in ("integer", "number"):
            if "minimum" in rule:
                v = max(v, rule["minimum"])
            if "maximum" in rule:
                v = min(v, rule["maximum"])
        if want == "string":
            if "maxLength" in rule and len(v) > rule["maxLength"]:
                raise ValueError(f"{k} is too long (at most {rule['maxLength']} characters)")
            if "pattern" in rule and not re.fullmatch(rule["pattern"], v):
                raise ValueError(f"{k} has characters it can't have")
        out[k] = v
    missing = [k for k in schema.get("required", []) if k not in out]
    if missing:
        raise ValueError(f"missing {', '.join(missing)}")
    return out


def _validated(schema: dict[str, Any], fn: Handler) -> Handler:
    async def run(args: dict[str, Any]) -> Any:
        return await fn(_valid_args(schema, args))

    return run


# ---------------------------------------------------------------- setup tools (admins only)

SKILL_NAME = {"type": "string", "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$", "maxLength": 64}


def _agent_key(key: str) -> str:
    from agents.registry import BY_KEY

    if key not in BY_KEY:
        raise ValueError(f"unknown agent {key!r}; use one of {', '.join(BY_KEY)}")
    return key


async def _log_change(summary: str) -> None:
    try:
        await store.record_activity("brain", "setup", summary[:300], tools=["setup"])
    except StoreError:
        pass  # the change itself is saved; only the log line is missing


SETUP_WRITE_TOOLS = frozenset(
    {
        "create_skill",
        "update_skill",
        "reset_skill",
        "assign_skill",
        "unassign_skill",
        "update_agent_instructions",
        "reset_agent_instructions",
        "set_agent_model",
    }
)


def describe_change(tool: str, a: dict[str, Any]) -> str:
    """One line a person can approve: what the setup change does."""
    from agents.registry import BY_KEY

    def agent(k: Any) -> str:
        d = BY_KEY.get(str(k))
        return getattr(d, "name", None) or str(k)

    name = a.get("name", "")
    lines = {
        "create_skill": lambda: (
            f"Add a new skill “{name}” to {', '.join(agent(k) for k in a.get('agents') or [])}"
        ),
        "update_skill": lambda: f"Change the skill “{name}”",
        "reset_skill": lambda: f"Reset the skill “{name}” to its original text",
        "assign_skill": lambda: f"Give the skill “{name}” to {agent(a.get('agent'))}",
        "unassign_skill": lambda: f"Take the skill “{name}” away from {agent(a.get('agent'))}",
        "update_agent_instructions": lambda: f"Replace the instructions of {agent(a.get('agent'))}",
        "reset_agent_instructions": lambda: f"Bring back the default instructions of {agent(a.get('agent'))}",
        "set_agent_model": lambda: f"Run {agent(a.get('agent'))} on {a.get('provider')} · {a.get('model')}",
    }
    return lines[tool]() if tool in lines else tool


def _check_args(schema: dict[str, Any], a: dict[str, Any]) -> None:
    """The shape checks the model's tool call gets, for a change sent back by the browser to be applied."""
    props = schema.get("properties", {})
    for k in schema.get("required", []):
        if k not in a:
            raise ValueError(f"{k} is missing")
    for k, v in a.items():
        if k not in props:
            raise ValueError(f"unexpected field {k}")
        rule = props[k]
        want = rule.get("type")
        if want == "string" and not isinstance(v, str):
            raise ValueError(f"{k} must be text")
        if want == "array" and not (isinstance(v, list) and all(isinstance(x, str) for x in v)):
            raise ValueError(f"{k} must be a list of names")
        if "enum" in rule and v not in rule["enum"]:
            raise ValueError(f"{k} must be one of {', '.join(map(str, rule['enum']))}")
        if want == "array" and len(v) < rule.get("minItems", 0):
            raise ValueError(f"{k} needs at least {rule['minItems']}")


async def apply_setup_change(tool: str, args: dict[str, Any]) -> Any:
    """Apply a setup change the admin approved in the chat. Raises ValueError when it can't be applied."""
    if tool not in SETUP_WRITE_TOOLS:
        raise ValueError(f"{tool} is not a setup change")
    found: dict[str, tuple[dict[str, Any], Handler]] = {}

    def add(name: str, _description: str, schema: dict[str, Any]) -> Callable[[Handler], Handler]:
        def deco(fn: Handler) -> Handler:
            found[name] = (schema, fn)
            return fn

        return deco

    _add_setup_tools(add, None)
    schema, fn = found[tool]
    _check_args(schema, args)
    return await fn(args)


def _add_setup_tools(
    add: Callable[..., Callable[[Handler], Handler]], proposals: list[dict[str, Any]] | None
) -> None:
    """Register the setup tools. With `proposals` (a Brain chat), the tools that change something only record
    a proposal for the admin to approve; with None (apply_setup_change), they make the change."""
    from agents import skills as sk
    from agents.registry import BY_KEY, DEFINITIONS, default_prompt, prompt_for, skills_for
    from app.ai import providers

    def skill_error(fn: Handler) -> Handler:
        async def run(a: dict[str, Any]) -> Any:
            try:
                return await fn(a)
            except (sk.SkillError, providers.ModelChoiceError) as exc:
                raise ValueError(str(exc)) from exc

        return run

    def precheck(a: dict[str, Any]) -> None:
        """Catch the obvious mistakes while the model can still fix them."""
        for k in [a.get("agent"), *(a.get("agents") or [])]:
            if k is not None:
                _agent_key(k)
        p = a.get("provider")
        if p is not None and not providers.configured(p):
            raise ValueError(
                f"{providers.PROVIDERS[p].name} is not connected; add its key on the Integrations page first"
            )

    def write(name: str, description: str, schema: dict[str, Any]) -> Callable[[Handler], Handler]:
        def deco(fn: Handler) -> Handler:
            real = skill_error(fn)
            if proposals is None:
                return add(name, description, schema)(real)

            async def propose(a: dict[str, Any]) -> Any:
                _check_args(schema, a)  # the same checks Approve runs, so no card can fail on its shape
                precheck(a)
                pid = uuid.uuid4().hex[:12]
                proposals.append({"id": pid, "tool": name, "args": a, "summary": describe_change(name, a)})
                return {
                    "proposed": pid,
                    "status": "Waiting for the admin to click Approve in this chat. Nothing has changed yet.",
                }

            add(
                name,
                description + " This proposes the change; it applies when the admin approves it.",
                schema,
            )(propose)
            return real

        return deco

    @add(
        "list_skills",
        "Every skill (built-in and added), its description and which agents use it.",
        _schema({}),
    )
    async def _list_skills(a: dict[str, Any]) -> Any:
        used: dict[str, list[str]] = {}
        for d in DEFINITIONS:
            for n in skills_for(d.key):
                used.setdefault(n, []).append(d.key)
        names = set(sk.available_skills()) | set(used)
        out = []
        for n in sorted(names):
            try:
                s = sk.resolve_skill(n)
            except sk.SkillError:
                continue
            out.append(
                {
                    "name": n,
                    "description": s.description,
                    "built_in": not s.uploaded,
                    "edited": s.edited,
                    "agents": used.get(n, []),
                }
            )
        return out

    @write(
        "create_skill",
        "Add a new skill and give it to one or more agents. name: lowercase-words-with-hyphens. description: "
        "what "
        "it is for and when to use it (one or two sentences). body: the full instructions in Markdown. No "
        "links, "
        "dates or prices in the body (use placeholders like {{EVENT_LINK}}).",
        _schema(
            {
                "name": SKILL_NAME,
                "description": STR,
                "body": STR,
                "agents": {"type": "array", "items": STR, "minItems": 1},
            },
            ("name", "description", "body", "agents"),
        ),
    )
    async def _create_skill(a: dict[str, Any]) -> Any:
        agents = [_agent_key(k) for k in a["agents"]]
        desc = " ".join(str(a["description"]).split())
        front = f"---\nname: {a['name']}\ndescription: {sk._frontmatter_value(desc)}\n---\n\n"
        text = front + a["body"].strip() + "\n"
        for k in agents:
            sk.add_uploaded_skill(k, text, BY_KEY[k].skills)
        await _log_change(f"Added skill {a['name']} to {', '.join(agents)}")
        return {"created": a["name"], "agents": agents}

    @write(
        "update_skill",
        "Change a skill's description and instructions (built-in or added). Read it first with get_skill. "
        "For a "
        "built-in skill the original stays and reset_skill brings it back.",
        _schema({"name": SKILL_NAME, "description": STR, "body": STR}, ("name", "description", "body")),
    )
    async def _update_skill(a: dict[str, Any]) -> Any:
        s = sk.edit_skill(a["name"], a["description"], a["body"])
        await _log_change(f"Changed skill {s.name}")
        return {"updated": s.name, "built_in": not s.uploaded, "edited": s.edited}

    @write(
        "reset_skill",
        "Undo every change to a built-in skill so its original text applies again.",
        _schema({"name": SKILL_NAME}, ("name",)),
    )
    async def _reset_skill(a: dict[str, Any]) -> Any:
        sk.load_skill(a["name"])  # only built-in skills have an original
        sk.reset_skill_edit(a["name"])
        await _log_change(f"Reset skill {a['name']} to its original")
        return {"reset": a["name"]}

    @write(
        "assign_skill",
        "Give an existing added skill to another agent.",
        _schema({"name": SKILL_NAME, "agent": STR}, ("name", "agent")),
    )
    async def _assign(a: dict[str, Any]) -> Any:
        k = _agent_key(a["agent"])
        s = sk.load_uploaded_skill(a["name"])
        text = f"---\nname: {s.name}\ndescription: {sk._frontmatter_value(s.description)}\n---\n\n{s.body}\n"
        sk.add_uploaded_skill(k, text, BY_KEY[k].skills)
        await _log_change(f"Gave skill {s.name} to {k}")
        return {"assigned": s.name, "agent": k}

    @write(
        "unassign_skill",
        "Take an added skill away from an agent. It is deleted once no agent uses it. "
        "Built-in skills can't be removed.",
        _schema({"name": SKILL_NAME, "agent": STR}, ("name", "agent")),
    )
    async def _unassign(a: dict[str, Any]) -> Any:
        k = _agent_key(a["agent"])
        if a["name"] in BY_KEY[k].skills:
            raise ValueError(f"{a['name']} is built into {k}; it can be edited or reset, not removed")
        sk.remove_uploaded_skill(k, a["name"])
        await _log_change(f"Took skill {a['name']} away from {k}")
        return {"unassigned": a["name"], "agent": k}

    @write(
        "update_agent_instructions",
        "Replace an agent's instructions (its system prompt). Read them first with get_agent and send the "
        "full new "
        "text. reset_agent_instructions brings back the default.",
        _schema({"agent": STR, "text": STR}, ("agent", "text")),
    )
    async def _instructions(a: dict[str, Any]) -> Any:
        k = _agent_key(a["agent"])
        text = str(a["text"]).strip()
        if len(text) < 20:
            raise ValueError("the instructions are too short")
        if text == (default_prompt(k) or "").strip():
            sk.reset_behavior(k)
        else:
            sk.save_behavior(k, text)
        await _log_change(f"Changed the instructions of {k}")
        return {"agent": k, "edited": prompt_for(k) != default_prompt(k)}

    @write(
        "reset_agent_instructions",
        "Bring back an agent's default instructions.",
        _schema({"agent": STR}, ("agent",)),
    )
    async def _reset_instructions(a: dict[str, Any]) -> Any:
        k = _agent_key(a["agent"])
        sk.reset_behavior(k)
        await _log_change(f"Reset the instructions of {k}")
        return {"agent": k, "edited": False}

    @add(
        "list_models",
        "AI providers (and whether each is connected), each agent's current model, and, when provider is "
        "given, "
        "the models that provider's key can use.",
        _schema({"provider": {"type": "string", "enum": list(providers.PROVIDERS)}}),
    )
    @skill_error
    async def _models(a: dict[str, Any]) -> Any:
        out: dict[str, Any] = {
            "providers": [
                {"key": p["key"], "name": p["name"], "connected": p["configured"]}
                for p in providers.providers_status()
            ],
            "agents": {d.key: providers.model_choice(d.key) for d in DEFINITIONS},
        }
        if a.get("provider"):
            try:
                out["models"] = [m["id"] for m in await providers.list_models(a["provider"])][:150]
            except providers.ProviderUnavailable as exc:
                out["models_error"] = str(exc)
        return out

    @write(
        "set_agent_model",
        "Choose the AI model an agent runs on. provider is one of the providers in list_models and must be "
        "connected; model is an id from list_models for that provider.",
        _schema(
            {"agent": STR, "provider": {"type": "string", "enum": list(providers.PROVIDERS)}, "model": STR},
            ("agent", "provider", "model"),
        ),
    )
    async def _set_model(a: dict[str, Any]) -> Any:
        k = _agent_key(a["agent"])
        if not providers.configured(a["provider"]):
            raise ValueError(
                f"{providers.PROVIDERS[a['provider']].name} is not connected; add its key on the "
                f"Integrations page first"
            )
        before = providers.model_choice(k)
        after = providers.set_model_choice(k, a["provider"], a["model"])
        await _log_change(
            f"Moved {k} from {before['provider']}/{before['model']} to {after['provider']}/{after['model']}"
        )
        return {"agent": k, "before": before, "now": after}
