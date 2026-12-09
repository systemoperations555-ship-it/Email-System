"""Claude-powered assistant endpoints for the React app. Read-only: they return text and never send anything.

Admin sign-in arrives with M5; until then run the API on localhost only.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from agents.registry import definition
from agents.skills import with_skills
from app.ai import prompts
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured, run_claude, sdk_version
from app.settings import get_settings

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AiStatus(BaseModel):
    configured: bool
    model: str
    sdk_version: str


class DraftReplyIn(BaseModel):
    inbound_text: str = Field(min_length=1, max_length=8000)
    lead_name: str | None = Field(None, max_length=200)
    company: str | None = Field(None, max_length=200)
    campaign: str | None = Field(None, max_length=200)
    event: str | None = Field(None, max_length=300)
    intent: str | None = Field(None, max_length=200)
    current_draft: str | None = Field(None, max_length=4000)


class AskIn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    context: str | None = Field(None, max_length=20000)


class AiOut(BaseModel):
    text: str
    model: str
    cost_usd: float | None


@router.get("/status")
async def status() -> AiStatus:
    s = get_settings()
    return AiStatus(
        configured=s.ANTHROPIC_API_KEY is not None, model=s.DEFAULT_MODEL, sdk_version=sdk_version()
    )


def _context_block(body: DraftReplyIn) -> str:
    rows = [
        ("Lead", body.lead_name),
        ("Company", body.company),
        ("Campaign", body.campaign),
        ("Event", body.event),
        ("Classified intent", body.intent),
    ]
    lines = [f"{k}: {v}" for k, v in rows if v]
    if body.current_draft:
        lines.append(f"Earlier draft (improve on it):\n{body.current_draft}")
    return "\n".join(lines)


async def _call(role: str, system: str, prompt: str) -> AiOut:
    system = with_skills(system, definition(role).skills)
    try:
        r = await run_claude(role, system, prompt, get_settings())
    except ClaudeNotConfigured as exc:
        raise HTTPException(503, "Claude is not configured: set ANTHROPIC_API_KEY in backend/.env") from exc
    except ClaudeCallFailed as exc:
        code = 504 if exc.reason == "deadline" else 502
        hint = " Try again in a moment." if exc.retryable else ""
        raise HTTPException(code, f"Claude call failed ({exc.reason}).{hint}") from exc
    return AiOut(text=r.text, model=r.model, cost_usd=r.cost_usd)


@router.post("/draft-reply")
async def draft_reply(body: DraftReplyIn) -> AiOut:
    prompt = f"{_context_block(body)}\n\nThe lead wrote:\n<<<\n{body.inbound_text}\n>>>\n\nDraft our reply."
    return await _call("reply_drafter", prompts.REPLY_DRAFTER, prompt)


@router.post("/ask")
async def ask(body: AskIn) -> AiOut:
    prompt = f"Context:\n{body.context or '(none provided)'}\n\nQuestion: {body.question}"
    return await _call("brain", prompts.BRAIN, prompt)
