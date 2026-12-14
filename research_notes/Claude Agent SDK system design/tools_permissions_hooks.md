# Claude Agent SDK (Python, claude-agent-sdk 0.2.190): custom tools, permissions, hooks

Scope: how a Python backend gives an agent custom in-process tools and decides, in code, what the agent may do. Ground truth is the installed package at `backend/.venv/Lib/site-packages/claude_agent_sdk/` (SDK `0.2.190`, bundled CLI `2.1.337` per `_cli_version.py`, `mcp` package `2.3.0`). Docs were read on 2026-12-09. Where they differ from the source, these notes say so.

Source shorthand used below:
- `SRC:__init__.py` = `claude_agent_sdk/__init__.py` (holds `tool`, `create_sdk_mcp_server`, `_build_input_schema`, `run_tool`)
- `SRC:types.py` = `claude_agent_sdk/types.py`
- `SRC:query.py` = `claude_agent_sdk/_internal/query.py`
- `SRC:subprocess_cli.py` = `claude_agent_sdk/_internal/transport/subprocess_cli.py`
- `PROBE` = local scripts run in the scratchpad against the installed package (no API calls). They built schemas, ran the in-process MCP `tools/call` handler directly, and built the CLI argv.

Local source paths are cited as file and line ranges because they have no URL. Doc URLs are given in full.

---

## 1. Custom tools (`@tool`, `create_sdk_mcp_server`, naming, schemas, errors, concurrency, per-run context)

### Takeaway
A custom tool is an `async def handler(args: dict) -> dict` wrapped by `@tool(name, description, input_schema, annotations=None)` and put into `create_sdk_mcp_server(name, version, tools)`. You pass the server in `mcp_servers={"<key>": server}`, and the model sees the tool as `mcp__<key>__<tool>`. The SDK checks arguments against the JSON Schema before your handler runs. Unknown tools, invalid input and exceptions all come back to the model as `isError` results, so they never crash the run. The handler gets only `args`: no tool_use_id and no context object. Per-run context therefore has to come through closures or factories.

### Cited Findings

**Decorator and handler shape**
- Signature: `tool(name: str, description: str, input_schema: type | dict[str, Any], annotations: mcp.types.ToolAnnotations | None = None)`. It returns an `SdkMcpTool(name, description, input_schema, handler, annotations)` dataclass. — SRC:__init__.py L267-361
- Docstring rules: "The tool function must be async", it "receives a single dict argument with the input parameters", "Arguments are validated against the input schema before the function is called; invalid input is reported back to Claude as an error result", "Errors can be indicated by including "is_error": True in the response; an exception raised by the function is reported the same way". — SRC:__init__.py L342-348
- Return shape: `{"content": [ {type:"text",text}|{type:"image",data,mimeType}|{type:"resource_link",...}|{type:"resource",resource:{text|blob}} ], "is_error": bool}`. `run_tool` builds the MCP result with only `{"content": _convert_tool_content(result.get("content", [])), "isError": result.get("is_error", False)}`. — SRC:__init__.py L631-639
- Content conversion: `text` and `image` pass through. `resource_link` is flattened to text (name/uri/description). A text `resource` is flattened to its text. A binary `resource` and any unknown block type (including `audio`) are **dropped with a logged warning**. — SRC:__init__.py L477-514; the docs agree: "in Python, the SDK drops audio blocks from the tool result and logs a warning" and the Python SDK "drops binary resources" — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- **`structuredContent` is not supported for in-process Python tools.** "The Python `@tool` decorator forwards only `content` and `is_error` from the handler's return dict. To return `structuredContent` from Python, run a standalone MCP server" — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools). PROBE confirmed: a handler that returned `structuredContent` produced a result without it.
- **Gotcha (PROBE-verified):** the handler key must be snake_case `is_error`. A handler that returned the camelCase `"isError": True` came out as `isError: False`, because the SDK reads only `result.get("is_error", False)`. The docs table says "Return `isError: true` to compose the message", but that spelling applies to TypeScript. The Python examples on the same page use `"is_error": True`. — SRC:__init__.py L637; [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)

**Errors (PROBE-verified exact outputs)**
- When the handler raises `RuntimeError("boom")`, the model gets `{"content":[{"type":"text","text":"boom"}],"isError":true}`. That is `str(e)` only, with no exception type and no traceback. — SRC:__init__.py L640-641 (`except Exception as e: return _tool_error_result(str(e))`); PROBE
- When the arguments fail the schema, the model gets `"Input validation error: 'no' is not of type 'integer'"` with `isError: true`, and the handler is not called. Validation uses `jsonschema.validate`. — SRC:__init__.py L628-633; PROBE
- When the tool name is unknown, the model gets `"Tool 'zz' not found"` with `isError: true`. — SRC:__init__.py L626-627; PROBE
- "A handler error doesn't stop the agent loop ... Claude can retry, try a different tool, or explain the failure." — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- Errors at the SDK/transport level, such as an unknown server name, come back as a JSON-RPC error (`-32601 "Server '<name>' not found"`, or `-32603` with the exception text). — SRC:query.py L808-837

