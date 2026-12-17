"""Skill and prompt loading.

Built-in skills live in Git at agents/skills/<name>/SKILL.md (frontmatter `name` + `description`,
then the body) and change only through reviewed pull requests. Each agent's built-in skills are
assigned in agents/registry.py.

Uploaded skills come from the admin UI (Agent Setup → Skills → Upload). They live in
agents/uploaded_skills/<name>/SKILL.md, with the agent assignments in
agents/uploaded_skills/assignments.json. They pass the same checks as built-in skills, can never
replace a built-in skill, and are added after an agent's built-in skills.

How a session gets its skills: the runner appends the assigned skills to the system prompt
(`with_skills`). This is deterministic and needs no tool call. The SDK's native skill loading
(`skills=[...]` + the Skill tool) is not used yet: whether it works together with `tools=[]`
could not be verified offline, so it waits for a live smoke test.
"""

from __future__ import annotations

import json
import os
import re
import tempfile
import time
from dataclasses import dataclass
from functools import cache
from pathlib import Path

from app.paths import STATE_DIR

AGENTS_DIR = Path(__file__).resolve().parent
SKILLS_DIR = AGENTS_DIR / "skills"
_FRONTMATTER = re.compile(r"\A---\n(.*?)\n---\n(.*)\Z", re.S)
_NAME = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
UPLOADED_DIR = STATE_DIR / "agents" / "uploaded_skills"

# Messages to leads may not contain links, dates or prices (the send hook rejects them), so a skill
# must not teach the agent to write them.
FORBIDDEN_IN_SKILLS = re.compile(
    r"https?://|www\.|luma\.(com|co)|lu\.ma|\$\s?\d|\b\d{1,2}[/-]\d{1,2}\b|"
    r"\b(january|february|march|april|june|july|august|september|october|november|december)\b",
    re.I,
)
MAX_SKILL_BYTES = 20_000
MAX_UPLOADED_PER_AGENT = 10


@dataclass(frozen=True)
class Skill:
    name: str
    description: str
    body: str
    path: str  # relative to backend/
    uploaded: bool = False
    edited: bool = False  # a built-in skill whose text was changed in the admin UI


class SkillError(ValueError):
    pass


def parse_skill(text: str) -> tuple[dict[str, str], str]:
    """Split SKILL.md text into frontmatter fields and body. Raises SkillError if malformed."""
    text = text.lstrip("\ufeff").replace("\r\n", "\n")
    m = _FRONTMATTER.match(text)
    if not m:
        raise SkillError("SKILL.md must start with a --- frontmatter --- block holding name and description")
    meta: dict[str, str] = {}
    for line in m.group(1).splitlines():
        key, sep, value = line.partition(":")
        if sep:
            meta[key.strip()] = _unquote(value.strip())
    return meta, m.group(2).strip()


def _unquote(value: str) -> str:
    """Remove one pair of matching quotes around a frontmatter value, and nothing else."""
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        return value[1:-1]
    return value


def _frontmatter_value(value: str) -> str:
    """Quote a value that starts or ends with a quote mark, so _unquote gives it back unchanged."""
    return f'"{value}"' if value[:1] in "\"'" or value[-1:] in "\"'" else value


@cache
def load_skill(name: str) -> Skill:
    """A built-in skill from agents/skills/."""
    if not _NAME.match(name):
        raise SkillError(f"invalid skill name: {name!r}")
    path = SKILLS_DIR / name / "SKILL.md"
    if not path.is_file():
        raise SkillError(f"skill not found: {name}")
    try:
        meta, body = parse_skill(path.read_text(encoding="utf-8"))
    except SkillError as exc:
        raise SkillError(f"{name}: {exc}") from exc
    if meta.get("name") != name:
        raise SkillError(f"{name}: frontmatter name must equal the folder name")
    if not meta.get("description"):
        raise SkillError(f"{name}: frontmatter needs a description")
    return Skill(name, meta["description"], body, f"agents/skills/{name}/SKILL.md")


@cache
def load_prompt(folder: str) -> str:
    return (AGENTS_DIR / folder / "prompt.md").read_text(encoding="utf-8").replace("\r\n", "\n").strip()


def available_skills() -> list[str]:
    return sorted(p.parent.name for p in SKILLS_DIR.glob("*/SKILL.md"))


# ---------------------------------------------------------------- behavior overrides

BEHAVIOR_DIR = STATE_DIR / "agents" / "behavior"
MAX_BEHAVIOR_CHARS = 30_000


def behavior_override(key: str) -> str | None:
    """The behavior text saved from the admin UI for an agent, if any."""
    if not _NAME.match(key.replace("_", "-")):
        return None
    path = BEHAVIOR_DIR / f"{key}.md"
    if not path.is_file():
        return None
    text = path.read_text(encoding="utf-8").replace("\r\n", "\n").strip()
    return text or None


