"""FastAPI app: webhooks (M3), JSON admin API for the React app (M5+), health."""

from __future__ import annotations

from typing import Any

from fastapi import Depends, FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app import private_store
from app.api import (
    agents,
    ai,
    brain,
    connections,
    google,
    health,
    inbox_agents,
    integrations,
    mcp,
    outreach,
    reply_alerts,
    skills,
)
from app.auth import require_member
from app.logging import get_logger
from app.settings import get_settings
from app.shared_store import StoreError

log = get_logger(__name__)


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="F&F Outbound Agent System", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ADMIN_APP_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Authorization", "apikey"],
    )
    app.include_router(health.router)
    team = [Depends(require_member)]  # every /api route needs a signed-in team member (app/auth.py)
    app.include_router(ai.router, dependencies=team)
    app.include_router(agents.router, dependencies=team)
    app.include_router(integrations.router, dependencies=team)
    app.include_router(skills.router, dependencies=team)
    app.include_router(brain.router, dependencies=team)
    app.include_router(connections.router, dependencies=team)
    app.include_router(outreach.router, dependencies=team)
    app.include_router(inbox_agents.router, dependencies=team)
    app.include_router(reply_alerts.router)  # team sign-in on the router itself
    app.include_router(reply_alerts.hooks)  # Instantly calls this; checked by its secret header
    app.include_router(mcp.router)  # Claude connector: its own OAuth sign-in, per route (app/api/mcp.py)
    app.include_router(google.router)  # per route: Google's callback arrives without a sign-in header

    @app.middleware("http")
    async def shared_state(request: Request, call_next: Any) -> Response:
        """Keys and run-time files come from Supabase before a request and go back after it (see
        app/private_store.py), so every server instance works from the same setup."""
        api = request.url.path.startswith("/api/")
        if api:
            try:
                await private_store.refresh()
            except StoreError as exc:
                log.warning("private_store_refresh_failed", error=str(exc))
        response: Response = await call_next(request)
        if api:
            try:
                await private_store.push()
            except StoreError as exc:
                log.warning("private_store_push_failed", error=str(exc))
        return response

    return app


app = create_app()
