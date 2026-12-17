# TESTS.md: Test Assets and Required Test Points

> This registry answers three questions: what tests exist, which rules need protecting, and where the evidence is.
> Assets are grouped by module or workflow. The test code is the executable truth; this file holds only an index, assessments and evidence.
> First full inventory: 2026-12-17 (258 tests collected; 257 passed, 1 skipped).
> Coverage, 2026-12-17: backend 95% (450 passed, 1 skipped); every file at 80% or above.
> Bug sweep, 2026-12-17: about 8,400 random requests across all 56 API routes and 150 per Brain tool found no remaining server errors. 373 passed, 1 skipped.
> Stress pass: 2026-12-17. Now 272 tests: 271 passed and 1 skipped, in 3 full runs in a row, every file on its own, and in reverse file order (all exit 0).

## 1. Test Entry Points

| Execution group | Command | When to run | External dependencies |
|---|---|---|---|
| Default tests (backend) | `cd backend; $env:SHARED_STORE='local'; .\.venv\Scripts\python.exe -m pytest -q` | Before each commit. No CI is configured. | None. HTTP is faked with `httpx.MockTransport`, the `_post` seam or monkeypatched connectors. `SHARED_STORE=local` keeps tests off Supabase (guarded by `test_tests_never_use_the_cloud`). |
| Coverage (backend) | same command plus `--cov=app --cov=agents --cov-report=term` | After changing behaviour | None |
| Database integration | `pytest -m db tests/integration` (needs `TEST_DATABASE_URL`) | Migration changes | A running Postgres. It is **skipped** when unavailable. |
| Frontend smoke | `cd frontend; npm run build` | Frontend changes | None. A build only, not a behavioural test. |
| Frontend unit/E2E | none | n/a | **Missing.** `frontend/package.json` has no test script. |
| Contract validation | none | n/a | **Missing.** No OpenAPI or schema artifact is checked in. |

Coverage gate: there is no project-documented threshold. ECC's `/test-coverage` target is 80%, and the measured backend line coverage (`app/` and `agents/`) is 86% as of 2026-12-17.

## 2. Test Asset Map

Levels: `unit`, `integration`, `contract`, `E2E`, `smoke`. Purposes: `rule protection`, `critical path`, `regression protection`, `specialized protection`.

