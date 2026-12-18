"""Per-agent model choice, OpenAI-compatible providers, chat history and the Brain's admin setup tools."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from agents import registry, skills
from app.ai import claude as claude_mod
from app.ai import openai_compat, providers
from app.api import integrations
from app.api.main import create_app
from app.brain import tools as brain_tools
from app.settings import Settings, get_settings


@pytest.fixture(autouse=True)
def _state(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(providers, "MODELS_FILE", tmp_path / "models.json")
    monkeypatch.setattr(skills, "BEHAVIOR_DIR", tmp_path / "behavior")
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    monkeypatch.setattr(skills, "EDITS_DIR", tmp_path / "skill_edits")
    for p in providers.PROVIDERS.values():
        if p.key != "anthropic":
            monkeypatch.delenv(p.key_env, raising=False)
    monkeypatch.setattr(providers, "dotenv_values", lambda *_a, **_k: {}, raising=False)
    get_settings.cache_clear()


def _settings(**kw: Any) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


# ---------------------------------------------------------------- model choice


def test_default_choice_is_claude_and_saved_choice_round_trips() -> None:
    assert providers.model_choice("brain")["provider"] == "anthropic"
    providers.set_model_choice("brain", "deepseek", "deepseek-chat")
    assert providers.model_choice("brain") == {
        "provider": "deepseek",
        "model": "deepseek-chat",
        "custom": True,
    }
    assert json.loads(providers.MODELS_FILE.read_text())["brain"]["provider"] == "deepseek"
    providers.reset_model_choice("brain")
    assert providers.model_choice("brain")["provider"] == "anthropic"


@pytest.mark.parametrize(
    ("role", "provider", "model"),
    [("nobody", "openai", "gpt-x"), ("brain", "nope", "m"), ("brain", "openai", "bad model id!")],
)
def test_bad_choices_are_refused(role: str, provider: str, model: str) -> None:
    with pytest.raises(providers.ModelChoiceError):
        providers.set_model_choice(role, provider, model)


def test_agent_model_routes(monkeypatch: pytest.MonkeyPatch) -> None:
    client = TestClient(create_app())
    r = client.put("/api/agents/brain/model", json={"provider": "gemini", "model": "gemini-2.5-pro"})
    assert r.status_code == 409  # Gemini has no key yet
    monkeypatch.setenv("GEMINI_API_KEY", "g-test")
    r = client.put("/api/agents/brain/model", json={"provider": "gemini", "model": "gemini-2.5-pro"})
    assert r.status_code == 200 and r.json()["model"] == "gemini-2.5-pro"
    row = {a["key"]: a for a in client.get("/api/agents").json()}["brain"]
    assert row["model_choice"]["provider"] == "gemini"
    status = client.get("/api/ai/status").json()
    assert status["provider"] == "gemini" and status["configured"] is True
    assert client.delete("/api/agents/brain/model").json()["provider"] == "anthropic"


def test_provider_keys_are_accepted_and_listed() -> None:
    assert {"OPENAI_API_KEY", "GEMINI_API_KEY", "DEEPSEEK_API_KEY"} <= integrations.BUILTIN_KEY_NAMES
    client = TestClient(create_app())
    keys = {i["key"] for i in client.get("/api/integrations").json()}
    assert {"openai", "gemini", "deepseek"} <= keys
    listed = {p["key"]: p for p in client.get("/api/ai/providers").json()}
    assert listed["openai"]["configured"] is False


# ---------------------------------------------------------------- OpenAI-compatible calls


def _resp(body: dict[str, Any], status: int = 200) -> httpx.Response:
    return httpx.Response(status, json=body, request=httpx.Request("POST", "https://x"))


async def test_openai_call_runs_tools_and_sends_history(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEEPSEEK_API_KEY", "d-test")
    sent: list[dict[str, Any]] = []
    call = {"id": "c1", "type": "function", "function": {"name": "echo", "arguments": '{"x": 2}'}}
    replies = [
        {
            "choices": [{"message": {"content": "", "tool_calls": [call]}}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 3},
        },
        {
            "model": "deepseek-chat",
            "choices": [{"message": {"content": "two"}, "finish_reason": "stop"}],
            "usage": {"prompt_tokens": 12, "completion_tokens": 1},
        },
    ]

    async def fake_post(_c: Any, url: str, headers: dict[str, str], body: dict[str, Any]) -> httpx.Response:
        assert url == "https://api.deepseek.com/v1/chat/completions"
        assert headers["Authorization"] == "Bearer d-test"
        sent.append(json.loads(json.dumps(body)))
        return _resp(replies[len(sent) - 1])

    async def echo(a: dict[str, Any]) -> dict[str, Any]:
        return {"content": [{"type": "text", "text": str(a["x"])}]}

    monkeypatch.setattr(openai_compat, "_post", fake_post)
    used: list[str] = []
    out = await openai_compat.run_openai(
        "deepseek",
        "deepseek-chat",
        "brain",
        "SYS",
        "and now?",
        _settings(),
        tools=[claude_mod.Tool("echo", "Echo x", {"type": "object", "properties": {}}, echo)],
        tool_log=used,
        history=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}],
    )
    assert out.text == "two" and out.num_turns == 2 and used == ["echo"]
    assert out.usage["deepseek-chat"]["input"] == 22
    assert [m["role"] for m in sent[0]["messages"]] == ["system", "user", "assistant", "user"]
    assert sent[1]["messages"][-1] == {"role": "tool", "tool_call_id": "c1", "content": "2"}


async def test_openai_call_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(openai_compat.ProviderNotConfigured):
        await openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings())
    monkeypatch.setenv("OPENAI_API_KEY", "o-test")

    async def refused(*_a: Any) -> httpx.Response:
        return _resp({"error": {"message": "bad key"}}, 401)

    monkeypatch.setattr(openai_compat, "_post", refused)
    with pytest.raises(claude_mod.ClaudeCallFailed) as exc:
        await openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings())
    assert exc.value.reason == "key_refused"


async def test_openai_call_keeps_the_spending_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    """No price is known for other providers' models, so the cap uses the high UNKNOWN_PRICE estimate."""
    monkeypatch.setenv("OPENAI_API_KEY", "o-test")

    async def huge(*_a: Any) -> httpx.Response:
        body = {
            "choices": [{"message": {"content": "x"}}],
            "usage": {"prompt_tokens": 1_000_000, "completion_tokens": 0},
        }
        return _resp(body)

    monkeypatch.setattr(openai_compat, "_post", huge)
    with pytest.raises(claude_mod.ClaudeCallFailed) as exc:
        await openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings())
    assert exc.value.reason == "budget"
    assert claude_mod.budget_cost("no-such-model", {"input": 1_000_000}) == claude_mod.UNKNOWN_PRICE[0]


