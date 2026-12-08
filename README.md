# F&F Outbound Agent System (`ff-agents`)

Multi-agent system that runs the Founders & Funders cold email inbox: one head **Orchestrator** above four
specialists (**Inbox Manager**, **Reply Agent**, **Follow-up Agent**, **Campaign Analyzer**), built on the
Claude Agent SDK for Python. A lead must never receive the wrong event link; that is enforced by code
(Campaign Event Map + resolver + checks inside `guarded_send`), never by prompt wording.

**Admin front end:** the React "Cold Email System" app (`../Cold Email System FNF`). This service exposes a
JSON admin API for it instead of the Jinja2 + HTMX pages in the original build prompt (decision recorded in
`docs/architecture.md`).

## Status

| Milestone | State |
|---|---|
| M1 Skeleton, config, database, verification | Done, except running migrations on a live database (no Postgres yet) |
| M2 to M12 | Not started |

## Run locally

Needs Python 3.12+, [uv](https://docs.astral.sh/uv/), and Docker (for Postgres 16 + pgvector).

```bash
cp .env.example .env      # fill in keys; both safety switches stay off
uv sync                   # creates uv.lock on first run
make dev                  # starts Postgres and runs migrations
make test
make web                  # http://localhost:8000/health/live
```

Without uv (what was used to build M1): `python -m venv .venv`, then
`.venv/Scripts/pip install -r requirements.lock.txt`, and run tests with `PYTHONPATH=. .venv/Scripts/python -m pytest`.

Integration tests that need Postgres run when `TEST_DATABASE_URL` points at a reachable database.

## Safety defaults

`OUTBOUND_SEND_ENABLED=false` and `DEFAULT_CAMPAIGN_MODE=shadow`. Nothing reaches a real lead unless both are
changed on purpose and the campaign's Event Map row is confirmed by an approver.

## Docs

- `docs/agent-sdk-notes.md`: Claude Agent SDK API, verified against the installed package
- `docs/instantly-notes.md`: Instantly API v2 endpoints and fields, verified against the official docs
- `docs/architecture.md`: components and decisions