| Module or workflow | Level | Purpose | Execution group | External dependencies | Test location | Assessment |
|---|---|---|---|---|---|---|
| Approval Center: propose, approve, reject, sending switch, Reply Agent manual/auto mode | unit, integration | rule protection, critical path | default | faked connectors | `backend/tests/unit/test_brain.py` | required |
| Brain chat, memory and tools; Google and Slack connect flows | unit, integration | rule protection | default | faked | `backend/tests/unit/test_brain.py` | required |
| Claude client: tool loop, turn, budget and deadline limits, prices | unit | rule protection | default | faked API | `backend/tests/unit/test_ai.py` | required |
| Per-agent model choice, other AI providers, Brain setup proposals and apply route | unit, integration | rule protection, regression protection | default | faked HTTP | `backend/tests/unit/test_ai_providers.py`, `backend/tests/unit/test_provider_coverage.py` | required |
| Agent registry: who may send, Brain read-only, skills, frontend snapshot | unit, contract | rule protection | default | none | `backend/tests/unit/test_agents.py` | required |
| Claude connector over MCP (OAuth, PKCE, rotation, revocation) | integration | rule protection, specialized protection | default | none | `backend/tests/unit/test_mcp.py` | required |
| Agent behaviour overrides, skill edit and upload | unit, integration | rule protection | default | temp dirs | `backend/tests/unit/test_behavior.py`, `backend/tests/unit/test_skill_edit.py`, `backend/tests/unit/test_skill_upload.py` | required |
| Integrations keys, custom integrations, connection tests | integration | rule protection | default | faked HTTP | `backend/tests/unit/test_integrations.py`, `backend/tests/unit/test_custom_integrations.py`, `backend/tests/unit/test_connections.py`, `backend/tests/unit/test_provider_coverage.py` | required |
| Fuzzing (hypothesis) and stress: Approve/Reject races, 200 proposals, the sending switch under load, concurrent model-file writes, 400 concurrent API reads, the largest allowed inputs | unit, integration | rule protection, specialized protection | default (about 60 s) | none | `backend/tests/unit/test_stress.py` | required |
| Business Graph logic (frontend) | unit | rule protection, regression protection | none yet (run by hand, see TEST-BUG-004) | none | scratchpad bundle, not in the repo | missing (no runner) |
| Whole API and every Brain tool under random input (56 routes, 34 tools; `FUZZ_EXAMPLES` sets the depth, default 25 per route or tool) | integration | rule protection, specialized protection | default | none (outgoing HTTP blocked, temp folders) | `backend/tests/unit/test_api_fuzz.py` | required |
| Instantly, Luma and Slack HTTP connectors | unit | rule protection | default | `MockTransport` | `backend/tests/unit/test_connectors_http.py` | required |
| Google connector: one-use signed sign-in state, token refresh, Sheets, Gmail and Calendar, sending blocked while off | unit | rule protection, critical path | default | `MockTransport`, temp token file | `backend/tests/unit/test_google_connector.py` | required |
| Sign-in: Supabase token check and cache, team list, admin and approver roles, local-only bypass off on Vercel | unit | rule protection | default | `MockTransport`, faked `_sql` | `backend/tests/unit/test_auth.py` | required |
| Server-only Supabase store: key overlay and restore, file sync both ways, path filter | unit | rule protection | default | in-memory table, temp `STATE_DIR` | `backend/tests/unit/test_private_store.py` | required |
| Process roles, Sentry scrubbing, `/health/db` (never shows the password), DB session commit and rollback | unit | specialized protection | default | stubs, no DB connection | `backend/tests/unit/test_ops_modules.py` | required |
| Settings safety, log redaction, shared store | unit | rule protection | default | none | `backend/tests/unit/test_settings.py`, `backend/tests/unit/test_logging.py`, `backend/tests/unit/test_shared_store.py` | required |
| DB models and migrations (offline) | unit | rule protection | default | none | `backend/tests/unit/test_models.py`, `backend/tests/unit/test_migration.py` | required |
| Migrations on real Postgres | integration | specialized protection | database | Postgres | `backend/tests/integration/test_migrations_db.py` | required (skipped locally) |
| Reply-drafter removal (asserted twice) | unit | regression protection | default | none | `test_ai.py::test_reply_drafter_is_gone`, `test_agents.py::test_reply_drafter_is_removed` | possibly duplicate |
| Role checks (asserted in two places) | unit | rule protection | default | none | `test_roles.py`, `test_brain.py::test_roles_decide_who_may_do_what` | possibly duplicate |
| Empty test packages | none | none | none | none | `backend/tests/agents/`, `backend/tests/contract/` | possibly stale |
| Frontend: Brain widget, approval cards, Business Graph, Agent Setup | none | critical path | none | none | none | missing |
| Below 80% line coverage (older code): `private_store.py`, `health.py`, `sentry.py`, `roles.py`, `connectors/google.py`, `auth.py`, `db/session.py` | unit | rule protection | default | none | partial | missing |

"Possibly duplicate" and "possibly stale" need a person to confirm them. They do not authorise deleting anything.

## 3. Cross-Boundary Contract Evidence

| Interface or message boundary | Single contract source | Contract validation | Consumer evidence | Provider evidence | Integration evidence | Assessment |
|---|---|---|---|---|---|---|
| Agent list: backend registry to frontend | `frontend/src/data/agents.json`, generated by `python -m scripts.export_agents` | `test_agents.py::test_frontend_snapshot_is_up_to_date` (exit 0, 2026-12-17) | the frontend imports the JSON directly | the same test compares the generated output | `npm run build` only | covered (snapshot only) |
| REST API: `frontend/src/lib/*.js` to FastAPI `/api/*` | none checked in. FastAPI generates OpenAPI at runtime, but nothing pins it. | none | none | the route tests check status codes and fields per route | none | unverifiable |
| MCP connector: claude.ai to `/api/mcp` | the MCP and OAuth specs (external) | none | claude.ai, not testable here | `test_mcp.py` (exit 0) | a manual sign-in in claude.ai, still unconfirmed | missing (integration) |

