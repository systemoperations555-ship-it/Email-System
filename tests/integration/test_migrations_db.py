"""Runs the migrations against a real, clean Postgres. Skipped when no database is reachable."""

from __future__ import annotations

import asyncio
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
pytestmark = pytest.mark.db


def _db_available() -> bool:
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        return False
    try:
        import asyncpg

        async def ping() -> None:
            conn = await asyncpg.connect(url.replace("+asyncpg", ""), timeout=3)
            await conn.close()

        asyncio.run(ping())
        return True
    except Exception:
        return False


@pytest.mark.skipif(not _db_available(), reason="TEST_DATABASE_URL not set or Postgres not reachable")
def test_upgrade_downgrade_upgrade_on_clean_db() -> None:
    env = {**os.environ, "DATABASE_URL": os.environ["TEST_DATABASE_URL"], "PYTHONPATH": str(ROOT)}
    for args in (["upgrade", "head"], ["downgrade", "base"], ["upgrade", "head"]):
        subprocess.run([sys.executable, "-m", "alembic", *args], cwd=ROOT, env=env, check=True)
