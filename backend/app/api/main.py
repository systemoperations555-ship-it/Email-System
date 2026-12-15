"""FastAPI app: webhooks (M3), JSON admin API for the React app (M5+), health."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import agents, ai, brain, google, health, integrations, skills
from app.settings import get_settings


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="F&F Outbound Agent System", version="0.1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ADMIN_APP_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token"],
    )
    app.include_router(health.router)
    app.include_router(ai.router)
    app.include_router(agents.router)
    app.include_router(integrations.router)
    app.include_router(skills.router)
    app.include_router(brain.router)
    app.include_router(google.router)
    return app


app = create_app()