**Input schema formats** (`_build_input_schema`, SRC:__init__.py L433-456; `_python_type_to_json_schema` L364-414)
1. **Simple dict `{"name": type}`**: every key goes into `required`. Type mapping: `str→string`, `int→integer`, `float→number`, `bool→boolean`, `list[X]→array(items)`, `dict→object`, `Union→anyOf`, and a nested TypedDict becomes an object. Any **unknown type falls back to `{"type":"string"}`**. `Annotated[T, "desc"]` adds a `description`.
   - **Gotcha (PROBE-verified):** `{"y": str | None}` becomes `{"type":"string"}`, and `y` stays in `required`. A call with `y: None` is rejected with "None is not of type 'string'", because `Optional` strips `None` instead of making the field optional. The docs say: "the dict schema requires every key. Use the JSON Schema form, leave the parameter out of `required`" — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
2. **TypedDict class**: `required` comes from `__required_keys__`, so `NotRequired[...]` fields are optional (PROBE: `{"a": int, "b": NotRequired[str]}` gives `required: ["a"]`). `Annotated` descriptions work here too.
3. **Full JSON Schema dict**: a dict with a string `"type"` and a `"properties"` key is passed through unchanged. Use this form for `enum`, `minimum`/`maximum`, optional fields, nested objects and `additionalProperties: false`. The docs say: "the dict schema doesn't support enums, so the full JSON Schema dict is required" — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- Anything else gives an empty object schema `{"type":"object","properties":{}}`. — SRC:__init__.py L455-456

**Annotations**
- `claude_agent_sdk.ToolAnnotations` subclasses `mcp.types.ToolAnnotations` and accepts both spellings (`readOnlyHint` and `read_only_hint`). It adds `maxResultSizeChars`, which is sent in `_meta["anthropic/maxResultSizeChars"]` and is "the size, in characters, up to which Claude Code keeps this tool's result inline instead of persisting it to a file". — SRC:__init__.py L213-264, L458-468
- `readOnlyHint` (default false) "Controls whether the tool can be called in parallel with other read-only tools". `destructiveHint` defaults to true. "Annotations are metadata, not enforcement." — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- The `permission_policy: always_ask/always_deny` per-tool field is **TypeScript-only** ("The field is TypeScript-only and requires Agent SDK v0.3.301 or later"). The Python 0.2.190 `create_sdk_mcp_server` has no such parameter (SRC:__init__.py L517). — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)

**Server and naming**
- `create_sdk_mcp_server(name, version="1.0.0", tools=None) -> McpSdkServerConfig{"type":"sdk","name":name,"instance":mcp.server.Server}`. It runs in-process over an in-memory MCP transport. — SRC:__init__.py L517-655
- **The tool prefix comes from the `mcp_servers` dict key, not from the server's `name` argument.** The transport sends `{"mcpServers": {<key>: {"type":"sdk","name":<name>}}}` to the CLI, and the SDK routes calls by key. PROBE: `mcp_servers={"crm": create_sdk_mcp_server("my srv", ...)}` produced `--mcp-config {"mcpServers": {"crm": {"type": "sdk", "name": "my srv"}}}`. — SRC:subprocess_cli.py L698-728; SRC client.py L174
- Docs: "`mcp__{server_name}__{tool_name}`, where `{server_name}` is the key you give the server in `mcpServers`. If the key contains characters such as `.` or spaces, replace them with `_`." Wildcard: `mcp__weather__*`. — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- **Doc bug in the installed source:** the docstring example in `create_sdk_mcp_server` shows `allowed_tools=["add", "multiply"]` with `mcp_servers={"calc": calculator}`. Under the naming rule above those names should be `mcp__calc__add` and `mcp__calc__multiply`. — SRC:__init__.py L555-558
- Tool search "is on by default and defers SDK MCP tools: Claude sees each tool's name in a compact list and loads its full schema on demand." — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- `strict_mcp_config=True` maps to `--strict-mcp-config`: "only use MCP servers passed via mcp_servers, ignoring ... project .mcp.json, user/global settings, plugin-provided servers". — SRC:types.py (ClaudeAgentOptions.strict_mcp_config)

**Async and concurrency**
- Each incoming control request (`can_use_tool`, `hook_callback`, `mcp_message`) is handled in its own spawned task (`self.spawn_task(self._handle_control_request(request))`). Tool handlers, hooks and permission callbacks can therefore run concurrently within one session. — SRC:query.py L434, L631
- Multiple hook matchers on one event "are dispatched **concurrently** by the CLI". — SRC:types.py (ClaudeAgentOptions.hooks docstring)
- Parallel tool calls happen for tools marked `readOnlyHint: true`. — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)

**Per-run context injection**
- The handler receives only `args` (`Callable[[T], Awaitable[dict]]`). Neither the tool_use_id nor a context object is passed. — SRC:__init__.py L267-274, L634
- The docs pattern is to close over application state: the "Server with application state access" example captures a `store` object, and the notes say "Tools have direct access to your application's variables and state". — SRC:__init__.py L565-578

