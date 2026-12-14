"""Uploading skills to an agent from the admin UI: validation, assignment, prompt use and removal."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from agents import registry, skills
from app.api.main import create_app

GOOD = """---
name: sponsor-free-faq
description: Answers common questions about how the founder events work.
---
# FAQ

- Keep answers short and friendly.
- Use {{EVENT_LINK}} for the invite, never a raw link.
"""


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    return TestClient(create_app())


def _skill_names(client: TestClient, agent: str) -> list[str]:
    rows = {a["key"]: a for a in client.get("/api/agents").json()}
    return [s["name"] for s in rows[agent]["skills"]]


def test_upload_assigns_skill_and_it_reaches_the_prompt(client: TestClient) -> None:
    r = client.post("/api/agents/reply_agent/skills", json={"content": GOOD})
    assert r.status_code == 201, r.text
    assert r.json()["uploaded"] is True
    assert _skill_names(client, "reply_agent")[-1] == "sponsor-free-faq"
    assert "sponsor-free-faq" not in _skill_names(client, "brain")
    assert registry.skills_for("reply_agent")[-1] == "sponsor-free-faq"
    prompt = skills.with_skills("BASE", registry.skills_for("reply_agent"))
    assert '<skill name="sponsor-free-faq">' in prompt and "{{EVENT_LINK}}" in prompt


def test_reupload_replaces_text_without_duplicating(client: TestClient) -> None:
    client.post("/api/agents/brain/skills", json={"content": GOOD})
    r = client.post("/api/agents/brain/skills", json={"content": GOOD.replace("short and friendly", "very short")})
    assert r.status_code == 201
    assert _skill_names(client, "brain").count("sponsor-free-faq") == 1
    assert "very short" in skills.load_uploaded_skill("sponsor-free-faq").body


@pytest.mark.parametrize(
    ("content", "message"),
    [
        ("no frontmatter here", "frontmatter"),
        (GOOD.replace("name: sponsor-free-faq", "name: Bad Name"), "lowercase"),
        (GOOD.replace("description: Answers common questions about how the founder events work.\n", ""), "description"),
        (GOOD.replace("name: sponsor-free-faq", "name: fnf-voice"), "built-in"),
        (GOOD + "\nRegister at https://example.com\n", "links, dates or prices"),
        (GOOD + "\nTickets cost $20.\n", "links, dates or prices"),
        (GOOD + "\nNext one is on March 3.\n", "links, dates or prices"),
        ("---\nname: tiny\ndescription: x\n---\nhi", "no instructions"),
    ],
)
def test_bad_uploads_are_rejected_with_a_reason(client: TestClient, content: str, message: str) -> None:
    r = client.post("/api/agents/brain/skills", json={"content": content})
    assert r.status_code == 422
    assert message in r.json()["detail"]
    assert not (skills.UPLOADED_DIR / "assignments.json").exists()


def test_unknown_agent_is_404(client: TestClient) -> None:
    assert client.post("/api/agents/nobody/skills", json={"content": GOOD}).status_code == 404


def test_remove_uploaded_skill_and_keep_builtins(client: TestClient) -> None:
    client.post("/api/agents/brain/skills", json={"content": GOOD})
    client.post("/api/agents/reply_agent/skills", json={"content": GOOD})
    assert client.delete("/api/agents/brain/skills/sponsor-free-faq").status_code == 204
    assert "sponsor-free-faq" not in _skill_names(client, "brain")
    assert (skills.UPLOADED_DIR / "sponsor-free-faq" / "SKILL.md").is_file()  # still used by reply_agent
    assert client.delete("/api/agents/reply_agent/skills/sponsor-free-faq").status_code == 204
    assert not (skills.UPLOADED_DIR / "sponsor-free-faq").exists()
    assert client.delete("/api/agents/reply_agent/skills/fnf-voice").status_code == 409
    assert client.delete("/api/agents/brain/skills/sponsor-free-faq").status_code == 404


def test_per_agent_limit(client: TestClient) -> None:
    for i in range(skills.MAX_UPLOADED_PER_AGENT):
        body = GOOD.replace("sponsor-free-faq", f"extra-skill-{chr(97 + i)}")
        assert client.post("/api/agents/brain/skills", json={"content": body}).status_code == 201
    r = client.post("/api/agents/brain/skills", json={"content": GOOD})
    assert r.status_code == 422 and "at most" in r.json()["detail"]


def test_snapshot_ignores_uploaded_skills(client: TestClient) -> None:
    from scripts import export_agents

    client.post("/api/agents/brain/skills", json={"content": GOOD})
    assert "sponsor-free-faq" not in export_agents.render()


def test_upload_cannot_change_another_agents_skill(client: TestClient) -> None:
    assert client.post("/api/agents/reply_agent/skills", json={"content": GOOD}).status_code == 201
    other = GOOD.replace("short and friendly", "long and formal")
    assert other != GOOD
    r = client.post("/api/agents/brain/skills", json={"content": other})
    assert r.status_code == 422 and "reply_agent" in r.json()["detail"]
    assert "sponsor-free-faq" not in _skill_names(client, "brain")
    # the same text can be shared
    assert client.post("/api/agents/brain/skills", json={"content": GOOD}).status_code == 201