def save_behavior(key: str, text: str) -> None:
    text = text.replace("\r\n", "\n").strip()
    if not text:
        raise SkillError("The behavior can't be empty. Use Reset to go back to the default.")
    if len(text) > MAX_BEHAVIOR_CHARS:
        raise SkillError(f"The behavior is too long. Keep it under {MAX_BEHAVIOR_CHARS // 1000}k characters.")
    _write_atomic(BEHAVIOR_DIR / f"{key}.md", text + "\n")


def reset_behavior(key: str) -> None:
    (BEHAVIOR_DIR / f"{key}.md").unlink(missing_ok=True)


# ---------------------------------------------------------------- uploaded skills


def _check_content(description: str, body: str) -> tuple[str, str]:
    """Checks shared by uploads and edits. Returns the cleaned description and body."""
    description = " ".join(description.split())
    body = body.replace("\r\n", "\n").strip()
    if not description:
        raise SkillError("Add a description: what the skill is for and when to use it.")
    if len(description) > 500:
        raise SkillError("Keep the description under 500 characters.")
    if len(body) < 20:
        raise SkillError("The skill has no instructions. Write them below the frontmatter.")
    if len(body.encode("utf-8")) > MAX_SKILL_BYTES:
        raise SkillError(f"The skill is too large. Keep it under {MAX_SKILL_BYTES // 1000} KB.")
    hit = FORBIDDEN_IN_SKILLS.search(body)
    if hit:
        raise SkillError(
            f'Skills can\'t contain links, dates or prices (found "{hit.group(0)}"). '
            "Messages to leads are blocked if they include them, so use placeholders such as {{EVENT_LINK}}."
        )
    return description, body


def validate_skill_text(text: str) -> Skill:
    """Check an uploaded SKILL.md. Returns the skill, or raises SkillError with a message for the user."""
    if len(text.encode("utf-8")) > MAX_SKILL_BYTES:
        raise SkillError(f"The file is too large. Keep a skill under {MAX_SKILL_BYTES // 1000} KB.")
    meta, body = parse_skill(text)
    name = meta.get("name", "")
    if not _NAME.match(name) or len(name) > 64:
        raise SkillError(
            "The name in the frontmatter must be lowercase words joined by hyphens, like my-skill."
        )
    if (SKILLS_DIR / name / "SKILL.md").is_file():
        raise SkillError(f"{name} is a built-in skill. Pick another name, or edit {name} on the Skills page.")
    description, body = _check_content(meta.get("description", ""), body)
    return Skill(name, description, body, f"agents/uploaded_skills/{name}/SKILL.md", uploaded=True)


# ---------------------------------------------------------------- edits

EDITS_DIR = STATE_DIR / "agents" / "skill_edits"


def _edit_path(name: str) -> Path:
    return EDITS_DIR / name / "SKILL.md"


def _builtin_with_edit(name: str) -> Skill:
    """A built-in skill, with the text saved from the admin UI if there is one."""
    base = load_skill(name)
    path = _edit_path(name)
    if not path.is_file():
        return base
    try:
        meta, body = parse_skill(path.read_text(encoding="utf-8"))
    except (OSError, SkillError):
        return base
    return Skill(name, meta.get("description") or base.description, body, base.path, edited=True)


def edit_skill(name: str, description: str, body: str) -> Skill:
    """Change a skill's description and instructions.

    Built-in skills: the new text is saved to agents/skill_edits/<name>/SKILL.md and used instead of
    the Git copy; saving the original text again removes the edit. Uploaded skills: the file is
    rewritten, for every agent that uses it. The same checks as uploads apply.
    """
    if not _NAME.match(name):
        raise SkillError(f"invalid skill name: {name!r}")
    description, body = _check_content(description, body)
    content = f"---\nname: {name}\ndescription: {_frontmatter_value(description)}\n---\n\n{body}\n"
    if (SKILLS_DIR / name / "SKILL.md").is_file():
        base = load_skill(name)
        if description == " ".join(base.description.split()) and body == base.body:
            reset_skill_edit(name)
            return base
        _write_atomic(_edit_path(name), content)
        return _builtin_with_edit(name)
    path = UPLOADED_DIR / name / "SKILL.md"
    if not path.is_file():
        raise SkillError(f"skill not found: {name}")
    _write_atomic(path, content)
    return load_uploaded_skill(name)


def reset_skill_edit(name: str) -> None:
    """Drop the admin's edit of a built-in skill so the Git copy applies again."""
    if not _NAME.match(name):
        raise SkillError(f"invalid skill name: {name!r}")
    path = _edit_path(name)
    path.unlink(missing_ok=True)
    try:
        path.parent.rmdir()
    except OSError:
        pass


def load_uploaded_skill(name: str) -> Skill:
    if not _NAME.match(name):
        raise SkillError(f"invalid skill name: {name!r}")
    path = UPLOADED_DIR / name / "SKILL.md"
    if not path.is_file():
        raise SkillError(f"skill not found: {name}")
    meta, body = parse_skill(path.read_text(encoding="utf-8"))
    return Skill(
        name, meta.get("description", ""), body, f"agents/uploaded_skills/{name}/SKILL.md", uploaded=True
    )