### Inferences
- For per-run context (DB session factory, workspace id, task id), build the tools and the server inside a factory function on each run. For example, `def build_server(ctx) -> McpSdkServerConfig:`, with `@tool` handlers defined inside it that close over `ctx`. Give each `ClaudeSDKClient` its own server instance. Do not use module-level globals, because handlers for different runs can be in flight concurrently in the same process.
- Since handlers run concurrently, do not share a single SQLAlchemy `AsyncSession` across tool calls. Open a session per handler call from a closed-over session factory.
- Use a full JSON Schema with `additionalProperties: false`, `enum` and bounds for any tool that has side effects. The SDK's `jsonschema.validate` then acts as a first, code-enforced input gate before your handler runs. Still re-validate business rules inside the handler, because schema validation can't express all of them.
- Catch exceptions yourself and return a composed `is_error` message. Otherwise raw `str(e)` reaches the model, and it may contain internal details such as SQL text or paths.
- To correlate a tool call with audit rows, use the `tool_use_id` from `PreToolUse`/`PostToolUse` hook inputs. The handler never sees it.

### Gaps
- Whether the CLI caps how many SDK-MCP tool calls run in parallel is UNVERIFIED. No limit was found in the Python source.
- With `tools=[]` and tool search on by default, it is UNVERIFIED whether `ToolSearch` stays available so that deferred MCP tools can still load. The docs say `tools: []` leaves "Claude can only use your MCP tools", but they don't mention ToolSearch. This needs a live smoke test.
- Whether `ToolAnnotations` changes permission decisions in `dontAsk`/`default` mode is UNVERIFIED. The docs only tie them to parallelism and to the auto/plan classifier.

---

## 2. Disabling built-in tools (`tools` vs `disallowed_tools`, built-in list, presets)

### Takeaway
`tools=[]` emits `--tools=` and removes **every** built-in tool from the model's context. MCP tools are not affected. `disallowed_tools=["X"]` with a bare name also removes tool X from context. A scoped entry like `"Bash(rm *)"` keeps the tool and denies only matching calls. The only preset is `{"type":"preset","preset":"claude_code"}`, which maps to `--tools default`.

