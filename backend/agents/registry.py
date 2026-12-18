"""Agent registry: the one place that defines every agent's role, tasks, tools, skills, output and limits.

Source: section 10 of the build prompt. Rule: model IDs come from config and this registry, never hard-coded
elsewhere. The admin UI reads this through GET /api/agents, so what the page shows is what the code runs.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Literal

from app.settings import Settings

Access = Literal["read", "write", "send", "delegate", "human", "report"]
Kind = Literal["head", "specialist", "assistant"]
Status = Literal["live", "planned"]


@dataclass(frozen=True)
class ToolSpec:
    name: str
    access: Access
    summary: str
    guard: str = ""  # the code-side rule that limits this tool, shown in the admin UI


@dataclass(frozen=True)
class AgentDefinition:
    key: str
    name: str
    kind: Kind
    status: Status
    milestone: str  # milestone that makes it live, or "live"
    role: str
    tasks: tuple[str, ...]
    tools: tuple[ToolSpec, ...]
    skills: tuple[str, ...]
    output: tuple[str, ...]
    folder: str | None = None  # agents/<folder>/prompt.md
    tool_server: str | None = None  # tools/<file>.py, the in-process MCP server built per job
    delegates_to: tuple[str, ...] = ()
    preview_of: str | None = None  # assistant roles that stand in for a planned agent
    notes: tuple[str, ...] = field(default_factory=tuple)


@dataclass(frozen=True)
class AgentSpec:
    """Runtime limits for one agent session."""

    role: str
    model: str
    max_turns: int
    max_budget_usd: float
    wall_clock_s: float  # hard deadline for the whole run, enforced by the runner


_SEND_GUARD = (
    "Goes through guarded_send only: switches, placeholder fill, checks V1-V12, then shadow / review / auto. "
    "Hook denies a body containing a URL, date, month or city."
)
_NO_IDS = "Takes no lead, campaign or event ID and no URL. Code binds the job."

DEFINITIONS: tuple[AgentDefinition, ...] = (
    AgentDefinition(
        key="orchestrator",
        name="Orchestrator",
        kind="head",
        status="planned",
        milestone="M6",
        role=(
            "The team lead and supervisor. Gives each specialist its job and only the tools that job needs, "
            "checks every result before it is used, collects the errors specialists report, and reports to you. "
            "Never talks to leads directly and never changes data."
        ),
        tasks=(
            "inbound_reply",
            "followup_candidate",
            "daily_report",
            "admin_question",
            "Give each specialist only the tools its job needs",
            "Check every specialist result before it is used",
            "Collect errors the specialists report and decide what happens next",
            "Report errors and a daily team summary to you",
        ),
        tools=(
            ToolSpec(
                "get_task_context",
                "read",
                "Task type, summary, lead and campaign basics, Event Map row status.",
            ),
            ToolSpec(
                "delegate_inbox_manager",
                "delegate",
                "Runs the Inbox Manager in its own session.",
                "Policy: must run first, exactly once, for inbound_reply.",
            ),
            ToolSpec(
                "delegate_reply_agent",
                "delegate",
                "Runs the Reply Agent in its own session.",
                "Policy: only if the Inbox Manager routed to reply_agent, lead not do-not-contact, row not hand-off.",
            ),
            ToolSpec(
                "delegate_followup_agent",
                "delegate",
                "Runs the Follow-up Agent in its own session.",
                "Policy: eligibility re-checked at delegation time.",
            ),
            ToolSpec(
                "delegate_campaign_analyzer",
                "delegate",
                "Runs the Campaign Analyzer in its own session.",
                "Policy: at most 2 calls per task.",
            ),
            ToolSpec(
                "set_specialist_access",
                "delegate",
                "Chooses which of a specialist's tools it may use for this one job.",
                "Can only narrow to tools listed for that specialist here, never add one. Lasts for one job. "
                "Send tools still go through guarded_send.",
            ),
            ToolSpec(
                "check_specialist_result",
                "read",
                "Checks a specialist's result against its output format, its job and the rules; returns pass or "
                "the problems found.",
                "A result that fails is never used: it goes to a person.",
            ),
            ToolSpec(
                "get_error_reports",
                "read",
                "Errors and problems the specialists reported during this task, and recent repeats.",
            ),
            ToolSpec(
                "request_human", "human", "Creates a Review Queue item with reason, assignee and priority."
            ),
            ToolSpec(
                "report_to_admin",
                "human",
                "Sends you a report: errors, failed checks, refused delegations and the daily team summary.",
                "Plain-language summary only; no lead email text or keys.",
            ),
        ),
        skills=("orchestration-playbook", "team-supervision", "escalation-rules"),
        output=(
            "task_type",
            "outcome",
            "delegations[]",
            "access_given{}",
            "checks[]",
            "errors_reported[]",
            "human_item_created",
            "admin_report?",
            "summary",
        ),
        folder="orchestrator",
        tool_server="tools/orchestrator_tools.py",
        delegates_to=("inbox_manager", "reply_agent", "followup_agent", "campaign_analyzer"),
        notes=("Delegation instructions are free text, max 1,500 characters, no IDs or links.",),
    ),
    AgentDefinition(
        key="inbox_manager",
        name="Inbox Manager",
        kind="specialist",
        status="live",
        milestone="live",
        role="Front desk for every reply. Classifies, keeps Instantly tidy, decides where the reply goes.",
        tasks=(
            "Classify intent and sentiment",
            "Set interest status",
            "Handle out-of-office (with return date)",
            "Confirm unsubscribe / hostile and blocklist",
            "Pick the route: reply_agent, human (investor → Jeff, sponsor/press → Ian, other → reviewer) or none",
            "Extract lead facts",
        ),
        tools=(
            ToolSpec(
                "get_inbound_context", "read", "Thread, lead fields, campaign, Event Map row status.", _NO_IDS
            ),
            ToolSpec("get_lead_memory", "read", "Stored facts and summary for this lead."),
            ToolSpec(
                "set_interest_status",
                "write",
                "Sets the lead's Instantly interest status.",
                "Enum values only.",
            ),
            ToolSpec("mark_out_of_office", "write", "Marks the lead out of office until a date."),
            ToolSpec(
                "add_to_blocklist",
                "write",
                "Adds the lead to the Instantly blocklist.",
                "Refused unless intent is unsubscribe or hostile.",
            ),
            ToolSpec("label_reply", "write", "Labels the reply with a category."),
            ToolSpec(
                "report_problem",
                "report",
                "Reports an error or a problem to the Orchestrator and stops.",
                "Goes to the Orchestrator only, never to a lead.",
            ),
        ),
        skills=("triage-rules", "unsubscribe-and-compliance", "ooo-handling", "handoff-routing"),
        output=(
            "intent",
            "sentiment",
            "confidence",
            "route",
            "handoff_to",
            "ooo_until",
            "questions_asked[]",
            "requested_city",
            "date_constraint",
            "lead_facts{}",
        ),
        folder="inbox_manager",
        tool_server="tools/inbox_tools.py",
        notes=(
            "Live (app/api/inbox_agents.py): reads each new reply and sorts it in the Inbox. For now the app "
            "gathers the context and the agent answers in JSON; it changes nothing in Instantly yet.",
        ),
    ),
    AgentDefinition(
        key="reply_agent",
        name="Reply Agent",
        kind="specialist",
        status="live",
        milestone="live",
        role="Writes and sends the answer to a lead, with the correct Luma invite.",
        tasks=(
            "Answer questions using approved facts only",
            "Send the event invite",
            "Offer the alternate event when allowed",
            "Politely close not-a-fit leads",
            "Escalate anything not covered",
        ),
        tools=(
            ToolSpec(
                "get_reply_context",
                "read",
                "Thread, Inbox Manager triage, and the event resolved from this reply's campaign row only.",
                _NO_IDS,
            ),
            ToolSpec("get_lead_memory", "read", "Stored facts and summary for this lead."),
            ToolSpec("lookup_event_facts", "read", "Approved facts for the resolved event."),
            ToolSpec("find_similar_replies", "read", "Approved past replies to similar messages."),
            ToolSpec(
                "get_alternate_event",
                "read",
                "Asks code for an alternate event (date or city problem).",
                "The resolver picks; the agent never chooses an event.",
            ),
            ToolSpec("send_reply", "send", "Submits the reply template with placeholders.", _SEND_GUARD),
            ToolSpec("escalate", "human", "Hands the reply to a person."),
            ToolSpec(
                "report_problem",
                "report",
                "Reports an error or a problem to the Orchestrator and stops.",
                "Goes to the Orchestrator only, never to a lead.",
            ),
        ),
        skills=(
            "vcrp-founder-reply",
            "vip-dinner-reply",
            "ecom-brunch-reply",
            "objection-handling",
            "fnf-voice",
        ),
        output=("intent", "action", "summary"),
        folder="reply_agent",
        tool_server="tools/reply_tools.py",
        notes=(
            "Live (app/api/inbox_agents.py): drafts the answer to replies the Inbox Manager routes to it. The "
            "draft waits in the Inbox reply box; a person sends it, and it is queued in the Approval Center.",
        ),
    ),
    AgentDefinition(
        key="followup_agent",
        name="Follow-up Agent",
        kind="specialist",
        status="planned",
        milestone="M7",
        role="Gently nudges interested leads who haven't registered.",
        tasks=(
            "One nudge 48h after the invite if the lead isn't registered",
            "One event-week reminder (3 days before) for interested-but-unregistered leads",
            "Stop if they registered, replied, unsubscribed or were handed off",
        ),
        tools=(
            ToolSpec(
                "get_followup_context",
                "read",
                "Previous messages, the event from the Event Map row, registration status.",
                _NO_IDS,
            ),
            ToolSpec("get_lead_memory", "read", "Stored facts and summary for this lead."),
            ToolSpec("lookup_event_facts", "read", "Approved facts for the event."),
            ToolSpec(
                "send_followup", "send", "Submits the follow-up template (nudge or event_week).", _SEND_GUARD
            ),
            ToolSpec("escalate", "human", "Hands the lead to a person."),
            ToolSpec(
                "report_problem",
                "report",
                "Reports an error or a problem to the Orchestrator and stops.",
                "Goes to the Orchestrator only, never to a lead.",
            ),
        ),
        skills=("followup-cadence", "fnf-voice"),
        output=("action", "kind", "summary"),
        folder="followup_agent",
        tool_server="tools/followup_tools.py",
    ),
    AgentDefinition(
        key="campaign_analyzer",
        name="Campaign Analyzer",
        kind="specialist",
        status="planned",
        milestone="M8",
        role="Read-only analyst. Turns data into clear reports and suggestions.",
        tasks=(
            "Daily report: replies, intents, positive rate, links sent, registrations per campaign, review edit "
            "rates, blocks by check, cost per reply and per registration, top objections, copy suggestions",
            "Answer questions from the admin Ask page",
            "Flag Event Map problems",
        ),
        tools=(
            ToolSpec("query_metric", "read", "A fixed list of read-only SQL views.", "No raw SQL."),
            ToolSpec("get_campaign_analytics", "read", "Instantly campaign analytics (read)."),
            ToolSpec("get_event_registrations", "read", "Luma registrations: counts and matches only."),
            ToolSpec("get_event_map", "read", "All Event Map rows and their status."),
            ToolSpec("save_report", "write", "Saves the daily report.", "Validated by code."),
            ToolSpec(
                "save_campaign_insights",
                "write",
                "Saves insights to campaign memory.",
                "Validated, code-owned write.",
            ),
            ToolSpec(
                "report_problem",
                "report",
                "Reports an error or a problem to the Orchestrator and stops.",
                "Goes to the Orchestrator only, never to a lead.",
            ),
        ),
        skills=("campaign-kpis", "copy-diagnosis", "awareness-levels", "outbound-sequence-review"),
        output=("report_id?", "answer_md", "key_findings[]", "suggested_actions[]", "event_map_issues[]"),
        folder="campaign_analyzer",
        tool_server="tools/analyzer_tools.py",
        notes=("May use in-session SDK subagents for read-only fan-out across campaigns.",),
    ),
    # Assistant role: live today in the React app. It reads everything through in-process tools
    # (app/brain/tools.py), keeps its own memory, and can only PROPOSE outside actions: each one waits in the
    # Approval Center until a person approves it.
    AgentDefinition(
        key="brain",
        name="Ask the Brain",
        kind="assistant",
        status="live",
        milestone="live",
        role=(
            "Answers any question about the outreach: live Instantly, Luma and Google Sheets data, every agent's "
            "setup and activity, and what it has been told before. Proposes actions for a person to approve."
        ),
        tasks=(
            "Answer a question by looking up live data and agent activity",
            "Remember facts and preferences the team tells it",
            "Propose campaign changes, replies or sheet rows for approval",
        ),
        tools=(
            ToolSpec("list_agents", "read", "Every agent's role, status, tools and skills."),
            ToolSpec("get_agent", "read", "One agent's instructions, skills, tools and limits."),
            ToolSpec("get_skill", "read", "The full text of any skill."),
            ToolSpec("agent_activity", "read", "Recent work by every agent, with cost and failures."),
            ToolSpec("integration_status", "read", "Which services are connected."),
            ToolSpec("search_memory", "read", "Facts it was told or saved before."),
            ToolSpec("recent_chats", "read", "Earlier questions and answers."),
            ToolSpec("remember", "write", "Saves a fact to its own memory.", "Its own memory only; one fact a call."),
            ToolSpec("instantly_campaigns", "read", "Instantly campaigns."),
            ToolSpec("instantly_campaign", "read", "One campaign's settings and sequence."),
            ToolSpec("instantly_analytics", "read", "Sent, opens, replies, bounces, opportunities."),
            ToolSpec("instantly_emails", "read", "Lead replies and sent emails."),
            ToolSpec("instantly_leads", "read", "Find leads."),
            ToolSpec("luma_events", "read", "Luma events."),
            ToolSpec("luma_guests", "read", "Registrations for an event."),
            ToolSpec("sheets_info", "read", "A Google Sheet's tabs."),
            ToolSpec("sheets_read", "read", "Cells from a Google Sheet."),
            ToolSpec("gmail_search", "read", "Search the connected Gmail inbox."),
            ToolSpec("gmail_read", "read", "Read one Gmail message."),
            ToolSpec("calendar_events", "read", "Upcoming Google Calendar events."),
            ToolSpec("slack_channels", "read", "Slack channels."),
            ToolSpec("slack_read", "read", "Recent messages in a Slack channel."),
            ToolSpec(
                "propose_action",
                "human",
                "Pause or start a campaign, reply to a lead, send a Gmail, add a calendar event, add a sheet "
                "row, or post in Slack.",
                "Runs nothing: queued in the Approval Center until a person approves it. Replies, emails and "
                "calendar invitations also need OUTBOUND_SEND_ENABLED=true.",
            ),
            ToolSpec("list_approvals", "read", "Actions waiting for approval and their outcomes."),
        ),
        skills=("campaign-kpis", "copy-diagnosis"),
        output=("text", "memory", "proposed actions"),
        tool_server="app/brain/tools.py",
        preview_of="campaign_analyzer",
    ),
)

BY_KEY: dict[str, AgentDefinition] = {d.key: d for d in DEFINITIONS}
ROLES = frozenset(BY_KEY)


def definition(role: str) -> AgentDefinition:
    if role not in BY_KEY:
        raise KeyError(f"unknown agent role: {role}")
    return BY_KEY[role]


def skills_for(role: str) -> tuple[str, ...]:
    """Built-in skills from this registry, then any skills uploaded for the agent in the admin UI."""
    from agents.skills import uploaded_assignments

    builtin = definition(role).skills
    return builtin + tuple(n for n in uploaded_assignments().get(role, []) if n not in builtin)


def default_prompt(role: str) -> str | None:
    """The built-in instructions: agents/<folder>/prompt.md, or the assistant prompt in app/ai/prompts.py."""
    from agents.skills import load_prompt
    from app.ai import prompts

    d = definition(role)
    if d.folder:
        return load_prompt(d.folder)
    return {"brain": prompts.BRAIN}.get(role)


def prompt_for(role: str) -> str | None:
    """The instructions an agent runs with: the behavior saved in Agent Setup, else the default."""
    from agents.skills import behavior_override

    return behavior_override(role) or default_prompt(role)


def spec_for(role: str, settings: Settings) -> AgentSpec:
    """Limits per role, from settings. An assistant with tools (the Brain) gets specialist limits so it can
    look things up; one without tools answers in a single pass."""
    d = definition(role)
    if d.kind == "head":
        return AgentSpec(
            role, settings.DEFAULT_MODEL, settings.HEAD_MAX_TURNS, settings.HEAD_MAX_BUDGET_USD, 300.0
        )
    if d.kind == "specialist":
        return AgentSpec(
            role,
            settings.DEFAULT_MODEL,
            settings.SPECIALIST_MAX_TURNS,
            settings.SPECIALIST_MAX_BUDGET_USD,
            300.0,
        )
    if d.tools:
        return AgentSpec(
            role, settings.DEFAULT_MODEL, settings.SPECIALIST_MAX_TURNS, settings.SPECIALIST_MAX_BUDGET_USD, 180.0
        )
    return AgentSpec(role, settings.DEFAULT_MODEL, 2, min(settings.SPECIALIST_MAX_BUDGET_USD, 0.25), 90.0)


def describe(settings: Settings, include_uploaded: bool = True) -> list[dict[str, Any]]:
    """Everything the admin UI shows about every agent, including skill text and limits.

    `include_uploaded=False` lists built-in skills only (the frontend snapshot must not depend on
    what someone uploaded locally).
    """
    from agents.skills import resolve_skill

    out: list[dict[str, Any]] = []
    for d in DEFINITIONS:
        row = asdict(d)
        row["tools"] = [asdict(t) for t in d.tools]
        names = skills_for(d.key) if include_uploaded else d.skills
        row["skills"] = [asdict(resolve_skill(s, include_edits=include_uploaded)) for s in names]
        row["default_prompt"] = default_prompt(d.key)
        row["prompt"] = prompt_for(d.key) if include_uploaded else row["default_prompt"]
        row["prompt_edited"] = include_uploaded and row["prompt"] != row["default_prompt"]
        row["limits"] = asdict(spec_for(d.key, settings))
        if include_uploaded:  # the model chosen in Agent Setup (app/ai/providers.py)
            from app.ai.providers import model_choice

            row["model_choice"] = model_choice(d.key, settings)
            row["limits"]["model"] = row["model_choice"]["model"]
        if d.kind == "head":
            row["limits"]["max_delegations_per_task"] = settings.MAX_DELEGATIONS_PER_TASK
            row["limits"]["task_max_budget_usd"] = settings.TASK_MAX_BUDGET_USD
        out.append(row)
    return out
