"""Thin, hardened wrapper around the Claude Agent SDK (`claude_agent_sdk.query`).

Each call starts its own Claude Code CLI subprocess. The SDK's defaults suit a developer laptop, not a
server, so every call here (see reports/Claude Agent SDK system design.md):

- has no built-in tools (`tools=[]` plus a `disallowed_tools` backstop) and a PreToolUse hook that denies
  any tool call and fails closed (`on_failure="block"`), so Claude can only return text;
- loads no settings, skills, CLAUDE.md files or MCP servers from the machine;
- sends lead text verbatim (`verbatim_prompts=True`): no `@path` file expansion, no slash commands;
- runs in a private temp directory (`cwd` and `CLAUDE_CONFIG_DIR`), deleted afterwards, so transcripts
  and config never land in the server user's home directory;
- passes no other secrets from the server environment to the subprocess;
- has a hard wall-clock deadline and keeps the cost and reason of failed runs.

Nothing here sends email or writes anywhere: callers get text back and a person decides what happens next.
"""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import anyio
from claude_agent_sdk import (
    AssistantMessage,
    ClaudeAgentOptions,
    ClaudeSDKError,
    CLIConnectionError,
    CLINotFoundError,
    HookContext,
    HookInput,
    HookJSONOutput,
    HookMatcher,
    ProcessError,
    ResultError,
    ResultMessage,
    TextBlock,
    query,
)

from agents.registry import spec_for
from app.logging import get_logger
from app.settings import Settings

log = get_logger(__name__)

# Built-in Claude Code tools. `tools=[]` already removes them; this list is a second, independent block.
BUILTIN_DENY = [
    "Agent",
    "Bash",
    "PowerShell",
    "Read",
    "Write",
    "Edit",
    "Glob",
    "Grep",
    "WebFetch",
    "WebSearch",
    "Skill",
    "NotebookEdit",
    "TodoWrite",
    "Monitor",
]

# The subprocess inherits the server's environment; values set in `env` override it. Blank every secret-
# looking variable except the one key Claude needs.
_SECRET_NAME = re.compile(r"KEY|SECRET|TOKEN|PASSWORD|PASSWD|DSN|DATABASE_URL|CREDENTIAL", re.IGNORECASE)
_RETRYABLE_HTTP = frozenset({429, 500, 502, 503, 529})


class ClaudeNotConfigured(RuntimeError):
    """ANTHROPIC_API_KEY is missing."""


class ClaudeCallFailed(RuntimeError):
    """The SDK call failed or ended without a usable answer."""

    def __init__(self, reason: str, *, retryable: bool = False, cost_usd: float | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.retryable = retryable
        self.cost_usd = cost_usd


@dataclass(frozen=True)
class ClaudeResult:
    text: str
    model: str
    cost_usd: float | None
    num_turns: int


async def deny_all_tools(
    hook_input: HookInput, tool_use_id: str | None, context: HookContext
) -> HookJSONOutput:
    """These assistant roles have no tools. Any tool call, built-in or not, is refused by code."""
    return {
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": "This assistant has no tools. Answer in text only.",
        }
    }


def scrubbed_env(settings: Settings, config_dir: Path) -> dict[str, str]:
    if settings.ANTHROPIC_API_KEY is None:
        raise ClaudeNotConfigured("ANTHROPIC_API_KEY is not set")
    blanked = {name: "" for name in os.environ if _SECRET_NAME.search(name)}
    return {
        **blanked,
        "ANTHROPIC_API_KEY": settings.ANTHROPIC_API_KEY.get_secret_value(),
        "CLAUDE_CONFIG_DIR": str(config_dir),
        "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
        "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1",
        "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
        "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1",
        "CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS": "1",
        "CLAUDE_CODE_SKIP_PROMPT_HISTORY": "1",
    }