### Cited Findings
- `tools: list[str] | ToolsPreset | None`. "`[]` (empty list) — Disable all built-in tools." "`{"type": "preset", "preset": "claude_code"}` — Use all default Claude Code tools." `ToolsPreset.preset: Literal["claude_code"]` is the only preset. — SRC:types.py L100-105 and the ClaudeAgentOptions.tools docstring
- Transport: an empty list "gives "--tools=", which disables all tools". The preset maps to `--tools default`. `None` emits no flag, which leaves the CLI default set. — SRC:subprocess_cli.py L603-611. PROBE argv: `['--tools=', '--allowedTools=mcp__crm__t1', '--disallowedTools=Agent', '--permission-mode=dontAsk', ...]`
- Two layers. **Availability**: "`tools: []` | All built-ins are removed. Claude can only use your MCP tools." **Permission**: `allowedTools` and scoped `disallowedTools`. "A bare built-in name such as `"Bash"` removes the tool from Claude's context. A scoped rule such as `"Bash(rm *)"` leaves the tool in context and denies the calls that match it" — [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)
- `disallowed_tools=["*"]` matches every tool, and `"mcp__*"` matches every MCP tool. "Tool-name globs are supported in deny rules". — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- Built-in tools and whether each needs permission, per the tools reference:
  - Needs permission: `Bash`, `Edit`, `Write`, `NotebookEdit`, `WebFetch`, `WebSearch`, `PowerShell`, `Monitor`, `ExitPlanMode`, `Workflow`, `Artifact`.
  - **No permission needed:** `Agent` (subagents), `Read`, `Glob`, `Grep`, `AskUserQuestion`, `CronCreate/CronDelete/CronList`, `TaskCreate/TaskGet/TaskList/TaskUpdate/TaskStop`, `TodoWrite` (disabled by default in favor of the Task* tools), `ToolSearch`, `SendMessage`, `ListMcpResourcesTool`, `ReadMcpResourceTool`, `EnterPlanMode`, `LSP`, `EndConversation`.
  - Conditional: `Skill` ("Some skills"), `EnterWorktree`, `RemoteTrigger`. `TaskOutput` was removed in v2.1.277.
  - Source: [Tools reference](https://code.claude.com/docs/en/tools-reference)
- Rule specifiers by tool: `Bash(npm run *)` (also applies to Monitor), `PowerShell(...)`, `Read(path)` (also Grep, Glob, LSP), `Edit(path)` (also Write, NotebookEdit), `Skill(name)`, `Agent(Explore)`. — [Tools reference](https://code.claude.com/docs/en/tools-reference)
- "Calls that need no approval in `default` mode run whether or not you list them. These include read-only Bash commands, tools like `Agent` that don't ask before running, and file reads inside your working directories. To hide a built-in tool from Claude entirely rather than deny its calls, add its bare name to `disallowedTools`." — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)

### Inferences
- In a safety-critical backend, permission modes do not neutralize a tool. `Read`/`Glob`/`Grep` inside cwd and `Agent` run **without approval even in `dontAsk`**. Use `tools=[]` so that only your MCP tools exist. As defense in depth, also list `disallowed_tools=["Agent","Bash","Write","Edit","WebFetch","WebSearch","Skill", ...]` in case a future CLI version changes how `--tools=` is interpreted.
- The `skills` option can append `Skill` to `allowed_tools` (SRC:subprocess_cli.py L528-566). With `skills=None` and `tools=[]`, Skill is absent.

### Gaps
- The exact default built-in set the bundled CLI 2.1.337 enables when `tools=None` is UNVERIFIED. Several tools depend on platform, plan or flags (Glob/Grep are "Absent by default on macOS, Linux, and WSL"). Check it live through the `SystemMessage` init `tools` list.

---

## 3. Permissions (`permission_mode`, rule syntax, `can_use_tool`, evaluation order)

### Takeaway
The evaluation order per tool call is: **1 Hooks → 2 Deny rules → 3 Ask rules → 4 Permission mode → 5 Allow rules → 6 `can_use_tool`**. A hook or a deny rule can block at any mode, including `bypassPermissions`. A hook `allow` does **not** skip deny or ask rules. Anything approved at steps 4-5 never reaches `can_use_tool`. `dontAsk` turns step 6 into a denial. For "code decides", the robust pattern is `tools=[]` + `permission_mode="dontAsk"` + a narrow `allowed_tools` + a `PreToolUse` hook with `on_failure="block"`.

### Cited Findings
**Modes** (`PermissionMode = Literal["default","acceptEdits","plan","bypassPermissions","dontAsk","auto"]`, SRC:types.py L25-27). Docs table from [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions):
- `default`: "No mode-based auto-approvals; calls that need approval and match no allow rule trigger your `canUseTool` callback". Since CLI v2.1.302, "In `default` mode, Claude Code denies any tool call needing approval unless you approve it through an allow rule, hook, `canUseTool` callback, or permission prompt tool."
- `dontAsk`: "Any call that would otherwise prompt is denied without calling `canUseTool` ... Calls approved by `allowed_tools` or `settings.json` allow rules run, and so do calls that need no approval in `default` mode." "Tools pre-approved by `allowed_tools`, `settings.json` allow rules, or a hook run as normal." The source docstring says: "Don't prompt for permissions; deny if not pre-approved." (SRC:types.py ClaudeAgentOptions.permission_mode)
- `acceptEdits`: auto-approves Edit/Write/NotebookEdit and `mkdir, touch, rm, rmdir, mv, cp, sed` inside the working directories / `add_dirs`. Exceptions are paths outside that scope, protected paths and critical-path removals.
- `bypassPermissions`: "Tools run without permission prompts, except for the actions no mode auto-approves". "`allowed_tools` doesn't constrain this mode". "Deny rules, explicit `ask` rules, and hooks are evaluated before the mode check and can still block a tool." On Linux/macOS the CLI refuses to start in this mode as root outside a recognized sandbox.
- `plan`: Claude explores and plans. Edits with file tools reach `canUseTool` "even when an allow rule matches or a `PreToolUse` hook returns `allow`". If auto mode is available, a classifier reviews shell, web and read-only MCP calls.
- `auto`: "A model classifier reviews actions such as shell commands and network requests ... allowing or blocking each one it reviews." The source docstring says "A model classifier approves or denies each tool call."
- Subagent inheritance: a subagent "inherits `plan`, `acceptEdits`, `auto`, or `bypassPermissions` from the main session, and under a `default`- or `dontAsk`-mode main session it runs in the mode you set. Even then, Claude Code never applies a `"bypassPermissions"` value" from an AgentDefinition (CLI ≥ v2.1.267). — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- The mode can change mid-session with `await client.set_permission_mode("acceptEdits")`. — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)

**Evaluation order** (quoted from [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)):
1. Hooks: "A hook can deny the call outright or pass it on. A hook that returns `allow` doesn't skip the deny-rule and ask-rule steps."
2. Deny rules: "If a deny rule from `disallowed_tools` or from a settings file the SDK loads matches, the call is denied and `canUseTool` isn't called ... even in `bypassPermissions` mode and when a hook returned `allow`."
3. Ask rules from settings.json fall through to `canUseTool`, even in bypass mode. `AskUserQuestion` and MCP tools with `_meta["anthropic/requiresUserInteraction"]` behave the same way, and in `dontAsk` they are denied.
4. Permission mode.
5. Allow rules: "If a rule matches, the tool is approved. A call the tool approves on its own is resolved at this step too ... a file read inside your working directories or a read-only Bash command."
6. canUseTool: "If no earlier step resolves the request, call your `canUseTool` callback ... In `dontAsk` mode, this step is skipped and the tool is denied."
- "**Auto-approved tools never reach `canUseTool`.** ... permission checks you put there are silently bypassed for that tool." "To check calls that an allow rule, `acceptEdits`, or `bypassPermissions` approves, use a `PreToolUse` hook ... A hook deny applies even in `bypassPermissions` mode." — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)

