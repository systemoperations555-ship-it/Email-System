# Multi-agent orchestration with the Claude Agent SDK (Python, claude-agent-sdk 0.2.190)

Ground truth: the installed package at `backend/.venv/Lib/site-packages/claude_agent_sdk/` reports `__version__ = "0.2.190"` and bundles Claude Code CLI `2.1.337` (`_version.py`, `_cli_version.py`, `_bundled/claude.version`). Where these notes cite "installed types.py" they mean `C:/Users/Kiran/OneDrive/Desktop/Cold Email System FNF/backend/.venv/Lib/site-packages/claude_agent_sdk/types.py` (read on 2026-12-09, no API calls made). Docs were fetched from code.claude.com on the same date.

## 1. AgentDefinition in 0.2.190, how subagents are invoked, what the parent sees, and what they inherit (tools, MCP, hooks, SubagentStart/Stop)

### Takeaway
In 0.2.190, `AgentDefinition` has 14 fields: description, prompt, tools, disallowedTools, model, skills, memory, mcpServers, initialPrompt, maxTurns, background, effort, permissionMode. Python lacks the TS-only `autoCompactWindow` and `omitClaudeMd`. The parent starts a subagent by calling the `Agent` tool (it shows as `Task` in the init tools list). It gets back only the subagent's final message, which it may paraphrase. Subagents inherit the parent's tools, MCP tools and permission rules unless you narrow them. Programmatic hooks also fire inside subagents and carry `agent_id`/`agent_type`, and Python supports the `SubagentStart` and `SubagentStop` hook events.

