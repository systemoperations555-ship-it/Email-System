"""Calls to non-Claude models through OpenAI-compatible Chat Completions, and `run_model`, which picks the
right client for an agent's chosen model (app/ai/providers.py).

The tool loop mirrors app/ai/claude.py: the model may call the same Python tools by name, this module runs
them and sends the results back until the model answers in text. The same turn limit and wall-clock deadline
apply. Token counts are recorded; dollar cost is left empty because these providers' prices are not tracked.
"""

from __future__ import annotations

import asyncio
import json
from typing import Any

import httpx

from agents.registry import spec_for
from app.ai.claude import (
    ClaudeCallFailed,
    ClaudeNotConfigured,
    ClaudeResult,
    Tool,
    _history,
    _run_tool,
    budget_cost,
    run_claude,
)
from app.ai.providers import PROVIDERS, model_choice, provider_key
from app.logging import get_logger
from app.settings import Settings

log = get_logger(__name__)

_RETRYABLE_HTTP = frozenset({408, 429, 500, 502, 503, 504})
History = list[dict[str, str]]


class ProviderNotConfigured(ClaudeNotConfigured):
    """The chosen provider has no saved key."""

    def __init__(self, provider: str) -> None:
        super().__init__(f"{provider} has no saved key")
        self.provider = provider


async def _post(
    client: httpx.AsyncClient, url: str, headers: dict[str, str], body: dict[str, Any]
) -> httpx.Response:
    """One Chat Completions request. Tests replace this function."""
    return await client.post(url, headers=headers, json=body)


def _obj(v: Any) -> dict[str, Any]:
    """Providers sometimes send odd shapes: anything that isn't a JSON object reads as empty."""
    return v if isinstance(v, dict) else {}


