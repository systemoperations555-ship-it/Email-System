"""Claude-powered Ask the Brain endpoint for the React app.

The Brain reads everything through its tools (app/brain/tools.py) and remembers chats, but never sends or
changes anything outside this app: actions it proposes wait in the Approval Center for a person.

Admin sign-in arrives with M5; until then run the API on localhost only.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from agents.registry import definition, prompt_for, skills_for
from agents.skills import with_skills
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured, run_claude, sdk_version
from app.brain import approvals, store
from app.brain import tools as brain_tools
from app.local_data import now_iso
from app.settings import get_settings

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AiStatus(BaseModel):
    configured: bool
    model: str
    sdk_version: str


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    context: str | None = Field(None, max_length=20000)
    # True when the question continues the conversation on screen: the last answers are then sent along.
    follow_up: bool = False


class AiOut(BaseModel):
    text: str
    model: str
    cost_usd: float | None
    tools: list[str] = Field(
        default_factory=list
    )  # tools the Brain used, in order (no "mcp__brain__" prefix)
    actions: list[dict[str, Any]] = Field(default_factory=list)  # actions it queued for approval


@router.get("/status")
async def status() -> AiStatus:
    s = get_settings()
    return AiStatus(
        configured=s.ANTHROPIC_API_KEY is not None, model=s.DEFAULT_MODEL, sdk_version=sdk_version()
    )


async def _call(role: str, prompt: str, summary: str | None = None) -> AiOut:
    has_tools = bool(definition(role).tools)
    system = with_skills(prompt_for(role) or "", skills_for(role), has_tools=has_tools)
    used: list[str] = []
    started = now_iso()
    before = {a["id"] for a in await approvals.approvals("pending")}
    kwargs: dict[str, Any] = {}
    if role == "brain":
        kwargs = {
            "mcp_servers": {brain_tools.SERVER: brain_tools.server()},
            "allowed_tools": brain_tools.tool_names(),
            "tool_log": used,
        }
    try:
        r = await run_claude(role, system, prompt, get_settings(), **kwargs)
    except ClaudeNotConfigured as exc:
        raise HTTPException(
            503, "Claude is not configured: add the Claude key on the Integrations page"
        ) from exc
    except ClaudeCallFailed as exc:
        await store.record_usage(role, summary or prompt[:200], exc.usage, exc.cost_usd, status="failed")
        await store.record_activity(
            role,
            "ask",
            summary or prompt[:200],
            status="failed",
            tools=_short(used),
            cost_usd=exc.cost_usd,
            error=exc.reason,
            started=started,
        )
        code = 504 if exc.reason == "deadline" else 502
        hint = " Try again in a moment." if exc.retryable else ""
        raise HTTPException(code, f"Claude call failed ({exc.reason}).{hint}") from exc
    names = _short(used)
    await store.record_usage(role, summary or prompt[:200], r.usage, r.cost_usd)
    queued = [a for a in await approvals.approvals("pending") if a["id"] not in before]
    await store.record_activity(
        role, "ask", summary or prompt[:200], tools=names, cost_usd=r.cost_usd, started=started
    )
    return AiOut(text=r.text, model=r.model, cost_usd=r.cost_usd, tools=names, actions=queued)


def _short(names: list[str]) -> list[str]:
    prefix = f"mcp__{brain_tools.SERVER}__"
    return [n.removeprefix(prefix) for n in names]


async def _brain_prompt(body: AskIn) -> str:
    """The question, plus what the Brain should not have to look up: relevant memories and the last chats."""
    parts = []
    mems = await store.search_memory(body.question, limit=8)
    if mems:
        parts.append("Things you remember that may matter:\n" + "\n".join(f"- {m['text']}" for m in mems))
    recent = await store.chats(3) if body.follow_up else []
    if recent:
        lines = [f"Q: {c['question']}\nA: {c['answer'][:600]}" for c in reversed(recent)]
        parts.append("The last messages in this chat (oldest first):\n" + "\n\n".join(lines))
    if body.context:
        parts.append(f"Data shown on the page:\n{body.context}")
    parts.append(f"Question: {body.question}")
    return "\n\n".join(parts)


@router.post("/ask")
async def ask(body: AskIn) -> AiOut:
    out = await _call("brain", await _brain_prompt(body), summary=body.question)
    await store.save_chat(body.question, out.text, out.tools, out.cost_usd)
    return out
