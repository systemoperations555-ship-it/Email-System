"""Skill editing for the admin UI (Skills page).

- PUT /api/skills/{name}: change a skill's description and instructions. Built-in skills keep their
  Git copy; the edit is saved beside it (agents/skill_edits/) and used from the next run. Uploaded
  skills are rewritten in place, for every agent that uses them.
- DELETE /api/skills/{name}/edit: drop the edit of a built-in skill so the Git copy applies again.

Uploading stays per agent (POST /api/agents/{key}/skills).
"""

from __future__ import annotations

from dataclasses import asdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from agents.skills import SkillError, edit_skill, load_skill, reset_skill_edit
from app.auth import require_admin

router = APIRouter(prefix="/api/skills", tags=["skills"])


class SkillEditIn(BaseModel):
    description: str = Field(min_length=1, max_length=1_000)
    body: str = Field(min_length=1, max_length=40_000, description="The instructions, without frontmatter.")


@router.put("/{name}", dependencies=[Depends(require_admin)])
async def put_skill(name: str, body: SkillEditIn) -> dict[str, Any]:
    try:
        skill = edit_skill(name, body.description, body.body)
    except SkillError as exc:
        status = 404 if str(exc).startswith(("skill not found", "invalid skill name")) else 422
        raise HTTPException(status, str(exc)) from exc
    return asdict(skill)


@router.delete("/{name}/edit", dependencies=[Depends(require_admin)])
async def delete_skill_edit(name: str) -> dict[str, Any]:
    try:
        skill = load_skill(name)  # checks the name and that it is built-in
        reset_skill_edit(name)
        return asdict(skill)
    except SkillError as exc:
        raise HTTPException(404, "Only built-in skills have an original to go back to.") from exc
