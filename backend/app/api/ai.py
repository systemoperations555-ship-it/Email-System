"""Claude-powered Ask the Brain endpoint for the React app.

Read-only: it returns text and never sends anything.

Admin sign-in arrives with M5; until then run the API on localhost only.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from agents.registry import definition, prompt_for, skills_for
from agents.skills import with_skills
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured, run_claude, sdk_version
from app.settings import get_settings

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AiStatus(BaseModel):
    configured: bool
    model: str
    sdk_version: str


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


async def _call(role: str, prompt: str) -> AiOut:
    system = with_skills(prompt_for(role) or "", skills_for(role), has_tools=bool(definition(role).tools))
    try:
        r = await run_claude(role, system, prompt, get_settings())
    except ClaudeNotConfigured as exc:
        raise HTTPException(503, "Claude is not configured: set ANTHROPIC_API_KEY in backend/.env") from exc
    except ClaudeCallFailed as exc:
        code = 504 if exc.reason == "deadline" else 502
        hint = " Try again in a moment." if exc.retryable else ""
        raise HTTPException(code, f"Claude call failed ({exc.reason}).{hint}") from exc
    return AiOut(text=r.text, model=r.model, cost_usd=r.cost_usd)


@router.post("/ask")
async def ask(body: AskIn) -> AiOut:
    prompt = f"Context:\n{body.context or '(none provided)'}\n\nQuestion: {body.question}"
    return await _call("brain", prompt)
