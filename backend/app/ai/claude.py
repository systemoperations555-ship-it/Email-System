"""Thin wrapper around the Claude Agent SDK (`claude_agent_sdk.query`).

Every call runs with no tools (`tools=[]`, `permission_mode="dontAsk"`), no local settings files
(`setting_sources=[]`) and no MCP servers (`strict_mcp_config=True`), so Claude can only return text.
Nothing here sends email or writes anywhere: callers get text back and a person decides what happens next.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from claude_agent_sdk import (
    AssistantMessage,
    ClaudeAgentOptions,
    ClaudeSDKError,
    ResultMessage,
    TextBlock,
    query,
)

from agents.registry import spec_for
from app.logging import get_logger
from app.settings import Settings

log = get_logger(__name__)


class ClaudeNotConfigured(RuntimeError):
    """ANTHROPIC_API_KEY is missing."""


class ClaudeCallFailed(RuntimeError):
    """The SDK call failed or ended without a usable answer."""


@dataclass(frozen=True)
class ClaudeResult:
    text: str
    model: str
    cost_usd: float | None
    num_turns: int


def build_options(role: str, system_prompt: str, settings: Settings) -> ClaudeAgentOptions:
    if settings.ANTHROPIC_API_KEY is None:
        raise ClaudeNotConfigured("ANTHROPIC_API_KEY is not set")
    spec = spec_for(role, settings)
    return ClaudeAgentOptions(
        model=spec.model,
        system_prompt=system_prompt,
        tools=[],
        allowed_tools=[],
        permission_mode="dontAsk",
        max_turns=spec.max_turns,
        max_budget_usd=spec.max_budget_usd,
        setting_sources=[],
        strict_mcp_config=True,
        env={
            "ANTHROPIC_API_KEY": settings.ANTHROPIC_API_KEY.get_secret_value(),
            "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
        },
    )


async def run_claude(role: str, system_prompt: str, prompt: str, settings: Settings) -> ClaudeResult:
    options = build_options(role, system_prompt, settings)
    parts: list[str] = []
    result: ResultMessage | None = None
    try:
        async for message in query(prompt=prompt, options=options):
            if isinstance(message, AssistantMessage):
                parts.extend(block.text for block in message.content if isinstance(block, TextBlock))
            elif isinstance(message, ResultMessage):
                result = message
    except ClaudeSDKError as exc:
        log.warning("claude_call_failed", role=role, error_type=type(exc).__name__)
        raise ClaudeCallFailed(type(exc).__name__) from exc

    if result is None or result.is_error or result.subtype != "success":
        subtype = result.subtype if result else "no_result"
        log.warning("claude_call_unsuccessful", role=role, subtype=subtype)
        raise ClaudeCallFailed(subtype)

    text = (result.result or "".join(parts)).strip()
    if not text:
        raise ClaudeCallFailed("empty_answer")
    log.info("claude_call_ok", role=role, cost_usd=result.total_cost_usd, turns=result.num_turns)
    return ClaudeResult(
        text=text, model=options.model or "", cost_usd=result.total_cost_usd, num_turns=result.num_turns
    )


def sdk_version() -> str:
    import claude_agent_sdk

    version: Any = getattr(claude_agent_sdk, "__version__", "unknown")
    return str(version)
