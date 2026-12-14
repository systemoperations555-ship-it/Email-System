"""Editing skills from the Skills page: built-in edits sit beside the Git copy; uploads are rewritten."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents import registry, skills
from app.api.main import create_app
from app.settings import get_settings

UPLOAD = """---
name: sponsor-free-faq
description: Answers common questions about how the founder events work.
---
Keep answers short and friendly. Use {{EVENT_LINK}} for the invite.
"""
NEW_BODY = "Keep replies to two sentences. Thank them first, then answer the question asked."


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    monkeypatch.setattr(skills, "EDITS_DIR", tmp_path / "skill_edits")
    return TestClient(create_app())


def _skill(client: TestClient, agent: str, name: str) -> dict:
    rows = {a["key"]: a for a in client.get("/api/agents").json()}
    return next(s for s in rows[agent]["skills"] if s["name"] == name)


def test_edit_builtin_skill_is_used_and_can_be_reset(client: TestClient, tmp_path: Path) -> None:
    original = skills.load_skill("fnf-voice")
    r = client.put("/api/skills/fnf-voice", json={"description": "Our voice, edited.", "body": NEW_BODY})
    assert r.status_code == 200, r.text
    assert r.json()["edited"] is True
    assert (tmp_path / "skill_edits" / "fnf-voice" / "SKILL.md").is_file()

    shown = _skill(client, "reply_agent", "fnf-voice")
    assert shown["body"] == NEW_BODY and shown["edited"] is True
    assert NEW_BODY in skills.with_skills("BASE", ("fnf-voice",))
    # The Git copy is untouched, and the frontend snapshot ignores local edits.
    assert skills.load_skill("fnf-voice").body == original.body
    snap = {a["key"]: a for a in registry.describe(get_settings(), include_uploaded=False)}
    assert next(s for s in snap["reply_agent"]["skills"] if s["name"] == "fnf-voice")["edited"] is False

    r = client.delete("/api/skills/fnf-voice/edit")
    assert r.status_code == 200 and r.json()["edited"] is False
    assert _skill(client, "reply_agent", "fnf-voice")["body"] == original.body


def test_saving_the_original_text_removes_the_edit(client: TestClient, tmp_path: Path) -> None:
    original = skills.load_skill("fnf-voice")
    client.put("/api/skills/fnf-voice", json={"description": "x edited", "body": NEW_BODY})
    r = client.put("/api/skills/fnf-voice", json={"description": original.description, "body": original.body})
    assert r.status_code == 200 and r.json()["edited"] is False
    assert not (tmp_path / "skill_edits" / "fnf-voice").exists()


def test_edit_uploaded_skill_rewrites_it(client: TestClient) -> None:
    assert client.post("/api/agents/reply_agent/skills", json={"content": UPLOAD}).status_code == 201
    r = client.put("/api/skills/sponsor-free-faq", json={"description": "FAQ, edited.", "body": NEW_BODY})
    assert r.status_code == 200, r.text
    shown = _skill(client, "reply_agent", "sponsor-free-faq")
    assert shown["body"] == NEW_BODY and shown["description"] == "FAQ, edited." and shown["uploaded"] is True


@pytest.mark.parametrize(
    ("body", "msg"),
    [
        ("too short", "no instructions"),
        ("Send them to https://example.com when they ask.", "links, dates or prices"),
    ],
)
def test_edit_runs_the_same_checks_as_uploads(client: TestClient, body: str, msg: str) -> None:
    r = client.put("/api/skills/fnf-voice", json={"description": "d", "body": body})
    assert r.status_code == 422 and msg in r.json()["detail"]


def test_unknown_or_bad_names_are_404(client: TestClient) -> None:
    payload = {"description": "d", "body": NEW_BODY}
    assert client.put("/api/skills/no-such-skill", json=payload).status_code == 404
    assert client.put("/api/skills/..", json=payload).status_code in (404, 405)
    assert client.delete("/api/skills/no-such-skill/edit").status_code == 404


@pytest.mark.parametrize(
    "description",
    ['Use when the lead says "stop"', '"Stop" means stop.', "'Quoted' and 'more'", '"Fully quoted"'],
)
def test_quotes_at_the_edges_of_a_description_survive_a_save(client: TestClient, description: str) -> None:
    r = client.put("/api/skills/fnf-voice", json={"description": description, "body": NEW_BODY})
    assert r.status_code == 200, r.text
    assert r.json()["description"] == description
    assert _skill(client, "reply_agent", "fnf-voice")["description"] == description


def test_parse_skill_removes_only_a_matching_pair_of_quotes() -> None:
    def desc(value: str) -> str:
        return skills.parse_skill(f"---\nname: x\ndescription: {value}\n---\nbody")[0]["description"]

    assert desc('"wrapped"') == "wrapped"
    assert desc("'wrapped'") == "wrapped"
    assert desc('ends with "stop"') == 'ends with "stop"'
    assert desc("""'mixed\"""") == """'mixed\""""