## 4. Required Test Points

States: `missing`, `in progress`, `unverified`, `covered`, `not applicable`.

### TEST-SEND-001: Nothing reaches a lead while sending is switched off
- State: covered
- Purpose: rule protection, critical path
- Source: the `OUTBOUND_SEND_ENABLED` safety switch (`backend/app/settings.py`; the default is false)
- Representative input: an approved reply, a Gmail send or invite, or a direct `instantly.reply_to_email` call, with the switch unset
- Observable expectation: the action is refused with "Sending is switched off" and no HTTP request is made
- Level: unit, integration. Boundary: the connectors run for real against a mock transport.
- Test nodes: `test_brain.py::test_reply_is_blocked_while_sending_is_off`, `test_brain.py::test_gmail_send_and_invites_are_blocked_while_sending_is_off`, `test_connectors_http.py::test_reply_is_refused_while_sending_is_switched_off`, `test_settings.py::test_defaults_are_safe`
- Evidence: the selected run on 2026-12-17 passed (38 passed, exit 0).

### TEST-APPROVAL-001: Outward actions only queue, and Approve runs them once
- State: covered
- Purpose: rule protection, critical path
- Source: the Approval Center design (Brain and agents never act by themselves)
- Representative input: `propose_action` from the Brain or over MCP, then Approve clicked twice
- Observable expectation: the action is queued and not run; the first Approve runs it and the second does not
- Test nodes: `test_brain.py::test_propose_action_only_queues`, `test_brain.py::test_approve_runs_the_action_once`, `test_mcp.py::test_propose_action_over_mcp_only_queues`, `test_shared_store.py::test_claim_wins_only_once`
- Evidence: exit 0 on 2026-12-17.

### TEST-APPROVAL-002: Reply Agent auto response falls back to manual
- State: covered
- Purpose: rule protection
- Source: the Reply Agent manual/auto setting (commit a50a990)
- Representative input: the setting can't be read, a non-reply action, or a non-admin changing the mode
- Observable expectation: the action stays in the queue for a person; only admins may change the mode
- Test nodes: `test_brain.py::test_auto_response_stays_manual_if_the_setting_cannot_be_read`, `test_brain.py::test_auto_response_only_covers_replies_and_reports_failures`, `test_brain.py::test_only_admins_change_the_reply_mode`
- Evidence: exit 0 on 2026-12-17.

### TEST-BRAIN-001: Brain setup changes wait for the admin's Approve in chat
- State: unverified (backend covered; frontend not automated)
- Purpose: rule protection
- Source: the user's request "brain should get approval for changing things in the skills and other setting"
- Representative input: the Brain calls `create_skill` or `set_agent_model` as an admin
- Observable expectation: a proposal is returned and nothing changes until `POST /api/ai/setup/apply`; non-admins get no setup tools; a bad change is refused with 422
- Test nodes: `test_ai_providers.py::test_setup_changes_wait_for_approval`, `::test_apply_route_applies_an_approved_change`, `::test_setup_tools_only_for_admins`
- Evidence: backend exit 0 on 2026-12-17. The Approve and Dismiss cards (`BrainDock.jsx` `ProposalCard`) have no automated test; see the manual exit in section 5.

### TEST-AUTH-001: Admin-only and member-only routes
- State: covered
- Purpose: rule protection
- Source: `backend/app/auth.py` (`require_member`, `require_admin`)
- Test nodes: `test_brain.py::test_roles_decide_who_may_do_what`, `test_brain.py::test_reject_and_remote_callers`, `test_mcp.py::test_someone_removed_from_the_team_loses_access`
- Evidence: exit 0 on 2026-12-17. The `auth.py` lines covering Supabase JWT verification (about 92 to 123) are not covered; see section 6.

