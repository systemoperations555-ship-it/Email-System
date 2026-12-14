"""Process entrypoint: `python -m app.roles web|worker|scheduler|migrate`."""

from __future__ import annotations

import subprocess
import sys

from app.logging import configure_logging, get_logger
from app.sentry import init_sentry
from app.settings import get_settings

ROLES = ("web", "worker", "scheduler", "migrate")


def main(argv: list[str]) -> int:
    role = argv[1] if len(argv) > 1 else "web"
    if role not in ROLES:
        print(f"unknown role {role!r}; expected one of {', '.join(ROLES)}", file=sys.stderr)
        return 2
    settings = get_settings()
    configure_logging(settings.LOG_LEVEL)
    init_sentry(settings, role)
    log = get_logger("roles")
    log.info("starting", role=role, environment=settings.ENVIRONMENT, outbound=settings.OUTBOUND_SEND_ENABLED)
    if role == "migrate":
        return subprocess.call([sys.executable, "-m", "alembic", "upgrade", "head"])
    if role == "web":
        import uvicorn

        uvicorn.run("app.api.main:app", host="0.0.0.0", port=8000, proxy_headers=True)  # noqa: S104
        return 0
    # worker and scheduler are implemented in M3 (Procrastinate).
    log.error("role not implemented yet", role=role, milestone="M3")
    return 3


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