**Rule syntax**
- Bare name (`"Read"`, `"mcp__github__get_issue"`) approves every call. A scoped rule (`"Bash(npm test *)"`) approves only matching calls. — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- "Allow rules accept tool-name globs only after a literal `mcp__<server>__` prefix ... An unanchored entry like `allowed_tools=["*"]` or `allowed_tools=["mcp__*"]` is ignored and doesn't auto-approve anything." — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- Path rules: `Edit(path)` covers Write and NotebookEdit too. `Write(path)` "matches no call". `//path` means absolute and `/path` means relative to cwd. — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- SDK-side parsing: `_whole_tool_allowed` treats `"Read"`, `"Read()"` and `"Read(*)"` as whole-tool allows. — SRC:types.py L2301-2318
- Rules from `.claude/settings.json` apply when `setting_sources` includes `"project"`. — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)

**`can_use_tool` callback**
- Type: `CanUseTool = Callable[[str, dict[str, Any], ToolPermissionContext], Awaitable[PermissionResult]]`. — SRC:types.py L318-321
- `ToolPermissionContext` fields: `signal` (always None), `suggestions: list[PermissionUpdate]`, `tool_use_id`, `agent_id` (set when called from a subagent), `blocked_path`, `decision_reason` (forwarded from a PreToolUse `ask` reason), `title`, `display_name`, `description`. — SRC:types.py L260-293
- `PermissionResultAllow(behavior="allow", updated_input: dict|None=None, updated_permissions: list[PermissionUpdate]|None=None)`. `PermissionResultDeny(behavior="deny", message: str="", interrupt: bool=False)`. — SRC:types.py L296-313
- Wire mapping: allow becomes `{"behavior":"allow","updatedInput": updated_input or original_input, "updatedPermissions": [...]}`. Deny becomes `{"behavior":"deny","message":..., "interrupt": true?}`. Any other return type raises `TypeError`, which is sent to the CLI as a control error response. An exception inside the callback is also sent as `{"subtype":"error","error":str(e)}`. — SRC:query.py L640-693, L749-758
- Setting `can_use_tool` forces `permission_prompt_tool_name="stdio"`. It is mutually exclusive with `permission_prompt_tool_name` (raises `ValueError`). The SDK emits `CanUseToolShadowedWarning` when `bypassPermissions` or whole-tool `allowed_tools` entries shadow the callback. — SRC:types.py L2292-2407
- `PermissionUpdate` types: `addRules|replaceRules|removeRules|setMode|addDirectories|removeDirectories`, with destination `session|localSettings|projectSettings|userSettings` (default `session`). — SRC:types.py L148-257

### Inferences
- `can_use_tool` is a fallback prompt handler, not a gate. It is skipped for anything already allowed and never called in `dontAsk`. Put the authoritative policy in a `PreToolUse` hook, which runs first for every call. Use `disallowed_tools` deny rules as an extra backstop that even a buggy hook `allow` cannot override.
- `default` mode with `can_use_tool` is a valid alternative design (deny-by-default where the callback decides). It still needs `tools=[]`, because no-approval tools like `Read` and `Agent` never reach the callback.
- Never use `bypassPermissions` in this design: `allowed_tools` no longer restricts anything, and subagents inherit it.
- Settings files can inject allow rules and hooks. Pin `setting_sources` explicitly, either `[]` or `["project"]` with a reviewed `.claude/settings.json`.

### Gaps
- Whether the CLI times out a slow `can_use_tool` callback, and what it does then, is UNVERIFIED. The docs only say a `Notification` with `permission_prompt` fires after about 6 seconds of waiting.
- How `updated_input` from `can_use_tool` is validated against the tool schema is UNVERIFIED. For hooks, the docs mention schema-validation failures.

---

## 4. Hooks (events, HookMatcher, inputs, outputs, timeouts, subagents, MCP)

### Takeaway
Python 0.2.190 supports 10 callback events: `PreToolUse, PostToolUse, PostToolUseFailure, UserPromptSubmit, Stop, SubagentStop, PreCompact, Notification, SubagentStart, PermissionRequest`. A callback is `async (input, tool_use_id, context) -> dict` and is registered with `HookMatcher(matcher, hooks, timeout, on_failure)`. **Critical safety default:** if a callback raises, returns `None` or returns invalid output, that counts as "no decision" and the call proceeds through the normal permission flow, **unless you set `on_failure="block"`**. When several hooks match, they run in parallel and the most restrictive decision wins (`deny > defer > ask > allow`).