### TEST-MCP-001: Claude connector sign-in hardening
- State: covered (provider side)
- Purpose: rule protection, specialized protection
- Source: commit be8141e (single-use codes, Claude-only redirects, rotating revocable sessions)
- Test node: `backend/tests/unit/test_mcp.py` (16 tests)
- Evidence: exit 0 on 2026-12-17. The real claude.ai sign-in is not automated.

### TEST-SECRET-001: Keys never leave the server
- State: covered
- Purpose: rule protection
- Representative input: saved API keys, settings repr, log events, connection-test answers, connector errors
- Observable expectation: the key value never appears in responses, logs or error text
- Test nodes: `test_logging.py` (4), `test_settings.py::test_secrets_not_in_repr`, `test_custom_integrations.py::test_status_reads_env_without_returning_the_key`, `test_integrations.py::test_reports_only_which_keys_are_set`, `test_connections.py::test_campaigns_follow_pages_sort_and_name_statuses`, `test_provider_coverage.py::test_claude_connection_test`, `::test_list_models_errors_are_safe_to_show`
- Evidence: exit 0 on 2026-12-17.

### TEST-AGENT-001: Only the Reply and Follow-up agents can send; the Brain never sends
- State: covered
- Purpose: rule protection
- Test nodes: `test_agents.py::test_only_reply_and_followup_agents_can_send`, `::test_head_never_writes_or_sends`, `::test_brain_reads_everything_but_never_sends_or_changes_by_itself`, `::test_analyzer_has_no_instantly_or_luma_writes`
- Evidence: exit 0 on 2026-12-17.

### TEST-REPLY-001: The Reply Agent's placeholder fill and send guard
- State: missing
- Purpose: rule protection, critical path
- Source: `backend/agents/registry.py` line 58 ("guarded_send only: switches, placeholder fill, checks V1-V12") and `backend/agents/reply_agent/prompt.md` (`{{EVENT_LINK}}`, about 80 words at most, no em dashes, no "free")
- Representative input: a drafted reply with `{{EVENT_LINK}}` and `{{FIRST_NAME}}` for a lead with a confirmed Event Map row; and a draft containing a raw URL, an em dash or 120 words
- Observable expectation: the placeholders are filled with that lead's link (UTM included); drafts that break the rules are blocked before the queue
- Level: unit, integration
- Gap: **the behaviour itself is not built yet.** No `guarded_send` or placeholder-fill code exists in `app/` or `agents/`; the Reply Agent is "planned" (M6). The prompt's line "Code swaps in that lead's exact event link" describes the planned behaviour. Write the tests together with the M6 implementation.

### TEST-API-001: The frontend and the API agree on request and response shapes
- State: missing
- Purpose: rule protection
- Source: the boundary between `frontend/src/lib/*.js` and `/api/*`
- Gap: there is no pinned contract (see section 3). Only the agent snapshot is checked.

### TEST-DB-001: Migrations upgrade, downgrade and upgrade again on real Postgres
- State: unverified
- Test node: `backend/tests/integration/test_migrations_db.py::test_upgrade_downgrade_upgrade_on_clean_db`
- Evidence: skipped on 2026-12-17 because `TEST_DATABASE_URL` is not set. The offline equivalent in `test_migration.py` passes.

### TEST-BUG-001: Spending cap also applies to models with no known price
- State: covered
- Purpose: regression protection
- Source: a /code-review finding (2026-12): non-Claude and unknown models could run past `max_budget_usd`
- Real failure shape: an OpenAI-compatible call reporting 1,000,000 prompt tokens on a model with no price entry
- Observable expectation: the call fails with reason `budget`; `budget_cost` uses `UNKNOWN_PRICE`
- Test nodes: `test_ai_providers.py::test_openai_call_keeps_the_spending_cap`, `test_ai.py::test_budget_limit`
- Before-fix evidence: not recorded (the fix and the test landed in the same uncommitted change). After the fix: exit 0 on 2026-12-17.

