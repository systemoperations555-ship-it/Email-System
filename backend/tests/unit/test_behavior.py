"""Behavior edited in Agent Setup is what the agent runs with; tool-less assistants are told how to read tool steps in skills."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from agents import registry, skills
from app.ai import prompts
from app.api import ai as ai_api
from app.api.main import create_app


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(skills, "BEHAVIOR_DIR", tmp_path / "behavior")
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    return TestClient(create_app())


def _row(client: TestClient, key: str) -> dict:
    return {a["key"]: a for a in client.get("/api/agents").json()}[key]


def test_assistants_show_their_real_default_prompt(client: TestClient) -> None:
    row = _row(client, "brain")
    assert row["prompt"] == row["default_prompt"] == prompts.BRAIN
    assert row["prompt_edited"] is False
    assert _row(client, "inbox_manager")["default_prompt"]


def test_save_and_reset_behavior(client: TestClient) -> None:
    r = client.put("/api/agents/brain/behavior", json={"text": "Answer in one sentence."})
    assert r.status_code == 200 and r.json()["prompt_edited"] is True
    assert registry.prompt_for("brain") == "Answer in one sentence."
    row = _row(client, "brain")
    assert row["prompt"] == "Answer in one sentence." and row["prompt_edited"] is True
    assert client.delete("/api/agents/brain/behavior").json()["prompt_edited"] is False
    assert registry.prompt_for("brain") == prompts.BRAIN


def test_saving_the_default_text_is_not_an_edit(client: TestClient) -> None:
    r = client.put("/api/agents/brain/behavior", json={"text": prompts.BRAIN + "\n"})
    assert r.json()["prompt_edited"] is False
    assert not (skills.BEHAVIOR_DIR / "brain.md").exists()


def test_behavior_validation(client: TestClient) -> None:
    assert client.put("/api/agents/brain/behavior", json={"text": "   "}).status_code == 422
    assert client.put("/api/agents/nobody/behavior", json={"text": "x"}).status_code == 404


async def test_brain_call_uses_saved_behavior_and_its_tools(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    client.put("/api/agents/brain/behavior", json={"text": "CUSTOM BRAIN RULES"})
    seen: dict = {}

    async def fake_run(role, system, prompt, settings, **kw):
        seen.update(role=role, system=system, **kw)
        return SimpleNamespace(text="ok", model="m", cost_usd=0.0, usage={})

    monkeypatch.setattr(ai_api, "run_claude", fake_run)
    out = await ai_api._call("brain", "hello")
    assert out.text == "ok"
    assert seen["system"].startswith("CUSTOM BRAIN RULES")
    assert skills.NO_TOOLS_NOTE not in seen["system"]
    assert "mcp__brain__search_memory" in seen["allowed_tools"] and "brain" in seen["mcp_servers"]
    assert '<skill name="campaign-kpis">' in seen["system"]


def test_agents_with_tools_get_no_no_tools_note() -> None:
    out = skills.with_skills("BASE", ("fnf-voice",), has_tools=True)
    assert skills.NO_TOOLS_NOTE not in out
