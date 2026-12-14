# Build F&F agents as locked-down, code-dispatched queries

The Claude Agent SDK for Python (claude-agent-sdk 0.2.190) is not a library that calls the Messages API. It is a driver for a bundled Claude Code CLI binary (2.1.337): **every `query()` call or `ClaudeSDKClient` session spawns one native `claude` subprocess, speaks JSON lines over stdio, and needs about 1 GiB RAM per concurrent agent** ([Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)). That shapes every design choice for the F&F Outbound Agent System. The SDK's defaults suit a coding assistant on a developer's laptop and are wrong for a backend: `setting_sources=None` loads every settings file on the host, `system_prompt=None` sends an empty prompt, the worker's whole environment is inherited, and there is no wall-clock timeout. Once those are overridden, the SDK gives strong code-level control through `tools=[]`, `permission_mode="dontAsk"`, explicit `allowed_tools`, in-process custom tools, and `PreToolUse` hooks with `on_failure="block"`. The recommended architecture is **routing in Python**: the Orchestrator returns a schema-validated decision, Python checks it and dispatches each specialist as its own `query()` with its own model, tools, schema and budget. No agent ever holds a send tool. Agents produce proposals, and a single deterministic `guarded_send` job is the only code path that can reach Instantly. The current `backend/app/ai/claude.py` already has the right instincts (`tools=[]`, `dontAsk`, `setting_sources=[]`, `strict_mcp_config=True`). It still lacks `verbatim_prompts`, a per-run temp `CLAUDE_CONFIG_DIR` and `cwd`, a deadline, `ResultError`-aware cost capture, stderr capture, structured output and transcript persistence. Behaviour inside the CLI binary has not been run live, because no API key exists yet, so a short smoke-test list closes the report.

A note on sources: claims about the installed package come from reading `backend/.venv/Lib/site-packages/claude_agent_sdk/` directly, and are cited as "installed source" with the file name. Where the docs and the installed source disagree, the source wins.

## One subprocess per query, and the defaults that make it safe or unsafe

### How a call actually runs

