"""Rigorous and stress tests: random input (hypothesis) must never crash the parsers, the model loop or the
setup-apply route, and concurrent Approve / Reject / writes / reads must keep every invariant.

Nothing leaves the machine: HTTP is faked, and the shared store and settings files live in temp folders."""

from __future__ import annotations

import asyncio
import itertools
import json
import threading
import time
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from agents import skills
from app.ai import claude as claude_mod
from app.ai import openai_compat, providers
from app.api.main import create_app
from app.brain import approvals
from app.brain import tools as brain_tools
from app.connectors import instantly
from app.settings import Settings, get_settings

FUZZ = settings(
    max_examples=150,
    deadline=None,
    suppress_health_check=[HealthCheck.function_scoped_fixture, HealthCheck.too_slow],
)
_RealAsyncClient = httpx.AsyncClient

json_scalar = (
    st.none()
    | st.booleans()
    | st.integers()
    | st.floats(allow_nan=False, allow_infinity=False)
    | st.text(max_size=20)
)
json_value = st.recursive(
    json_scalar,
    lambda kids: st.lists(kids, max_size=4) | st.dictionaries(st.text(max_size=10), kids, max_size=4),
    max_leaves=20,
)


@pytest.fixture(autouse=True)
def _state(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(providers, "MODELS_FILE", tmp_path / "models.json")
    monkeypatch.setattr(providers, "ENV_FILE", tmp_path / "missing.env")
    monkeypatch.setattr(skills, "BEHAVIOR_DIR", tmp_path / "behavior")
    monkeypatch.setattr(skills, "UPLOADED_DIR", tmp_path / "uploaded_skills")
    monkeypatch.setattr(skills, "EDITS_DIR", tmp_path / "skill_edits")
    for p in providers.PROVIDERS.values():
        monkeypatch.delenv(p.key_env, raising=False)
    get_settings.cache_clear()


def _settings() -> Settings:
    return Settings(_env_file=None)  # type: ignore[call-arg]


# ================================================================ fuzzing: never crash on any input


turn = st.fixed_dictionaries(
    {
        "role": st.sampled_from(["user", "assistant", "system", "tool", "", "USER"]),
        "content": st.none() | st.text(max_size=30),
    }
)


@FUZZ
@given(st.lists(turn, max_size=12))
def test_history_is_always_well_formed(history: list[dict[str, Any]]) -> None:
    out = claude_mod._history(history)
    if out:
        assert out[0]["role"] == "user" and out[-1]["role"] == "assistant"
    for a, b in itertools.pairwise(out):
        assert a["role"] != b["role"]  # strictly alternating
    assert all(m["content"].strip() for m in out)


def _schema_keys_ok(s: Any) -> bool:
    if isinstance(s, list):
        return all(_schema_keys_ok(x) for x in s)
    if not isinstance(s, dict):
        return True
    if not set(s) <= openai_compat._SCHEMA_KEYS:
        return False
    for k, v in s.items():
        kids = v.values() if k == "properties" and isinstance(v, dict) else [v]
        if not all(_schema_keys_ok(x) for x in kids):
            return False
    return True


@FUZZ
@given(json_value)
def test_gemini_schema_never_keeps_unknown_keywords(schema: Any) -> None:
    assert _schema_keys_ok(openai_compat._plain_schema(schema))


@FUZZ
@given(body=json_value, status=st.sampled_from([200, 200, 200, 400, 401, 429, 500, 503]))
def test_model_loop_only_answers_or_fails_cleanly(
    monkeypatch: pytest.MonkeyPatch, body: Any, status: int
) -> None:
    """Whatever a provider sends back, run_openai returns a result or raises ClaudeCallFailed, never
    AttributeError / TypeError / KeyError (which would surface as a 500 in Ask the Brain)."""
    monkeypatch.setenv("OPENAI_API_KEY", "o-test")
    spec = SimpleNamespace(wall_clock_s=5.0, max_turns=2, max_budget_usd=100.0)
    monkeypatch.setattr(openai_compat, "spec_for", lambda *_a: spec)

    async def post(*_a: Any) -> httpx.Response:
        return httpx.Response(status, json=body, request=httpx.Request("POST", "https://x"))

    monkeypatch.setattr(openai_compat, "_post", post)
    try:
        out = asyncio.run(openai_compat.run_openai("openai", "gpt-x", "brain", "S", "P", _settings()))
    except claude_mod.ClaudeCallFailed:
        return
    assert isinstance(out.text, str) and out.text


@FUZZ
@given(body=json_value)
def test_model_listing_only_lists_or_explains(monkeypatch: pytest.MonkeyPatch, body: Any) -> None:
    monkeypatch.setenv("XAI_API_KEY", "x-key")
    transport = httpx.MockTransport(lambda _r: httpx.Response(200, json=body))
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: _RealAsyncClient(transport=transport, **kw))
    try:
        out = asyncio.run(providers.list_models("xai"))
    except providers.ProviderUnavailable:
        return
    assert all(providers._MODEL_ID.match(m["id"]) and isinstance(m["name"], str) for m in out)
    assert [m["id"] for m in out] == sorted({m["id"] for m in out})