### TEST-BUG-002: Chat history is normalised for OpenAI-compatible providers
- State: covered
- Purpose: regression protection
- Source: a /code-review finding: unnormalised history was sent to providers that reject non-alternating roles
- Test nodes: `test_ai_providers.py::test_openai_history_is_normalised`, `::test_claude_history_alternates_and_drops_a_trailing_user_turn`
- Before-fix evidence: not recorded. After the fix: exit 0.

### TEST-BUG-003: The Brain chat is kept separately for each signed-in user
- State: unverified (manual exit, section 5)
- Purpose: regression protection
- Source: a /code-review finding: one shared localStorage key leaked chats between users on one browser
- Gap: frontend only (`BrainDock.jsx` `chatKey`), and there is no frontend runner

### TEST-BUG-004: An agent on a provider with no key shows "attention" in the Business Graph
- State: unverified (verified by hand, not yet in a standard runner)
- Evidence 2026-12-17: the real `businessGraph.js` was bundled with Vite's esbuild and run with `node --test`: 3 of 3 passed. That covers the regression, 500 random workspaces (unique ids, no dangling or self edges, known states, `neighbours` matching the edges, layout without errors) and 4,905 nodes built in 73 ms. The test lives outside the repo, so this stays unverified until a frontend runner exists.
- Source: a /code-review finding, fixed in `frontend/src/lib/businessGraph.js` (`chosenProviders`)
- Gap: a pure function that would be easy to unit test once a frontend runner exists

### TEST-BUG-005: A malformed answer from an AI provider fails cleanly instead of crashing Ask the Brain
- State: covered
- Purpose: regression protection
- Source: found by fuzzing on 2026-12-17. A provider answering `[]` (valid JSON but not an object) raised `AttributeError` in `openai_compat.run_openai`, which would have shown as a 500. A non-text `error.message` or a non-list `tool_calls` crashed the same way.
- Fix: the response is read defensively (`_obj`, `_count`, `_content`, `_args`); array-style `content` is now read too.
- Test node: `test_stress.py::test_model_loop_only_answers_or_fails_cleanly` (hypothesis, 150 random bodies per run)
- Before the fix: failed with `body=[]`. After the fix: exit 0 in 3 runs.

### TEST-BUG-006: The Brain's setup tools reject wrong-typed arguments with a clear message
- State: covered
- Purpose: regression protection, rule protection
- Source: found by fuzzing on 2026-12-17. `assign_skill` with `agent: []` and similar calls failed with "The tool failed (TypeError)", and an unknown provider could reach `PROVIDERS[p]` (a `KeyError`).
- Fix: `propose` now runs the same `_check_args` as Approve, and `_check_args` also enforces `enum` and `minItems`.
- Test nodes: `test_stress.py::test_brain_proposals_never_crash_the_tool`, `::test_setup_apply_route_never_500s`
- Before the fix: failed with `tool=assign_skill, args={agent: []}`. After the fix: exit 0.

### TEST-BUG-007: On Windows, a saved model choice is never lost while the file is being rewritten
- State: covered
- Purpose: regression protection
- Source: found by stress testing on 2026-12-17. With concurrent writers and readers, `os.replace` raised `PermissionError` on Windows, and `providers._load` treated a busy file as unreadable and returned `{}`. That would put an agent back on Claude for that moment.
- Fix: `agents.skills._write_atomic` retries the replace, and `providers._read_models` retries the read. Linux, where production runs, is unaffected either way.
- Test node: `test_stress.py::test_concurrent_model_choice_writes_never_lose_the_choice` (6 writers and 3 readers)
- Before the fix: 5 writer errors and 558 reader errors. After the fix: no errors and no empty reads.

### TEST-BUG-008: The Brain's tools check their arguments before running
- State: covered
- Purpose: regression protection
- Source: found by fuzzing every tool on 2026-12-17. A model sending the wrong type (for example `agent_activity` with `limit: []`) crashed the tool with `TypeError`. Nothing checked tool arguments against the tool's schema, and non-Claude providers are less strict about schemas.
- Fix: `tools._valid_args` runs before every tool (Ask the Brain and the claude.ai connector). Extras and nulls are dropped, numbers are clamped into range, and wrong types, enums and patterns return a readable error.
- Test nodes: `test_api_fuzz.py::test_no_brain_tool_crashes` (34 tools), `test_stress.py::test_tool_arguments_are_cleaned_or_explained`
- Before the fix: failed with `agent_activity {limit: []}`. After the fix: exit 0, with 150 examples per tool.