`query(prompt, options)` is an async generator. It finds the bundled `claude` binary, builds a command line from the options (`--tools`, `--allowedTools`, `--max-turns`, `--max-budget-usd`, `--json-schema`, `--model` and others), and spawns it. It then sends an `initialize` control request carrying the things that are not CLI flags: hooks, in-process MCP servers, subagent definitions, skills and `verbatim_prompts`. After that it writes the user message, yields every message the CLI emits, and closes the process once the result arrives (installed source: `_internal/transport/subprocess_cli.py`, `_internal/client.py`). The initialize handshake times out after 60 seconds by default. The bundled binary is pinned to the SDK version, so **upgrading the SDK is the only way to change the CLI** ([Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)). The Linux wheels are glibc-only (about 185 MB, no musllinux build), so the Docker base image must be Debian or Ubuntu, not Alpine ([PyPI](https://pypi.org/project/claude-agent-sdk/0.2.190/#files)).

**`query()` vs `ClaudeSDKClient`.** `query()` is stateless and one-way. It has no interrupts and no follow-ups, and its outer generator always calls `aclose()`, so the subprocess dies even when your loop raises (installed source: `_internal/client.py`). `ClaudeSDKClient` keeps one process open across many `client.query()` / `receive_response()` cycles. It adds `interrupt()`, `set_model()`, `set_permission_mode()`, `stop_task()` and `get_context_usage()`, but it must be created and closed inside one task group and cannot be shared across request handlers (installed source: `client.py` docstring). After an `interrupt()` you must drain the remaining messages, including the interrupted turn's `ResultMessage`, before you send again ([Python reference](https://code.claude.com/docs/en/agent-sdk/python)). Every F&F agent job has all its inputs up front and must not leak context into the next job. **`query()` is therefore the right primitive for every agent in this system**, and `ClaudeSDKClient` is only worth it if an interactive admin "chat with the analyzer" feature appears later.

### The fifty options, reduced to the ones that matter

`ClaudeAgentOptions` has 50 fields in 0.2.190 (verified with `dataclasses.fields`). Most of their defaults are dangerous for a server.

| Option | Default behaviour | What F&F needs |
|---|---|---|
| `system_prompt` | `None` sends `--system-prompt ""`, an empty prompt | An explicit custom string or `{"type":"file","path":...}` per agent |
| `tools` | `None` leaves the CLI's default built-ins (Read, Agent, Bash, ...) | `[]`, which removes every built-in. Only your MCP tools remain |
| `allowed_tools` | Auto-approves the listed tools. **Does not restrict availability** | The exact `mcp__app__<name>` strings for that agent, never wildcards |
| `disallowed_tools` | A bare name removes the tool from context. A scoped name denies matching calls | Backup list of risky built-ins |
| `permission_mode` | CLI default | `"dontAsk"`: anything not pre-approved is denied without a callback |
| `setting_sources` | `None` loads user, project **and** local settings, including hooks, skills, CLAUDE.md | `[]` |
| `strict_mcp_config` | `False`: also loads `.mcp.json`, user and plugin servers | `True` |
| `verbatim_prompts` | `False`: `@path` mentions expand and `/commands` dispatch | `True`, because prompts carry text written by leads |
| `max_turns`, `max_budget_usd` | No limit | From the registry |
| `output_format` | None | `{"type":"json_schema","schema":Model.model_json_schema()}` |
| `cwd`, `env` | Inherit the worker's cwd and the **entire** worker environment | Per-run temp dir; env with API key, temp `CLAUDE_CONFIG_DIR`, disable flags, scrubbed secrets |
| `stderr` | Not captured, so `ProcessError` says only "Check stderr output for details" | A callback into a bounded buffer |
| `max_buffer_size` | 1 MiB per stdout line, else `CLIJSONDecodeError` | Default is fine for email-sized payloads |

The table synthesises the installed `types.py` docstrings, `subprocess_cli.py` and the [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions) and [Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features) docs. Some inputs load regardless of `setting_sources`: auto memory, `~/.claude.json` and managed policy. The docs warn: "Do not rely on default query() options for multi-tenant isolation... set settingSources: [] plus CLAUDE_CODE_DISABLE_AUTO_MEMORY=1" ([Claude Code features](https://code.claude.com/docs/en/agent-sdk/claude-code-features)). On this development machine, `~/.claude` holds many personal skills and plugins. Default options would carry all of them into production agents.

### Messages, results and what "success" really means

The stream yields seven classes: `UserMessage`, `AssistantMessage`, `SystemMessage`, `ResultMessage`, `StreamEvent`, `RateLimitEvent` and `ConversationResetMessage`. Tool results arrive as `UserMessage`s. `SystemMessage(subtype="init")` reports the session id, model, tools and MCP servers actually loaded, which makes it the cheapest runtime proof that lockdown worked. Unknown message types are skipped rather than raised (installed source: `types.py`, `_internal/message_parser.py`). The `ResultMessage` carries `subtype`, `is_error`, `num_turns`, `session_id`, `stop_reason`, `total_cost_usd`, `usage`, `model_usage`, `structured_output`, `permission_denials`, `errors`, `api_error_status` and `terminal_reason`. Subtypes are `success`, `error_max_turns`, `error_max_budget_usd`, `error_during_execution` and `error_max_structured_output_retries` ([Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)).

Two traps follow. First, **`subtype == "success"` can coexist with `is_error=True`** when an API error ends the last turn, and `api_error_status` then holds the HTTP status (installed source: `types.py`). Second, on any error result **the SDK yields the `ResultMessage` and then raises `ResultError`** on the next iteration. "The raise is intentional" ([Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)). `ResultError` subclasses `ProcessError` and carries `subtype`, `errors`, `terminal_reason`, `api_error_status` and `session_id` (installed source: `_errors.py`). The rest of the hierarchy is: `CLIConnectionError` (its subclass `CLINotFoundError` signals a deployment bug), bare `ProcessError` (a crash), `CLIJSONDecodeError` and `MessageParseError`. Control-request timeouts arrive as a bare `Exception`. A few trailing system events can follow the result, so iterate to completion rather than breaking ([Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)).

### Structured output, sessions and cost

**Structured output** is how specialists should hand results to Python. With `output_format={"type":"json_schema","schema":...}`, the CLI injects a `StructuredOutput` tool, validates each call against the schema using JSON Schema draft-07, re-prompts on a mismatch, and places the validated object in `ResultMessage.structured_output`. When retries run out the subtype is `error_max_structured_output_retries` ([Structured outputs](https://code.claude.com/docs/en/agent-sdk/structured-outputs)). Any `type` other than `json_schema` is silently ignored (installed source: `subprocess_cli.py`). The docs' rule is: "Treat a result as a failure when the result's `is_error` is `true` or `structured_output` is absent." The `StructuredOutput` call uses a turn, so `max_turns` must leave room for it and for retries. Re-validate with Pydantic on your side as well.

**Sessions** matter little here because F&F jobs never resume. Every run still gets a UUID, and the CLI **always writes a JSONL transcript** to `$CLAUDE_CONFIG_DIR/projects/<sanitized-cwd>/<session-id>.jsonl`. Python has no `persist_session` option. The documented ways to keep transcripts off persistent disk are a fresh private temp `CLAUDE_CONFIG_DIR` per run, deleted afterwards, together with `ANTHROPIC_API_KEY` in `env` (claude.ai login fails with a temp config dir), or `CLAUDE_CODE_SKIP_PROMPT_HISTORY` ([Sessions](https://code.claude.com/docs/en/agent-sdk/sessions); [Session storage](https://code.claude.com/docs/en/agent-sdk/session-storage)). A `session_store` adapter can mirror transcripts to a database, but its writes are best-effort and failures appear only as `MirrorErrorMessage`. Writing the stream to Postgres yourself is therefore more reliable for audit.

**Cost** fields are estimates. "`total_cost_usd` and `costUSD` fields are client-side estimates... computed locally from a price table bundled at build time... Don't bill end users or trigger financial decisions from these fields" ([Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)). `usage` excludes subagents, while `total_cost_usd` and `model_usage` include them. `max_budget_usd` is checked after each model response, so **spend can exceed the cap by one response plus any subagents still running** ([Agent loop](https://code.claude.com/docs/en/agent-sdk/agent-loop)). If a crash produces `error_during_execution`, every cost field may be zero. The F&F budget limits (`HEAD_MAX_TURNS=10/$0.30`, `SPECIALIST_MAX_TURNS=12/$0.50`, `TASK_MAX_BUDGET_USD=1.50`) must therefore work as two layers. The SDK's `max_budget_usd` is the per-run stop. Python sums the recorded `total_cost_usd` across a task's runs in `agent_runs` and refuses to dispatch the next run when the remaining task budget is below that run's cap. Prompt caching is automatic with a 5-minute TTL. Webhook-driven runs spaced further apart than that will miss the cache unless `ENABLE_PROMPT_CACHING_1H=1` is set ([Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)).

## Custom tools, permissions and hooks form three code-enforced gates

### In-process tools: what the handler gets and what it never sees

A custom tool is an `async def handler(args: dict) -> dict` decorated with `@tool(name, description, input_schema)` and bundled with `create_sdk_mcp_server(name, version, tools)`. It runs inside the worker process over an in-memory MCP transport. **The model sees it as `mcp__<key>__<tool>`, where `<key>` is the `mcp_servers` dict key, not the server's `name`.** The docstring example in the installed `create_sdk_mcp_server` gets this wrong ([Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools); installed source: `__init__.py`). Arguments are checked with `jsonschema.validate` before the handler runs. Validation failures, unknown tools and raised exceptions all return to the model as `isError` results, so they never crash the run. An exception sends **raw `str(e)` to the model**, so a handler that lets a SQLAlchemy error escape leaks SQL text into the conversation.

Several sharp edges were checked by local probes. The handler must return snake_case `"is_error": True`. The camelCase `isError` is silently read as false. `structuredContent` is dropped for in-process Python tools. In the simple dict schema form every key is required, and `str | None` collapses to `string`. Any tool with side effects therefore needs the full JSON Schema form with `enum`, bounds and `additionalProperties: false` ([Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)). **The handler receives only `args`**: no `tool_use_id` and no context object. Per-run context (task id, lead id, campaign id, DB session factory) must come in through a closure. The pattern is a `build_server(ctx)` factory called once per run. Control requests run as separate tasks, so tool calls can overlap. Open one `AsyncSession` per handler call rather than sharing one (installed source: `_internal/query.py`). Annotations such as `readOnlyHint` affect only parallelism. "Annotations are metadata, not enforcement" ([Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools)).

### Permission evaluation order explains why `can_use_tool` is the wrong gate

Every tool call is evaluated in this order: **hooks, then deny rules, then ask rules, then permission mode, then allow rules, then `can_use_tool`** ([Permissions](https://code.claude.com/docs/en/agent-sdk/permissions)). A deny rule from `disallowed_tools` blocks even when a hook returned `allow`, and even in `bypassPermissions`. Anything approved by the mode or by an allow rule never reaches `can_use_tool`, and in `dontAsk` mode the callback step is replaced by a denial. The trap that justifies `tools=[]` is that some built-ins **need no approval at all**: `Agent`, `Read`, `Glob`, `Grep`, `ToolSearch` and the Task tools. "Calls that need no approval in `default` mode run whether or not you list them" ([Permissions](https://code.claude.com/docs/en/agent-sdk/permissions); [Tools reference](https://code.claude.com/docs/en/tools-reference)). Permission mode alone cannot remove `Read` or `Agent`. Only `tools=[]` or a bare-name `disallowed_tools` entry removes them. Allow rules accept globs only after a literal `mcp__<server>__` prefix. `allowed_tools=["*"]` is silently ignored. Never use `bypassPermissions`: it ignores `allowed_tools`, and subagents inherit it.

### Hooks: the only gate that sees every call, if it fails closed

Python 0.2.190 supports ten hook events: `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `UserPromptSubmit`, `Stop`, `SubagentStart`, `SubagentStop`, `PreCompact`, `Notification` and `PermissionRequest`. `SessionStart` and `SessionEnd` are TypeScript-only ([Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)). A callback is `async (input, tool_use_id, context) -> dict`, registered through `HookMatcher(matcher, hooks, timeout, on_failure)`. The matcher tests only the tool name, never the arguments. **The critical default: a callback that raises, returns `None`, or returns invalid output counts as "no decision", and the call proceeds**, unless the matcher sets `on_failure="block"`. That parameter needs SDK 0.2.177 or later, so 0.2.190 has it. With "block", a crashing guard blocks the call, and a callback with no opinion must return `{}` (installed source: `types.py`; [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)). If several hooks match, they run concurrently and the most restrictive decision wins: deny, then defer, then ask, then allow. The default timeout is documented as 600 s but commented as 60 s in the installed `HookMatcher`. Since the SDK forwards `timeout` only when you set it, **always set it explicitly**. On a `PreToolUse` timeout the tool call is blocked. Hooks fire for MCP tools and inside subagents, where the input carries `agent_id`. They "may not fire when the agent hits the `max_turns` limit" ([Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)), so audit must also come from the message stream.

## Recommended architecture: routing in Python, proposals in Postgres

### Why code-orchestrated specialists beat SDK subagents here

The SDK can run the whole team inside one session. The Orchestrator would get an `agents={...}` dict of `AgentDefinition`s and call them through the `Agent` tool. That design gives up the properties the F&F hard rules depend on. Claude chooses which subagent to run, and may run none, several, or nested ones. Nesting goes 3 levels deep by default, with at least 20 concurrent subagents. Opus 5-class models "delegate to subagents more readily" ([Subagents](https://code.claude.com/docs/en/agent-sdk/subagents)). The parent can override a subagent's model per call. Subagents inherit permissive parent modes. The only USD budget is session-wide, and cost is reported as one total with no per-subagent dollar figure ([Claude Code subagents](https://code.claude.com/docs/en/sub-agents); [Cost tracking](https://code.claude.com/docs/en/agent-sdk/cost-tracking)). Subagents also run in the background by default, and the parent receives only a final message that it may paraphrase. Anthropic's own framing points the other way. "Head classifies, then one specialist acts" is the **routing** workflow, which "classifies inputs and sends each to a specialized follow-up task", and the advice is to find "the simplest solution possible" ([Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)). For high-stakes actions the guidance is that "humans should retain control... particularly before high-stakes decisions", with "read-only permissions by default" ([Anthropic agent framework](https://www.anthropic.com/news/our-framework-for-developing-safe-and-trustworthy-agents)). Multi-agent systems also burn roughly 15 times the tokens of chat ([Multi-agent research](https://www.anthropic.com/engineering/multi-agent-research-system)).

Design (b), in which Python dispatches each specialist as its own `query()`, gives exact per-run cost, turns, errors and session id in `agent_runs`. It gives a validated routing field instead of a model's free choice, per-agent `ClaudeAgentOptions` that the head cannot override, and per-run try/except, retry and dead-lettering through Procrastinate. `MAX_DELEGATIONS_PER_TASK=4` becomes a Python loop counter rather than a prompt request. SDK subagents keep one narrow role: **read-only fan-out inside the Campaign Analyzer**, for example one subagent per campaign. Even that should wait until a measured need exists.

```mermaid
flowchart TD
    WH[Instantly webhook / cron / admin action] --> T[tasks row + Procrastinate job]
    T --> H["Orchestrator query()<br/>tools: read-only context<br/>output: Decision schema<br/>10 turns / $0.30"]
    H -->|structured_output| V{"Python dispatcher<br/>validate Decision<br/>delegations < 4<br/>task spend < $1.50"}
    V -->|route| IM["Inbox Manager query()"]
    V -->|route| RA["Reply Agent query()"]
    V -->|route| FA["Follow-up Agent query()"]
    V -->|route| CA["Campaign Analyzer query()<br/>(optional read-only subagents)"]
    V -->|escalate / low confidence| RV[review_items]
    IM & RA & FA & CA -->|structured_output proposal| P[(outbox / proposals<br/>status=proposed)]
    P --> RV
    P --> GS["guarded_send job<br/>(pure Python, no LLM)"]
    GS -->|"OUTBOUND_SEND_ENABLED && mode=auto<br/>&& event-link resolver OK<br/>&& unique job_key/reply_id"| IN[Instantly POST /emails/reply]
    GS -->|any check fails / shadow| SH[sends: shadow/blocked + review_items]
    H & IM & RA & FA & CA -.-> DB[(agent_runs, agent_transcripts,<br/>tool_calls, delegations)]
```

The Orchestrator's `Decision` schema should carry `route` (one of the four specialists, `none` or `escalate`), `rationale`, `confidence`, and a typed `inputs` object. It can carry an ordered list of follow-on steps, but Python executes them one at a time and re-checks the delegation count and task budget before each. Each delegation writes a `delegations` row linking the parent run and the child run.

### The four specialists

Every specialist gets a custom system prompt held in version control. The docs recommend a custom prompt for "a non-coding agent", and warn that you "take responsibility for replacing the tool guidance and safety instructions your agent still needs" ([Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)). Each prompt also needs one sentence explaining what a system reminder is. Playbook and tone text goes inline in the system prompt rather than into Skills. Skills load only from the filesystem through setting sources, have no programmatic registration API, and are "a context filter, not a sandbox" ([Skills](https://code.claude.com/docs/en/agent-sdk/skills); installed source: `types.py`). With four short, stable playbooks, inline text is simpler and deterministic. Per-request data (lead, thread, campaign) goes in the user prompt, so the static system prompt stays cacheable. Model IDs come only from the registry. The tiers below are recommendations, not IDs.

| Agent | System prompt focus | Model tier (registry) | Custom tools (all `mcp__app__*`) | Output schema | Limits |
|---|---|---|---|---|---|
| Orchestrator | Classify the task, pick one route, never draft content | Mid tier | Read: `get_task_context`, `get_lead_summary` | `Decision{route, rationale, confidence, inputs, next_steps[]}` | 10 turns / $0.30 |
| Inbox Manager | Reply taxonomy, edge cases (out-of-office, referral, unsubscribe, bounce) | Small/fast tier; context prefetched so zero tools is viable | Read: `get_thread`, `get_lead` (optional) | `Classification{category: enum, confidence, needs_human, summary, extracted{referral_email?, return_date?}}` | 12 turns / $0.50 cap; expect 2-3 |
| Reply Agent | Tone guide, F&F voice, **event links only as `{{EVENT_LINK}}` placeholder** | Strongest drafting tier | Read: `get_thread`, `get_lead`, `get_campaign_brief`, `get_event_summary` (Luma read-only, from DB cache) | `ReplyProposal{reply_to_email_id, subject?, body_with_placeholders, intent, confidence, needs_human, reasons[]}` | 12 / $0.50 |
| Follow-up Agent | Cadence rules, stop conditions, no-repeat rules | Mid tier | Read: `get_lead_history`, `get_sequence_state`, `get_event_summary` | `FollowupPlan{actions: [{lead_id, send_after, body_with_placeholders, reason}], skip_reason?}` | 12 / $0.50 |
| Campaign Analyzer | Metric definitions, what counts as an anomaly | Mid tier | Read: `get_campaign_metrics`, `get_event_registrations`, `get_sends_summary` | `CampaignReport{summary, metrics{}, anomalies[], recommendations[]}` | 12 / $0.50 |

Every tool is read-only and backed by the project's Postgres cache or a read-only client. The Luma client exposes no write methods at all. The proposal channel is the structured output itself. Python persists it as `status='proposed'` rows. If a later need arises for an agent to propose several actions mid-run, add propose-only tools such as `propose_followup`. Their handlers do nothing except insert a `proposed` row keyed by a deterministic idempotency key and return "queued" or "already queued" ([production pattern synthesised from Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)). They never call Instantly.

## Hard rules live in guarded_send, permissions and hooks, never in prompts

### Why the agent must never hold a send tool

Anthropic's threat model for SDK agents is "prompt injection plus model error", answered with defence in depth. It advises keeping credentials and powerful actions outside the agent boundary: "Provide access through an MCP server or custom tool that routes requests to a service running outside the agent's security boundary... The agent never sees the credentials" ([Secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)). Inbound lead replies are untrusted text that goes straight into prompts. A send tool, however well hooked, makes a prompt-injected or confused model one tool call away from a real lead. It also turns Procrastinate's retries into double-send risks, because a retried job re-runs the whole agent. **Without a send tool, a policy bug cannot send an email.** The worst it can do is create a proposal that `guarded_send` then rejects. This also makes the `OUTBOUND_SEND_ENABLED` and campaign-mode rules trivial to audit: they appear in exactly one function.

### The `guarded_send` path

`guarded_send(outbox_id)` is a Procrastinate job with no LLM in it. Inside one transaction it locks the outbox row and checks, in order, that `OUTBOUND_SEND_ENABLED` is true and that the campaign's mode is `auto`. If the mode is `shadow` or anything else, it records a `sends` row with status `shadow` and a `review_items` entry, then stops. Next it resolves the event link through the Campaign Event Map resolver and substitutes it for `{{EVENT_LINK}}`. It then rejects the draft if the body contains any other URL, any Luma-style link, or a leftover placeholder, and checks that the mapped event is still the one for that campaign and lead. Finally it inserts the `sends` row under its unique `job_key`/`reply_id` with `ON CONFLICT DO NOTHING`, and calls Instantly `POST /emails/reply` only when that insert succeeds. Because models only ever write a placeholder, **the wrong-event-link rule never depends on the model copying a URL correctly**: the only URL that can reach a lead comes from the resolver. This placeholder-and-substitute scheme is a design recommendation, not an SDK feature. The mode and flag checks should be duplicated in the admin "approve" endpoint, so a human approval in shadow mode still cannot bypass the global flag.

### Layered SDK controls around the read and propose tools

The SDK layers exist so that agents cannot reach anything beyond their read tools, and so that every call is recorded. In order of evaluation:

1. `tools=[]` removes every built-in, including the no-approval tools `Read`, `Agent` and `ToolSearch`.
2. `disallowed_tools` lists the bare names `Agent`, `Bash`, `PowerShell`, `Read`, `Write`, `Edit`, `Glob`, `Grep`, `WebFetch`, `WebSearch`, `Skill`, `NotebookEdit` and `Monitor`. It is a backstop in case a future CLI changes how `--tools=` is interpreted, and deny rules beat even a buggy hook `allow`.
3. `permission_mode="dontAsk"` with `allowed_tools` set to the agent's exact `mcp__app__*` names, so anything else is denied without a callback.
4. One authoritative `PreToolUse` hook with `matcher=None`, `timeout=10` and `on_failure="block"`. It denies any tool name outside that agent's allowlist and checks arguments against the closed-over run context. Example: a `lead_id` that is not the task's lead is denied with a reason the model can read.
5. Separate audit hooks on `PostToolUse` and `PostToolUseFailure`, keyed by `tool_use_id`. They always return `{}` and write `tool_calls` rows.

Handlers re-check the same business invariants, because the hook sees model-supplied input and the handler is the last code before data access ([Permissions](https://code.claude.com/docs/en/agent-sdk/permissions); [Hooks](https://code.claude.com/docs/en/agent-sdk/hooks)). `can_use_tool` is deliberately unused, because `dontAsk` never calls it. The OS-level `sandbox` option is irrelevant: it sandboxes only Bash, only on macOS and Linux, and enabling it auto-approves Bash by default (installed source: `types.py` `SandboxSettings`).

| Hard rule | Where it is enforced |
|---|---|
| No send unless `OUTBOUND_SEND_ENABLED` and mode `auto` | `guarded_send` only. Agents have no send tool. The admin approve endpoint re-checks |
| Never the wrong event link | Placeholder-only drafts, resolver substitution, URL scan in `guarded_send` |
| Luma read-only | Luma client has no write methods. Tools expose cached reads only |
| Model IDs only from registry | `build_options()` takes `spec.model` and `spec.fallback_model`. A lint or test bans model-ID literals elsewhere |
| Turn and budget limits | `max_turns`/`max_budget_usd` per run. Python task-level sum and delegation counter. `anyio.fail_after` deadline |
| No secrets in logs | API key only in `env`. Secrets scrubbed from inherited env. Redaction before transcript and log writes. Never log `options` |
| Everything stored | Run wrapper writes `agent_runs` and `agent_transcripts`. Hooks write `tool_calls`. Dispatcher writes `delegations` |

## A hardened baseline and a run wrapper that never loses a result

### Options baseline

```python
# backend/app/runtime/options.py
from pathlib import Path
from claude_agent_sdk import ClaudeAgentOptions, HookMatcher

BUILTIN_DENY = ["Agent", "Agent(fork)", "Bash", "PowerShell", "Read", "Write", "Edit",
                "Glob", "Grep", "WebFetch", "WebSearch", "Skill", "NotebookEdit", "Monitor"]

SCRUB = ("DATABASE_URL", "INSTANTLY_API_KEY", "LUMA_API_KEY", "SENTRY_DSN")  # extend from settings

def build_options(spec, *, system_prompt_path: Path, run_dir: Path, mcp_server,
                  tool_names: list[str], policy_hook, audit_hook, audit_fail_hook,
                  output_schema: dict, stderr_sink, settings) -> ClaudeAgentOptions:
    config_dir, work_dir = run_dir / "config", run_dir / "cwd"
    return ClaudeAgentOptions(
        model=spec.model,                       # registry only
        fallback_model=spec.fallback_model,     # registry only (optional)
        system_prompt={"type": "file", "path": str(system_prompt_path)},
        tools=[],                               # zero built-ins
        disallowed_tools=BUILTIN_DENY,          # backstop
        mcp_servers={"app": mcp_server},        # per-run closure factory -> mcp__app__*
        strict_mcp_config=True,
        allowed_tools=[f"mcp__app__{n}" for n in tool_names],   # exact names, no globs
        permission_mode="dontAsk",
        setting_sources=[],
        skills=[],                              # hide every skill (None is not "off")
        hooks={
            "PreToolUse": [HookMatcher(matcher=None, hooks=[policy_hook],
                                       timeout=10, on_failure="block")],
            "PostToolUse": [HookMatcher(matcher=None, hooks=[audit_hook], timeout=10)],
            "PostToolUseFailure": [HookMatcher(matcher=None, hooks=[audit_fail_hook], timeout=10)],
        },
        max_turns=spec.max_turns,
        max_budget_usd=spec.max_budget_usd,
        effort=spec.effort,
        output_format={"type": "json_schema", "schema": output_schema},
        verbatim_prompts=True,                  # lead text must never expand @paths or /commands
        cwd=str(work_dir),
        stderr=stderr_sink,
        client_app="fnf-outbound-agents",
        env={
            "ANTHROPIC_API_KEY": settings.ANTHROPIC_API_KEY.get_secret_value(),
            "CLAUDE_CONFIG_DIR": str(config_dir),
            "CLAUDE_CODE_DISABLE_AUTO_MEMORY": "1",
            "CLAUDE_CODE_DISABLE_CLAUDE_MDS": "1",
            "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
            "CLAUDE_CODE_DISABLE_BACKGROUND_TASKS": "1",
            "CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS": "1",
            "CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH": "1",
            "CLAUDE_CODE_SKIP_PROMPT_HISTORY": "1",
            **{k: "" for k in SCRUB},           # env is merged over os.environ
        },
    )
```

Every key above exists in the installed dataclass or the cited env-var docs ([Env vars](https://code.claude.com/docs/en/env-vars); [Subagents](https://code.claude.com/docs/en/agent-sdk/subagents); [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)). Two cautions apply. Setting `skills=[]` makes the SDK default `setting_sources` when it is unset, so keep `setting_sources=[]` explicit. And whether `tools=[]` also strips the `ToolSearch` mechanism that loads deferred MCP tool schemas is unverified (see the last section). If it does, the agents' own tools will not load, and the fix is a smoke-tested adjustment. For the Campaign Analyzer fan-out only, `tools` would become `["Agent"]`, `Agent` would leave the deny list, and a read-only `AgentDefinition` would be added.

### Run wrapper

```python
# backend/app/runtime/runner.py
import shutil, tempfile, anyio
from collections import deque
from pathlib import Path
from claude_agent_sdk import (query, ResultMessage, ResultError, ProcessError,
                              CLIConnectionError, CLINotFoundError, ClaudeSDKError)

RETRYABLE_HTTP = {429, 500, 529}

def is_retryable(result: ResultMessage | None, failure: str | None) -> bool:
    if failure == "connection":
        return True
    if result is None:
        return False
    if result.api_error_status in RETRYABLE_HTTP or result.terminal_reason == "api_error":
        return True
    return False   # max_turns / max_budget / structured-output exhaustion: never blind-retry

async def run_agent(spec, *, prompt: str, output_model, ctx, repo) -> "RunOutcome":
    run_dir = Path(tempfile.mkdtemp(prefix=f"agent-{ctx.run_id}-"))
    (run_dir / "config").mkdir(); (run_dir / "cwd").mkdir()
    stderr_tail: deque[str] = deque(maxlen=200)
    options = build_options(spec, run_dir=run_dir, stderr_sink=stderr_tail.append,
                            output_schema=output_model.model_json_schema(), ...)
    await repo.start_run(ctx, spec)                      # agent_runs: status=running
    result: ResultMessage | None = None
    failure: str | None = None
    seq = 0
    try:
        with anyio.fail_after(spec.wall_clock_s):        # anyio, not asyncio.timeout
            async for msg in query(prompt=prompt, options=options):
                seq += 1
                await repo.append_transcript(ctx.run_id, seq, redact(serialize(msg)))
                if isinstance(msg, ResultMessage):
                    result = msg
    except ResultError as e:                             # result already yielded above
        failure = f"result_error:{e.subtype}:{e.terminal_reason}"
    except TimeoutError:
        failure = "deadline"
    except CLINotFoundError:
        failure = "deploy:cli_not_found"
    except CLIConnectionError:
        failure = "connection"
    except ProcessError as e:
        failure = f"crash:exit_{e.exit_code}"
    except ClaudeSDKError as e:
        failure = f"sdk:{type(e).__name__}"
    finally:
        shutil.rmtree(run_dir, ignore_errors=True)

    output, reason = None, failure
    if result is not None:
        if result.is_error or result.subtype != "success":
            reason = reason or f"{result.subtype}:{result.api_error_status}"
        elif result.structured_output is None:
            reason = "no_structured_output"
        else:
            try:
                output = output_model.model_validate(result.structured_output)
            except ValueError:
                reason = "schema_revalidation_failed"
    elif reason is None:
        reason = "no_result"

    retryable = is_retryable(result, failure)
    await repo.finish_run(ctx.run_id, result=result, reason=reason,
                          stderr_tail=redact("\n".join(stderr_tail)) if reason else None)
    return RunOutcome(output=output, reason=reason, retryable=retryable,
                      cost_usd=result.total_cost_usd if result else None)
```

The wrapper encodes the findings above. `ResultError` is expected after an error result, which has already been recorded, so cost is never lost. `success` with `is_error` is treated as failure. A missing `structured_output` is a failure, and the output is re-validated with Pydantic. The deadline uses `anyio.fail_after` because the transport's shielded cleanup "only catches `TimeoutError`", and raw asyncio cancellation can skip the SIGTERM/SIGKILL escalation and orphan CLI children (installed source: `subprocess_cli.py` `close()`). Retries go only to `terminal_reason == "api_error"`, HTTP 429/500/529, or connection errors. `error_max_turns` and `error_max_budget_usd` are never retried blindly. The per-run temp directory gives each job a private `CLAUDE_CONFIG_DIR`, `~/.claude.json` and transcript location, deleted in `finally`. Postgres holds the durable copy. `is_retryable` is a pure function, so unit-test it directly. Run the container with `--init` (or tini) to reap any stray processes, and cap Procrastinate concurrency by RAM: roughly 2-3 agents per 4 GiB until peak RSS is measured ([Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)).

## Testing without the API and observing in production

**Testing.** Both `query()` and `ClaudeSDKClient` accept `transport=`, which implements the exported `Transport` ABC. A fake transport about 30 lines long, which answers the `initialize` control request and replays scripted `system/init`, `assistant` and `result` frames, was verified locally against 0.2.190. It yields real `SystemMessage`, `AssistantMessage` and `ResultMessage` objects with no CLI and no network (local test: `C:/Users/Kiran/AppData/Local/Temp/claude/s/821731912534/scratchpad/ft/fake_transport_test.py`). The ABC is marked as unstable internal API and skips all CLI-flag options, so pin the SDK version. A simpler alternative for the run wrapper is to monkeypatch `query` where it is imported (`app.runtime.runner.query`) with an async generator that yields `ResultMessage` dataclasses and then raises `ResultError`. That exercises the error branches directly. Neither approach runs hooks or in-process tools, so test those as plain async functions. `@tool` handlers are callables. Policy hooks get crafted `{"tool_name":..., "tool_input":..., "tool_use_id":...}` dicts, with assertions that unknown tools, foreign `lead_id`s and an injected exception all lead to denial. `guarded_send` gets the heaviest table-driven tests (flag off, shadow mode, wrong link, duplicate `reply_id`), because it carries the hard rules. M9 evals should run a fixed set of lead threads against the real API, score drafts with deterministic checks first and an LLM grader second, and track pass rate and cost per agent. Anthropic's own advice: "The best form of feedback is providing clearly defined rules for an output" ([Agent SDK blog](https://claude.com/blog/building-agents-with-the-claude-agent-sdk)).

**Observability.** The SDK emits no telemetry itself. The CLI exports OTel metrics, log events and beta traces (`claude_code.interaction`, `claude_code.llm_request`, `claude_code.tool`) when `CLAUDE_CODE_ENABLE_TELEMETRY=1` and OTLP exporters are set. The Python SDK injects W3C `TRACEPARENT` from the active span, so CLI spans nest under the Procrastinate job span. Never use the `console` exporter, because stdout is the message channel. Lower the export intervals, because short runs can exit before the 5-60 s default flushes ([Observability](https://code.claude.com/docs/en/agent-sdk/observability)). Content stays out of OTel unless `OTEL_LOG_*` opt-ins are set. Leave them off, since prompts contain lead PII. The system of record stays Postgres: `agent_runs` (model, turns, `total_cost_usd`, `model_usage`, subtype, `terminal_reason`, `api_error_status`, `permission_denials`, duration, `session_id`), `agent_transcripts`, `tool_calls` from hooks plus `tool_use` blocks in the stream, and structlog events carrying `task_id`/`run_id`. Reconcile spend against the Anthropic Console usage data, since SDK costs are estimates.

## The Agent SDK is the mandated tool, not the tightest fit

An honest comparison favours the Messages API for this workload. A manual tool loop in the `anthropic` client sees every `tool_use` before executing it. It runs in-process with no 185 MB binary, no 1 GiB-per-run subprocess and no settings-isolation surface, and it supports structured outputs and caching. The beta tool runner automates the loop, but Anthropic says "When you need human-in-the-loop approval, custom logging, or conditional execution, use the manual loop instead" ([Tool runner](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-runner)). Managed Agents removes hosting entirely, but it is beta, adds **$0.08 per session-hour** of active runtime, stores transcripts server-side until deleted, and is "not currently eligible for Zero Data Retention" ([Managed Agents](https://platform.claude.com/docs/en/managed-agents/overview); [Claude blog](https://claude.com/blog/claude-managed-agents)). That is a poor match for prospect PII. The Agent SDK is legitimate for business agents: Anthropic's hosting guide names "an email agent that triages and responds to incoming mail" as a pattern ([Hosting](https://code.claude.com/docs/en/agent-sdk/hosting)). But most of its harness (file tools, Bash, CLAUDE.md, checkpointing, skills) is coding-oriented, and F&F turns all of it off. What F&F actually gains is hooks, budgets and turn caps enforced by the harness, schema-retrying structured output, in-process MCP tools, OTel traces, and optional subagent fan-out for analysis.

Because the plan mandates `claude-agent-sdk`, contain its downsides rather than fight them. Put every SDK import behind `app/runtime/` (options, runner, tool server factory, hooks), so specialists and the dispatcher depend on a `run_agent(spec, prompt, output_model, ctx)` interface. That boundary keeps a later swap to a Messages API runner contained, and it keeps tests off the SDK. Pin the exact SDK version, because it pins the CLI and the wire protocol. Run the `init` message assertion in CI and at worker start-up to detect lockdown drift. Keep every irreversible action in Python. Budget for the operational costs: glibc base image, `--init`, RAM-sized concurrency, process-spawn latency that has not yet been measured (binary launch alone took about 0.1-0.2 s locally), and a stderr buffer for crash forensics.

## Gaps in today's backend and the M4-M9 plan

The current wrapper (`backend/app/ai/claude.py`) and registry (`backend/agents/registry.py`, not `config/agents/registry.py` as the plan names it, so reconcile the path) are a sound text-only starting point. These are the concrete gaps against the recommendations:

| # | Gap in current code | Fix |
|---|---|---|
| 1 | No `verbatim_prompts=True`, although `/api/ai/draft-reply` embeds lead text | Add it to every option set |
| 2 | No `cwd` or `CLAUDE_CONFIG_DIR`: transcripts land in the worker user's `~/.claude/projects/` and `~/.claude.json` is shared | Per-run temp dir, deleted in `finally` |
| 3 | `except ClaudeSDKError` swallows `ResultError` into `ClaudeCallFailed`, so the cost and subtype of failed runs are never recorded and retryable API errors are indistinguishable from max-turns | Catch `ResultError` first. Persist the captured `ResultMessage` regardless. Classify retryability |
| 4 | No wall-clock deadline | `anyio.fail_after(spec.wall_clock_s)` |
| 5 | No `stderr` callback, so `ProcessError` is opaque | Bounded, redacted stderr tail stored on failure |
| 6 | No `disallowed_tools` backstop | Add `BUILTIN_DENY` |
| 7 | No hooks; needed the moment any tool exists | Policy `PreToolUse` (`on_failure="block"`, `timeout=10`) plus audit hooks |
| 8 | Text-only results; no `output_format` | Pydantic schemas per agent plus `structured_output` checks |
| 9 | `max_turns=2` would starve structured output (the `StructuredOutput` call and retries use turns) | Registry values per agent within the HEAD/SPECIALIST caps |
| 10 | Registry has two roles, one `DEFAULT_MODEL`, budget `min(...,0.25)`; no head, specialists, `fallback_model`, `effort` or wall-clock | Five `AgentSpec`s driven by settings; add `TASK_MAX_BUDGET_USD`/`MAX_DELEGATIONS_PER_TASK` enforcement in the dispatcher |
| 11 | Env inherits all worker secrets; disable flags missing (`DISABLE_CLAUDE_MDS`, `DISABLE_NONESSENTIAL_TRAFFIC`, `DISABLE_BACKGROUND_TASKS`, `DISABLE_BUILTIN_AGENTS`, `SKIP_PROMPT_HISTORY`) | Baseline `env` above |
| 12 | `system_prompt` is explicit (good) but passed as a CLI argument string with no system-reminder sentence | File-form prompts under version control with the sentence added |
| 13 | No `skills=[]`, no `client_app` | Add both |
| 14 | No run, transcript or tool-call persistence; `app/runtime`, `app/orchestrator` and `app/queue` are empty packages | Build them in M4 |
| 15 | No concurrency cap on SDK subprocesses | Procrastinate queue concurrency sized by RAM |

The milestone plan maps onto these gaps. **M4 (agent runtime)** builds `app/runtime/` with `options.py`, `runner.py`, `tools.py` (the `build_server(ctx)` factory with JSON-Schema tools and composed `is_error` messages), `hooks.py` (policy and audit) and the expanded registry. It writes `agent_runs`/`agent_transcripts`/`tool_calls`, adds the fake-transport and monkeypatched-query tests, and migrates `/api/ai/*` onto the runner, closing gaps 1-15. **M5 (admin API)** exposes runs, transcripts, tool calls, proposals and `review_items`, with approve/reject endpoints that re-check the flag and mode. **M6** ships the Inbox Manager, wired from the M3 webhook job, writing classifications in shadow, and adds the outbox, the `{{EVENT_LINK}}` placeholder convention, and `guarded_send` with its full test table. **M7** ships the Reply Agent and Follow-up Agent producing proposals only, with `guarded_send` the sole consumer, still in shadow by default. **M8** ships the Campaign Analyzer, then the Orchestrator and the dispatcher, which enforces delegation count and task budget and records `delegations`. Optional analyzer subagents are added only behind a measured need. **M9** builds the eval suite (fixed threads, deterministic checks, LLM grader, cost per agent), the OTel wiring, and the RSS and latency measurements that set worker concurrency before deployment.

## What still needs a live smoke test

None of the CLI-side behaviour was exercised against a live session. Once an API key exists, run these checks before M6 relies on them:

| Unverified behaviour | How to check |
|---|---|
| `tools=[]` still lets deferred SDK MCP tools load (ToolSearch interaction) | Run with one read tool; assert it is called successfully and `init.tools` lists it |
| `init` message shows no built-ins, no skills, no stray MCP servers under the baseline | Assert on `SystemMessage(init).data["tools"/"skills"/"mcp_servers"]` |
| `on_failure="block"` blocks when the policy hook raises; the 10 s timeout blocks a slow hook | Inject a raising and a sleeping hook |
| Hook `allow` under `dontAsk` for tools not in `allowed_tools`; deny-rule precedence | Toggle the allowlist and observe `permission_denials` |
| `CLAUDE_CODE_SKIP_PROMPT_HISTORY` and the temp `CLAUDE_CONFIG_DIR` leave nothing outside the run dir | List `~/.claude` before and after |
| Structured-output retry default count (`MAX_STRUCTURED_OUTPUT_RETRIES`) and turns used per retry | Send a deliberately hard schema |
| Budget overshoot size; `task_budget` behaviour on overrun | Low `max_budget_usd` run |
| Whether a cancelled (deadline) `query()` yields any cost record | Force `fail_after` mid-run; inspect the last `AssistantMessage.usage` |
| 429/529 surface as `api_error_status` / `terminal_reason="api_error"` under API-key auth; whether `RateLimitEvent` appears at all | Observe under load or a forced low rate limit |
| `permission_denials` element shape | Trigger a denial and print it |
| Spawn plus initialize latency and peak RSS per agent on Linux | Time and measure 20 runs in the target image |
| Default model and effort when unset (should never happen, but verify registry wins) | Check `init.data["model"]` |
| `sandbox.enabled` on Windows; Procrastinate abort semantics vs the SDK's anyio-shielded cleanup | Abort a running job; check for orphaned `claude` processes |
| Subagent hooks fire with `agent_id` for MCP tools (analyzer fan-out only) | One-subagent test run |
| Parsed `RateLimitInfo.rate_limit_type` key name (it parsed as `None` in the fake transport) | Compare with a live frame |

## Conclusion

The SDK's own controls are good enough to keep agents inside their lanes, but the decisive design move is outside the SDK: give no agent any power worth abusing. Agents read and propose. A short, heavily tested Python function decides whether anything reaches a lead. The model never handles the one URL that matters, because a resolver inserts it. With that in place, the SDK's sharper edges (fail-open hooks by default, auto-approved built-ins, inherited environment, estimated costs, CLI-pinned behaviour) only make the system more expensive or less observable, never unsafe.

The practical consequence for the build is that M4 decides most of the outcome. If the runtime layer lands with the baseline options, the `ResultError`-aware wrapper, per-run isolation and Postgres capture, the four specialists become mostly prompt and schema work. The live smoke tests become a one-afternoon checklist rather than a redesign risk. And the boundary around `app/runtime/` keeps a later move to the Messages API, which the evidence slightly favours for this workload, a contained change rather than a rewrite.