FIELDS = ["name", "description", "body", "agents", "agent", "text", "provider", "model", "extra"]
setup_args = st.dictionaries(
    st.sampled_from(FIELDS),
    json_value
    | st.sampled_from(["brain", "reply_agent", "ghost", "openai", "nope", "sponsor-faq", "Bad Name!"])
    | st.lists(st.sampled_from(["brain", "reply_agent", "ghost", "", "../x"]), max_size=3)
    | st.text(min_size=0, max_size=200),
    max_size=5,
)
setup_tool = st.sampled_from(sorted(brain_tools.SETUP_WRITE_TOOLS)) | st.sampled_from(["list_skills", "nope"])


@FUZZ
@given(tool=setup_tool, args=setup_args)
def test_describe_change_never_crashes(tool: str, args: dict[str, Any]) -> None:
    assert isinstance(brain_tools.describe_change(tool, args), str)


@FUZZ
@given(tool=setup_tool, args=setup_args, openai_key=st.booleans())
def test_setup_apply_route_never_500s(
    monkeypatch: pytest.MonkeyPatch, tool: str, args: dict[str, Any], openai_key: bool
) -> None:
    """The Approve card sends back args kept in the browser, so treat them as untrusted: 200 or 422 only."""
    if openai_key:
        monkeypatch.setenv("OPENAI_API_KEY", "o-test")
    else:
        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    client = TestClient(create_app(), raise_server_exceptions=False)
    r = client.post("/api/ai/setup/apply", json={"tool": tool, "args": args})
    assert r.status_code in (200, 422), (tool, args, r.status_code, r.text[:300])


@FUZZ
@given(tool=st.sampled_from(sorted(brain_tools.SETUP_WRITE_TOOLS)), args=setup_args)
def test_brain_proposals_never_crash_the_tool(tool: str, args: dict[str, Any]) -> None:
    """A model calling a setup tool with junk gets a proposal or an error text, never a crashed tool."""
    proposals: list[dict[str, Any]] = []
    t = next(t for t in brain_tools.build_tools(admin=True, proposals=proposals) if t.name == tool)
    out = asyncio.run(claude_mod._run_tool({tool: t}, tool, args))
    text = "".join(c.get("text", "") for c in out["content"])
    assert "tool failed" not in text, text
    assert len(proposals) <= 1


# ================================================================ stress: concurrency keeps the invariants


