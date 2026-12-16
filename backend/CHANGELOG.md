# Changelog

## Claude connector hardening, review fixes (2026-12-16)

- Sign-in redirects must be Claude's own (https on claude.ai / claude.com) or localhost, checked at register
  and at authorize. The Allow page leads with where access goes, not the name the client gave itself.
- A sign-in code works once (`mcp_codes` collection). The token request must send the same `redirect_uri` and
  `client_id`. Allow must answer `allow: true|false`; anything else is refused.
- Each Claude sign-in is a session (`mcp_sessions`). Refresh tokens rotate; presenting an old one disconnects
  the session. Admins see and disconnect sessions (GET `/api/mcp/sessions`, POST `.../{id}/revoke`, and a list
  in Integrations -> Claude). Connections made before this change must sign in again once.
- On Vercel the connector refuses to sign anything without SESSION_SECRET (no DATABASE_URL-derived key).
- A database outage answers 503 `temporarily_unavailable` instead of "not on the team list", so Claude retries
  rather than dropping the sign-in. A tool that crashes still gets a JSON-RPC answer.
- `propose_action` reports what actually happened (waiting, sent, or failed). If the reply setting can't be
  read, the reply waits for a person.
- Auto response: the copy now says the Reply Agent isn't built yet, so replies still wait for now.

## Reply Agent: manual approval or auto response (2026-12-15)

- Agent Setup -> Reply Agent -> Overview has "How replies go out": Manual approval (default; every reply waits
  in the Approval Center) or Auto response (the Reply Agent's Instantly replies are approved and sent right
  away). Stored team-wide in the `agent_settings` collection; GET/PUT `/api/agents/reply_agent/settings`, PUT
  admins only.
- Auto response never overrides OUTBOUND_SEND_ENABLED: while sending is off, replies still wait for a person.
  Only replies proposed by the Reply Agent go out on their own; the Brain's proposals always wait.

## Claude connector: use a Claude plan with this system (2026-12-15)

- `app/api/mcp.py`: a custom connector for claude.ai and the Claude apps at `/api/mcp` (MCP over streamable
  HTTP, stateless JSON answers) exposing the Brain's tools. Nothing is sent from it: `propose_action` only queues
  actions for the Approval Center.
- Sign-in is OAuth 2.1 with dynamic client registration and PKCE, discovered through `/.well-known/...`. The
  website's new "Allow Claude" page (`#/connect-claude`) approves it for a signed-in team member. Codes and
  tokens are signed (itsdangerous), so any server instance can check them; refreshes check the team list again.
- `vercel.json` sends `/.well-known/*` to the backend. The Claude card on Integrations shows the connector address.

## Instantly campaign on Event Map events, redesigned Integrations page (2026-12-15)

- Event Map: "Add event" has an Instantly campaign dropdown filled live from the connected Instantly account
  (`GET /api/connections/instantly/campaigns`, all pages, sorted, with status). The campaign is saved on the
  event (`instantlyCampaign: {id, name}`) and can be changed from the "Events added by hand" list.
- Integrations page: an overview with a status chip per service; a central Google Workspace panel (one sign-in
  for Gmail, Calendar and Sheets, what each powers, a 3-step setup tracker, reconnect / switch / disconnect); a
  Claude panel (model, key, setup); Instantly, Luma, Slack and Supabase as expandable rows.
- "Test connection" for Claude and Instantly (`POST /api/connections/{claude|instantly}/test`). The Claude check
  looks up the configured model, so it uses no tokens. No key is ever returned.

## Backend on Vercel, with sign-in (2026-12-15)

- Claude now runs through the Claude API (`anthropic` SDK) with a small tool loop in `app/ai/claude.py`,
  instead of the Claude Agent SDK, which needs a ~380 MB Claude Code program and can't run on Vercel. Same tools,
  memory, approvals, limits (turns, dollars, deadline) and usage tracking; dollars are worked out from
  Anthropic's list prices. Prompt caching is on, and refused requests fall back to another model where supported.
- Sign-in on every `/api` route (`app/auth.py`): the web app sends the Supabase session token; members (team list
  or *_EMAILS) can use the app, APPROVER/ADMIN_EMAILS can approve actions, ADMIN_EMAILS can change keys, Google,
  agent instructions, skills and integrations. Without a token only the same computer is trusted, and never on
  Vercel.