### Cited Findings
- **Installed fields (ground truth):** `description: str`, `prompt: str`, `tools: list[str] | None`, `disallowedTools`, `model` (alias "sonnet"/"opus"/"haiku"/"inherit" or a full model ID), `skills: list[str]`, `memory: Literal["user","project","local"]`, `mcpServers: list[str | dict]` (a server name or an inline {name: config}), `initialPrompt`, `maxTurns`, `background: bool`, `effort: EffortLevel | int` (EffortLevel = low/medium/high/xhigh/max), `permissionMode`. A code comment says passing "Skill" in `tools` is deprecated in favour of `skills`. Source: installed types.py, lines 108–126.
- The docs table lists the same fields plus `autoCompactWindow` and `omitClaudeMd`, and says of both: "The Python SDK's AgentDefinition doesn't have this field." Field names such as `disallowedTools`/`mcpServers` stay camelCase in Python to match the wire format. — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- `tools`: "If omitted, inherits every tool available to subagents"; listing a tool "doesn't pre-approve it". `disallowedTools` accepts `mcp__server`, `mcp__server__*` and `mcp__*`. `mcpServers` means "MCP servers to add to any that this agent inherits". `initialPrompt` is "Ignored when the agent is invoked as a subagent". `maxTurns`: at the limit "Claude Code returns its output marked as partial". — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- **Invocation:** "Claude invokes subagents through the `Agent` tool." The tool "appears as `"Agent"` in `tool_use` blocks but as `"Task"` in the `system:init` tools list", so match both names. Claude chooses a subagent from its `description`, or you can name it in the prompt ("Use the code-reviewer agent..."). — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- A built-in `general-purpose` subagent is always available unless you set `CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS=1`. Forks (`subagent_type: "fork"`, which copy the parent conversation) are available from CLI v2.1.302 and can be blocked with `disallowed_tools=["Agent(fork)"]`. — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- **What the parent sees:** "intermediate tool calls and results stay inside the subagent; only its final message returns to the parent." Also: "The parent receives the subagent's final report, but may summarize it in its own response." From v2.1.210, Claude Code scans the final message for instruction-shaped patterns. It neutralizes imitations of `<system-reminder>` tags and `Human:`/`Assistant:` turn markers, and prepends a `[harness: ...]` line. — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- **Context passed in:** "The only content you pass from parent to subagent is the Agent tool's prompt string." The subagent receives its own `AgentDefinition.prompt`, the Agent tool prompt, the project CLAUDE.md (if setting sources load it), and tool definitions. It does not receive the parent's history or the parent's system prompt. It does inherit the extended thinking configuration. — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- **Background by default:** "By default, a subagent your main agent spawns runs in the background. The Agent tool result has `status: "async_launched"`, and the report arrives in a later turn." Claude waits (status `completed`) only when its next action needs the report, or when the prompt tells it to wait. — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- **Inheritance:** "Subagents inherit the built-in tools and MCP tools available in the main conversation, narrowed by two filters." "Each inherits the parent conversation's permission rules." Subagents never get these tools: `AskUserQuestion`, `EnterPlanMode`, `Workflow`, `ScheduleWakeup`, and `Agent` once at the depth limit, among others. "Background subagents also lose most built-in tools." — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- **Permission mode inheritance:** if the parent runs in `bypassPermissions`, `acceptEdits` or auto mode, "your subagent runs in that same mode and Claude Code ignores the `permissionMode` you set". A per-agent `permissionMode` takes effect only when the parent is in `default` or `dontAsk`. — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- **Model precedence:** "1. The per-invocation `model` parameter Claude passes when it starts the subagent 2. The `model` field in the subagent's definition... 3. `CLAUDE_CODE_SUBAGENT_MODEL` 4. The main conversation's model." So the parent model can override the model your definition sets. — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- **Hooks:** settings-file hooks "fire for the subagent's tool calls the same way they do in the main conversation". Programmatic hook callbacks "also fire inside subagents. The hook input... carries `agent_id` and `agent_type` fields that identify which agent fired the hook." — [Claude Code subagents](https://code.claude.com/docs/en/sub-agents); [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features)
- **Installed hook types:** the Python `HookEvent` literal includes PreToolUse, PostToolUse, PostToolUseFailure, UserPromptSubmit, Stop, SubagentStop, PreCompact, Notification, SubagentStart and PermissionRequest. `SubagentStartHookInput` carries `agent_id` and `agent_type`. `SubagentStopHookInput` carries `agent_id`, `agent_transcript_path`, `agent_type` and `last_assistant_message`. A SubagentStart hook can return `additionalContext`, and a SubagentStop hook's `additionalContext` "is non-error feedback delivered to the subagent; the subagent continues". Tool-lifecycle hooks get `agent_id`, which is "the only reliable way to attribute each one to the correct sub-agent" when subagents run in parallel. `ToolPermissionContext` (used by `can_use_tool`) also has an `agent_id` field. Source: installed types.py, lines 260–274, 324–335, 363–384, 485–522 and 633–672.
- **Errors:** "An API error that ends the subagent early, such as a rate limit, is never delivered as its result." In foreground runs it fails with `Agent terminated early due to an API error`. In background runs "the subagent is marked failed, and the message Claude receives... names the API error and includes the subagent's last output." — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents); [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- **Stream visibility:** `forward_subagent_text=False` is the default. Only the subagent's tool_use/tool_result blocks are forwarded, as messages whose `parent_tool_use_id` is the spawning Agent tool_use id. Set it to True to forward text and thinking too. `list_subagents()` and `get_subagent_messages()` read subagent transcripts after the run. Source: installed types.py, line ~2669 and `_internal/sessions.py` lines 1514 and 1556.

### Inferences
- In design (a), the head's output to your code is free text plus whatever it chose to say about each specialist's report. Getting the verbatim specialist output takes extra prompting, or reading hooks and transcripts.
- Because the parent can pass a per-invocation `model`, and permission mode follows the parent in permissive modes, the per-agent model and permission settings in design (a) are defaults rather than guarantees. Design (b) sets each specialist's `ClaudeAgentOptions` (model, tools, permission_mode, max_budget_usd) directly.

### Gaps
- Whether `effort` and `memory` in a Python AgentDefinition behave exactly as in TypeScript was not tested at runtime (no API calls allowed). UNVERIFIED.
- The exact schema of the Agent tool input (e.g. whether `model` is exposed to Claude in every CLI build) was not inspected at the wire level. UNVERIFIED.

## 2. Parallelism, nesting, and cost reporting for subagents

### Takeaway
Subagents can run in parallel (at least 20 at once by default) and can nest up to 3 levels below the main agent by default. Their spend is included in the single `total_cost_usd` and `model_usage` of the parent query, but the result's `usage` field excludes it. No per-subagent dollar figure is attributed in Python. The task messages report only tokens, tool uses and duration per task.

### Cited Findings
- "multiple subagents can run concurrently, so independent subtasks finish in the time of the slowest one rather than the sum of all of them." — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- Limits (Python SDK ≥0.2.127):
  - `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH` defaults to "3 layers of subagents below your main agent"; set it to `1` to stop nesting.
  - `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` defaults to "At least 20". At the limit, spawns get `Concurrent subagent limit reached`.
  - `max_budget_usd` "Counts the call's own spend, subagent requests included". At the cap it refuses new spawns (`Budget limit reached`), stops running background subagents, and ends the turn with `error_max_budget_usd`.
  - "Claude decides on its own when to spawn a subagent and how many to spawn... one prompt can grow into a tree of agents."
  - Source: [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- "Claude Opus 5 delegates to subagents more readily than earlier models." With a custom system prompt, Claude Code does not add its "don't call the Agent tool unless asked" line, so you must add your own delegation instruction. "Either instruction only steers Claude, so set the limits as well." — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents)
- Cost fields on the result:
  - `usage` is "Excluded. Counts only the top-level agent loop".
  - `total_cost_usd` is "Included. Counts subagent requests".
  - `modelUsage`/`model_usage` is "Included... broken down by model".
  - "The `total_cost_usd` and `costUSD` fields are client-side estimates, not authoritative billing data... Don't bill end users or trigger financial decisions from these fields."
  - Source: [Track cost and usage](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- "If you make multiple independent `query()` calls, each result reflects only the cost of that individual call," so the caller sums them. — [Track cost and usage](https://code.claude.com/docs/en/agent-sdk/cost-tracking)
- Installed types: `TaskUsage` = {total_tokens, tool_uses, duration_ms} on `TaskProgressMessage`/`TaskNotificationMessage`. There is no USD field. `ModelUsage` has inputTokens, outputTokens, cache read/creation, webSearchRequests, costUSD, contextWindow and maxOutputTokens. `ResultMessage` has `total_cost_usd`, `usage`, `model_usage`, `structured_output`, `permission_denials`, `errors`, `terminal_reason` and `api_error_status`. Source: installed types.py, lines 1587–1593, 1620–1680, 1740–1754 and 1766–1800.
- Separate prompt-cache TTL controls exist for subagents (`CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL`). — [Track cost and usage](https://code.claude.com/docs/en/agent-sdk/cost-tracking)

### Inferences
- In design (a), per-specialist cost can only be approximated, from model_usage when each specialist uses a different model, or from TaskUsage tokens. In design (b), each specialist's `query()` returns its own `ResultMessage`, so per-agent cost, turns, errors and budget come out directly. That suits an audit log.
- If the four specialists in design (a) shared one model, `model_usage` could not separate their spend.

### Gaps
- No documented way to set a per-subagent USD budget inside one session; only the whole-query `max_budget_usd` exists. Per-agent `maxTurns` and `effort` are the only per-agent bounds.

## 3. Skills: what they are, how `skills` and `setting_sources` load them, fit for per-agent playbooks, and the production risks of user/project settings

### Takeaway
A Skill is a folder with a `SKILL.md` file (YAML `name` + `description` plus instructions, with optional extra files and scripts). Skills load only from the filesystem through setting sources; there is no programmatic registration API. They work as playbooks (tone guides, reply playbooks): a per-subagent `skills=[...]` list preloads their full content, and in design (b) you can enable a different list per `query()`. In a server, omitting `setting_sources` loads user, project and local settings (CLAUDE.md, hooks, skills, agents) from the host. That is a real isolation and injection risk, so production should pass an explicit, minimal list.

### Cited Findings
- Skills are "organized folders of instructions, scripts, and resources that agents can discover and load dynamically." SKILL.md "must start with YAML frontmatter that contains... `name` and `description`."
- Skills use progressive disclosure: only the metadata loads at startup, the body loads when relevant, and linked files load only when needed.
- On security: "Install skills only from trusted sources"; malicious skills "could... direct Claude to exfiltrate data."
- Source: [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills)
- "Unlike subagents, which you can define in the agents option, you create skills as files on disk. The SDK doesn't provide a programmatic API for registering them." Skills come from `~/.claude/skills/`, `<cwd>/.claude/skills/` and parent dirs up to the repo root, from `add_dirs`, or via the `plugins` option "to load skills from a specific path". — [Extend agents with skills](https://code.claude.com/docs/en/agent-sdk/skills)
- The installed `skills` docstring says:
  - `None` means "no SDK auto-configuration. The CLI's own defaults still apply, so this is not 'skills off'"; use `[]` to suppress all.
  - `"all"` enables every discovered skill. A list enables exact names only, and wildcards raise errors.
  - "This is a context filter, not a sandbox: unlisted skills are hidden... but their files remain on disk and are reachable via Read/Bash. Do not store secrets in skill files."
  - Setting `skills` also auto-adds the Skill tool and the setting sources.
  - Source: installed types.py, lines 2773–2792
- "Restricting the list doesn't restrict subagents or dispatch by name": sending `/<name>` runs a user-invocable skill even if it is not on the list. — [Extend agents with skills](https://code.claude.com/docs/en/agent-sdk/skills)
- Per-subagent: `AgentDefinition.skills` preloads skills "into the agent's context at startup", at most the first 32 distinct names; skills that set `disable-model-invocation: true` cannot be preloaded. A subagent does not receive "Preloaded skill content, unless listed in AgentDefinition.skills". — [Subagents in the SDK](https://code.claude.com/docs/en/agent-sdk/subagents); [Claude Code subagents](https://code.claude.com/docs/en/sub-agents)
- **setting_sources default:** the installed docstring says "When None, all sources are loaded (matches CLI defaults). Pass [] to disable filesystem settings (SDK isolation mode), for example when cwd may be untrusted: project settings can run hooks. Must include 'project' to load CLAUDE.md files." (installed types.py, lines 2760–2771). The [claude-code-features doc](https://code.claude.com/docs/en/agent-sdk/claude-code-features) agrees ("Omitting settingSources is equivalent to ["user","project","local"]"). The [skills doc](https://code.claude.com/docs/en/agent-sdk/skills) says default options load "user and project sources". That is a minor doc inconsistency; the installed source wins: all three load.
- What each source loads:
  - `"project"`: settings.json and hooks, CLAUDE.md and `.claude/rules`, plus skills, commands and subagents.
  - `"user"`: the same from `~/.claude`.
  - `"local"`: CLAUDE.local.md and settings.local.json.
  - Source: [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features)
- Some inputs load regardless of `setting_sources`:
  - managed policy settings, `~/.claude.json`, auto memory, and claude.ai MCP connectors (disable with `strict_mcp_config=True`).
  - Warning from the docs: "Do not rely on default query() options for multi-tenant isolation... set settingSources: [] plus CLAUDE_CODE_DISABLE_AUTO_MEMORY=1".
  - Source: [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features)
- CLAUDE.md levels "are additive... There is no hard precedence rule between levels." Claude Code introduces CLAUDE.md "with a line telling Claude that the instructions override default behavior." — [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features); [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)

### Inferences
- Do not leave `setting_sources` at the default on the server. On this developer's Windows machine, `~/.claude` holds many personal skills and plugins, and they would leak into production agents. Options:
  - Pass `setting_sources=[]` and inject playbooks into each agent's system prompt string.
  - Pass `setting_sources=["project"]` with a dedicated, version-controlled `cwd` containing only the app's `.claude/skills/`.
  - Load the app's skills through `plugins` with `setting_sources=[]`. The skills doc points to `plugins` as the way to load skills from a specific path, but whether plugin skills load with `setting_sources=[]` was not confirmed: UNVERIFIED.
- With only four specialists, each with a short, stable tone guide or reply playbook, putting the playbook text directly in that agent's system prompt is simpler and more deterministic than a skill. The model decides when to invoke a skill, though preloading via `AgentDefinition.skills` avoids that. Skills pay off when playbooks are large, contain several files or scripts, or are shared across agents.

### Gaps
- No Anthropic source specifically evaluates skills for "tone guides in a server deployment"; the recommendation above is an inference.

## 4. System prompt options and the recommended choice for non-coding business agents

### Takeaway
The installed SDK accepts four forms: a plain `str`, `{"type":"custom","prompt":...,"snapshot":...}`, the `claude_code` preset (optionally with `append` and `exclude_dynamic_sections`), and `{"type":"file","path":...}`. With no system prompt you get a minimal tool-calling default. Anthropic's docs explicitly recommend a custom prompt for non-coding agents or agents with a different identity or permission model. Use a custom string or file per agent. Add a line explaining system reminders and your own delegation and safety guidance, because a custom prompt drops the preset's safety text.

### Cited Findings
- Installed types: `system_prompt: str | SystemPromptPreset | SystemPromptCustom | SystemPromptFile | None`.
  - The preset has `preset: "claude_code"`, `append`, `exclude_dynamic_sections` and `snapshot`.
  - `snapshot` defaults to True: the session keeps the prompt it recorded on its first request, "so changing append has no effect until the session is compacted or you start a new session."
  - Source: installed types.py, lines 40–85 and 2456–2468
- "Minimal default: when you don't set system_prompt... the SDK uses a minimal prompt that covers tool calling but omits... security and safety instructions." — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- Decision table row: "An agent with a different surface, identity, or permission model, or a non-coding agent → Custom prompt string → Only what you write. You take responsibility for replacing the tool guidance and safety instructions your agent still needs." Also: "For research, content, or operations agents, that guidance competes with the instructions you actually need." — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- On file prompts: "In Python, load a large custom prompt from a file with system_prompt={"type": "file", "path": "..."}". A string prompt is passed as one CLI argument and can hit OS argument-length limits. — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- "If you pass your own string as systemPrompt, add a sentence to it that says what a system reminder is." — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)
- Caching: `exclude_dynamic_sections` works only with the preset. The TypeScript array form with `SYSTEM_PROMPT_DYNAMIC_BOUNDARY` "isn't available in the Python SDK". — [Modifying system prompts](https://code.claude.com/docs/en/agent-sdk/modifying-system-prompts)

### Inferences
- For the head and the four specialists: one custom prompt per agent (a string or a file under version control), `setting_sources=[]` or a minimal list, and an explicit `tools` list.
- Keep per-request data (lead, thread) in the user prompt rather than the system prompt, so the static system prompt stays cacheable. Python cannot split a custom prompt into cached and dynamic blocks.

### Gaps
- No published numbers on quality differences between the preset and custom prompts for business agents.

## 5. Anthropic guidance: workflows vs agents, orchestrator-workers, evaluator-optimizer, Agent SDK post, multi-agent research lessons

### Takeaway
Anthropic's advice is to start with the simplest system. Use workflows ("predefined code paths") for well-defined tasks, and agents only where flexibility is needed. "Routing" is the pattern that matches design (b): classify, then dispatch to a specialist. Orchestrator-workers fits when subtasks cannot be predicted in advance. Multi-agent systems burn about 15x chat tokens, are justified mainly for parallel, high-value, breadth-first work, and are a poor fit when agents share much context or depend on each other.

### Cited Findings
- "Workflows are systems where LLMs and tools are orchestrated through predefined code paths"; agents "dynamically direct their own processes and tool usage". Also: "we recommend finding the simplest solution possible, and only increasing complexity when needed." — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- Routing "classifies inputs and sends each to a specialized follow-up task", because "optimizing for one kind of input can hurt performance on other inputs." In orchestrator-workers, by contrast, "subtasks aren't pre-defined, but determined by the orchestrator based on the specific input." Evaluator-optimizer fits "when we have clear evaluation criteria, and when iterative refinement provides measurable value." — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- "The autonomous nature of agents means higher costs, and the potential for compounding errors"; test "extensively in sandboxed environments". The three principles are simplicity, transparency ("explicitly showing the agent's planning steps"), and a carefully crafted agent-computer interface. Frameworks "often create extra layers of abstraction that can obscure the underlying prompts." — [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents)
- Multi-agent research findings:
  - Agents use about 4x the tokens of chat, and multi-agent systems about 15x.
  - An Opus 4 lead with Sonnet 4 subagents beat single-agent Opus 4 by 90.2% on an internal eval.
  - "token usage by itself explains 80% of the variance".
  - Poor fit for tasks with "many dependencies between agents"; coding is less parallelizable.
  - Synchronous execution "can be blocked while waiting for a single subagent"; errors compound, so the team built checkpoint/resume and retries.
  - "full production tracing" was needed to debug; rainbow deployments were used.
  - Each subagent needs "an objective, an output format", tool guidance and task boundaries.
  - Subagents should write outputs externally and "pass lightweight references back".
  - Source: [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- Agent SDK post:
  - The loop is "gather context -> take action -> verify work -> repeat".
  - Subagents "only send relevant information back to the orchestrator, rather than their full context".
  - The email-agent example uses parallel search subagents and "a subagent to judge draft tone".
  - "The best form of feedback is providing clearly defined rules for an output"; LLM-as-judge "is generally not a very robust method".
  - Build "a representative test set for programmatic evaluations".
  - Source: [Building agents with the Claude Agent SDK](https://claude.com/blog/building-agents-with-the-claude-agent-sdk) (the anthropic.com/engineering URL now 308-redirects here)
- The SDK docs' own feature table: subagents are for "Delegate an isolated subtask to a fresh context (research, review)"; hooks are for "Run deterministic logic on tool calls (audit, block, transform)". — [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features)

### Inferences
- "Head decides, then exactly one of four specialists acts" is routing, a workflow pattern. Anthropic's framing suggests implementing it as predefined code paths (design b), not as an autonomous orchestrator choosing among subagents (design a). Design (a) fits better when the head must pick a variable set of specialists, run them in parallel, and merge their results (orchestrator-workers).
- An evaluator-optimizer loop, e.g. a tone/compliance checker on an outbound reply, is natural in design (b) as another `query()` with a structured pass/fail schema.

### Gaps
- Anthropic does not publish a direct head-to-head comparison of "SDK subagents vs code-dispatched separate queries".

## 6. Which design for high-stakes, auditable actions, and the (a) vs (b) trade-off evidence

### Takeaway
No Anthropic page says "use code-orchestrated separate queries for auditable actions." UNVERIFIED as an explicit recommendation. But Anthropic's stated principles all point to design (b) for high-stakes sends or replies: human approval before high-stakes actions, transparency, predefined code paths for well-defined tasks, hooks and permissions for deterministic control, and costs not used for financial decisions. Design (b) means the head returns a schema-validated decision, Python validates and logs it, then dispatches one specialist `query()` with its own model, tools, budget and prompt, and adds a human approval gate or deterministic hook before any irreversible action. Design (a) is acceptable for read-only research fan-out.

### Cited Findings
- "humans should retain control over how their goals are pursued, particularly before high-stakes decisions are made"; before an expense agent cancels subscriptions, "the company would likely want a human to give approval"; "Humans need visibility into agents' problem-solving processes"; "read-only permissions by default". — [Our framework for developing safe and trustworthy agents](https://www.anthropic.com/news/our-framework-for-developing-safe-and-trustworthy-agents)
- Structured output:
  - `output_format={"type":"json_schema","schema":...}` returns validated JSON in `ResultMessage.structured_output`. Pydantic's `.model_json_schema()` works.
  - The schema must be draft-07. On mismatch the agent re-calls a `StructuredOutput` tool; the run fails with `error_max_structured_output_retries` if retries run out.
  - "A success subtype doesn't by itself mean the run produced an answer"; check `is_error` and whether `structured_output` is present.
  - Source: [Get structured output from agents](https://code.claude.com/docs/en/agent-sdk/structured-outputs)
- Hooks give deterministic control: a PreToolUse callback can return `permissionDecision: "deny"`, and these callbacks also fire inside subagents with `agent_id`. — [Use Claude Code features in the SDK](https://code.claude.com/docs/en/agent-sdk/claude-code-features)
- Cost figures are estimates: "Don't bill end users or trigger financial decisions from these fields." — [Track cost and usage](https://code.claude.com/docs/en/agent-sdk/cost-tracking)

**Trade-off matrix (evidence-based; the "Better" column is inference):**

| Dimension | (a) SDK subagents via `agents` + Agent tool | (b) Python dispatches separate `query()` per specialist | Better |
|---|---|---|---|
| Context isolation | Each subagent starts fresh. Only the Agent-tool prompt goes in and only the final message comes out ([subagents doc](https://code.claude.com/docs/en/agent-sdk/subagents)). The head's context grows with every report. | Full isolation. Your code decides exactly which fields each specialist receives. | (b) slightly; both isolate |
| Cost | One `total_cost_usd` and `model_usage` for the whole tree. No per-subagent USD. The head may spawn extra or nested agents unprompted, especially Opus 5 ([subagents doc](https://code.claude.com/docs/en/agent-sdk/subagents)). Multi-agent runs use about 15x chat tokens ([research post](https://www.anthropic.com/engineering/multi-agent-research-system)). | One ResultMessage per call. Per-agent cost is exact (still estimated) and summed in code. No unrequested spawns if you leave out the `Agent` tool. | (b) |
| Determinism | Claude picks which subagent to run (or none). It can pass a per-invocation model override, chooses background vs. foreground, and may paraphrase the report. | The routing decision is a validated schema field; the dispatch is an `if`/`match` in Python. | (b) |
| Auditability | Need hooks with `agent_id`, `parent_tool_use_id`, and `get_subagent_messages()` to rebuild the run. Subagent text is not streamed unless `forward_subagent_text=True`. | Each step is a separate record (decision JSON, specialist input/output, cost, session_id), which can be logged and replayed. | (b) |
| Per-agent model/tools/budget | Per-agent `model`, `tools`, `disallowedTools`, `mcpServers`, `maxTurns`, `effort`, `permissionMode`. The model can be overridden by the parent, permission mode is inherited in permissive modes, and the USD budget is only session-wide. | Full `ClaudeAgentOptions` per agent, including `max_budget_usd`, `task_budget`, `fallback_model`, `output_format`, `permission_mode`, `can_use_tool` and `hooks`. | (b) |
| Failure handling | API errors are never delivered as the subagent's result; the head has to notice and decide what to do. `maxTurns` gives a partial output. A budget cap stops the whole tree. | Python try/except per call, with retries, fallbacks, timeouts and dead-letter queues per specialist, plus checkpointing between steps (Anthropic built "resume-from-checkpoint" for its multi-agent system). | (b) |
| Parallel fan-out and latency | Built in, up to 20+ concurrent subagents, one process. | Possible with `asyncio.gather` over several `query()` calls, but each call spawns its own CLI subprocess (startup overhead not measured: UNVERIFIED). | (a) for ad-hoc fan-out |
| Adaptive, unknown subtasks | Good fit (orchestrator-workers). | You have to code the menu of actions ahead of time. | (a) |

### Inferences
- Recommended architecture for one head over four specialists:
  - The head runs a `query()` with a custom system prompt, `tools=[]` or read-only lookups, no `Agent` tool, and `output_format` set to a Pydantic `Decision` (route ∈ {4 specialists, none, escalate}, rationale, confidence, inputs).
  - Python validates the decision, writes it to the audit log, applies business rules (e.g. confidence below a threshold, or a risky action, sends it to the human queue), then calls the specialist's own `query()`.
  - Each specialist gets its own system prompt (playbook text inline or a pinned skill), a minimal tool list, `max_budget_usd`, `max_turns`, `setting_sources=[]`, `strict_mcp_config=True`, and a structured output schema.
  - Irreversible actions (sending an email, updating a CRM) happen in Python after validation and approval, or behind a PreToolUse/`can_use_tool` gate, rather than as tools the model calls freely.
- Use design (a) inside one specialist when it needs a parallel read-only fan-out, e.g. a research specialist with search subagents. Cap it with `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` and `max_budget_usd`.

### Gaps
- No measured latency/cost overhead for spawning a separate CLI subprocess per `query()` vs. in-session subagents; it would need a benchmark (no API calls were allowed here).
- Whether the Python `ClaudeSDKClient` lets you keep one warm process and switch per-turn options (model, tools, system prompt) between specialists was not investigated.
