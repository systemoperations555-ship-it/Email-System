"""Claude calls through the Claude API (Anthropic's `anthropic` Python SDK), with a small tool loop.

Each call sends the system prompt and the question to the Messages API. A caller may pass tools (the Brain's,
app/brain/tools.py): Claude can then ask for them by name, this module runs the matching Python function and
sends the result back, until Claude answers in text. There are no other tools: no shell, no files, no web.

Every call:
- has a turn limit, a dollar budget and a wall-clock deadline (agents/registry.py `spec_for`);
- counts tokens per model and prices them from Anthropic's list prices (PRICES), failed calls included;
- uses prompt caching, so the long system prompt costs less on every turn after the first;
- for models that support it, asks the API to retry a refused request on a fallback model.

Nothing here sends email: callers get text back, and any outside action the Brain proposes waits for a person
to approve it (app/brain/approvals.py).
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any

import anthropic

from agents.registry import spec_for
from app.logging import get_logger
from app.settings import Settings

log = get_logger(__name__)

MAX_TOKENS = 16000
_RETRYABLE_HTTP = frozenset({429, 500, 502, 503, 529})
# Models that accept the server-side refusal fallback (beta). Others are called without it.
_FALLBACK_BETA = "server-side-fallback-2026-07-01"
_FALLBACK_MODELS = ("claude-fable-5", "claude-opus-5", "claude-sonnet-5-5")

# US dollars per million tokens: input, output, cache read, cache write (5-minute cache).
# Anthropic's list prices; the Claude Console invoice is the final word.
PRICES: dict[str, tuple[float, float, float, float]] = {
    "claude-fable-5-2": (8.0, 40.0, 0.20, 10.0),
    "claude-fable-5-1": (10.0, 50.0, 1.0, 12.5),
    "claude-fable-5": (10.0, 50.0, 1.0, 12.5),
    "claude-opus-5-5": (4.0, 20.0, 0.20, 5.0),
    "claude-opus-5": (5.0, 25.0, 0.50, 6.25),
    "claude-opus-4-8": (5.0, 25.0, 0.50, 6.25),
    "claude-sonnet-5-5": (2.0, 10.0, 0.10, 2.5),
    "claude-sonnet-5": (2.0, 10.0, 0.20, 2.5),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
}

# A tool handler takes Claude's arguments and returns {"content": [{"type": "text", "text": ...}], "is_error"?}.
ToolHandler = Callable[[dict[str, Any]], Awaitable[dict[str, Any]]]


@dataclass(frozen=True)
class Tool:
    name: str
    description: str
    schema: dict[str, Any]
    handler: ToolHandler


class ClaudeNotConfigured(RuntimeError):
    """ANTHROPIC_API_KEY is missing."""


class ClaudeCallFailed(RuntimeError):
    """The API call failed or ended without a usable answer."""

    def __init__(
        self,
        reason: str,
        *,
        retryable: bool = False,
        cost_usd: float | None = None,
        usage: dict[str, dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(reason)
        self.reason = reason
        self.retryable = retryable
        self.cost_usd = cost_usd
        self.usage = usage or {}


@dataclass(frozen=True)
class ClaudeResult:
    text: str
    model: str
    cost_usd: float | None
    num_turns: int
    # Tokens and dollars per model: {model: {input, output, cache_read, cache_write, cost_usd}}.
    usage: dict[str, dict[str, Any]] = field(default_factory=dict)


def price(model: str, u: dict[str, Any]) -> float | None:
    """Dollar cost of one model's tokens, or None for a model with no known price."""
    p = PRICES.get(model)
    if p is None:
        return None
    return (
        u["input"] * p[0] + u["output"] * p[1] + u["cache_read"] * p[2] + u["cache_write"] * p[3]
    ) / 1_000_000


# $/M tokens (input, output, cache read, cache write) assumed for a model with no known price, so the
# per-run spending cap still applies to any model picked in Agent Setup. Deliberately on the high side.
UNKNOWN_PRICE = (15.0, 75.0, 1.5, 18.75)


def budget_cost(model: str, u: dict[str, Any]) -> float:
    """Cost used for the spending cap: the real price, or UNKNOWN_PRICE when the model has none."""
    known = price(model, u)
    if known is not None:
        return known
    p = UNKNOWN_PRICE
    return (
        u.get("input", 0) * p[0]
        + u.get("output", 0) * p[1]
        + u.get("cache_read", 0) * p[2]
        + u.get("cache_write", 0) * p[3]
    ) / 1_000_000


class _Meter:
    """Adds up tokens per model across the turns of one call."""

    def __init__(self) -> None:
        self.by_model: dict[str, dict[str, Any]] = {}

    def add(self, model: str, usage: Any) -> None:
        if usage is None:
            return
        row = self.by_model.setdefault(
            model, {"input": 0, "output": 0, "cache_read": 0, "cache_write": 0, "cost_usd": 0.0}
        )
        row["input"] += int(getattr(usage, "input_tokens", 0) or 0)
        row["output"] += int(getattr(usage, "output_tokens", 0) or 0)
        row["cache_read"] += int(getattr(usage, "cache_read_input_tokens", 0) or 0)
        row["cache_write"] += int(getattr(usage, "cache_creation_input_tokens", 0) or 0)
        row["cost_usd"] = round(price(model, row) or 0.0, 6)

    @property
    def cost(self) -> float | None:
        if not self.by_model:
            return None
        return round(sum(r["cost_usd"] for r in self.by_model.values()), 6)

    @property
    def spend(self) -> float:
        """Spend counted against the cap, including models with no known price."""
        return sum(budget_cost(m, r) for m, r in self.by_model.items())


