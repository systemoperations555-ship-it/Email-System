# Changelog

## M1: Skeleton, config, database, verification (2026-12-09)

- Project scaffold (`app/`, `tools/`, `agents/`, `evals/`, `scripts/`, `tests/`), pyproject with ruff and mypy --strict.
- `app/settings.py`: every setting from build prompt §7 with safe defaults; staging/production refuse to start without required secrets.
- structlog JSON logging with secret redaction and email masking above debug level; Sentry with no lead data collected.
- Full data model (21 tables, §8) and initial Alembic migration (pgvector extension, 13 enum types, indexes, unique keys).
- Dockerfile (roles web / worker / scheduler / migrate), docker-compose (pgvector/pgvector:pg16), Makefile.
- Verified notes: `docs/agent-sdk-notes.md` (claude-agent-sdk 0.2.190), `docs/instantly-notes.md`.
- Admin UI decision: JSON API for the existing React app instead of Jinja2 + HTMX.
