"""Agent setup for the admin UI: every agent's role, tasks, tools, skills, output and limits.

Read-only except for two things the admin can change:
- Behavior: the agent's instructions. Saved to agents/behavior/<key>.md and used from the next run;
  Reset removes the file so the default (prompt.md or the assistant prompt) applies again.
- Uploaded skills: a SKILL.md can be uploaded to an agent and removed again.
Built-in skills (agents/skills/) and default prompts change only through code review.
"""

from __future__ import annotations

from dataclasses import asdict
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from agents.registry import BY_KEY, default_prompt, describe, prompt_for
from agents.skills import SkillError, add_uploaded_skill, remove_uploaded_skill, reset_behavior, save_behavior
from app.ai import providers
from app.auth import User, require_admin
from app.brain import approvals
from app.settings import get_settings

router = APIRouter(prefix="/api/agents", tags=["agents"])


class SkillUploadIn(BaseModel):
    content: str = Field(min_length=1, max_length=40_000, description="The full SKILL.md text.")


class BehaviorIn(BaseModel):
    text: str = Field(min_length=1, max_length=40_000, description="The agent's full instructions.")


@router.get("")
async def list_agents() -> list[dict[str, Any]]:
    return describe(get_settings())


def _agent(key: str) -> Any:
    if key not in BY_KEY:
        raise HTTPException(404, "Unknown agent.")
    return BY_KEY[key]


@router.post("/{key}/skills", status_code=201, dependencies=[Depends(require_admin)])
async def upload_skill(key: str, body: SkillUploadIn) -> dict[str, Any]:
    d = _agent(key)
    try:
        skill = add_uploaded_skill(key, body.content, d.skills)
    except SkillError as exc:
        raise HTTPException(422, str(exc)) from exc
    return asdict(skill)


@router.delete("/{key}/skills/{name}", status_code=204, dependencies=[Depends(require_admin)])
async def delete_skill(key: str, name: str) -> None:
    d = _agent(key)
    if name in d.skills:
        raise HTTPException(409, "Built-in skills can't be removed here. They change through code review.")
    try:
        remove_uploaded_skill(key, name)
    except SkillError as exc:
        raise HTTPException(404, str(exc)) from exc


@router.put("/{key}/behavior", dependencies=[Depends(require_admin)])
async def put_behavior(key: str, body: BehaviorIn) -> dict[str, Any]:
    _agent(key)
    if body.text.strip() == (default_prompt(key) or "").strip():
        reset_behavior(key)  # same as the default: nothing to override
    else:
        try:
            save_behavior(key, body.text)
        except SkillError as exc:
            raise HTTPException(422, str(exc)) from exc
    prompt = prompt_for(key)
    return {"prompt": prompt, "prompt_edited": prompt != default_prompt(key)}


@router.delete("/{key}/behavior", dependencies=[Depends(require_admin)])
async def delete_behavior(key: str) -> dict[str, Any]:
    _agent(key)
    reset_behavior(key)
    return {"prompt": default_prompt(key), "prompt_edited": False}


class ModelIn(BaseModel):
    provider: str = Field(min_length=2, max_length=32, description="anthropic, openai, gemini, deepseek, ...")
    model: str = Field(min_length=1, max_length=128, description="A model id the provider's key can use.")


@router.put("/{key}/model", dependencies=[Depends(require_admin)])
async def put_model(key: str, body: ModelIn) -> dict[str, Any]:
    """Choose the AI model an agent runs on (from its next run)."""
    _agent(key)
    if body.provider in providers.PROVIDERS and not providers.configured(body.provider):
        name = providers.PROVIDERS[body.provider].name
        raise HTTPException(409, f"{name} is not connected. Add its key on the Integrations page first.")
    try:
        return providers.set_model_choice(key, body.provider, body.model)
    except providers.ModelChoiceError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.delete("/{key}/model", dependencies=[Depends(require_admin)])
async def delete_model(key: str) -> dict[str, Any]:
    """Back to the default: Claude with DEFAULT_MODEL."""
    _agent(key)
    return providers.reset_model_choice(key)


class ReplyModeIn(BaseModel):
    reply_mode: str = Field(description="'manual' (a person approves each reply) or 'auto' (sent right away).")


@router.get("/reply_agent/settings")
async def reply_settings() -> dict[str, Any]:
    return {"reply_mode": await approvals.reply_mode(), "sending_enabled": get_settings().OUTBOUND_SEND_ENABLED}


@router.put("/reply_agent/settings")
async def put_reply_settings(body: ReplyModeIn, user: Annotated[User, Depends(require_admin)]) -> dict[str, Any]:
    try:
        await approvals.set_reply_mode(body.reply_mode, user.email)
    except approvals.ApprovalError as exc:
        raise HTTPException(422, str(exc)) from exc
    return await reply_settings()