### Cited Findings
**Events and types**
- `HookEvent` is the Literal union of exactly: PreToolUse, PostToolUse, PostToolUseFailure, UserPromptSubmit, Stop, SubagentStop, PreCompact, Notification, SubagentStart, PermissionRequest. — SRC:types.py L324-335
- The docs table marks these as TypeScript-only (not available in Python): PostToolBatch, UserPromptExpansion, MessageDisplay, StopFailure, PostCompact, PreModelSwitch, PostModelSwitch, PermissionDenied, SessionStart, SessionEnd, Setup, TeammateIdle, TaskCreated, TaskCompleted, Elicitation(Result), ConfigChange, InstructionsLoaded, Worktree*, CwdChanged, FileChanged, DirectoryAdded. "`SessionStart` and `SessionEnd` ... aren't available in the Python SDK because its `HookEvent` type omits them", and in Python they work only as shell hooks in settings files. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Note: `types.py` defines `*HookSpecificOutput` TypedDicts for many TS-only events (SessionStart, PermissionDenied, Elicitation, etc., L598-766), but `HookEvent` doesn't include them. You can't register those events through `ClaudeAgentOptions.hooks` with correct typing. Whether the CLI would honor an untyped key such as `"SessionStart"` is UNVERIFIED.

**Callback signature and matcher**
- `HookCallback = Callable[[HookInput, str | None, HookContext], Awaitable[HookJSONOutput]]`. `HookContext = {"signal": None}` is reserved. — SRC:types.py L858-875; SRC:query.py L700-704
- `HookMatcher(matcher: str|None=None, hooks: list[HookCallback]=[], timeout: float|None=None, on_failure: Literal["continue","block"]|None=None)`. — SRC:types.py L879-905
- Matchers follow the settings-file rules (exact string or regex, e.g. `"Write|Edit"` or `"^mcp__"`). No matcher means every event of that type. For tool events the pattern matches **only the tool name, not arguments**. `Stop` ignores matchers. MCP tools match as `mcp__<server>__<action>`. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)

**Inputs** (SRC:types.py L347-547)
- Base fields: `session_id, transcript_path, cwd`, optional `permission_mode, prompt_id, effort`.
- `PreToolUse`: `tool_name, tool_input, tool_use_id`. `PostToolUse`: adds `tool_response`, optional `duration_ms`. `PostToolUseFailure`: `error`, optional `is_interrupt`, `duration_ms`. `PermissionRequest`: `tool_name, tool_input`, optional `permission_suggestions`.
- These four tool-lifecycle events carry optional `agent_id`/`agent_type`, which are "Present only when the hook fires from inside a Task-spawned sub-agent ... this is the only reliable way to attribute each one to the correct sub-agent." — SRC:types.py L369-385
- `UserPromptSubmit`: `prompt`. `Stop`: `stop_hook_active`, optional `last_assistant_message, background_tasks, session_crons`. `SubagentStart`: `agent_id, agent_type`. `SubagentStop`: `agent_id, agent_transcript_path, agent_type, stop_hook_active, ...`. `PreCompact`: `trigger: manual|auto, custom_instructions`. `Notification`: `message, title?, notification_type`.

**Outputs** (SRC:types.py L551-855)
- Top level (`SyncHookJSONOutput`): `continue_` (sent as `continue`), `suppressOutput`, `stopReason`, `decision: "block"`, `systemMessage`, `reason`, `hookSpecificOutput`. Async form: `{"async_": True, "asyncTimeout": ms}`. The conversion `async_→async` and `continue_→continue` happens in `_convert_hook_output_for_cli`. — SRC:query.py L143-160
- `PreToolUse` hookSpecificOutput: `{"hookEventName":"PreToolUse","permissionDecision":"allow"|"deny"|"ask"|"defer","permissionDecisionReason":str,"updatedInput":dict,"additionalContext":str}`.
- `PostToolUse`: `additionalContext`, `updatedToolOutput` ("For built-in tools ... the value must match the tool's output schema ... a mismatched shape is rejected"), and the legacy `updatedMCPToolOutput`.
- `PostToolUseFailure`, `UserPromptSubmit` (also `sessionTitle`, `suppressOriginalPrompt`), `Notification`, `SubagentStart`, `Stop`, `SubagentStop`: `additionalContext`. `PermissionRequest`: `decision: dict`.
- "For `PreToolUse`, return `{}` to make no decision". "When multiple `PreToolUse` hooks return different decisions, `deny` takes priority over `defer`, which takes priority over `ask`, which takes priority over `allow`." `defer` ends the turn with `stop_reason == "tool_deferred"`. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- `updatedInput` "replaces the whole input", so include the unchanged fields. "Pair `updatedInput` with `permissionDecision: 'allow'` ... or `'ask'` ... If you omit `permissionDecision`, the modified input still applies and flows through the normal permission evaluation. With `'defer'`, `updatedInput` is ignored. Always return a new object rather than mutating the original." — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- `systemMessage` "shows a message to the user, not the model". To reach the model, use `additionalContext`. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Async outputs "can't block, modify, or inject context". Use them only for logging. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)

