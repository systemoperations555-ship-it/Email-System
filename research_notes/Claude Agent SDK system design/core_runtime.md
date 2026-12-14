# Claude Agent SDK (Python) core runtime: claude-agent-sdk 0.2.190

Scope: the Python SDK only, version 0.2.190 as installed at `backend/.venv/Lib/site-packages/claude_agent_sdk/`. It bundles Claude Code CLI **2.1.337** (`_cli_version.py`, `_bundled/claude.version`). Researched 2026-12-09. No live API calls were made.

Source-link convention: `[src: <file>]` means the installed package file under
`C:/Users/Kiran/OneDrive/Desktop/Cold Email System FNF/backend/.venv/Lib/site-packages/claude_agent_sdk/`. Docs links point to code.claude.com/docs/en/agent-sdk/*. Where the docs and the installed source disagree, the source wins and the difference is noted.

Ground truth for `ClaudeAgentOptions` (introspected with `dataclasses.fields`): **50 fields**. They are: `tools, allowed_tools, system_prompt, mcp_servers, strict_mcp_config, permission_mode, continue_conversation, resume, session_id, max_turns, max_budget_usd, disallowed_tools, model, fallback_model, betas, permission_prompt_tool_name, cwd, cli_path, settings, add_dirs, env, extra_args, max_buffer_size, debug_stderr, stderr, can_use_tool, hooks, user, include_partial_messages, include_hook_events, forward_subagent_text, verbatim_prompts, fork_session, resume_session_at, resume_drops_turn, agents, setting_sources, skills, sandbox, plugins, max_thinking_tokens, thinking, effort, output_format, enable_file_checkpointing, session_store, session_store_flush, load_timeout_ms, task_budget, client_app`. This matches the existing project note `backend/docs/agent-sdk-notes.md`.

---

## 1. How the SDK actually runs: a CLI subprocess

### Takeaway
Every `query()` call and every `ClaudeSDKClient.connect()` spawns one bundled `claude.exe` process (381 MB binary on Windows). The SDK talks to it as JSON lines over stdin and stdout, using a control protocol for initialize, hooks, permissions, in-process MCP and interrupts. One session is one process. The cost per call is a process spawn plus an initialize handshake, and each process uses about 1 GiB of RAM.

### Cited Findings
- `_find_cli()` checks the bundled binary first (`_bundled/claude.exe` on Windows, `_bundled/claude` elsewhere). If that is missing it searches PATH. On Windows it accepts only a native `claude.exe` in absolute PATH entries and refuses npm's `claude.cmd` shim. It then tries `~/.local/bin/claude.exe`, and raises `CLINotFoundError` if nothing is found. `cli_path` overrides the search. — [src: _internal/transport/subprocess_cli.py L320-389]
- The command line always starts `[cli, "--output-format", "stream-json", "--verbose", ...]` and always ends with `--input-format stream-json`. Options become CLI flags: `--system-prompt`, `--append-system-prompt`, `--system-prompt-file`, `--tools`, `--allowedTools`, `--disallowedTools`, `--max-turns`, `--max-budget-usd`, `--task-budget`, `--model`, `--fallback-model`, `--resume`, `--session-id`, `--fork-session`, `--resume-session-at`, `--resume-drops-turn`, `--setting-sources`, `--plugin-dir`, `--thinking`, `--max-thinking-tokens`, `--thinking-display`, `--effort`, `--json-schema`, `--session-mirror` (when `session_store` is set), and anything passed in `extra_args`. — [src: _internal/transport/subprocess_cli.py L576-835]
- `agents`, hooks, SDK MCP servers, `skills`, `exclude_dynamic_sections`, the system-prompt `snapshot` and `verbatim_prompts` are not CLI flags. They are sent in an `initialize` control request over stdin. The comment reads: "Always use streaming mode internally (matching TypeScript SDK). This ensures agents are always sent via initialize request". — [src: _internal/client.py `_process_query_inner`]
- The initialize timeout is `max(CLAUDE_CODE_STREAM_CLOSE_TIMEOUT ms / 1000, 60)` seconds, so the default is 60 s. Other control requests that time out raise a bare `Exception("Control request timeout: <subtype>")`. — [src: _internal/client.py; _internal/query.py L806]
- With a string prompt, `query()` writes one user message after initialize, then calls `wait_for_result_and_end_input()`. stdin closes after the result, and the CLI exits. — [src: _internal/client.py]
- The docs say the same: "When your code calls `query()`, the SDK spawns a separate `claude` CLI process and talks to it over stdio... One agent session maps to one subprocess. Running N concurrent sessions takes N subprocesses." — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)
- Recommended sizing: "1 GiB RAM, 5 GiB disk, and 1 CPU per agent is a reasonable starting point... Memory usage grows with session length", and "agents per host = (host RAM - overhead) / (per-session RAM ceiling)". — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)
- "Anthropic token cost typically dominates container infrastructure cost by an order of magnitude or more" (about $0.05 per hour for a minimal container). — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)
- Known limitation: "No top-level session timeout... Set `max_turns`". Also "No per-subagent wall-clock deadline". — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)
- After the result, the SDK can keep the run open while background agents (task types `local_agent` and `local_workflow`) finish. This is bounded by `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS` (default 600000 ms, where 0 means no limit), read from `options.env` first. — [src: _internal/query.py L40-80]
- The stdout buffer limit is `max_buffer_size`, default 1 MiB (`_DEFAULT_MAX_BUFFER_SIZE = 1024*1024`). A single JSON line larger than that raises `CLIJSONDecodeError` ("JSON message exceeded maximum buffer size"). — [src: _internal/transport/subprocess_cli.py L42, L1158]
- `env` is merged over the parent environment, and `CLAUDECODE` is dropped. The SDK sets `CLAUDE_CODE_ENTRYPOINT` and `CLAUDE_AGENT_SDK_VERSION`, plus OTel trace context. — [src: types.py `env` docstring]
- The bundled CLI is pinned to the SDK version: "updating the SDK is how you update the CLI". — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)

### Inferences
- Each job pays process start-up and an initialize round-trip (spawn time UNVERIFIED, not measured here) before any model call. For high-throughput small jobs, a pool of warm `ClaudeSDKClient`s saves that cost, but conversation context then carries over between jobs. For isolated jobs, one `query()` per job is simpler and safer.
- A server-side concurrency limit (a semaphore or worker slots) is required. Unbounded `query()` fan-out means unbounded processes at about 1 GiB each.

### Gaps
- Spawn and initialize latency on this Windows host was not measured, because no API key is available and that rules out a full run.

---

## 2. `query()` vs `ClaudeSDKClient`

### Takeaway
`query()` is an async generator. It creates a fresh process for each call, sends the prompt(s), yields messages, and tears the process down when iteration ends. It has no interrupts and no follow-ups. `ClaudeSDKClient` holds one process open across many `client.query()` and `receive_response()` cycles in the same conversation, and adds interrupt, set_model, set_permission_mode, stop_task, MCP control and context-usage calls. For a stateless backend job with all inputs known up front, use `query()`. Use `ClaudeSDKClient` when you need interrupts or cancellation mid-run, multiple turns in one context, or runtime control.

### Cited Findings
- `query(*, prompt: str | AsyncIterable[dict], options=None, transport=None) -> AsyncIterator[Message]`. The docstring lists "Unidirectional", "Stateless", and "No interrupts: Cannot interrupt or send follow-up messages". A streamed-input dict has the shape `{"type":"user","message":{"role":"user","content":...},"parent_tool_use_id":None,"session_id":...}`. — [src: query.py]
- A custom `transport` skips every CLI-flag option ("model, cwd, permission mode, tools...") and skips store-backed resume. — [src: query.py docstring]
- `ClaudeSDKClient(options=None, transport=None)` has these methods: `connect(prompt=None)`, `query(prompt, session_id="default")`, `receive_messages()`, `receive_response()` (stops after and including a `ResultMessage`), `interrupt()`, `set_permission_mode()`, `set_model()`, `rewind_files()`, `reconnect_mcp_server()`, `toggle_mcp_server()`, `stop_task()`, `get_mcp_status()`, `get_context_usage()`, `get_server_info()`, `disconnect()`, and async context manager support (`__aenter__` connects with an empty stream, `__aexit__` disconnects). — [src: client.py]
- Lifecycle caveat in the docstring: "you cannot use a ClaudeSDKClient instance across different async runtime contexts (e.g., different trio nurseries or asyncio task groups). The client internally maintains a persistent anyio task group for reading messages that remains active from connect() until disconnect()." — [src: client.py]
- `client.query()` only writes to stdin and returns immediately. You must consume the replies with `receive_response()`. Before writing, the client raises `CLIConnectionError("Not connected. Call connect() first.")` if it is not connected. — [src: client.py L272-306]
- `disconnect()` cancels any SDK MCP tool calls still running, with a grace period of a few seconds per server. It then closes the subprocess and removes the temp config dir if the session was materialized from a store. — [src: client.py L607-621]
- Docs table: `query()` "Creates a new session by default", no interrupts, "Continue Chat: Manual via continue_conversation or resume". `ClaudeSDKClient` "Reuses same session", supports interrupts, continues automatically. Both support streaming input, hooks and custom tools. — [Python reference](https://code.claude.com/docs/en/agent-sdk/python)
- Interrupt semantics: "`interrupt()` sends a stop signal but does not clear the message buffer. Messages already produced by the interrupted task, including its `ResultMessage`, remain in the stream. You must drain them with `receive_response()` before reading the response to a new query." — [Python reference](https://code.claude.com/docs/en/agent-sdk/python)
- An interrupted turn shows `terminal_reason` of `"aborted_streaming"` or `"aborted_tools"` on its `ResultMessage`. — [src: types.py ResultMessage.terminal_reason]
- "avoid using `break` to exit early as this can cause asyncio cleanup issues." — [Python reference](https://code.claude.com/docs/en/agent-sdk/python)
- With streaming input, "Claude Code starts responding to the first yielded message as soon as it arrives... pair each `query()` call with its own `receive_response()` loop." — [Python reference](https://code.claude.com/docs/en/agent-sdk/python)
- On an error result, "A single-shot `query()` call yields the final result message, then raises", while "A streaming input session stays alive, and you can keep sending messages, except after a session crash". — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)
- `query()`'s outer generator always calls `aclose()` on the inner generator in `finally`, so the subprocess is terminated even when the caller's loop body raises. The comment cites PEP 533. — [src: _internal/client.py `process_query`]
- Hosting guidance for long-running Python services: "use `ClaudeSDKClient` to hold a session open across turns". Python has no equivalent of TypeScript's `startup()` or `prewarm()`. — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting); [Session storage](https://code.claude.com/docs/en/agent-sdk/session-storage)

### Inferences
- For a backend worker running one bounded agent job (for example, draft one email with structured output), `query()` is the right default. It gives isolation per job, guaranteed teardown, and no shared state.
- For server-initiated cancellation (user cancels, or a job deadline passes), `query()` offers only task cancellation of the iterating coroutine, which tears the process down via `aclose()`. `ClaudeSDKClient.interrupt()` is the graceful path: it yields a final `ResultMessage` with cost.
- Wall-clock timeouts are your job. Wrap the iteration in `asyncio.timeout()` / `anyio.fail_after()`, because the SDK has no session timeout.
- A `ClaudeSDKClient` must be created, used and closed inside one task or task group. Do not share it across request handlers.

### Gaps
- Whether cancelling a `query()` iteration still yields a final cost record is UNVERIFIED. It probably does not, so cost for a cancelled run must come from per-step `AssistantMessage.usage`.

---

## 3. `ClaudeAgentOptions`: fields that matter for a production backend

### Takeaway
All 50 fields are verified from the installed dataclass. The defaults carry important traps for a backend. `system_prompt=None` sends `--system-prompt ""` (an empty prompt, not Claude Code's preset). `setting_sources=None` loads all filesystem settings. `tools=None` leaves the CLI default toolset.

### Cited Findings (types and semantics from source docstrings, [src: types.py L2430-2918], unless noted)
**Prompt and model**
- `system_prompt: str | SystemPromptPreset | SystemPromptCustom | SystemPromptFile | None = None`.
  - Preset form: `{"type":"preset","preset":"claude_code","append"?,"exclude_dynamic_sections"?,"snapshot"?}`.
  - Custom form: `{"type":"custom","prompt","snapshot"?}`.
  - File form: `{"type":"file","path"}`.
  - **`None` sends `--system-prompt ""`**. [src: subprocess_cli.py L578-579]
  - A preset without `append` adds no flag, so the CLI default is used.
  - `exclude_dynamic_sections` strips cwd, memory and git status so the prompt can be cached across users.
  - `snapshot` (CLI ≥2.1.257) freezes the first recorded prompt across resumes.
- `model: str | None` (e.g. `"claude-sonnet-5"`, `"claude-opus-5"` per the docstring). `fallback_model: str | None` means "Fallback model to use if the primary model fails or is unavailable".
- `effort: Literal["low","medium","high","xhigh","max"] | None`. The docstring says "high" is the default and "xhigh" falls back to "high" on unsupported models. The docs say that if effort is unset, "Claude Code resolves the effort level itself". — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)
- `thinking: {"type":"adaptive","display"?} | {"type":"enabled","budget_tokens":N,"display"?} | {"type":"disabled"}`. `display` is `"summarized"` or `"omitted"`. `max_thinking_tokens` is deprecated, and on newer models it acts as on/off.
- `betas: list[Literal["context-1m-2025-08-07"]]`.

**Limits**
- `max_turns: int | None`: maximum turns before the result is `error_max_turns`.
- `max_budget_usd: float | None`: maximum spend before the result is `error_max_budget_usd`.
- `task_budget: {"total": int} | None`: an API-side token budget, sent as `output_config.task_budget` with beta `task-budgets-2026-03-13`. It makes the model aware of the remaining tokens so it can pace itself. It is passed as `--task-budget`.

**Tools and permissions**
- `tools: list[str] | {"type":"preset","preset":"claude_code"} | None`. `[]` gives `--tools=` and disables all built-ins. [src: subprocess_cli.py L607]
- `allowed_tools: list[str]`: auto-approved without prompting. Unlisted tools remain available.
- `disallowed_tools: list[str]`: removed from context entirely.
- `permission_mode: "default"|"acceptEdits"|"plan"|"bypassPermissions"|"dontAsk"|"auto"`. `"dontAsk"` means "Don't prompt for permissions; deny if not pre-approved".
- `can_use_tool: CanUseTool | None`. It is invoked only when the rules evaluate to "ask". It is not invoked for calls already allowed by `allowed_tools` or the mode. A `CanUseToolShadowedWarning` is emitted if it is shadowed.
- `permission_prompt_tool_name: str | None`.
- Docs for `default` mode: "no callback means deny". For `dontAsk`: "Every call that would otherwise prompt is denied". — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)

**MCP and extensions**
- `mcp_servers: dict[str, McpServerConfig] | str | Path`. The config types are stdio, sse, http, and sdk (in-process).
- `strict_mcp_config: bool = False`: passes `--strict-mcp-config`, which ignores `.mcp.json`, user and plugin servers.
- `agents: dict[str, AgentDefinition] | None`. `AgentDefinition` fields: description, prompt, tools, disallowedTools, model, skills, memory, mcpServers, initialPrompt, maxTurns, background, effort, permissionMode.
- `skills: list[str] | "all" | None`. `None` means no SDK auto-configuration (CLI defaults still apply). `[]` hides all skills. This is "a context filter, not a sandbox".
- `plugins: list[{"type":"local","path"}]`.
- `hooks: dict[HookEvent, list[HookMatcher]] | None`. Multiple matchers for one event are dispatched concurrently.

**Environment and filesystem**
- `setting_sources: list["user","project","local"] | None`. `None` loads all sources. `[]` is SDK isolation mode, "for example when `cwd` may be untrusted: project settings can run hooks". It must include `"project"` to load CLAUDE.md.
- `cwd: str | Path | None`.
- `add_dirs: list`.
- `env: dict[str,str]`.
- `settings: str | None` (a path or inline JSON).
- `sandbox: SandboxSettings | None`.
- `cli_path`.
- `extra_args: dict[str, str|None]`.
- `max_buffer_size`.
- `stderr: Callable[[str],None]`. `debug_stderr` is deprecated and ignored.
- `user: str | None`.
- `client_app: str | None` (User-Agent identifier).

**Sessions**
- `continue_conversation`, `resume`, `session_id` (a UUID you choose, which cannot be combined with resume or continue unless `fork_session` is set), `fork_session`, `resume_session_at`, `resume_drops_turn`.
- `session_store`, `session_store_flush: "batched"|"eager"` (default batched: flush once per turn, or when the buffer passes 500 entries or 1 MiB), `load_timeout_ms=60000`.
- `enable_file_checkpointing`.

**Stream shape**
- `include_partial_messages`: emit `StreamEvent`s.
- `include_hook_events`: emit `HookEventMessage`s.
- `forward_subagent_text`.
- `verbatim_prompts`: no `@path` expansion or slash-command dispatch. Use it when the prompt contains third-party text. Requires CLI ≥2.1.248.
- `output_format: dict | None`.

**Multi-tenant isolation recipe (docs)**
- Use `setting_sources=[]`, `env={"CLAUDE_CONFIG_DIR": per_tenant_dir, "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1"}`, a per-tenant `cwd`, and a separate store prefix for each tenant. "Auto memory... loads into the system prompt regardless of `settingSources`". — [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)

### Inferences
- The project already uses `tools=[]`, `permission_mode="dontAsk"`, `strict_mcp_config=True`, `setting_sources=["project"]` and `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`. This matches the hardened pattern.
- Consider `verbatim_prompts=True`, because prompts embed lead or company text that the end user did not type. Without it, an `@/path` in scraped content could make the CLI read a local file.
- Set `system_prompt` explicitly. Leaving it as `None` silently gives an empty system prompt.

### Gaps
- The exact default model, and the default effort when unset, depend on the CLI and account. They are not determinable from the SDK source (UNVERIFIED).

---

## 4. Message types

### Takeaway
The iterator yields a union of 7 classes: `UserMessage | AssistantMessage | SystemMessage | ResultMessage | StreamEvent | RateLimitEvent | ConversationResetMessage`. `SystemMessage` has typed subclasses (`TaskStarted`, `TaskProgress`, `TaskNotification`, `TaskUpdated`, `MirrorError`, `HookEvent`). Unknown wire types are skipped, not raised.

### Cited Findings (all [src: types.py L1424-1966] unless noted)
- `UserMessage(content: str | list[ContentBlock], uuid, parent_tool_use_id, tool_use_result: dict|None, origin)`. Tool results arrive as UserMessages.
- `AssistantMessage(content: list[ContentBlock], model, parent_tool_use_id, error, usage: dict|None, message_id, stop_reason, session_id, uuid, user_message_uuid, user_message_uuids)`. `error` is one of `"authentication_failed"|"billing_error"|"rate_limit"|"invalid_request"|"server_error"|"unknown"`.
- Content blocks: `TextBlock`, `ThinkingBlock`, `ToolUseBlock`, `ToolResultBlock`, `ServerToolUseBlock`, `ServerToolResultBlock`.
- `SystemMessage(subtype: str, data: dict)`. For `subtype=="init"`, `data` follows `SystemInitData`, whose keys include uuid, session_id, agents, betas, claude_code_version, cwd, tools, mcp_servers, model, slash_commands, output_style, skills, plugins, fast_mode_state and capabilities. Other subtypes include `compact_boundary`, `informational`, `worker_shutting_down` ([Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)), and `mirror_error`.
- `TaskStartedMessage`, `TaskProgressMessage` (with `usage: TaskUsage{total_tokens, tool_uses, duration_ms}`), `TaskNotificationMessage` (`status` is completed, failed or stopped) and `TaskUpdatedMessage` (`patch`, `status`) cover subagent and background tasks. The terminal statuses are `{"completed","failed","stopped","killed"}`.
- `StreamEvent(uuid, session_id, event: dict (raw Anthropic stream event), parent_tool_use_id, ...)` is emitted only with `include_partial_messages=True`.
- `RateLimitEvent(rate_limit_info: RateLimitInfo, uuid, session_id)`. `RateLimitInfo` fields:
  - `status`: "allowed", "allowed_warning" or "rejected"
  - `resets_at`
  - `rate_limit_type`: five_hour, seven_day, seven_day_opus, seven_day_sonnet or overage
  - `utilization` (0-1)
  - `overage_status`, `overage_resets_at`, `overage_disabled_reason`
  - `raw`
  - It is emitted "whenever the rate limit status transitions".
- `ConversationResetMessage(new_conversation_id, uuid, session_id)` arrives after `/clear` and similar commands. It resets the running cost totals.
- `MessageParseError` is raised for malformed known types. Unknown types log "Skipping unknown message type" and return None. — [src: _internal/message_parser.py L400]
- "A small number of trailing system events, such as `prompt_suggestion`, can arrive after [the ResultMessage], so iterate the stream to completion rather than breaking on the result." — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)

### ResultMessage fields [src: types.py L1766-1826]
`subtype: str, duration_ms: int, duration_api_ms: int, is_error: bool, num_turns: int, session_id: str, stop_reason: str|None, total_cost_usd: float|None, usage: dict|None, result: str|None, structured_output: Any, model_usage: dict[str, ModelUsage]|None, permission_denials: list|None, deferred_tool_use: DeferredToolUse(id,name,input)|None, errors: list[str]|None, api_error_status: int|None, uuid, terminal_reason: str|None, origin, user_message_uuid, user_message_uuids`.
- `ModelUsage` (camelCase, passed through verbatim): `inputTokens, outputTokens, cacheReadInputTokens, cacheCreationInputTokens, webSearchRequests, costUSD, contextWindow, maxOutputTokens, canonicalModel?, provider?`.
- `api_error_status` is the HTTP status (e.g. 429/500/529) "when `is_error` is True and `subtype` is 'success'" (CLI ≥2.1.110).
- `terminal_reason` examples: "completed", "max_turns", "aborted_streaming", "aborted_tools", "api_error" (the last from the ResultError docstring, [src: _errors.py]).
- `deferred_tool_use` is set when a PreToolUse hook returned `"defer"`. The run stops so the caller can decide whether to resume.
- Subtypes in the docs: `success`, `error_max_turns`, `error_max_budget_usd`, `error_during_execution`, `error_max_structured_output_retries`. "The `result` field... is only present on the `success` variant". "All result subtypes carry `total_cost_usd`, `usage`, `num_turns`, and `session_id`". — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop). All four error strings occur in the bundled CLI binary (string scan of `_bundled/claude.exe`).
- `stop_reason` values: `end_turn`, `max_tokens`, `refusal`. It is `null` on a synthesized crash result. — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)

### Inferences
- `subtype == "success"` is not enough on its own. Also check `is_error is False`, because an API error on the last turn yields `success` with `is_error=True` and `api_error_status`.
- `permission_denials` is typed `list[Any]`. Its element shape is not modelled in Python (likely `{tool_name, tool_use_id, tool_input}` as in TS, UNVERIFIED).

### Gaps
- There is no exhaustive enum of `terminal_reason` values in the Python source.

---

## 5. Structured outputs

### Takeaway
Pass `output_format={"type":"json_schema","schema": <JSON Schema dict>}`. The SDK forwards only `schema` as `--json-schema '<json>'`. The CLI injects a `StructuredOutput` tool, validates each call against the schema with draft-07, and re-prompts when validation fails. The validated object is in `ResultMessage.structured_output`. If retries run out, the subtype is `error_max_structured_output_retries`, and `query()` then raises `ResultError`.

### Cited Findings
- Only `type == "json_schema"` is recognised. Any other `type` is silently ignored (no flag is sent). — [src: subprocess_cli.py L820-829]
- "the SDK validates the output against it, re-prompting on mismatch". "When the agent finishes, the result message includes a `structured_output` field with validated data". — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- "The SDK validates schemas with JSON Schema draft-07, so schemas that declare a newer version are rejected." Pydantic `.model_json_schema()` is the documented Python path. — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- "A schema that isn't valid JSON Schema fails the run at startup with an error naming the problem. Before v2.1.205, an invalid schema was silently ignored". The `format` keyword is accepted but not enforced. — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs) (the bundled CLI 2.1.337 is newer than 2.1.205)
- The stream carries `tool_use` blocks named `StructuredOutput`, plus tool results reading "Structured output provided successfully" or carrying `is_error: true` on mismatch. "Read the validated data from `structured_output` on the result message rather than from a `tool_use` block". — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- Failure can also come from "a model fallback [that] can retract an already-completed output mid-stream". "Check the `errors` list... to tell the two causes apart". — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- "Treat a result as a failure when the result's `is_error` is `true` or `structured_output` is absent". — [Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- The retry limit is configurable through the `MAX_STRUCTURED_OUTPUT_RETRIES` env var, which appears in the bundled CLI's env-var table (string scan of `_bundled/claude.exe`). The default value is UNVERIFIED.
- With `output_format`, "a kept turn ends on entries *after* its last assistant message, so forking at the assistant UUID is refused by design" (this applies to `resume_drops_turn`). — [src: types.py]

### Inferences
- Re-validate on your side with Pydantic `model_validate(structured_output)` as defence in depth. The docs' own example does this.
- `StructuredOutput` counts as a tool call. A strict `max_turns` must allow for it, plus retries.

### Gaps
- The default number of structured-output retries is not documented and could not be found in readable source.

---

## 6. Sessions: ids, resume, fork, store, on-disk transcripts

### Takeaway
Every run gets a session UUID (read it from `ResultMessage.session_id` or `SystemMessage(init).data["session_id"]`). The CLI always writes a JSONL transcript to `$CLAUDE_CONFIG_DIR/projects/<sanitized-cwd>/<session-id>.jsonl` (default `~/.claude/projects/`). Python has **no `persist_session` option**. To keep transcripts off persistent disk, point `CLAUDE_CONFIG_DIR` at a temp directory per run and delete it afterwards. The docs also suggest `CLAUDE_CODE_SKIP_PROMPT_HISTORY`. Use a `session_store` mirror if resume across hosts is needed.

### Cited Findings
- The sessions module "Scans ~/.claude/projects/<sanitized-cwd>/ for .jsonl session files". The config dir respects `CLAUDE_CONFIG_DIR`, including a value passed in `options.env`. — [src: _internal/sessions.py L3, L123-141]
- "replace every non-alphanumeric character in the absolute working directory with `-`... exceeds 200 characters, Claude Code truncates the name and appends a hash". `CLAUDE_CODE_PROJECT_DIR_NAME` overrides the folder name (Python SDK ≥0.2.140). — [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions)
- Choose an approach: "Stateless task, don't want anything written to disk: Set `persistSession: false` (TypeScript only)... In Python, set `CLAUDE_CODE_SKIP_PROMPT_HISTORY` in the `env` option to suppress transcript writes instead." — [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions). Confirmed: the installed source has no persist option (grep found no `persist_session`), and the env-var name occurs in the bundled binary (13 occurrences).
- The CLI has a `--no-session-persistence` flag, but its own help text says it "only works with --print". The SDK does not pass `--print` (grep of `subprocess_cli.py`), so passing it through `extra_args` would probably fail. UNVERIFIED, not tested.
- "Fresh session... the local transcript under your config directory outlives the run... If you don't want a fresh session to leave a transcript on local disk, set `CLAUDE_CONFIG_DIR` to a new, private temp directory in `options.env`." Caveat: with a temp config dir, claude.ai login or `apiKeyHelper` auth fails with `Not logged in`. Use `ANTHROPIC_API_KEY` in env instead. — [Session storage](https://code.claude.com/docs/en/agent-sdk/session-storage)
- Local transcripts are swept by the `cleanupPeriodDays` setting. — [src: types.py SessionStore docstring]
- Options:
  - `continue_conversation` resumes the most recent session in cwd.
  - `resume=<id>` loads that session.
  - `fork_session=True` with `resume` creates a new ID and leaves the original unchanged.
  - `session_id=<uuid>` sets your own ID for a new session.
  - `resume_session_at` / `resume_drops_turn` truncate when branching. A refusal surfaces as `ProcessError` containing "Resume rejected by --resume-drops-turn:".
  - [src: types.py]; [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions)
- Resume across directories searches beyond the cwd project (CLI ≥2.1.223), but "Same machine only: the session file still needs to exist on the current machine." — [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions)
- `SessionStore` protocol: `append(key, entries)` and `load(key)` are required. `list_sessions`, `list_session_summaries`, `delete` and `list_subkeys` are optional. "The subprocess still writes to local disk under `CLAUDE_CONFIG_DIR`; the adapter receives a secondary copy."
  - Batches arrive about every 100 ms. Treat `uuid` as an idempotency key.
  - Failures are retried for 3 attempts in total, then surface as `MirrorErrorMessage` (non-fatal).
  - "The SDK never deletes from your store" unless you call `delete_session_via_store()`.
  - [src: types.py L2066-2198]
- When you resume with a store, the SDK loads the transcript before spawn, writes it into a temp `CLAUDE_CONFIG_DIR` (copying credentials and `.claude.json` only, in Python), and deletes it at run end. "the store holds the only durable copy". — [Session storage](https://code.claude.com/docs/en/agent-sdk/session-storage); [src: client.py `connect`, _internal/client.py]
- Validation before spawn: `session_store` combined with `enable_file_checkpointing` raises `ValueError`. `continue_conversation` with a store that lacks `list_sessions` (and no `resume`) raises `ValueError`. — [src: _internal/session_store_validation.py]
- `InMemorySessionStore` ships for testing. `claude_agent_sdk.testing.run_session_store_conformance(factory)` checks adapters. Store helpers: `list_sessions_from_store`, `get_session_messages_from_store`, `fork_session_via_store`, `delete_session_via_store`, and others. The local helpers are `list_sessions`, `get_session_info`, `get_session_messages`, `rename_session`, `tag_session`, `delete_session` and `fork_session`. — [src: __init__.py `__all__`]; [Session storage](https://code.claude.com/docs/en/agent-sdk/session-storage)
- The store's `project_key` encodes cwd, so "resume from a `cwd` matching the original run's". — [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions)

### Inferences
- For a stateless backend whose jobs never resume, the cleanest approach is a per-job temp `CLAUDE_CONFIG_DIR` plus `ANTHROPIC_API_KEY` in `env`, with the directory removed in `finally`. This also isolates `~/.claude.json` between jobs. If you want to keep transcripts for audit, add a `session_store` that writes to your DB.
- Persist outputs (structured_output, cost) as application state rather than relying on resume. The docs recommend this: "Don't rely on session resume".

### Gaps
- That `CLAUDE_CODE_SKIP_PROMPT_HISTORY` fully suppresses the `projects/*.jsonl` transcript (rather than just prompt history) rests on the docs' statement. It was not tested.

---

## 7. Cost, usage, budget, rate limits

### Takeaway
`total_cost_usd` and `model_usage[*].costUSD` are client-side estimates from a price table bundled in the CLI. They are not billing data. `max_budget_usd` is checked after each model response, so spend can overshoot by one response plus any subagents still running. `usage` excludes subagents, while `total_cost_usd` and `model_usage` include them. `task_budget` is a separate, model-visible token budget.

### Cited Findings
- "The `total_cost_usd` and `costUSD` fields are client-side estimates, not authoritative billing data. The SDK computes them locally from a price table bundled at build time... Don't bill end users or trigger financial decisions from these fields." — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- Field scope: `usage` excludes subagents. `total_cost_usd` and `model_usage` include them. "Use `modelUsage`, or `model_usage` in Python, for whole-tree token accounting". — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- Per-step `AssistantMessage.usage` is shared across the messages of one API response (deduplicate by `message_id`). "Per-step `output_tokens` is a placeholder", so read output tokens from the result. — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- A resumed session's results include the session's earlier spend (CLI ≥2.1.277), so do not sum across resumes. Independent calls should be summed. — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- "`max_budget_usd` counts only the call's own spend: totals restored from a resumed session don't count against it, and a `/clear` starts the budget over." — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- Budget headroom: "The response that reaches the cap still completes... Spend can therefore pass the cap by up to the cost of that one response, plus anything that subagents still running at that moment spend". The budget covers subagents. Once it is reached, "spawning another subagent fails with `Budget limit reached`" (CLI ≥2.1.217). — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)
- On `error_max_budget_usd`, "`usage` leaves out the response that crossed the budget, while `total_cost_usd` and `modelUsage` include it". On `error_during_execution` after a crash, "every cost field may be zeroed". — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- `max_turns` counts "each turn with tool calls, plus one for the final text-only response". There is no default limit for turns or budget. — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)
- Prompt caching is automatic. The default TTL is 5 min with an API key. Set `ENABLE_PROMPT_CACHING_1H=1` in env for 1 h (higher write cost). The usage keys are `cache_creation_input_tokens` and `cache_read_input_tokens`. — [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- `task_budget={"total": N}` is sent as `--task-budget N`, which maps to API `output_config.task_budget` with beta `task-budgets-2026-03-13`. — [src: types.py TaskBudget; subprocess_cli.py L637-642]
- `RateLimitEvent` / `RateLimitInfo` are described in section 4. The type comment links the Claude Code rate-limits doc, and the `five_hour` / `seven_day*` windows are subscription-plan windows. — [src: types.py L1848-1893]

### Inferences
- `RateLimitEvent` reflects subscription-style windows. With an API key, 429s more likely surface as `AssistantMessage.error == "rate_limit"` and/or a result with `api_error_status=429` (UNVERIFIED, since no live run was possible).
- For a production budget guard, set `max_budget_usd` below the hard cap to leave headroom. Record `total_cost_usd` and `model_usage` from every ResultMessage, including errors.

### Gaps
- What happens when a run exceeds `task_budget` (whether the model is cut off or only advised) is not documented in Python sources. UNVERIFIED.

---

## 8. Errors and exception classes

### Takeaway
The hierarchy is: `ClaudeSDKError` is the base. `CLIConnectionError` sits under it, with `CLINotFoundError` as its subclass. `ProcessError` also sits under the base, with `ResultError` as its subclass. `CLIJSONDecodeError` and `MessageParseError` sit directly under the base. The key behaviour: when the CLI emits an error result, the SDK **first yields the `ResultMessage`, then raises `ResultError`** on the next iteration, carrying subtype, errors, terminal_reason and api_error_status.

### Cited Findings (all [src: _errors.py] unless noted)
- `ClaudeSDKError(Exception)` is the base.
- `CLIConnectionError` is "unable to connect to Claude Code". It is raised for:
  - write when not ready or process dead
  - "Not connected. Call connect() first."
  - settings that cannot be loaded
  - "Failed to start Claude Code: ..."
  - [src: subprocess_cli.py L247-252, L522, L950-959, L1114-1150; client.py]
- `CLINotFoundError(CLIConnectionError)` means no CLI was found, or the `cli_path` does not exist. — [src: subprocess_cli.py L358-369, L955]
- `ProcessError(message, exit_code, stderr)` is raised when the CLI exits non-zero: "Command failed with exit code N", where `stderr` is the placeholder "Check stderr output for details". Use the `stderr` callback option to capture the real stderr. — [src: subprocess_cli.py L1203-1209]
- `ResultError(ProcessError)` has attributes `subtype, errors, result, api_error_status, terminal_reason, session_id, data, exit_code`. It replaces the bare ProcessError when the last frame was an `is_error: true` result. The docstring's example branches on `terminal_reason == "api_error"` (retry) and `subtype == "error_max_turns"`. It is picklable. — [src: _errors.py; _internal/query.py L566-590]
- `CLIJSONDecodeError(line, original_error)` is raised for undecodable stdout or for exceeding `max_buffer_size`. A truncated trailing line at EOF is dropped silently. — [src: subprocess_cli.py L1158-1191]
- `MessageParseError(message, data)` is raised for a malformed known message type. — [src: _internal/message_parser.py]
- Typed exceptions travel through the message stream as `{"type":"error","exception":exc}` and are re-raised unchanged by `receive_messages()`. Otherwise the SDK raises a bare `Exception(text)`. Control-request timeouts are a bare `Exception("Control request timeout: ...")`. — [src: _internal/query.py L600-607, L1196-1200, L806]
- `ValueError` is raised before spawn for bad session_store combinations, and for malformed skill names at connect. — [src: session_store_validation.py; types.py skills docstring]
- Docs: "A single-shot `query()` call yields the final result message, then raises an error that includes the failure text, such as `Reached maximum number of turns`. The raise is intentional." — [Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)

### Inferences
- Production pattern:
  - Capture the `ResultMessage` inside the loop.
  - Wrap the loop in `try/except ResultError` and treat that exception as expected (the result has already been recorded).
  - Treat `CLINotFoundError` / `CLIConnectionError` as deployment errors (no result, no cost).
  - Treat `ProcessError` with no prior result as a crash.
  - Retry only on `terminal_reason == "api_error"` or a retryable `api_error_status` (429/500/529).
- Always set the `stderr=` callback to log CLI stderr. The ProcessError text does not contain it.

### Gaps
- The full set of `terminal_reason` values and their mapping to subtypes is not enumerated in the source or the fetched docs.

---

## Cross-check against existing project notes (backend/docs/agent-sdk-notes.md)
The existing notes are accurate for 0.2.190: the field list, permission modes, the `output_format` shape, the ResultMessage fields and the 1 GiB per session figure all match. Additions from this research that the notes lack:
1. `system_prompt=None` gives an empty system prompt.
2. Error results are yielded and then raised as `ResultError`.
3. `success` can coexist with `is_error=True`.
4. Python has no `persist_session`, so use a temp `CLAUDE_CONFIG_DIR` or `CLAUDE_CODE_SKIP_PROMPT_HISTORY`.
5. Cost is a client-side estimate and the budget can overshoot.
6. `verbatim_prompts` guards against `@path` expansion from third-party text.
7. There is no session timeout, so wrap calls in your own deadline.
8. `max_buffer_size` defaults to 1 MiB.