### TEST-BUG-009: An ID can't walk out of its API endpoint (path traversal)
- State: covered
- Purpose: regression protection, rule protection
- Source: found by review on 2026-12-17. A campaign ID of `../accounts` sent the Instantly call to `/api/v2/accounts`, and a spreadsheet ID could leave the Sheets API for `/drive/v3/files`. Either way the request ran with the saved key, through a read tool or an approved action, so a model misled by an email could reach endpoints the tools were never meant to touch.
- Fix: `app.connectors.path_id` encodes every ID as one path segment (including `/`) and refuses `.`, `..` and empty IDs. It is used in Instantly (get, pause, activate), Sheets and Gmail.
- Test nodes: `test_connectors_http.py::test_instantly_ids_stay_one_path_segment`, `::test_dot_and_empty_ids_are_refused_before_sending`, `::test_google_ids_stay_one_path_segment`
- Before the fix: reproduced with httpx (`/campaigns/../accounts` became `/api/v2/accounts`). After the fix: exit 0.

## 5. Manual Verification Exits

| Source | Why automation is unavailable | Manual steps | Passing evidence | Owner |
|---|---|---|---|---|
| TEST-BRAIN-001 (UI) | The frontend has no test runner, and the local site needs a sign-in | As an admin, ask the Brain to add a skill. A card appears; Dismiss changes nothing. Ask again and Approve; the skill appears in Agent Setup. | Screenshot of the card, then the skill listed | Kiran |
| TEST-BUG-003 | Same as above | Sign in as user A and chat; sign out; sign in as user B on the same browser | B sees an empty chat | Kiran |
| TEST-BUG-004 | Same as above | Set an agent to a provider with no key; open Settings, then Business Graph | The provider node shows the attention state | Kiran |
| TEST-MCP-001 (integration) | Needs a real claude.ai account | In Claude Code run `/mcp`, then Authenticate; call one read tool | The tool answers | Kiran |

## 6. Current Gaps and Actions

| Priority | TEST-ID or asset | Gap | Next action | State |
|---|---|---|---|---|
| P0 | TEST-REPLY-001 | The send guard and placeholder fill aren't built, but the prompt relies on them | Build `guarded_send` in M6 with tests for each V-check first; until then keep the Reply Agent "planned" and the sending switch off | missing |
| P1 | Frontend (TEST-BRAIN-001 UI, TEST-BUG-003, TEST-BUG-004) | No frontend runner | Add Vitest and move the graph property test (already written and passing by hand) into it, then `chatKey`/`readChat` | missing |
| P1 | TEST-AUTH-001 / `auth.py` 71% | The Supabase JWT verification path isn't tested | Add tests for valid, expired, wrong-audience and missing tokens with a locally signed JWT | missing |
| P2 | TEST-API-001 | No pinned API contract | Export `app.openapi()` to a checked-in file with a snapshot test like `test_frontend_snapshot_is_up_to_date` | missing |
| P2 | `private_store.py` 30% | Supabase key sync is untested | Test with a faked Supabase client | missing |
| P3 | TEST-DB-001 | Skipped locally | Run with `TEST_DATABASE_URL` before the next migration | unverified |

## 7. Maintenance Triggers

- Test directories, configuration or the standard command change: rescan the affected area.
- A requirement, rule, risk or bug is added: create or link a TEST-ID.
- The sending path, approvals, auth or MCP changes: re-run and re-check TEST-SEND, TEST-APPROVAL, TEST-AUTH and TEST-MCP.
- The agent registry changes: regenerate `frontend/src/data/agents.json` and re-run the snapshot test.
- Before delivery, such as a push to `main` (which deploys on Vercel): reconcile the TEST-IDs touched by the change.