def _client(settings: Settings) -> Any:
    if settings.ANTHROPIC_API_KEY is None:
        raise ClaudeNotConfigured("ANTHROPIC_API_KEY is not set")
    return anthropic.AsyncAnthropic(api_key=settings.ANTHROPIC_API_KEY.get_secret_value(), max_retries=2)


async def _create(client: Any, **params: Any) -> Any:
    """One Messages API request. Tests replace this function."""
    if str(params.get("model", "")).startswith(_FALLBACK_MODELS):
        return await client.beta.messages.create(betas=[_FALLBACK_BETA], fallbacks="default", **params)
    return await client.messages.create(**params)


def _tool_result(block_id: str, out: dict[str, Any]) -> dict[str, Any]:
    text = "".join(c.get("text", "") for c in out.get("content", []) if c.get("type") == "text") or "(empty)"
    row: dict[str, Any] = {"type": "tool_result", "tool_use_id": block_id, "content": text}
    if out.get("is_error"):
        row["is_error"] = True
    return row


async def _run_tool(tools: dict[str, Tool], name: str, args: Any) -> dict[str, Any]:
    tool = tools.get(name)
    if tool is None:
        return {"content": [{"type": "text", "text": f"{name} is not one of your tools."}], "is_error": True}
    try:
        return await tool.handler(args if isinstance(args, dict) else {})
    except Exception as exc:  # a broken tool must not end the whole answer
        log.warning("brain_tool_failed", tool=name, error=type(exc).__name__)
        return {"content": [{"type": "text", "text": f"The tool failed ({type(exc).__name__})."}], "is_error": True}


def _history(history: list[dict[str, str]] | None) -> list[dict[str, Any]]:
    """Earlier turns as Messages API messages: user first, roles alternating (same-role turns are merged)."""
    out: list[dict[str, Any]] = []
    for h in history or []:
        role, text = h.get("role"), (h.get("content") or "").strip()
        if role not in ("user", "assistant") or not text:
            continue
        if not out and role != "user":
            continue
        if out and out[-1]["role"] == role:
            out[-1]["content"] += "\n\n" + text
        else:
            out.append({"role": role, "content": text})
    if out and out[-1]["role"] == "user":
        out.pop()  # the new prompt is the next user turn
    return out


async def run_claude(
    role: str,
    system_prompt: str,
    prompt: str,
    settings: Settings,
    *,
    tools: list[Tool] | None = None,
    tool_log: list[str] | None = None,
    history: list[dict[str, str]] | None = None,
    model: str | None = None,
) -> ClaudeResult:
    """Ask Claude, letting it call `tools` until it answers. `tool_log` collects every tool name it calls.
    `history` is the conversation so far ([{role: user|assistant, content}], oldest first); `model` overrides
    the role's default (the model chosen in Agent Setup)."""
    client = _client(settings)
    spec = spec_for(role, settings)
    chosen = model or spec.model
    by_name = {t.name: t for t in tools or []}
    tool_defs = [{"name": t.name, "description": t.description, "input_schema": t.schema} for t in tools or []]
    messages: list[dict[str, Any]] = [*_history(history), {"role": "user", "content": prompt}]
    meter = _Meter()
    model = chosen
    turns = 0

    def fail(reason: str, retryable: bool = False) -> ClaudeCallFailed:
        log.warning("claude_call_failed", role=role, reason=reason, retryable=retryable, cost_usd=meter.cost)
        return ClaudeCallFailed(reason, retryable=retryable, cost_usd=meter.cost, usage=meter.by_model)

    try:
        async with asyncio.timeout(spec.wall_clock_s):
            while True:
                if turns >= spec.max_turns:
                    raise fail("max_turns")
                turns += 1
                params: dict[str, Any] = {
                    "model": chosen,
                    "max_tokens": MAX_TOKENS,
                    "system": system_prompt,
                    "messages": messages,
                    "cache_control": {"type": "ephemeral"},
                }
                if tool_defs:
                    params["tools"] = tool_defs
                resp = await _create(client, **params)
                model = str(getattr(resp, "model", None) or chosen)
                meter.add(model, getattr(resp, "usage", None))
                if meter.spend > spec.max_budget_usd:
                    raise fail("budget")
                stop = getattr(resp, "stop_reason", None)
                if stop == "refusal":
                    raise fail("refused")
                content = list(getattr(resp, "content", None) or [])
                calls = [b for b in content if getattr(b, "type", None) == "tool_use"]
                if stop == "tool_use" and calls:
                    messages.append({"role": "assistant", "content": content})
                    results = []
                    for b in calls:
                        if tool_log is not None:
                            tool_log.append(b.name)
                        results.append(_tool_result(b.id, await _run_tool(by_name, b.name, b.input)))
                    messages.append({"role": "user", "content": results})
                    continue
                if stop == "pause_turn":
                    messages.append({"role": "assistant", "content": content})
                    continue
                text = "".join(getattr(b, "text", "") for b in content if getattr(b, "type", None) == "text")
                text = text.strip()
                if not text:
                    raise fail("empty_answer")
                log.info("claude_call_ok", role=role, cost_usd=meter.cost, turns=turns)
                return ClaudeResult(
                    text=text, model=model, cost_usd=meter.cost, num_turns=turns, usage=meter.by_model
                )
    except TimeoutError as exc:
        raise fail("deadline", retryable=True) from exc
    except anthropic.AuthenticationError as exc:
        raise fail("key_refused") from exc
    except anthropic.APITimeoutError as exc:
        raise fail("deadline", retryable=True) from exc
    except anthropic.APIConnectionError as exc:
        raise fail("connection", retryable=True) from exc
    except anthropic.APIStatusError as exc:
        raise fail(f"api_error:{exc.status_code}", retryable=exc.status_code in _RETRYABLE_HTTP) from exc


def sdk_version() -> str:
    return f"anthropic {anthropic.__version__}"
