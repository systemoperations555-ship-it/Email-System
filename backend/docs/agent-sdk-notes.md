# Claude Agent SDK: verified notes

Verified on 2026-12-09 against the installed package, not the docs.

- Package: `claude-agent-sdk` **0.2.190** (pin it in the lockfile; re-run the checks below after any upgrade).
- Ships a bundled Claude Code CLI (`claude_agent_sdk/_bundled/claude.exe` on Windows); `_find_cli()` prefers it.
  Each session runs one CLI process (plan for about 1 GiB RAM per concurrent session; `WORKER_AGENT_SLOTS`).

Check command (from the build prompt):

```
python -c "import dataclasses; from claude_agent_sdk import ClaudeAgentOptions as O; print([f.name for f in dataclasses.fields(O)])"
```

## Exports present

`tool`, `create_sdk_mcp_server`, `HookMatcher`, `ClaudeSDKClient`, `ResultMessage`, `AgentDefinition`,
`query`, `AssistantMessage`, `ToolUseBlock`, `TextBlock`, `SdkMcpTool`: all present.

## `ClaudeAgentOptions` fields (installed)

`tools, allowed_tools, system_prompt, mcp_servers, strict_mcp_config, permission_mode, continue_conversation,
resume, session_id, max_turns, max_budget_usd, disallowed_tools, model, fallback_model, betas,
permission_prompt_tool_name, cwd, cli_path, settings, add_dirs, env, extra_args, max_buffer_size, debug_stderr,
stderr, can_use_tool, hooks, user, include_partial_messages, include_hook_events, forward_subagent_text,
verbatim_prompts, fork_session, resume_session_at, resume_drops_turn, agents, setting_sources, skills, sandbox,
plugins, max_thinking_tokens, thinking, effort, output_format, enable_file_checkpointing, session_store,
session_store_flush, load_timeout_ms, task_budget, client_app`

Every option the build prompt expects is present: `system_prompt, model, cwd, setting_sources, skills, tools,
mcp_servers, allowed_tools, disallowed_tools, permission_mode, max_turns, max_budget_usd, output_format, hooks, env`.
Extra fields we will use: `strict_mcp_config` (ignore any MCP config outside what we pass), `can_use_tool`
is **not** used (we use `permission_mode="dontAsk"` + hooks instead).

Types:

- `permission_mode`: `Literal["default","acceptEdits","plan","bypassPermissions","dontAsk","auto"]`.
  Source docstring: `"dontAsk"` = "Don't prompt for permissions; deny if not pre-approved."
- `tools`: `list[str] | ToolsPreset | None`. We pass `tools=[]` to disable every built-in tool (R11).
- `setting_sources`: `list[Literal["user","project","local"]]`. Assistant roles pass `[]` (nothing loaded).
  Agents must pass `["project"]` explicitly: when `skills` is set and `setting_sources` is None, the transport
  defaults it to `["user", "project"]` (`subprocess_cli.py::_apply_skills_defaults`).
- `skills`: `list[str] | Literal["all"] | None`. A list adds `Skill(name)` rules to `allowed_tools`; it is a
  context filter, not a sandbox. `None` is not "off": pass `[]` to hide every skill.
  Not used yet: skills are appended to the system prompt by `agents/skills.py::with_skills`. Whether the Skill
  tool still works with `tools=[]` is unverified (live smoke test once a key is set).
- `output_format`: `dict[str, Any]`, used as `{"type": "json_schema", "schema": <pydantic JSON schema>}`.
- `env`: `dict[str, str]`. We set `{"CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1"}`.
- `hooks`: `dict[HookEvent, list[HookMatcher]]`, events include `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `Stop`, `SubagentStop`, ...

## Tools

- `tool(name, description, input_schema, annotations=None)` decorates an `async def handler(args) -> dict`.
- Handler return: `{"content": [{"type": "text", "text": ...}], "is_error": bool}` (the SDK maps `is_error` to MCP `isError`).
- `create_sdk_mcp_server(name, version="1.0.0", tools=[...]) -> McpSdkServerConfig` (in-process server).
- Names in `allowed_tools` are `mcp__<server>__<tool>`.

## Hooks

- `HookMatcher(matcher, hooks, timeout, on_failure)`.
- `HookCallback(input, tool_use_id, context) -> Awaitable[HookJSONOutput]`.
- PreToolUse deny:
  `{"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "..."}}`.
  `permissionDecision` accepts `"allow" | "deny" | "ask" | "defer"`. A callback with no opinion must return `{}`.

## Results

- `ResultMessage` fields: `subtype, duration_ms, duration_api_ms, is_error, num_turns, session_id, stop_reason,
  total_cost_usd, usage, result, structured_output, model_usage, permission_denials, deferred_tool_use, errors,
  api_error_status, uuid, terminal_reason, origin, user_message_uuid, user_message_uuids`.
- Structured output is in `ResultMessage.structured_output` when `subtype == "success"`. Anything else becomes
  `needs_human` in `runtime/runner.py`.
- Cost is `total_cost_usd`; turns are `num_turns`; denials are in `permission_denials`.

## Sessions and subagents

- `ClaudeSDKClient` methods: `connect, disconnect, query, receive_messages, receive_response, interrupt,
  set_model, set_permission_mode, stop_task, get_mcp_status, get_server_info, get_context_usage, ...`
- `AgentDefinition` fields: `description, prompt, tools, disallowedTools, model, skills, memory, mcpServers,
  initialPrompt, maxTurns, background, effort, permissionMode`. Used **only** inside the Campaign Analyzer
  for read-only fan-out (build prompt §9.1).

## Not yet exercised

- No live session has been run: there is no `ANTHROPIC_API_KEY` in this environment yet. M6 tests use a patched
  `ClaudeSDKClient`; a live smoke test runs once the key is in `.env`.