- Keys pasted on the Integrations page, and the files the backend writes (agent instructions, uploaded and
  edited skills, custom integrations, the Google sign-in) are kept in Supabase's server-only table
  `public.app_private` (no browser access) when DATABASE_URL is Supabase, so every server instance shares them
  (`app/private_store.py`). `scripts/copy_settings_to_supabase.py` copies this computer's `.env` there once.
- Google sign-in works from the website: a signed `state` instead of one in memory, and the callback address
  follows the site the person is on (`https://<site>/api/google/callback`).
- Vercel: one project serves both. `vercel.json` at the repo root builds the website from `frontend/` and runs
  the backend as one Python function (`api/index.py`, up to 300 s, packages in `requirements.txt`); `/api/*` and
  `/health/*` go to it. The project's Root Directory must be empty (the repo root) and DATABASE_URL set in its
  environment variables; everything else is pasted on the Integrations page.

## Usage & cost page: Claude tokens and dollars (2026-12-15)

- Every Claude call records its tokens (input, output, cache read, cache write) and dollars per model, as Claude
  Code reports them in the result (`model_usage`, `total_cost_usd`), failed calls included. Stored with the other
  shared lists (`ai_usage` in Supabase, or `backend/data/usage.json`); `GET /api/usage`.
- Settings → Usage & cost: totals for 7/30/90 days or all time, this month's spend, cost per day, breakdown by
  model and by agent, and recent calls.
- A Claude Pro/Max subscription can't power this system: Anthropic does not allow claude.ai login for apps built
  on the Claude Agent SDK. It keeps using ANTHROPIC_API_KEY.

## Shared live memory, hand-added events, Google (Gmail, Calendar, Sheets) and Slack (2026-12-15)

- Brain memory, chats, agent activity and approvals are team-shared: stored in Supabase `public.app_store`
  (collections `brain_memory`, `brain_chats`, `agent_activity`, `agent_approvals`) through `app/shared_store.py`
  when `DATABASE_URL` is Supabase (`SHARED_STORE=auto`), else JSON files in `backend/data/`. The web app reads
  them live from Supabase, so they show on the website even while the backend is off. Approving claims the row
  atomically, so an action can't run twice.
- Event Map: "Add event" adds an event by hand (name, city, date, Luma link checked to be a luma.com / lu.ma page).
  The map and hand-added events are shared live in Supabase (`event_map`, `event_map_events`).
- One "Connect with Google" now covers Gmail (read, send), Google Calendar (events) and Sheets. New Brain tools:
  `gmail_search`, `gmail_read`, `calendar_events`, `slack_channels`, `slack_read`. New approval actions:
  `gmail_send`, `calendar_create_event`, `slack_post`. Sending email and calendar invitations needs
  `OUTBOUND_SEND_ENABLED=true`.
- Slack: paste a bot token (`SLACK_BOT_TOKEN`) on the Integrations page.

## Ask the Brain with tools, memory and approvals; connect from the Integrations page (2026-12-15)

- The Brain now has tools (`app/brain/tools.py`, an in-process MCP server): every agent's setup, skills and
  activity; its memory and earlier chats; live Instantly campaigns, analytics, emails and leads; Luma events
  and registrations; Google Sheets. `claude.py` still blocks every built-in tool and allows only these.
- It can only propose outside actions (pause or start a campaign, reply to a lead, add a sheet row). Each waits
  in the Approval Center (`GET /api/approvals`, approve or reject, local requests only). Replies still need
  `OUTBOUND_SEND_ENABLED=true`.
- Memory and chats (`/api/brain/memory`, `/api/brain/chats`) and an activity log (`/api/activity`) are kept as
  JSON in `backend/data/` (git-ignored). The Memory and Agent Activity pages show them.
- Integrations: paste a key on a card (`PUT/DELETE /api/integrations/keys/{NAME}`, written to `backend/.env`,
  never read back, local requests only). Google Sheets connects with Google sign-in (`/api/google/connect`,
  `/callback`, `/status`); add `GOOGLE_OAUTH_REDIRECT_URI` (default `http://localhost:8000/api/google/callback`)
  to the OAuth client's redirect URIs.

## Skill editing (2026-12-14)

