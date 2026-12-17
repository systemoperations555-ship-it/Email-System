"""Every API route, random input: the answer is never an unhandled server error (500).

All writes go to temp folders, the cloud store is off, outgoing HTTP is blocked (a fake 503), and the process
environment is restored after every example, so a fuzzed "paste a key" can't leak into other tests."""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from agents import skills
from app import private_store, shared_store
from app.ai import providers
from app.api import integrations, reply_alerts
from app.api.main import create_app
from app.settings import get_settings

_RealAsyncClient = httpx.AsyncClient

json_scalar = (
    st.none()
    | st.booleans()
    | st.integers()
    | st.floats(allow_nan=False, allow_infinity=False)
    | st.text(max_size=40)
)
json_value = st.recursive(
    json_scalar,
    lambda kids: st.lists(kids, max_size=4) | st.dictionaries(st.text(max_size=12), kids, max_size=4),
    max_leaves=15,
)
PATH_PARAM = st.sampled_from(
    [
        "brain",
        "reply_agent",
        "orchestrator",
        "ghost",
        "openai",
        "anthropic",
        "claude",
        "instantly",
        "fnf-voice",
        "sponsor-faq",
        "OPENAI_API_KEY",
        "ANTHROPIC_API_KEY",
        "DATABASE_URL",
        "SHARED_STORE",
        "x" * 300,
        "..",
        "%00",
        "nul",
        "123",
    ]
) | st.text(
    alphabet=st.characters(blacklist_categories=("Cs", "Cc", "Zl", "Zp"), blacklist_characters="/?#%\\"),
    min_size=1,
    max_size=20,
)
FIELDS = [
    "question",
    "context",
    "history",
    "follow_up",
    "content",
    "text",
    "value",
    "provider",
    "model",
    "reply_mode",
    "name",
    "key",
    "label",
    "env",
    "tool",
    "args",
    "req",
    "allow",
    "return_to",
    "description",
    "body",
    "client_name",
    "redirect_uris",
    "jsonrpc",
    "method",
    "params",
    "id",
    "services",
]
BODY = json_value | st.dictionaries(st.sampled_from(FIELDS), json_value, max_size=6)


def _routes() -> list[tuple[str, str]]:
    out = []
    for path, ops in create_app().openapi()["paths"].items():
        if path == "/health/db":  # would open a database connection; not fuzzed
            continue
        out.extend((m.upper(), path) for m in ops)
    return out


ROUTES = _routes()


@pytest.fixture(autouse=True)
def _sandbox(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(providers, "MODELS_FILE", tmp_path / "models.json")
    monkeypatch.setattr(providers, "ENV_FILE", tmp_path / "p.env")
    monkeypatch.setattr(integrations, "ENV_FILE", tmp_path / "i.env")
    monkeypatch.setattr(reply_alerts, "ENV_FILE", tmp_path / "r.env")
    monkeypatch.setattr(integrations, "CUSTOM_FILE", tmp_path / "custom.json")
    monkeypatch.setattr(skills, "BEHAVIOR_DIR", tmp_path / "behavior")
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    monkeypatch.setattr(skills, "EDITS_DIR", tmp_path / "skill_edits")
    monkeypatch.setattr(shared_store, "use_cloud", lambda: False)
    monkeypatch.setattr(private_store, "enabled", lambda: False)
    for p in providers.PROVIDERS.values():
        monkeypatch.delenv(p.key_env, raising=False)
    blocked = httpx.MockTransport(lambda _r: httpx.Response(503, text="blocked in tests"))
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: _RealAsyncClient(**{**kw, "transport": blocked}))
    get_settings.cache_clear()


def test_every_route_is_fuzzed() -> None:
    assert len(ROUTES) > 50


@pytest.mark.parametrize("route", ROUTES, ids=[f"{m} {p}" for m, p in ROUTES])
@settings(
    max_examples=int(os.environ.get("FUZZ_EXAMPLES", "25")),  # per route; raise for a deep run
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(
    param=PATH_PARAM,
    query=st.dictionaries(
        st.sampled_from(["limit", "status", "agent", "req", "return_to", "state", "code", "error"]),
        st.text(max_size=30) | st.integers(-5, 10**6).map(str),
        max_size=3,
    ),
    body=BODY,
    raw=st.booleans(),
)
def test_no_route_answers_with_a_server_error(
    route: tuple[str, str], param: str, query: dict[str, str], body: Any, raw: bool
) -> None:
    method, path = route
    url = re.sub(r"\{[^}]+\}", lambda _m: param, path)
    saved = dict(os.environ)
    try:
        client = TestClient(create_app(), raise_server_exceptions=False)
        if method in ("GET", "DELETE"):
            r = client.request(method, url, params=query)
        elif raw:
            r = client.request(method, url, params=query, content=str(body).encode()[:2000])
        else:
            r = client.request(method, url, params=query, json=body)
    finally:
        os.environ.clear()
        os.environ.update(saved)
        get_settings.cache_clear()
    assert r.status_code != 500, (method, url, query, body, r.text[:400])


# ---------------------------------------------------------------- every Brain tool, random arguments


def _tool_names() -> list[str]:
    from app.brain import tools as brain_tools

    return sorted(t.name for t in brain_tools.build_tools(admin=True))


TOOL_ARGS = st.dictionaries(
    st.sampled_from(
        [
            "query",
            "text",
            "key",
            "agent",
            "agents",
            "name",
            "campaign_id",
            "event_api_id",
            "spreadsheet_id",
            "range",
            "limit",
            "status",
            "search",
            "kind",
            "params",
            "reason",
            "channel",
            "message_id",
            "provider",
            "model",
            "start_date",
            "end_date",
            "days",
            "description",
            "body",
        ]
    ),
    json_value,
    max_size=5,
)


@pytest.mark.parametrize("tool", _tool_names())
@settings(
    max_examples=int(os.environ.get("FUZZ_EXAMPLES", "25")),
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
@given(data=st.data())
def test_no_brain_tool_crashes(monkeypatch: pytest.MonkeyPatch, tool: str, data: Any) -> None:
    """Whatever the model sends, a tool answers with data or a readable error, never "The tool failed"."""
    import asyncio

    from app.ai import claude as claude_mod
    from app.brain import tools as brain_tools

    for k in ("INSTANTLY_API_KEY", "LUMA_API_KEY", "SLACK_BOT_TOKEN"):
        monkeypatch.setenv(k, "test-key")  # reach the (blocked) HTTP layer instead of "not connected"
    get_settings.cache_clear()
    by_name = {t.name: t for t in brain_tools.build_tools(admin=True)}
    own = sorted(by_name[tool].schema.get("properties", {}))
    keys = st.sampled_from(own) if own else st.just("x")
    args = data.draw(st.dictionaries(keys, json_value, max_size=6) | TOOL_ARGS | json_value)
    out = asyncio.run(claude_mod._run_tool(by_name, tool, args))
    text = "".join(c.get("text", "") for c in out["content"])
    assert "The tool failed" not in text, (tool, args, text)