async def test_fifty_simultaneous_decisions_run_the_action_at_most_once(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[str] = []

    async def pause(cid: str) -> dict[str, Any]:
        await asyncio.sleep(0.001)  # yield, so the racers interleave
        calls.append(cid)
        return {}

    monkeypatch.setattr(instantly, "pause_campaign", pause)
    row = await approvals.propose("instantly_pause_campaign", {"campaign_id": "c1"}, "Bounces.")
    results = await asyncio.gather(
        *[approvals.approve(row["id"]) for _ in range(25)],
        *[approvals.reject(row["id"]) for _ in range(25)],
        return_exceptions=True,
    )
    winners = [r for r in results if isinstance(r, dict)]
    losers = [r for r in results if isinstance(r, approvals.ApprovalError)]
    assert len(winners) == 1 and len(losers) == 49, [type(r) for r in results if not isinstance(r, dict)]
    final = next(a for a in await approvals.approvals() if a["id"] == row["id"])
    assert final["status"] in ("done", "rejected")
    assert calls == (["c1"] if final["status"] == "done" else [])


async def test_two_hundred_proposals_then_double_approve_all_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    async def pause(cid: str) -> dict[str, Any]:
        calls.append(cid)
        return {}

    monkeypatch.setattr(instantly, "pause_campaign", pause)
    rows = await asyncio.gather(
        *[approvals.propose("instantly_pause_campaign", {"campaign_id": f"c{i}"}, "x") for i in range(200)]
    )
    ids = [r["id"] for r in rows]
    assert len(set(ids)) == 200
    done = await asyncio.gather(*[approvals.approve(i) for i in ids * 2], return_exceptions=True)
    assert sum(isinstance(d, dict) for d in done) == 200
    assert sorted(calls) == sorted(f"c{i}" for i in range(200))  # each exactly once
    assert {a["status"] for a in await approvals.approvals()} == {"done"}


async def test_sending_switch_holds_under_load(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("INSTANTLY_API_KEY", "i-test")
    monkeypatch.setenv("OUTBOUND_SEND_ENABLED", "false")
    get_settings.cache_clear()
    sent: list[httpx.Request] = []

    def handler(r: httpx.Request) -> httpx.Response:
        sent.append(r)
        return httpx.Response(200, json={})

    transport = httpx.MockTransport(handler)
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: _RealAsyncClient(transport=transport, **kw))
    params = {"sending_account": "a@b.co", "reply_to_uuid": "e1", "subject": "Re", "body": "Hi"}
    rows = await asyncio.gather(*[approvals.propose("instantly_reply", params, "x") for _ in range(100)])
    out = await asyncio.gather(*[approvals.approve(r["id"]) for r in rows])
    assert {o["status"] for o in out} == {"failed"} and sent == []


def test_concurrent_model_choice_writes_never_lose_the_choice() -> None:
    """Six writers and three readers at once: the file is never corrupt, and once a choice is saved a reader
    never sees "no choice" (which would silently put the agent back on Claude)."""
    errors: list[BaseException] = []
    agents = ["brain", "reply_agent", "followup_agent", "campaign_analyzer"]
    providers.set_model_choice("brain", "openai", "gpt-seed")
    stop = threading.Event()
    empty_reads = 0

    def writer(n: int) -> None:
        try:
            for i in range(30):
                providers.set_model_choice(agents[(n + i) % len(agents)], "openai", f"gpt-{n}-{i}")
        except BaseException as exc:
            errors.append(exc)

    def reader() -> None:
        nonlocal empty_reads
        while not stop.is_set():
            try:
                if "brain" not in providers._load():
                    empty_reads += 1
            except BaseException as exc:
                errors.append(exc)
            time.sleep(0.001)

    readers = [threading.Thread(target=reader) for _ in range(3)]
    writers = [threading.Thread(target=writer, args=(n,)) for n in range(6)]
    for t in readers + writers:
        t.start()
    for t in writers:
        t.join()
    stop.set()
    for t in readers:
        t.join()
    assert not errors, repr(errors[:3])
    assert empty_reads == 0
    data = json.loads(providers.MODELS_FILE.read_text(encoding="utf-8"))
    assert set(data) <= set(agents) and all(v["provider"] == "openai" for v in data.values())


async def test_concurrent_skill_creation_keeps_one_copy_each() -> None:
    def args(i: int) -> dict[str, Any]:
        return {
            "name": f"stress-skill-{i % 5}",
            "description": "A stress test skill.",
            "body": f"Answer briefly. Version {i}.",
            "agents": ["brain"],
        }

    out = await asyncio.gather(
        *[brain_tools.apply_setup_change("create_skill", args(i)) for i in range(20)], return_exceptions=True
    )
    assert not [o for o in out if isinstance(o, BaseException) and not isinstance(o, ValueError)], out
    from agents import registry

    names = [n for n in registry.skills_for("brain") if n.startswith("stress-skill-")]
    assert sorted(names) == sorted(set(names)) and len(names) == 5


async def test_api_survives_a_burst_of_concurrent_reads(monkeypatch: pytest.MonkeyPatch) -> None:
    secrets = {"OPENAI_API_KEY": "sk-STRESS-openai", "INSTANTLY_API_KEY": "STRESS-instantly"}
    for k, v in secrets.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    paths = [
        "/api/agents",
        "/api/ai/status",
        "/api/ai/providers",
        "/api/integrations",
        "/api/integrations/custom",
        "/api/approvals",
        "/api/activity",
        "/api/usage",
        "/api/brain/memory",
        "/health/live",
    ]
    transport = httpx.ASGITransport(app=create_app())
    async with _RealAsyncClient(transport=transport, base_url="http://localhost") as c:
        rs = await asyncio.gather(*[c.get(paths[i % len(paths)]) for i in range(400)])
    bad = [(r.request.url.path, r.status_code, r.text[:120]) for r in rs if r.status_code != 200]
    assert not bad, bad[:5]
    for r in rs:
        assert not any(v in r.text for v in secrets.values()), r.request.url.path


def test_big_but_allowed_inputs_are_handled(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.api import ai as ai_api

    seen: dict[str, Any] = {}

    async def fake_run(role: str, system: str, prompt: str, settings: Any, **kw: Any) -> Any:
        seen.update(prompt=prompt, **kw)
        return SimpleNamespace(text="ok", model="m", cost_usd=None, usage={})

    monkeypatch.setattr(ai_api, "run_model", fake_run)
    client = TestClient(create_app(), raise_server_exceptions=False)
    history = [{"role": ("user", "assistant")[i % 2], "content": "x" * 6000} for i in range(24)]
    r = client.post("/api/ai/ask", json={"question": "q" * 2000, "context": "c" * 20000, "history": history})
    assert r.status_code == 200, r.text[:300]
    assert len(seen["history"]) == 24
    too_big = {"question": "q" * 2001, "history": [*history, history[0]]}
    assert client.post("/api/ai/ask", json=too_big).status_code == 422
    huge = {"agent": "reply_agent", "text": "y" * 200_000}
    r = client.post("/api/ai/setup/apply", json={"tool": "update_agent_instructions", "args": huge})
    assert r.status_code == 422 and "too long" in r.json()["detail"]


# ---------------------------------------------------------------- tool arguments are checked before tools run


async def test_tool_arguments_are_cleaned_or_explained() -> None:
    from app.brain.tools import INT, STR, _schema, _valid_args

    schema = _schema({"limit": INT, "agent": STR, "on": {"type": "boolean"}}, ("agent",))
    assert _valid_args(schema, {"agent": "brain", "limit": 5000, "extra": 1, "on": None}) == {
        "agent": "brain",
        "limit": 100,
    }
    assert _valid_args(schema, {"agent": "brain", "limit": -3})["limit"] == 1
    assert _valid_args(schema, {"agent": "brain", "limit": 7.0})["limit"] == 7
    for bad, msg in [
        ({"agent": "brain", "limit": []}, "whole number"),
        ({"agent": "brain", "limit": True}, "whole number"),
        ({"agent": 3}, "must be string"),
        ({}, "missing agent"),
        ([], "must be an object"),
    ]:
        with pytest.raises(ValueError, match=msg):
            _valid_args(schema, bad)
    t = next(t for t in brain_tools.build_tools() if t.name == "agent_activity")
    out = await t.handler({"limit": []})
    assert out.get("is_error") and "whole number" in out["content"][0]["text"]
