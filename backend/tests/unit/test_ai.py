"""Claude API integration, with the Messages API request (`claude._create`) replaced by a fake. No network."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from typing import Any

import anthropic
import httpx
import pytest
from fastapi.testclient import TestClient

from agents.registry import AgentSpec
from app.ai import claude as claude_mod
from app.ai.claude import ClaudeCallFailed, ClaudeNotConfigured, Tool, run_claude
from app.settings import Settings, get_settings


def settings(**kw: Any) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


def reply(
    text: str | None = "Thanks Priya, glad it fits.",
    *,
    calls: tuple[tuple[str, dict[str, Any]], ...] = (),
    stop: str | None = None,
    model: str = "claude-opus-5-5",
    tokens: tuple[int, int, int, int] = (1000, 200, 0, 0),
) -> SimpleNamespace:
    content: list[Any] = [SimpleNamespace(type="text", text=text)] if text else []
    content += [SimpleNamespace(type="tool_use", id=f"t{i}", name=n, input=a) for i, (n, a) in enumerate(calls)]
    i, o, cr, cw = tokens
    return SimpleNamespace(
        content=content,
        stop_reason=stop or ("tool_use" if calls else "end_turn"),
        model=model,
        usage=SimpleNamespace(
            input_tokens=i, output_tokens=o, cache_read_input_tokens=cr, cache_creation_input_tokens=cw
        ),
    )


def fake_create(*replies: Any, captured: list[dict[str, Any]] | None = None) -> Any:
    it = iter(replies)

    async def _create(client: Any, **params: Any) -> Any:
        if captured is not None:
            captured.append({**params, "messages": list(params["messages"])})
        r = next(it)
        if isinstance(r, BaseException):
            raise r
        return r

    return _create


def echo_tool(seen: list[dict[str, Any]]) -> Tool:
    async def handler(args: dict[str, Any]) -> dict[str, Any]:
        seen.append(args)
        return {"content": [{"type": "text", "text": f"echo {args.get('x')}"}]}

    return Tool("echo", "Echo x.", {"type": "object", "properties": {"x": {"type": "string"}}}, handler)


KEY = {"ANTHROPIC_API_KEY": "k"}


async def test_missing_key_raises() -> None:
    with pytest.raises(ClaudeNotConfigured):
        await run_claude("brain", "sys", "q", settings())


async def test_unknown_role_rejected() -> None:
    with pytest.raises(KeyError):
        await run_claude("sender", "sys", "q", settings(**KEY))


async def test_answer_text_model_and_list_price_cost(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: list[dict[str, Any]] = []
    monkeypatch.setattr(claude_mod, "_create", fake_create(reply("NYC leads."), captured=cap))
    r = await run_claude("brain", "sys", "q", settings(**KEY))
    assert r.text == "NYC leads." and r.model == "claude-opus-5-5" and r.num_turns == 1
    # Opus 5.5: $4 / $20 per million tokens.
    assert r.cost_usd == pytest.approx((1000 * 4 + 200 * 20) / 1e6)
    assert r.usage["claude-opus-5-5"]["input"] == 1000
    p = cap[0]
    assert p["system"] == "sys" and p["messages"] == [{"role": "user", "content": "q"}]
    assert p["cache_control"] == {"type": "ephemeral"} and "tools" not in p


async def test_tool_loop_runs_the_tool_and_sends_the_result(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: list[dict[str, Any]] = []
    first = reply("Let me check.", calls=(("echo", {"x": "hi"}),))
    monkeypatch.setattr(claude_mod, "_create", fake_create(first, reply("Done."), captured=cap))
    seen: list[dict[str, Any]] = []
    used: list[str] = []
    r = await run_claude("brain", "sys", "q", settings(**KEY), tools=[echo_tool(seen)], tool_log=used)
    assert r.text == "Done." and r.num_turns == 2 and seen == [{"x": "hi"}] and used == ["echo"]
    assert cap[0]["tools"][0]["name"] == "echo" and "input_schema" in cap[0]["tools"][0]
    result = cap[1]["messages"][-1]
    assert result["role"] == "user"
    assert result["content"] == [{"type": "tool_result", "tool_use_id": "t0", "content": "echo hi"}]
    assert r.usage["claude-opus-5-5"]["input"] == 2000  # both turns counted


async def test_unknown_or_broken_tool_is_an_error_result_not_a_crash(monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken(args: dict[str, Any]) -> dict[str, Any]:
        raise RuntimeError("boom")

    cap: list[dict[str, Any]] = []
    first = reply(None, calls=(("nope", {}), ("broken", {})))
    monkeypatch.setattr(claude_mod, "_create", fake_create(first, reply("ok"), captured=cap))
    tools = [Tool("broken", "x", {"type": "object", "properties": {}}, broken)]
    assert (await run_claude("brain", "sys", "q", settings(**KEY), tools=tools)).text == "ok"
    results = cap[1]["messages"][-1]["content"]
    assert all(r["is_error"] for r in results)
    assert "not one of your tools" in results[0]["content"] and "RuntimeError" in results[1]["content"]


async def test_turn_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    loop = [reply(None, calls=(("echo", {}),)) for _ in range(50)]
    monkeypatch.setattr(claude_mod, "_create", fake_create(*loop))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY), tools=[echo_tool([])])
    assert e.value.reason == "max_turns" and e.value.cost_usd


async def test_budget_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "_create", fake_create(reply("x", tokens=(10_000_000, 0, 0, 0))))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY))
    assert e.value.reason == "budget" and e.value.usage["claude-opus-5-5"]["input"] == 10_000_000


@pytest.mark.parametrize(
    ("r", "reason"),
    [(reply("no", stop="refusal"), "refused"), (reply(None), "empty_answer"), (reply("  "), "empty_answer")],
)
async def test_unusable_answers_fail(monkeypatch: pytest.MonkeyPatch, r: Any, reason: str) -> None:
    monkeypatch.setattr(claude_mod, "_create", fake_create(r))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY))
    assert e.value.reason == reason


def _status_error(code: int) -> anthropic.APIStatusError:
    resp = httpx.Response(code, request=httpx.Request("POST", "https://api.anthropic.com/v1/messages"))
    cls = anthropic.AuthenticationError if code == 401 else anthropic.APIStatusError
    return cls("err", response=resp, body=None)


async def test_api_errors_keep_the_cost_of_earlier_turns(monkeypatch: pytest.MonkeyPatch) -> None:
    first = reply(None, calls=(("echo", {}),))
    monkeypatch.setattr(claude_mod, "_create", fake_create(first, _status_error(529)))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY), tools=[echo_tool([])])
    assert e.value.reason == "api_error:529" and e.value.retryable and e.value.cost_usd


async def test_a_refused_key_is_not_retryable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "_create", fake_create(_status_error(401)))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY))
    assert e.value.reason == "key_refused" and not e.value.retryable


async def test_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    async def slow(client: Any, **params: Any) -> Any:
        await asyncio.sleep(5)

    monkeypatch.setattr(claude_mod, "_create", slow)
    monkeypatch.setattr(claude_mod, "spec_for", lambda role, s: AgentSpec(role, "claude-opus-5-5", 3, 1.0, 0.05))
    with pytest.raises(ClaudeCallFailed) as e:
        await run_claude("brain", "sys", "q", settings(**KEY))
    assert e.value.reason == "deadline" and e.value.retryable


async def test_fallback_is_requested_only_where_supported() -> None:
    calls: list[tuple[str, dict[str, Any]]] = []

    async def plain(**p: Any) -> str:
        calls.append(("plain", p))
        return "r"

    async def beta(**p: Any) -> str:
        calls.append(("beta", p))
        return "r"

    client = SimpleNamespace(
        messages=SimpleNamespace(create=plain), beta=SimpleNamespace(messages=SimpleNamespace(create=beta))
    )
    await claude_mod._create(client, model="claude-opus-5-5")
    await claude_mod._create(client, model="claude-haiku-5-5")
    assert calls[0][0] == "beta" and calls[0][1]["fallbacks"] == "default"
    assert calls[1] == ("plain", {"model": "claude-haiku-5-5"})


def test_unknown_model_has_no_price() -> None:
    assert claude_mod.price("some-new-model", {"input": 1, "output": 1, "cache_read": 0, "cache_write": 0}) is None


# ---------------------------------------------------------------- endpoints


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
    r = _client(monkeypatch, **KEY).post("/api/ai/draft-reply", json={"inbound_text": "Hi"})
    assert r.status_code in (404, 405)


def test_ask_runs_with_the_brain_skills_and_tools(monkeypatch: pytest.MonkeyPatch) -> None:
    cap: list[dict[str, Any]] = []
    monkeypatch.setattr(claude_mod, "_create", fake_create(reply("Answer."), captured=cap))
    r = _client(monkeypatch, **KEY).post("/api/ai/ask", json={"question": "Best campaign?"})
    assert r.status_code == 200 and "Best campaign?" in cap[0]["messages"][0]["content"]
    system = cap[0]["system"]
    assert '<skill name="campaign-kpis">' in system
    assert '<skill name="triage-rules">' not in system  # only its own skills
    names = {t["name"] for t in cap[0]["tools"]}
    assert {"search_memory", "propose_action", "instantly_campaigns"} <= names


def test_ask_endpoint_and_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "_create", fake_create(reply("NYC leads.")))
    c = _client(monkeypatch, **KEY)
    assert c.post("/api/ai/ask", json={"question": "Best campaign?"}).json()["text"] == "NYC leads."
    assert c.post("/api/ai/ask", json={"question": ""}).status_code == 422


def test_bad_gateway_on_api_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(claude_mod, "_create", fake_create(_status_error(500)))
    c = _client(monkeypatch, **KEY)
    r = c.post("/api/ai/ask", json={"question": "x"})
    assert r.status_code == 502 and "Try again" in r.json()["detail"]


def test_a_long_chat_or_page_is_shortened_never_refused() -> None:
    from app.api.ai import AskIn

    history = [{"role": "user" if i % 2 == 0 else "assistant", "content": "x" * 9000} for i in range(41)]
    history.append({"role": "assistant", "content": "   "})
    body = AskIn(question="q" * 9000, context="c" * 50000, history=history)
    assert len(body.question) == 8000 and len(body.context or "") == 20000
    assert 0 < len(body.history) <= 24 and body.history[0].role == "user"
    assert all(len(t.content) == 6000 for t in body.history)
