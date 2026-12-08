# Architecture

Filled in fully at M12. Decisions so far:

## Admin front end: React app + JSON API (deviation from build prompt §4 and §12)

The build prompt specifies a server-rendered Jinja2 + HTMX admin app. The owner chose to use the existing React
"Cold Email System" app instead (it already has Approval Center, Agent Activity, Reports, Ask the Brain and
Settings screens). Consequences:

- `app/admin/routes/*` return JSON; there are no templates. Jinja2 is not a dependency.
- Auth stays as specified: Google sign-in (Authlib) with signed session cookies. CORS allows only
  `ADMIN_APP_ORIGINS` with credentials.
- CSRF: double-submit token. The API sets a `csrf_token` cookie; every state-changing request must send the same
  value in `X-CSRF-Token`. Checked server-side on every POST/PATCH/DELETE.
- Every rule in §12 (dropdown-only Event Map edits, no free-text links, version un-confirm, role checks) is
  enforced by the API, not the UI. The React app is never trusted.
- Milestones M5, M10 and M11 deliver API endpoints plus contract tests; wiring the React screens to them is
  separate front-end work.

## Instantly specifics that shape the design

See `docs/instantly-notes.md` "Design consequences": no `to` field on reply (recipient check re-reads the
replied-to email), unsigned webhooks (shared-secret header), `search=thread:<id>` for threads, async interest updates.

## Toolchain note

M1 was built without uv (not installed on the build machine) using a venv and `requirements.lock.txt`.
`uv.lock` must be generated with `uv lock` before the Docker image builds (the Dockerfile uses `uv sync --frozen`).