def build_options(
    role: str,
    system_prompt: str,
    settings: Settings,
    *,
    run_dir: Path,
    stderr_sink: Any = None,
) -> ClaudeAgentOptions:
    if settings.ANTHROPIC_API_KEY is None:
        raise ClaudeNotConfigured("ANTHROPIC_API_KEY is not set")
    spec = spec_for(role, settings)
    config_dir, work_dir = run_dir / "config", run_dir / "cwd"
    return ClaudeAgentOptions(
        model=spec.model,
        system_prompt=system_prompt,
        tools=[],
        disallowed_tools=list(BUILTIN_DENY),
        allowed_tools=[],
        permission_mode="dontAsk",
        hooks={
            "PreToolUse": [HookMatcher(matcher=None, hooks=[deny_all_tools], timeout=10, on_failure="block")]
        },
        max_turns=spec.max_turns,
        max_budget_usd=spec.max_budget_usd,
        setting_sources=[],
        skills=[],
        strict_mcp_config=True,
        verbatim_prompts=True,
        cwd=str(work_dir),
        stderr=stderr_sink,
        client_app="fnf-outbound-agents",
        env=scrubbed_env(settings, config_dir),
    )


def _retryable(result: ResultMessage | None, failure: str | None) -> bool:
    if failure in {"connection", "deadline"}:
        return True
    if result is None:
        return False
    return (
        result.api_error_status in _RETRYABLE_HTTP or getattr(result, "terminal_reason", None) == "api_error"
    )


async def run_claude(role: str, system_prompt: str, prompt: str, settings: Settings) -> ClaudeResult:
    if settings.ANTHROPIC_API_KEY is None:
        raise ClaudeNotConfigured("ANTHROPIC_API_KEY is not set")
    spec = spec_for(role, settings)
    run_dir = Path(tempfile.mkdtemp(prefix=f"claude-{role}-"))
    (run_dir / "config").mkdir()
    (run_dir / "cwd").mkdir()
    stderr_tail: deque[str] = deque(maxlen=50)
    options = build_options(role, system_prompt, settings, run_dir=run_dir, stderr_sink=stderr_tail.append)

    parts: list[str] = []
    result: ResultMessage | None = None
    failure: str | None = None
    try:
        # anyio, not asyncio.timeout: the SDK's subprocess cleanup is shielded for anyio cancellation only.
        with anyio.fail_after(spec.wall_clock_s):
            async for message in query(prompt=prompt, options=options):
                if isinstance(message, AssistantMessage):
                    parts.extend(block.text for block in message.content if isinstance(block, TextBlock))
                elif isinstance(message, ResultMessage):
                    result = message  # recorded before any ResultError, so cost is never lost
    except ResultError as exc:
        failure = f"result_error:{getattr(exc, 'subtype', None)}:{getattr(exc, 'terminal_reason', None)}"
    except TimeoutError:
        failure = "deadline"
    except CLINotFoundError:
        failure = "cli_not_found"
    except CLIConnectionError:
        failure = "connection"
    except ProcessError as exc:
        failure = f"crash:exit_{exc.exit_code}"
    except ClaudeSDKError as exc:
        failure = f"sdk:{type(exc).__name__}"
    finally:
        shutil.rmtree(run_dir, ignore_errors=True)

    cost = result.total_cost_usd if result else None
    reason = failure
    if result is not None and reason is None and (result.is_error or result.subtype != "success"):
        # "success" can still carry is_error=True with an HTTP status (429, 529, ...).
        reason = f"{result.subtype}:{result.api_error_status}"
    if result is None and reason is None:
        reason = "no_result"

    if reason is not None:
        retryable = _retryable(result, failure)
        log.warning("claude_call_failed", role=role, reason=reason, retryable=retryable, cost_usd=cost)
        if stderr_tail:
            log.debug("claude_call_stderr", role=role, stderr="\n".join(stderr_tail))
        raise ClaudeCallFailed(reason, retryable=retryable, cost_usd=cost)

    assert result is not None
    text = (result.result or "".join(parts)).strip()
    if not text:
        log.warning("claude_call_failed", role=role, reason="empty_answer", cost_usd=cost)
        raise ClaudeCallFailed("empty_answer", cost_usd=cost)
    log.info("claude_call_ok", role=role, cost_usd=cost, turns=result.num_turns)
    return ClaudeResult(text=text, model=options.model or "", cost_usd=cost, num_turns=result.num_turns)


def sdk_version() -> str:
    import claude_agent_sdk

    version: Any = getattr(claude_agent_sdk, "__version__", "unknown")
    return str(version)