**Failure handling, which matters most for safety**
- Source comment: "With "block", a callback that raises, returns None (a path with no return), or returns a value the CLI rejects, such as permissionDecision "Deny", blocks the action, so a callback with no opinion must return {} ... Unset or "continue" counts a failure as no decision." — SRC:types.py L896-905
- Docs: "On most events, if a callback throws or returns output that fails validation, the action goes ahead ... **A `PreToolUse` guard that crashes then lets the tool call reach the normal permission flow.**" `on_failure="block"` requires Python SDK ≥ v0.2.177 (installed: 0.2.190). `Stop`/`SubagentStop` ignore it. For `PermissionRequest` the block "counts only if it arrives before your `canUseTool` callback answers". For `PostToolUse`, "the tool has already run". — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- If any matcher uses `on_failure="block"` and the CLI's initialize response lacks `hook_on_failure_supported`, the SDK raises at connect time. — SRC:query.py L350-415
- In the SDK, an exception inside a hook callback becomes a control `error` response to the CLI. — SRC:query.py L749-758

**Timeouts**
- Docs: the default is "600 seconds for most events, 30 seconds for `UserPromptSubmit`". On a `PreToolUse` timeout, "Claude Code blocks the tool call". On a PostToolUse timeout, the result is kept. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- **Conflict:** the installed `HookMatcher` comment says "Timeout in seconds for all hooks in this matcher (default: 60)" (SRC:types.py L889), while the docs say 600 s. The SDK sends `timeout` only when you set it, so the CLI default applies. Set `timeout` explicitly.

**Subagents and MCP tools**
- Hooks fire for subagent tool calls. The tool-lifecycle inputs carry `agent_id` "when the hook fires from inside a Task-spawned sub-agent" (SRC:types.py L373-379). The docs add that `agent_id`/`agent_type` "are populated when the hook fires inside a subagent". — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Hooks fire for MCP tools. The documented example is `HookMatcher(matcher="^mcp__", hooks=[mcp_audit_hook])`. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- "Hooks may not fire when the agent hits the `max_turns` limit." — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Hooks from settings files also run when the matching `setting_sources` entry is enabled. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- `include_hook_events=True` emits hook lifecycle events as `HookEventMessage` in the stream. — SRC:types.py (ClaudeAgentOptions.include_hook_events)

### Inferences
- Policy-hook template:
  `HookMatcher(matcher=None, hooks=[policy], timeout=10, on_failure="block")`
  The `policy` callback should return `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"..."}}` for anything not explicitly permitted, and `{}` (or `allow`) for permitted calls. Use `matcher=None` so that unexpected tool names, such as a built-in that slipped through, are also denied.
- Because hooks run in parallel and `deny` wins, keep one authoritative policy hook plus separate audit hooks that always return `{}`. The audit hooks should be on `PostToolUse` and `PostToolUseFailure`, keyed by `tool_use_id`.
- Validate business invariants (tenant id, workspace, recipient limits) inside the tool handler too. The hook sees model-supplied `tool_input` and the handler is the last line of code, so defense in depth applies.

### Gaps
- Whether hooks fire for a subagent's MCP tool calls when the subagent uses `AgentDefinition.mcpServers` is UNVERIFIED. It is presumably the same control channel, but untested.
- The exact semantics of the `PermissionRequest` output `decision` dict in Python are UNVERIFIED. The type is `dict[str, Any]`, and the shape is documented only in the CLI hooks reference, which wasn't fetched here.

---

## 5. Sandboxing (`sandbox` option)

### Takeaway
`sandbox: SandboxSettings` is merged into `--settings` and sandboxes **only Bash commands** (filesystem and network isolation) on **macOS/Linux only**. It doesn't constrain file tools, MCP tools or your in-process Python tool handlers. On Windows, which is this project's dev platform, it gives no protection. With `tools=[]` there is no Bash, so the sandbox becomes largely irrelevant. Real isolation comes from containers, VMs or a network proxy around the whole SDK process.

### Cited Findings
- `SandboxSettings` keys: `enabled` ("Enable bash sandboxing (macOS/Linux only). Default: False"), `autoAllowBashIfSandboxed` (default True), `excludedCommands`, `allowUnsandboxedCommands` (default True, allows `dangerouslyDisableSandbox`), `network: SandboxNetworkConfig`, `ignoreViolations`, `enableWeakerNestedSandbox`. — SRC:types.py L1192-1240
- "**Important:** Tool-level filesystem and network restrictions are configured via permission rules, not via these sandbox settings: Filesystem read restrictions: Use Read deny rules; write restrictions: Use Edit allow/deny rules; Network restrictions for tools: Use WebFetch allow/deny rules." — SRC:types.py L1193-1203
- `SandboxNetworkConfig`: `allowedDomains, deniedDomains, allowManagedDomainsOnly, allowUnixSockets, allowAllUnixSockets, allowLocalBinding, allowMachLookup, httpProxyPort, socksProxyPort`. — SRC:types.py L1151-1174
- Transport: sandbox is merged with `settings` into one JSON `--settings` value. PROBE: `--settings {"sandbox": {"enabled": true}}`. — SRC:subprocess_cli.py L501-525
- Docs: sandbox-runtime uses bubblewrap (Linux) or sandbox-exec (macOS). There is "No TLS inspection", so domain fronting is possible. Sandboxed processes share the host kernel. — [Secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)
- Path deny rules block Claude's file tools and shell redirection, but "A script that Claude runs and that opens files itself can still write ... For enforcement by the operating system, see sandboxed Bash." — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)

