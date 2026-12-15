"""Claude SDK integration, with `query` replaced by a fake. No network, no real Claude call."""

from __future__ import annotations

from collections.abc import AsyncIterator
from dataclasses import replace
from pathlib import Path
from typing import Any

import anyio
import pytest
from claude_agent_sdk import (
    AssistantMessage,
    ClaudeAgentOptions,
    CLIConnectionError,
    ResultError,
    ResultMessage,
    TextBlock,
)
from fastapi.testclient import TestClient

from app.ai import claude as claude_mod
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured, build_options, deny_all_tools, run_claude
from app.settings import Settings, get_settings


def settings(**kw: Any) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


def result(text: str | None = "Thanks Priya, glad it fits.", **kw: Any) -> ResultMessage:
    base: dict[str, Any] = dict(
        subtype="success",
        duration_ms=1,
        duration_api_ms=1,
        is_error=False,
        num_turns=1,
        session_id="s",
        result=text,
        total_cost_usd=0.012,
    )
    base.update(kw)
    return ResultMessage(**base)


def fake_query(*messages: Any, captured: dict[str, Any] | None = None) -> Any:
    async def _q(*, prompt: str, options: ClaudeAgentOptions) -> AsyncIterator[Any]:
        if captured is not None:
            captured.update(prompt=prompt, options=options)
        for m in messages:
            if isinstance(m, Exception):
                raise m
            yield m

    return _q


def test_options_lock_claude_down(tmp_path: Path) -> None:
    o = build_options(
        "brain", "sys", settings(ANTHROPIC_API_KEY="k", DEFAULT_MODEL="claude-test"), run_dir=tmp_path
    )
    assert o.tools == [] and o.allowed_tools == []
    assert {"Bash", "Read", "Write", "WebFetch", "Agent"} <= set(o.disallowed_tools)
    assert o.permission_mode == "dontAsk"
    assert o.setting_sources == [] and o.skills == []
    assert o.strict_mcp_config is True
    assert o.verbatim_prompts is True  # lead text never expands @paths or /commands
    assert o.model == "claude-test"  # model comes from config, not code
    assert o.max_budget_usd is not None and o.max_budget_usd <= 0.5
    assert o.mcp_servers == {}  # no tools unless the caller passes its own
    assert o.cwd == str(tmp_path / "cwd")
    assert o.env["CLAUDE_CONFIG_DIR"] == str(tmp_path / "config")
    assert o.env["ANTHROPIC_API_KEY"] == "k"
    assert o.env["CLAUDE_CODE_DISABLE_CLAUDE_MDS"] == "1"
    matcher = o.hooks["PreToolUse"][0]  # type: ignore[index]
    assert matcher.on_failure == "block" and matcher.timeout == 10


def test_server_secrets_not_passed_to_cli(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INSTANTLY_API_KEY", "instantly-secret")
    monkeypatch.setenv("DATABASE_URL", "postgresql://u:p@h/d")
    monkeypatch.setenv("SESSION_SECRET", "s")
    o = build_options("brain", "sys", settings(ANTHROPIC_API_KEY="k"), run_dir=tmp_path)
    assert o.env["INSTANTLY_API_KEY"] == "" and o.env["DATABASE_URL"] == "" and o.env["SESSION_SECRET"] == ""
    assert o.env["ANTHROPIC_API_KEY"] == "k"


async def test_hook_denies_every_tool() -> None:
    out: Any = await deny_all_tools({"tool_name": "Bash"}, "t1", None)  # type: ignore[arg-type]
    assert out["hookSpecificOutput"]["permissionDecision"] == "deny"


def test_missing_key_raises(tmp_path: Path) -> None:
    with pytest.raises(ClaudeNotConfigured):
        build_options("brain", "sys", settings(), run_dir=tmp_path)


def test_unknown_role_rejected(tmp_path: Path) -> None:
    with pytest.raises(KeyError):
        build_options("sender", "sys", settings(ANTHROPIC_API_KEY="k"), run_dir=tmp_path)


async def test_temp_dir_removed_after_run(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: dict[str, Any] = {}
    monkeypatch.setattr(claude_mod, "query", fake_query(result(), captured=cap))
    await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))
    run_dir = Path(cap["options"].cwd).parent
    assert not run_dir.exists()


