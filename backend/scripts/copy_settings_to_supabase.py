"""Copy this computer's backend settings and keys into Supabase's server-only table (public.app_private), so the
backend on Vercel runs with the same setup. Also uploads any agent instructions, skills, custom integrations and
Google sign-in saved on this computer. Prints names only, never values.

    .venv/Scripts/python.exe -m scripts.copy_settings_to_supabase [--admin you@example.com ...] [--origin URL ...]

--admin adds people to ADMIN_EMAILS (they can approve actions and change setup); --origin adds a website address
to ADMIN_APP_ORIGINS (where Google sign-in may send people back to).
"""

from __future__ import annotations

import argparse
import asyncio
import os

from dotenv import dotenv_values

from app import private_store
from app.paths import BACKEND_DIR
from app.settings import get_settings

# Machine-specific or bootstrapping values stay out: Vercel gets DATABASE_URL in its own settings.
SKIP = {"DATABASE_URL", "ENVIRONMENT", "LOG_LEVEL", "SHARED_STORE", "GOOGLE_OAUTH_REDIRECT_URI"}
LIST_NAMES = ("ADMIN_EMAILS", "ADMIN_APP_ORIGINS")


async def main(admins: list[str], origins: list[str]) -> None:
    if not private_store.enabled():
        raise SystemExit("DATABASE_URL is not Supabase, so there is nothing to copy to.")
    file_values = {k: v for k, v in dotenv_values(BACKEND_DIR / ".env").items() if v}
    names = set(file_values) | {n for n in get_settings().model_fields if os.environ.get(n)}
    values = {n: os.environ.get(n) or file_values.get(n) or "" for n in sorted(names - SKIP)}
    extra = {"ADMIN_EMAILS": admins, "ADMIN_APP_ORIGINS": origins}
    for name in LIST_NAMES:
        items = [x.strip() for x in values.get(name, "").split(",") if x.strip()]
        items += [x for x in extra[name] if x not in items]
        if items:
            values[name] = ",".join(items)
    copied = []
    for name, value in values.items():
        if value and name in get_settings().model_fields:
            await private_store.set_env(name, value)
            copied.append(name)
    await private_store.push()
    print("Copied settings:", ", ".join(copied) or "none")
    print("Files in Supabase:", len(private_store._known))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--admin", action="append", default=[])
    p.add_argument("--origin", action="append", default=[])
    a = p.parse_args()
    asyncio.run(main([e.lower() for e in a.admin], [o.rstrip("/") for o in a.origin]))