async def test_openai_history_is_normalised(monkeypatch: pytest.MonkeyPatch) -> None:
    """Leading assistant turn dropped, same-role turns merged, trailing user turn yields to the prompt."""
    monkeypatch.setenv("MISTRAL_API_KEY", "m-test")
    sent: list[dict[str, Any]] = []

    async def fake_post(_c: Any, _u: str, _h: dict[str, str], body: dict[str, Any]) -> httpx.Response:
        sent.append(body)
        return _resp({"choices": [{"message": {"content": "ok"}}], "usage": {}})

    monkeypatch.setattr(openai_compat, "_post", fake_post)
    history = [
        {"role": "assistant", "content": "stray"},
        {"role": "user", "content": "a"},
        {"role": "user", "content": "b"},
        {"role": "assistant", "content": "c"},
        {"role": "user", "content": "unanswered"},
    ]
    await openai_compat.run_openai(
        "mistral", "mistral-large", "brain", "S", "P", _settings(), history=history
    )
    msgs = sent[0]["messages"]
    assert [m["role"] for m in msgs] == ["system", "user", "assistant", "user"]
    assert msgs[1]["content"] == "a\n\nb" and msgs[-1]["content"] == "P"


async def test_run_model_routes_by_choice(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, Any] = {}

    async def fake_claude(role: str, *_a: Any, **kw: Any) -> str:
        seen["claude"] = kw["model"]
        return "c"

    async def fake_openai(provider: str, model: str, *_a: Any, **_kw: Any) -> str:
        seen["openai"] = (provider, model)
        return "o"

    monkeypatch.setattr(openai_compat, "run_claude", fake_claude)
    monkeypatch.setattr(openai_compat, "run_openai", fake_openai)
    assert await openai_compat.run_model("brain", "S", "P", _settings()) == "c"
    assert (
        await openai_compat.run_model("brain", "S", "P", _settings(), claude_model="claude-haiku-5-5") == "c"
    )
    assert seen["claude"] == "claude-haiku-5-5"  # another Claude model for this one call
    providers.set_model_choice("brain", "groq", "llama-3.3-70b-versatile")
    assert (
        await openai_compat.run_model("brain", "S", "P", _settings(), claude_model="claude-haiku-5-5") == "o"
    )
    assert seen["openai"] == ("groq", "llama-3.3-70b-versatile")  # another provider is kept


def test_claude_history_alternates_and_drops_a_trailing_user_turn() -> None:
    h = [
        {"role": "assistant", "content": "orphan"},
        {"role": "user", "content": "a"},
        {"role": "user", "content": "b"},
        {"role": "assistant", "content": "c"},
        {"role": "user", "content": "the new question"},
    ]
    assert claude_mod._history(h) == [
        {"role": "user", "content": "a\n\nb"},
        {"role": "assistant", "content": "c"},
    ]


# ---------------------------------------------------------------- Brain setup tools


def test_setup_tools_only_for_admins() -> None:
    plain = {t.name for t in brain_tools.build_tools()}
    admin = {t.name for t in brain_tools.build_tools(admin=True)}
    setup = {"create_skill", "update_skill", "set_agent_model", "update_agent_instructions"}
    assert not setup & plain
    assert setup <= admin


async def _tool(name: str, args: dict[str, Any], proposals: list[dict[str, Any]] | None = None) -> str:
    t = next(t for t in brain_tools.build_tools(admin=True, proposals=proposals) if t.name == name)
    out = await t.handler(args)
    return "".join(c.get("text", "") for c in out["content"])