### Inferences
- With `autoAllowBashIfSandboxed=True` (the default), enabling the sandbox **auto-approves Bash**, which loosens permissions. Don't enable it casually in a deny-by-default design that has Bash available.

### Gaps
- What `sandbox.enabled=True` does on Windows (ignored, error or warning) is UNVERIFIED. The docstring only says "macOS/Linux only".

---

## 6. Anthropic-recommended guardrail patterns

### Takeaway
Anthropic's guidance is layered. Remove capabilities the agent doesn't need (`tools`, bare `disallowed_tools`). Pre-approve narrowly and deny everything else (`allowed_tools` + `dontAsk`). Enforce policy in `PreToolUse` hooks, because they see every call, auto-approved ones included. Audit in `PostToolUse`. Keep credentials outside the agent boundary (proxy or custom-tool pattern), and isolate the process with a container, gVisor or a VM plus egress allowlists.

### Cited Findings
- "For a locked-down agent, pair `allowedTools` with `permissionMode: "dontAsk"`". Listed tools are approved, and "Every other call that would prompt is denied instead". — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- "To check calls that an allow rule, `acceptEdits`, or `bypassPermissions` approves, use a `PreToolUse` hook ... A hook deny applies even in `bypassPermissions` mode." — [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)
- Hook use cases per Anthropic: "Block dangerous operations before they execute", "Log and audit tool calls for compliance", "Transform inputs and outputs to inject credentials or redirect file paths", "Require human approval for sensitive actions like database writes". — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Use `on_failure="block"` so that a crashing guard doesn't fail open. — [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)
- Least privilege table: mount only needed directories (read-only), restrict the network to endpoints via a proxy, inject credentials via a proxy, drop Linux capabilities. — [Secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)
- Credentials: "Provide access through an MCP server or custom tool that routes requests to a service running outside the agent's security boundary ... The agent never sees the credentials." — [Secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)
- The threat model is prompt injection plus model error. "Defense in depth is still good practice." — [Secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)
- `verbatim_prompts=True` stops `@path` file-mention expansion and slash-command dispatch for prompts built from untrusted content. — SRC:types.py (ClaudeAgentOptions.verbatim_prompts)

### Inferences
Recommended configuration for this backend. It is a synthesis of the findings above, not taken verbatim from any one source:
```python
options = ClaudeAgentOptions(
    tools=[],                                  # no built-ins at all
    disallowed_tools=["Agent", "Bash", "Write", "Edit", "WebFetch", "WebSearch", "Skill"],  # belt and braces
    mcp_servers={"app": build_server(run_ctx)},  # per-run closure factory
    strict_mcp_config=True,                    # ignore .mcp.json and plugin servers
    allowed_tools=["mcp__app__read_lead", ...],  # explicit names, no wildcards for write tools
    permission_mode="dontAsk",                 # anything not pre-approved is denied
    setting_sources=[],                        # or a reviewed ["project"]; settings can add allow rules and hooks
    hooks={
        "PreToolUse": [HookMatcher(matcher=None, hooks=[policy_gate], timeout=10, on_failure="block")],
        "PostToolUse": [HookMatcher(matcher=None, hooks=[audit])],
        "PostToolUseFailure": [HookMatcher(matcher=None, hooks=[audit_fail])],
    },
    max_turns=..., max_budget_usd=...,
    verbatim_prompts=True,
)
```
- Leave side-effecting tools out of `allowed_tools` only if a hook explicitly `allow`s them. Under `dontAsk`, a hook `allow` counts as pre-approval ("Tools pre-approved by ... a hook run as normal"). That lets the policy hook be the single place that grants write actions, such as sending email, on a per-call basis.
- Keep irreversible actions out of the agent entirely, or behind a handler that only enqueues a pending action for human approval. An LLM-proposed send should never execute directly.

### Gaps
- No Anthropic page was found that literally says "deny by default". The guidance is phrased as the "locked-down agent" pattern (`allowedTools` + `dontAsk`) and least privilege.
- The GitHub examples (`mcp_calculator.py`, `hooks.py`, `tool_permission_callback.py` in anthropics/claude-agent-sdk-python) were not fetched. The installed source and official docs were treated as authoritative instead.
- None of this was exercised against a live CLI session, because there is no API key yet. Behaviour that lives in the bundled CLI binary (rule evaluation, timeouts, subagent inheritance) is taken from the docs and is UNVERIFIED for CLI 2.1.337 specifically.