def resolve_skill(name: str, include_edits: bool = True) -> Skill:
    """A built-in skill if one has this name (with its admin edit, if any), else an uploaded one."""
    if (SKILLS_DIR / name / "SKILL.md").is_file():
        return _builtin_with_edit(name) if include_edits else load_skill(name)
    return load_uploaded_skill(name)


def _assignments_path() -> Path:
    return UPLOADED_DIR / "assignments.json"


def uploaded_assignments() -> dict[str, list[str]]:
    """Agent key -> uploaded skill names, in upload order. Missing files are skipped."""
    path = _assignments_path()
    if not path.is_file():
        return {}
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    out: dict[str, list[str]] = {}
    for agent, names in raw.items() if isinstance(raw, dict) else []:
        if isinstance(names, list):
            out[agent] = [
                n
                for n in names
                if isinstance(n, str) and _NAME.match(n) and (UPLOADED_DIR / n / "SKILL.md").is_file()
            ]
    return out


def _write_atomic(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
        for attempt in range(20):
            try:
                os.replace(tmp, path)
                break
            except PermissionError:
                # Windows refuses to replace a file another reader has open for a moment; Linux never does.
                if attempt == 19:
                    raise
                time.sleep(0.005 * (attempt + 1))
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _save_assignments(data: dict[str, list[str]]) -> None:
    clean = {k: v for k, v in sorted(data.items()) if v}
    _write_atomic(_assignments_path(), json.dumps(clean, indent=2) + "\n")


def add_uploaded_skill(agent: str, text: str, builtin: tuple[str, ...]) -> Skill:
    """Validate, save and assign an uploaded skill to one agent.

    Re-uploading a name replaces its text, unless another agent uses that name with different text.
    """
    skill = validate_skill_text(text)
    data = uploaded_assignments()
    names = data.get(agent, [])
    if skill.name in builtin:
        raise SkillError(f"{agent} already has the built-in skill {skill.name}.")
    if skill.name not in names and len(names) >= MAX_UPLOADED_PER_AGENT:
        raise SkillError(
            f"An agent can have at most {MAX_UPLOADED_PER_AGENT} uploaded skills. Remove one first."
        )
    meta_desc = _frontmatter_value(skill.description.replace("\n", " "))
    content = f"---\nname: {skill.name}\ndescription: {meta_desc}\n---\n\n{skill.body}\n"
    # Uploaded skills are stored by name and can be shared. Never let one agent's upload silently
    # change the text another agent runs with.
    others = sorted(a for a, v in data.items() if a != agent and skill.name in v)
    path = UPLOADED_DIR / skill.name / "SKILL.md"
    if others and path.is_file() and path.read_text(encoding="utf-8") != content:
        raise SkillError(
            f"{', '.join(others)} already uses a different skill called {skill.name}. "
            "Give this one another name, or remove that one first."
        )
    _write_atomic(path, content)
    if skill.name not in names:
        data[agent] = [*names, skill.name]
        _save_assignments(data)
    return skill


def remove_uploaded_skill(agent: str, name: str) -> None:
    """Unassign an uploaded skill; delete its file once no agent uses it."""
    data = uploaded_assignments()
    names = data.get(agent, [])
    if name not in names:
        raise SkillError(f"{name} is not an uploaded skill of this agent.")
    data[agent] = [n for n in names if n != name]
    _save_assignments(data)
    if not any(name in v for v in data.values()):
        folder = UPLOADED_DIR / name
        (folder / "SKILL.md").unlink(missing_ok=True)
        try:
            folder.rmdir()
        except OSError:
            pass


NO_TOOLS_NOTE = (
    "You have no tools in this session. Where a skill tells you to call a tool (for example "
    "lookup_event_facts, get_alternate_event or query_metric), use only the context you were given "
    "instead. If a fact or number is not in that context, leave it out or say it is missing; never guess it."
)


def with_skills(system_prompt: str, skill_names: tuple[str, ...], has_tools: bool = True) -> str:
    """Append skills (built-in or uploaded) to a system prompt as tagged blocks.

    `has_tools=False` (the assistant roles) adds a note so tool instructions inside shared skills
    become "use the given context" instead of calls the model cannot make.
    """
    if not skill_names:
        return system_prompt
    blocks = []
    for name in skill_names:
        s = resolve_skill(name)
        blocks.append(f'<skill name="{s.name}">\n{s.body}\n</skill>')
    return (
        f"{system_prompt}\n\nYour skills follow. Apply the ones that fit this message. "
        "Where a skill and the rules above disagree, the rules above win."
        + ("" if has_tools else f" {NO_TOOLS_NOTE}")
        + "\n\n"
        + "\n\n".join(blocks)
    )
