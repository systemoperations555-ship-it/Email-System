"""Sentry setup. Off when SENTRY_DSN is unset. PII is never sent."""

from __future__ import annotations

from typing import Any

import sentry_sdk

from app.settings import Settings


def _scrub(event: Any, _hint: Any) -> Any:
    request = event.get("request") if isinstance(event, dict) else None
    if isinstance(request, dict):
        request.pop("cookies", None)
        request.pop("data", None)
        headers = request.get("headers")
        if isinstance(headers, dict):
            for key in list(headers):
                if key.lower() in {"authorization", "cookie", "x-ff-webhook-secret", "x-csrf-token"}:
                    headers[key] = "<redacted>"
    return event


def init_sentry(settings: Settings, role: str) -> bool:
    if settings.SENTRY_DSN is None:
        return False
    sentry_sdk.init(
        dsn=settings.SENTRY_DSN.get_secret_value(),
        environment=settings.ENVIRONMENT,
        server_name=role,
        # sentry-sdk 3.x: `data_collection` replaces `send_default_pii`. Collect no lead data.
        data_collection={
            "user_info": False,
            "http_bodies": [],
            "database_query_data": False,
            "stack_frame_variables": False,
        },
        traces_sample_rate=0.05,
        before_send=_scrub,
    )
    return True