def _count(v: Any) -> int:
    return int(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0 else 0


def _content(v: Any) -> str:
    """Message content is a string, or (in some APIs) a list of {type: text, text} parts."""
    if isinstance(v, str):
        return v
    if isinstance(v, list):
        return "".join(str(p.get("text") or "") for p in v if isinstance(p, dict) and p.get("type") == "text")
    return ""


def _args(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    try:
        out = json.loads(raw) if isinstance(raw, str) and raw.strip() else {}
    except ValueError:
        return {}
    return out if isinstance(out, dict) else {}


def _text(out: dict[str, Any]) -> str:
    return "".join(c.get("text", "") for c in out.get("content", []) if c.get("type") == "text") or "(empty)"


_SCHEMA_KEYS = frozenset(
    {
        "type",
        "description",
        "properties",
        "required",
        "items",
        "enum",
        "format",
        "nullable",
        "minimum",
        "maximum",
    }
)


def _plain_schema(schema: Any) -> Any:
    """Gemini's OpenAI-compatible endpoint takes only part of JSON Schema: keep the keywords it knows."""
    if isinstance(schema, list):
        return [_plain_schema(s) for s in schema]
    if not isinstance(schema, dict):
        return schema
    out: dict[str, Any] = {}
    for k, v in schema.items():
        if k == "properties" and isinstance(v, dict):
            out[k] = {name: _plain_schema(p) for name, p in v.items()}
        elif k in _SCHEMA_KEYS:
            out[k] = _plain_schema(v)
    return out


async def run_openai(
    provider: str,
    model: str,
    role: str,
    system_prompt: str,
    prompt: str,
    settings: Settings,
    *,
    tools: list[Tool] | None = None,
    tool_log: list[str] | None = None,
    history: History | None = None,
) -> ClaudeResult:
    p = PROVIDERS[provider]
    key = provider_key(provider)
    if key is None or p.base_url is None:
        raise ProviderNotConfigured(p.name)
    spec = spec_for(role, settings)
    by_name = {t.name: t for t in tools or []}
    tool_defs = [
        {
            "type": "function",
            "function": {
                "name": t.name,
                "description": t.description,
                "parameters": _plain_schema(t.schema) if provider == "gemini" else t.schema,
            },
        }
        for t in tools or []
    ]
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": system_prompt},
        *_history(history),
        {"role": "user", "content": prompt},
    ]
    usage = {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "cost_usd": 0.0}
    turns = 0

    def fail(reason: str, retryable: bool = False) -> ClaudeCallFailed:
        log.warning("model_call_failed", role=role, provider=provider, reason=reason, retryable=retryable)
        return ClaudeCallFailed(reason, retryable=retryable, cost_usd=None, usage={model: dict(usage)})

    headers = {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    url = f"{p.base_url}/chat/completions"
    try:
        async with asyncio.timeout(spec.wall_clock_s), httpx.AsyncClient(timeout=spec.wall_clock_s) as client:
            while True:
                if turns >= spec.max_turns:
                    raise fail("max_turns")
                turns += 1
                body: dict[str, Any] = {"model": model, "messages": messages}
                if tool_defs:
                    body["tools"] = tool_defs
                r = await _post(client, url, headers, body)
                if r.status_code in (401, 403):
                    raise fail("key_refused")
                if r.status_code != 200:
                    try:
                        err = _obj(r.json()).get("error")
                    except ValueError:
                        err = None
                    raw = _obj(err).get("message") if isinstance(err, dict) else err
                    detail = str(raw or "")[:200]
                    reason = f"api_error:{r.status_code}" + (f" {detail}" if detail else "")
                    raise fail(reason, retryable=r.status_code in _RETRYABLE_HTTP)
                data = _obj(r.json())
                u = _obj(data.get("usage"))
                usage["input"] += _count(u.get("prompt_tokens"))
                usage["output"] += _count(u.get("completion_tokens"))
                if budget_cost(model, usage) > spec.max_budget_usd:
                    raise fail("budget")
                choices = data.get("choices")
                choice = _obj(choices[0]) if isinstance(choices, list) and choices else {}
                msg = _obj(choice.get("message"))
                if choice.get("finish_reason") == "content_filter":
                    raise fail("refused")
                raw_calls = msg.get("tool_calls")
                calls = [c for c in raw_calls if isinstance(c, dict)] if isinstance(raw_calls, list) else []
                if calls:
                    messages.append(
                        {"role": "assistant", "content": _content(msg.get("content")), "tool_calls": calls}
                    )
                    for call in calls:
                        fn = _obj(call.get("function"))
                        name = str(fn.get("name") or "")
                        args = _args(fn.get("arguments"))
                        if tool_log is not None:
                            tool_log.append(name)
                        out = await _run_tool(by_name, name, args)
                        messages.append(
                            {"role": "tool", "tool_call_id": str(call.get("id") or ""), "content": _text(out)}
                        )
                    continue
                text = _content(msg.get("content")).strip()
                if not text:
                    raise fail("empty_answer")
                log.info("model_call_ok", role=role, provider=provider, turns=turns)
                return ClaudeResult(
                    text=text,
                    model=str(data.get("model") or model),
                    cost_usd=None,
                    num_turns=turns,
                    usage={model: usage},
                )
    except TimeoutError as exc:
        raise fail("deadline", retryable=True) from exc
    except httpx.TimeoutException as exc:
        raise fail("deadline", retryable=True) from exc
    except httpx.HTTPError as exc:
        raise fail("connection", retryable=True) from exc
    except ValueError as exc:  # a reply that isn't JSON
        raise fail("bad_response") from exc


async def run_model(
    role: str,
    system_prompt: str,
    prompt: str,
    settings: Settings,
    *,
    tools: list[Tool] | None = None,
    tool_log: list[str] | None = None,
    history: History | None = None,
    claude_model: str | None = None,
) -> ClaudeResult:
    """Ask the model chosen for `role` (Agent Setup), with the same tools and limits on any provider.
    `claude_model` swaps in another Claude model when the role runs on Claude (another provider is kept)."""
    choice = model_choice(role, settings)
    if choice["provider"] == "anthropic":
        return await run_claude(
            role,
            system_prompt,
            prompt,
            settings,
            tools=tools,
            tool_log=tool_log,
            history=history,
            model=claude_model or choice["model"],
        )
    return await run_openai(
        choice["provider"],
        choice["model"],
        role,
        system_prompt,
        prompt,
        settings,
        tools=tools,
        tool_log=tool_log,
        history=history,
    )
