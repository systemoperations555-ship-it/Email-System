"""Skill and prompt loading.

Skills live in Git at agents/skills/<name>/SKILL.md (frontmatter `name` + `description`, then
the body) and change only through reviewed pull requests. Each agent's skills are assigned in
agents/registry.py.

How a session gets its skills: the runner appends the assigned skills to the system prompt
(`with_skills`). This is deterministic and needs no tool call. The SDK's native skill loading
(`skills=[...]` + the Skill tool) is not used yet: whether it works together with `tools=[]`
could not be verified offline, so it waits for a live smoke test.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path

AGENTS_DIR = Path(__file__).resolve().parent
SKILLS_DIR = AGENTS_DIR / "skills"
_FRONTMATTER = re.compile(r"\A---\n(.*?)\n---\n(.*)\Z", re.S)
_NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


@dataclass(frozen=True)
class Skill:
    name: str
    description: str
    body: str
    path: str  # relative to backend/


class SkillError(ValueError):
    pass


@cache
def load_skill(name: str) -> Skill:
    if not _NAME.match(name):
        raise SkillError(f"invalid skill name: {name!r}")
    path = SKILLS_DIR / name / "SKILL.md"
    if not path.is_file():
        raise SkillError(f"skill not found: {name}")
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n")
    m = _FRONTMATTER.match(text)
    if not m:
        raise SkillError(f"{name}: SKILL.md must start with --- frontmatter ---")
    meta: dict[str, str] = {}
    for line in m.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = value.strip()
    if meta.get("name") != name:
        raise SkillError(f"{name}: frontmatter name must equal the folder name")
    if not meta.get("description"):
        raise SkillError(f"{name}: frontmatter needs a description")
    return Skill(name, meta["description"], m.group(2).strip(), f"agents/skills/{name}/SKILL.md")


@cache
def load_prompt(folder: str) -> str:
    return (AGENTS_DIR / folder / "prompt.md").read_text(encoding="utf-8").replace("\r\n", "\n").strip()


def available_skills() -> list[str]:
    return sorted(p.parent.name for p in SKILLS_DIR.glob("*/SKILL.md"))


def with_skills(system_prompt: str, skill_names: tuple[str, ...]) -> str:
    """Append skills to a system prompt as tagged blocks."""
    if not skill_names:
        return system_prompt
    blocks = []
    for name in skill_names:
        s = load_skill(name)
        blocks.append(f'<skill name="{s.name}">\n{s.body}\n</skill>')
    return (
        f"{system_prompt}\n\nYour skills follow. Apply the ones that fit this message. "
        "Where a skill and the rules above disagree, the rules above win.\n\n" + "\n\n".join(blocks)
    )
