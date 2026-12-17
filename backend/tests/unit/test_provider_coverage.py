"""Edge cases for AI providers: saved keys, the saved model file, listing a key's models, the error paths of
OpenAI-compatible calls, and the Integrations page's connection tests. No request leaves the machine."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from app.ai import claude as claude_mod
from app.ai import openai_compat, providers
from app.api.main import create_app
from app.settings import Settings, get_settings

_RealAsyncClient = httpx.AsyncClient


@pytest.fixture(autouse=True)
def _state(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(providers, "MODELS_FILE", tmp_path / "models.json")
    monkeypatch.setattr(providers, "ENV_FILE", tmp_path / "missing.env")
    for p in providers.PROVIDERS.values():
        monkeypatch.delenv(p.key_env, raising=False)
    get_settings.cache_clear()


def _settings() -> Settings:
    return Settings(_env_file=None)  # type: ignore[call-arg]


def _route(monkeypatch: pytest.MonkeyPatch, handler: Any) -> list[httpx.Request]:
    """Every httpx.AsyncClient made during the test answers through `handler`; returns the requests seen."""
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: _RealAsyncClient(transport=httpx.MockTransport(record), **kw)
    )
    return seen


# ---------------------------------------------------------------- saved keys and the model file


def test_provider_key_trims_and_ignores_blank_or_unknown(monkeypatch: pytest.MonkeyPatch) -> None:
    assert providers.provider_key("nope") is None
    monkeypatch.setenv("OPENAI_API_KEY", "   ")
    assert providers.provider_key("openai") is None
    monkeypatch.setenv("OPENAI_API_KEY", "  o-key \n")
    assert providers.provider_key("openai") == "o-key"
    assert providers.configured("openai") is True


def test_provider_key_falls_back_to_env_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env = tmp_path / ".env"
    env.write_text("GROQ_API_KEY=g-from-file\n", encoding="utf-8")
    monkeypatch.setattr(providers, "ENV_FILE", env)
    assert providers.provider_key("groq") == "g-from-file"

    def unreadable(*_a: Any, **_k: Any) -> dict[str, str]:
        raise OSError("locked")

    monkeypatch.setattr(providers, "dotenv_values", unreadable)
    assert providers.provider_key("groq") is None


@pytest.mark.parametrize(
    "content",
    [
        "{not json",
        "[1, 2]",
        '{"brain": "openai", "reply_agent": {"provider": "nope", "model": "m"}, '
        '"followup_agent": {"provider": "openai", "model": 7}}',
    ],
)
def test_bad_model_file_falls_back_to_claude(content: str) -> None:
    providers.MODELS_FILE.write_text(content, encoding="utf-8")
    assert providers._load() == {}
    assert providers.model_choice("brain", _settings())["provider"] == "anthropic"


def test_choosing_the_default_model_saves_nothing() -> None:
    providers.set_model_choice("brain", "openai", "gpt-x")
    default = get_settings().DEFAULT_MODEL
    out = providers.set_model_choice("brain", "anthropic", f"  {default}  ")
    assert out == {"provider": "anthropic", "model": default, "custom": False}
    assert "brain" not in providers._load()


def test_reset_with_nothing_saved_writes_nothing() -> None:
    assert providers.reset_model_choice("brain")["custom"] is False
    assert not providers.MODELS_FILE.exists()


def test_providers_status_lists_every_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MISTRAL_API_KEY", "m-key")
    rows = {r["key"]: r for r in providers.providers_status()}
    assert set(rows) == set(providers.PROVIDERS)
    assert rows["mistral"]["configured"] is True and rows["xai"]["configured"] is False


# ---------------------------------------------------------------- list_models


async def test_list_models_needs_a_known_provider_and_a_key() -> None:
    with pytest.raises(providers.ProviderUnavailable, match="Unknown provider"):
        await providers.list_models("nope")
    with pytest.raises(providers.ProviderUnavailable, match="No OpenAI key"):
        await providers.list_models("openai")


async def test_list_models_filters_and_sorts(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "g-key")
    body = {
        "models": [
            {"name": "models/gemini-2.5-pro", "displayName": "Gemini 2.5 Pro"},
            {"name": "models/text-embedding-004"},
            {"id": "gemini-2.5-flash"},
            {"id": "gemini-2.5-flash", "display_name": "duplicate wins last"},
            {"id": "bad id with spaces"},
            {"id": ""},
            "not a row",
        ]
    }
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json=body))
    out = await providers.list_models("gemini", wait_s=3)
    assert out == [
        {"id": "gemini-2.5-flash", "name": "duplicate wins last"},
        {"id": "gemini-2.5-pro", "name": "Gemini 2.5 Pro"},
    ]
    assert str(seen[0].url).endswith("/models")
    assert seen[0].headers["Authorization"] == "Bearer g-key"


async def test_list_models_for_claude_uses_the_anthropic_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "a-key")
    seen = _route(monkeypatch, lambda _r: httpx.Response(200, json=[{"id": "claude-x"}]))
    assert await providers.list_models("anthropic") == [{"id": "claude-x", "name": "claude-x"}]
    assert seen[0].headers["x-api-key"] == "a-key"
    assert seen[0].url.params["limit"] == "100"


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(401), "refused the key"),
        (httpx.Response(403), "refused the key"),
        (httpx.Response(500), "answered 500"),
        (httpx.Response(200, content=b"<html>"), "isn't JSON"),
    ],
)
async def test_list_models_errors_are_safe_to_show(
    monkeypatch: pytest.MonkeyPatch, response: httpx.Response, message: str
) -> None:
    monkeypatch.setenv("XAI_API_KEY", "x-key")
    _route(monkeypatch, lambda _r: response)
    with pytest.raises(providers.ProviderUnavailable, match=message) as exc:
        await providers.list_models("xai")
    assert "x-key" not in str(exc.value)


async def test_list_models_reports_an_unreachable_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("XAI_API_KEY", "x-key")

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    _route(monkeypatch, down)
    with pytest.raises(providers.ProviderUnavailable, match=r"could not be reached \(ConnectError\)"):
        await providers.list_models("xai")


async def test_list_models_ignores_an_odd_body(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("XAI_API_KEY", "x-key")
    _route(monkeypatch, lambda _r: httpx.Response(200, json={"data": "nope"}))
    assert await providers.list_models("xai") == []


# ---------------------------------------------------------------- run_openai error paths


def _resp(body: Any = None, status: int = 200, content: bytes | None = None) -> httpx.Response:
    req = httpx.Request("POST", "https://x")
    if content is not None:
        return httpx.Response(status, content=content, request=req)
    return httpx.Response(status, json=body, request=req)


@pytest.fixture
def openai_ready(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "o-test")
    spec = SimpleNamespace(wall_clock_s=5.0, max_turns=2, max_budget_usd=100.0)
    monkeypatch.setattr(openai_compat, "spec_for", lambda *_a: spec)


async def _fail_with(monkeypatch: pytest.MonkeyPatch, post: Any) -> claude_mod.ClaudeCallFailed:
    monkeypatch.setattr(openai_compat, "_post", post)
    with pytest.raises(claude_mod.ClaudeCallFailed) as exc:
        await openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings())
    return exc.value


@pytest.mark.usefixtures("openai_ready")
@pytest.mark.parametrize(
    ("response", "reason", "retryable"),
    [
        (_resp({"error": {"message": "slow down"}}, 429), "api_error:429 slow down", True),
        (_resp({"error": "plain text error"}, 400), "api_error:400 plain text error", False),
        (_resp(content=b"<html>oops</html>", status=503), "api_error:503", True),
        (_resp({"error": None}, 404), "api_error:404", False),
        (_resp({"choices": [{"message": {}, "finish_reason": "content_filter"}]}), "refused", False),
        (_resp({"choices": [{"message": {"content": "   "}}]}), "empty_answer", False),
        (_resp({}), "empty_answer", False),
        (_resp(content=b"not json"), "bad_response", False),
    ],
)
async def test_openai_call_failures(
    monkeypatch: pytest.MonkeyPatch, response: httpx.Response, reason: str, retryable: bool
) -> None:
    async def post(*_a: Any) -> httpx.Response:
        return response

    err = await _fail_with(monkeypatch, post)
    assert (err.reason, err.retryable) == (reason, retryable)
    assert err.cost_usd is None and "gpt-x" in err.usage


@pytest.mark.usefixtures("openai_ready")
@pytest.mark.parametrize(
    ("raised", "reason"),
    [
        (httpx.ReadTimeout("slow"), "deadline"),
        (TimeoutError(), "deadline"),
        (httpx.ConnectError("down"), "connection"),
    ],
)
async def test_openai_call_network_failures_can_be_retried(
    monkeypatch: pytest.MonkeyPatch, raised: Exception, reason: str
) -> None:
    async def post(*_a: Any) -> httpx.Response:
        raise raised

    err = await _fail_with(monkeypatch, post)
    assert (err.reason, err.retryable) == (reason, True)


@pytest.mark.usefixtures("openai_ready")
async def test_openai_call_stops_at_the_turn_limit_and_survives_bad_tool_calls(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    bad = {"id": "c1", "function": {"name": "ghost", "arguments": "{not json"}}
    sent: list[dict[str, Any]] = []

    async def post(_c: Any, _u: str, _h: dict[str, str], body: dict[str, Any]) -> httpx.Response:
        sent.append(body)
        return _resp({"choices": [{"message": {"content": None, "tool_calls": [bad]}}]})

    used: list[str] = []
    monkeypatch.setattr(openai_compat, "_post", post)
    with pytest.raises(claude_mod.ClaudeCallFailed) as exc:
        await openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings(), tool_log=used)
    assert exc.value.reason == "max_turns"
    assert used == ["ghost", "ghost"] and len(sent) == 2
    tool_reply = sent[1]["messages"][-1]
    assert tool_reply["role"] == "tool" and "not one of your tools" in tool_reply["content"]
    assert "tools" not in sent[0]  # no tools were offered


def test_text_of_a_tool_result() -> None:
    assert openai_compat._text({"content": []}) == "(empty)"
    assert openai_compat._text({"content": [{"type": "text", "text": "a"}, {"type": "image"}]}) == "a"


def test_gemini_schema_keeps_only_known_keywords() -> None:
    schema = {
        "type": "object",
        "additionalProperties": False,
        "$schema": "x",
        "properties": {
            "tags": {"type": "array", "items": {"type": "string", "pattern": "^a"}, "minItems": 1},
            "n": {"type": "integer", "minimum": 0, "default": 3},
        },
        "required": ["tags"],
        "anyOf": [{"required": ["n"]}],
    }
    assert openai_compat._plain_schema(schema) == {
        "type": "object",
        "properties": {
            "tags": {"type": "array", "items": {"type": "string"}},
            "n": {"type": "integer", "minimum": 0},
        },
        "required": ["tags"],
    }
    assert openai_compat._plain_schema([{"type": "string", "x": 1}]) == [{"type": "string"}]


@pytest.mark.usefixtures("openai_ready")
async def test_gemini_gets_the_plain_schema(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("GEMINI_API_KEY", "g-test")
    sent: list[dict[str, Any]] = []

    async def post(_c: Any, _u: str, _h: dict[str, str], body: dict[str, Any]) -> httpx.Response:
        sent.append(body)
        return _resp({"choices": [{"message": {"content": "ok"}}]})

    async def noop(_a: dict[str, Any]) -> dict[str, Any]:
        return {"content": []}

    schema = {"type": "object", "additionalProperties": False, "properties": {}}
    monkeypatch.setattr(openai_compat, "_post", post)
    out = await openai_compat.run_openai(
        "gemini",
        "gemini-2.5-pro",
        "brain",
        "S",
        "P",
        _settings(),
        tools=[claude_mod.Tool("noop", "Nothing", schema, noop)],
    )
    assert out.text == "ok" and out.model == "gemini-2.5-pro"
    assert sent[0]["tools"][0]["function"]["parameters"] == {"type": "object", "properties": {}}


# ---------------------------------------------------------------- connection tests on the Integrations page


def _client() -> TestClient:
    get_settings.cache_clear()
    return TestClient(create_app())


def test_provider_connection_test_counts_models(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DEEPSEEK_API_KEY", "d-key")

    async def one(_p: str, wait_s: float | None = None) -> list[dict[str, str]]:
        return [{"id": "deepseek-chat", "name": "deepseek-chat"}]

    monkeypatch.setattr(providers, "list_models", one)
    r = _client().post("/api/connections/deepseek/test")
    assert r.json() == {"ok": True, "detail": "Key works. DeepSeek offers 1 model to this key."}


def test_provider_connection_test_reports_a_missing_key() -> None:
    r = _client().post("/api/connections/openai/test")
    assert r.json()["ok"] is False and "No OpenAI key" in r.json()["detail"]


def test_anthropic_is_tested_as_claude_not_as_a_provider() -> None:
    assert _client().post("/api/connections/anthropic/test").status_code == 422


@pytest.mark.parametrize(
    ("response", "ok", "detail"),
    [
        (
            httpx.Response(200, json={"display_name": "Claude Test"}),
            True,
            "Key works. Claude Test is available.",
        ),
        (httpx.Response(200, json={}), True, "is available."),
        (httpx.Response(401), False, "refused the key"),
        (httpx.Response(404), False, "can't use"),
        (httpx.Response(529), False, "answered 529"),
    ],
)
def test_claude_connection_test(
    monkeypatch: pytest.MonkeyPatch, response: httpx.Response, ok: bool, detail: str
) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "a-secret")
    seen = _route(monkeypatch, lambda _r: response)
    r = _client().post("/api/connections/claude/test")
    assert r.json()["ok"] is ok and detail in r.json()["detail"]
    assert "a-secret" not in r.text
    assert seen[0].headers["x-api-key"] == "a-secret"


def test_claude_connection_test_when_unreachable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ANTHROPIC_API_KEY", "a-secret")

    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("slow", request=request)

    _route(monkeypatch, down)
    r = _client().post("/api/connections/claude/test")
    assert r.json() == {"ok": False, "detail": "Claude could not be reached (ConnectTimeout)."}