async def _approved(name: str, args: dict[str, Any]) -> Any:
    """Propose like the Brain does, check nothing changed, then apply like the Approve button does."""
    proposals: list[dict[str, Any]] = []
    out = await _tool(name, args, proposals)
    assert "Nothing has changed yet" in out, out
    assert len(proposals) == 1 and proposals[0]["tool"] == name and proposals[0]["summary"]
    return await brain_tools.apply_setup_change(name, proposals[0]["args"])


async def test_setup_changes_wait_for_approval() -> None:
    body = "When someone asks about sponsors, explain that every event is free for founders."
    args = {
        "name": "sponsor-faq",
        "description": "Answers sponsor questions.",
        "body": body,
        "agents": ["brain"],
    }
    proposals: list[dict[str, Any]] = []
    await _tool("create_skill", args, proposals)
    assert "sponsor-faq" not in registry.skills_for("brain")  # proposed, not applied
    assert proposals[0]["summary"].startswith("Add a new skill")
    with pytest.raises(ValueError, match="not a setup change"):
        await brain_tools.apply_setup_change("list_skills", {})
    with pytest.raises(ValueError, match="missing"):
        await brain_tools.apply_setup_change("create_skill", {"name": "sponsor-faq"})


async def test_brain_creates_assigns_and_removes_a_skill() -> None:
    body = "When someone asks about sponsors, explain that every event is free for founders."
    args = {
        "name": "sponsor-faq",
        "description": "Answers sponsor questions.",
        "body": body,
        "agents": ["brain"],
    }
    assert (await _approved("create_skill", args))["created"] == "sponsor-faq"
    assert "sponsor-faq" in registry.skills_for("brain")
    await _approved("assign_skill", {"name": "sponsor-faq", "agent": "reply_agent"})
    assert "sponsor-faq" in registry.skills_for("reply_agent")
    await _approved("unassign_skill", {"name": "sponsor-faq", "agent": "reply_agent"})
    assert "sponsor-faq" not in registry.skills_for("reply_agent")
    listed = json.loads(await _tool("list_skills", {}))
    assert any(s["name"] == "sponsor-faq" and s["agents"] == ["brain"] for s in listed)


async def test_brain_refuses_bad_skill_and_unknown_agent() -> None:
    bad = "Register at https://example.com today please."
    with pytest.raises(ValueError, match=r"(?i)links"):
        await _approved(
            "create_skill", {"name": "x-skill", "description": "d", "body": bad, "agents": ["brain"]}
        )
    assert "x-skill" not in registry.skills_for("brain")
    out = await _tool("update_agent_instructions", {"agent": "ghost", "text": "x" * 40})
    assert "unknown agent" in out


async def test_brain_changes_instructions_and_model(monkeypatch: pytest.MonkeyPatch) -> None:
    text = "Reply in two short sentences, always."
    await _approved("update_agent_instructions", {"agent": "reply_agent", "text": text})
    assert registry.prompt_for("reply_agent") == text
    await _approved("reset_agent_instructions", {"agent": "reply_agent"})
    assert registry.prompt_for("reply_agent") == registry.default_prompt("reply_agent")

    out = await _tool("set_agent_model", {"agent": "brain", "provider": "openai", "model": "gpt-x"})
    assert "not connected" in out
    monkeypatch.setenv("OPENAI_API_KEY", "o-test")
    await _approved("set_agent_model", {"agent": "brain", "provider": "openai", "model": "gpt-x"})
    assert providers.model_choice("brain")["model"] == "gpt-x"


def test_apply_route_applies_an_approved_change() -> None:
    client = TestClient(create_app())
    args = {"agent": "reply_agent", "text": "Answer in one friendly sentence, always."}
    r = client.post("/api/ai/setup/apply", json={"tool": "update_agent_instructions", "args": args})
    assert r.status_code == 200, r.text
    assert r.json()["summary"].startswith("Replace the instructions")
    assert registry.prompt_for("reply_agent") == args["text"]
    r = client.post(
        "/api/ai/setup/apply",
        json={"tool": "update_agent_instructions", "args": {"agent": "ghost", "text": "x" * 30}},
    )
    assert r.status_code == 422


async def test_ask_gives_setup_tools_to_admin_and_passes_history(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api import ai as ai_api

    seen: dict[str, Any] = {}

    async def fake_run(role: str, system: str, prompt: str, settings: Any, **kw: Any) -> Any:
        seen.update(system=system, prompt=prompt, **kw)
        return SimpleNamespace(text="ok", model="m", cost_usd=None, usage={})

    monkeypatch.setattr(ai_api, "run_model", fake_run)
    history = [{"role": "user", "content": "list two"}, {"role": "assistant", "content": "a, b"}]
    r = TestClient(create_app()).post(
        "/api/ai/ask", json={"question": "and the second one?", "history": history}
    )
    assert r.status_code == 200, r.text
    assert seen["history"] == history
    assert "create_skill" in {t.name for t in seen["tools"]}  # a local request counts as the admin
    assert "setup tools" in seen["system"]