- `PUT /api/skills/{name}` changes a skill's description and instructions, with the same checks as uploads.
  Built-in skills keep their Git copy; the edit is saved to `agents/skill_edits/<name>/SKILL.md` and used
  from the next run (saving the original text again removes it). Uploaded skills are rewritten in place.
- `DELETE /api/skills/{name}/edit` puts a built-in skill back to its Git text.
- Skills now report `edited`. The frontend snapshot ignores local edits, like local uploads.

## Cleanup (2026-12-14)

- Removed empty placeholder packages (`app/admin`, `clients`, `core`, `db/repositories`, `orchestrator`, `queue`,
  `runtime`, `sync`, `triggers`, `tools/`) and the empty `evals/` folder with its `make evals` target. They come
  back when the milestone that needs them is built.
- Removed the research notes and report; `docs/agent-sdk-notes.md` keeps the summary.

## Orchestrator supervision, custom integrations, Reply Drafter removed (2026-12-14)

- The Orchestrator now supervises the team: `set_specialist_access` (narrows a specialist's own tools for one
  job, never adds one), `check_specialist_result`, `get_error_reports` and `report_to_admin`. New skill
  `team-supervision`; prompt and `orchestration-playbook` updated.
- Every specialist has `report_problem` (new access level `report`), which goes to the Orchestrator only.
- Removed the Reply Drafter assistant and `POST /api/ai/draft-reply`; the Inbox no longer has "Draft with Claude".
- `GET/POST /api/integrations/custom`, `DELETE /api/integrations/custom/{id}`: third-party integrations stored in
  `integrations/custom.json` with the name of their key variable only; status is a boolean.
- Removed the Permissions & Access settings page.

## Agent setup: skills, tools and tasks per agent (2026-12-09)

- `agents/registry.py` now defines all seven agents (Orchestrator, Inbox Manager, Reply Agent, Follow-up Agent,
  Campaign Analyzer, plus the live Reply Drafter and Ask the Brain assistants): role, tasks, tools with access
  level and guard rule, skills, output and limits from settings. Copied from section 10 of the build prompt.
- `agents/<agent>/prompt.md` for the five planned agents; 16 skills in `agents/skills/<name>/SKILL.md`.
- The live assistants now run with their skills appended to the system prompt (`agents/skills.py`).
- `GET /api/agents`; `scripts/export_agents.py` writes the frontend snapshot. 25 new tests, including: only the
  Reply and Follow-up agents hold send tools, the head never writes, skills contain no URLs, dates or prices,
  and the snapshot is current.
- Frontend: AI Agents → Agent Setup page.

## Restructure + Claude Agent SDK assistant (2026-12-09)

- Repository now holds both apps: `frontend/` (React admin app) and `backend/` (this service).
- `app/ai/claude.py`: wrapper over `claude_agent_sdk.query` with no tools, `permission_mode="dontAsk"`,
  no settings files, no MCP servers, per-call budget. Model comes from `agents/registry.py` + `DEFAULT_MODEL`.
- `GET /api/ai/status`, `POST /api/ai/draft-reply`, `POST /api/ai/ask`: return text only, never send.
  503 without `ANTHROPIC_API_KEY`, 502 when the SDK call fails. 14 tests with the SDK faked.
- Not part of M2–M12 yet: no admin sign-in on these routes (arrives in M5), so run the API on localhost only.

## M1: Skeleton, config, database, verification (2026-12-09)

- Project scaffold (`app/`, `tools/`, `agents/`, `evals/`, `scripts/`, `tests/`), pyproject with ruff and mypy --strict.
- `app/settings.py`: every setting from build prompt §7 with safe defaults; staging/production refuse to start without required secrets.
- structlog JSON logging with secret redaction and email masking above debug level; Sentry with no lead data collected.
- Full data model (21 tables, §8) and initial Alembic migration (pgvector extension, 13 enum types, indexes, unique keys).
- Dockerfile (roles web / worker / scheduler / migrate), docker-compose (pgvector/pgvector:pg16), Makefile.
- Verified notes: `docs/agent-sdk-notes.md` (claude-agent-sdk 0.2.190), `docs/instantly-notes.md`.
- Admin UI decision: JSON API for the existing React app instead of Jinja2 + HTMX.