async def test_result_error_keeps_cost(monkeypatch: pytest.MonkeyPatch) -> None:
    err = ResultError("failed", data={"subtype": "error_max_turns", "terminal_reason": "max_turns"})
    failed = result(subtype="error_max_turns", is_error=True, total_cost_usd=0.07)
    monkeypatch.setattr(claude_mod, "query", fake_query(failed, err))
    with pytest.raises(ClaudeCallFailed) as exc:
        await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))
    assert exc.value.cost_usd == 0.07
    assert exc.value.retryable is False
    assert exc.value.reason.startswith("result_error")


async def test_success_with_api_error_is_failure_and_retryable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "query", fake_query(result(is_error=True, api_error_status=529)))
    with pytest.raises(ClaudeCallFailed) as exc:
        await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))
    assert exc.value.retryable is True


async def test_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    async def slow(*, prompt: str, options: ClaudeAgentOptions) -> AsyncIterator[Any]:
        await anyio.sleep(5)
        yield result()

    real = claude_mod.spec_for
    monkeypatch.setattr(claude_mod, "spec_for", lambda role, s: replace(real(role, s), wall_clock_s=0.05))
    monkeypatch.setattr(claude_mod, "query", slow)
    with pytest.raises(ClaudeCallFailed) as exc:
        await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))
    assert exc.value.reason == "deadline" and exc.value.retryable


async def test_run_returns_result_text(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: dict[str, Any] = {}
    monkeypatch.setattr(claude_mod, "query", fake_query(result(), captured=cap))
    r = await run_claude("brain", "sys", "hello", settings(ANTHROPIC_API_KEY="k"))
    assert r.text == "Thanks Priya, glad it fits."
    assert r.cost_usd == 0.012
    assert cap["prompt"] == "hello"


async def test_falls_back_to_assistant_text(monkeypatch: pytest.MonkeyPatch) -> None:
    msg = AssistantMessage(content=[TextBlock(text="Hi there")], model="m")
    monkeypatch.setattr(claude_mod, "query", fake_query(msg, result(text=None)))
    r = await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))
    assert r.text == "Hi there"


@pytest.mark.parametrize(
    "messages",
    [
        (result(subtype="error_max_budget_usd", is_error=True),),
        (result(text="  "),),
        (),
        (CLIConnectionError("cli gone"),),
    ],
)
async def test_failures_raise(monkeypatch: pytest.MonkeyPatch, messages: tuple[Any, ...]) -> None:
    monkeypatch.setattr(claude_mod, "query", fake_query(*messages))
    with pytest.raises(ClaudeCallFailed):
        await run_claude("brain", "sys", "q", settings(ANTHROPIC_API_KEY="k"))


def _client(monkeypatch: pytest.MonkeyPatch, **env: str) -> TestClient:
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    from app.api.main import create_app

    return TestClient(create_app())


def test_status_endpoint(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _client(monkeypatch).get("/api/ai/status").json()
    assert body["configured"] is False
    assert body["model"] == get_settings().DEFAULT_MODEL


def test_reply_drafter_is_gone(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch, ANTHROPIC_API_KEY="k").post("/api/ai/draft-reply", json={"inbound_text": "Hi"})
    assert r.status_code in (404, 405)


def test_ask_runs_with_the_brain_skills(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: dict[str, Any] = {}
    monkeypatch.setattr(claude_mod, "query", fake_query(result("Answer."), captured=cap))
    r = _client(monkeypatch, ANTHROPIC_API_KEY="k").post("/api/ai/ask", json={"question": "Best campaign?"})
    assert r.status_code == 200 and "Best campaign?" in cap["prompt"]
    system = cap["options"].system_prompt
    assert '<skill name="campaign-kpis">' in system
    assert '<skill name="triage-rules">' not in system  # only its own skills


def test_ask_endpoint_and_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "query", fake_query(result("NYC leads.")))
    c = _client(monkeypatch, ANTHROPIC_API_KEY="k")
    assert c.post("/api/ai/ask", json={"question": "Best campaign?"}).json()["text"] == "NYC leads."
    assert c.post("/api/ai/ask", json={"question": ""}).status_code == 422


def test_bad_gateway_on_sdk_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        claude_mod, "query", fake_query(result(subtype="error_during_execution", is_error=True))
    )
    c = _client(monkeypatch, ANTHROPIC_API_KEY="k")
    assert c.post("/api/ai/ask", json={"question": "x"}).status_code == 502
