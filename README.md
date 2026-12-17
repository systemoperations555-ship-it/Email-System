# F&F Cold Email System

Email outreach for Founders & Funders: a React admin app plus the Python agent service that uses the
**Claude Agent SDK**.

```
Cold Email System FNF/
├── frontend/   React 18 + Vite + Tailwind admin app (Overview, Inbox, Follow-ups, Agents, Ask the Brain, Settings)
│   └── src/lib/ai.js        calls the backend's Claude endpoints
└── backend/    FastAPI + Claude Agent SDK + Postgres (the "F&F Outbound Agent System" build plan, M1 done)
    ├── app/ai/claude.py     the only place that calls claude_agent_sdk.query
    ├── app/api/ai.py        /api/ai/status, /api/ai/ask
    ├── agents/registry.py   agent roles → model and limits
    └── docs/                verified SDK and Instantly notes, architecture decisions
```

The browser never sees an API key. In development Vite proxies `/api` to the backend on port 8000.

## Run it (Windows, no make/uv needed)

Backend (first time: copy `backend/.env.example` to `backend/.env` and set `ANTHROPIC_API_KEY`):

```powershell
cd backend
.\.venv\Scripts\python -m app.roles web      # http://localhost:8000/health/live
```

Frontend, in a second terminal:

```powershell
cd frontend
npm run dev                                   # http://localhost:5174
```

Without the backend, or without a key, the app still works on its built-in sample data. The
"Draft with Claude" button (Inbox) is disabled, and Ask the Brain uses its built-in answers.

## What Claude does today

- **Inbox → Draft with Claude**: writes a reply draft into the text box. A person still reviews it and clicks
  "Approve & send" (which today only marks it sent in the sample data; nothing reaches Instantly).
- **Ask the Brain**: answers questions using the campaign, inbox and follow-up data on screen.

Each call runs with no tools, no file access and a cost cap, and the backend never sends email from these routes.

## Tests

What the tests protect, the gaps and the manual checks are listed in [TESTS.md](TESTS.md).

```powershell
cd backend;  $env:PYTHONPATH="."; .\.venv\Scripts\python -m pytest -q
cd frontend; npm run build
```
