"""The initial migration must create exactly the tables in the models (checked in offline SQL mode)."""

from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

from app.db import models  # noqa: F401
from app.db.base import Base

ROOT = Path(__file__).resolve().parents[2]


def _offline_sql(*args: str) -> str:
    out = subprocess.run(
        [sys.executable, "-m", "alembic", *args, "--sql"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
        env={"PYTHONPATH": str(ROOT), "SYSTEMROOT": "C:\\Windows", "PATH": ""},
    )
    return out.stdout


def test_upgrade_creates_every_model_table() -> None:
    sql = _offline_sql("upgrade", "head")
    created = set(re.findall(r"CREATE TABLE (\w+)", sql)) - {"alembic_version"}
    assert created == set(Base.metadata.tables)
    assert "CREATE EXTENSION IF NOT EXISTS vector" in sql
    assert "VECTOR(1024)" in sql


def test_downgrade_drops_everything() -> None:
    sql = _offline_sql("downgrade", "head:base")
    dropped = set(re.findall(r"DROP TABLE (\w+)", sql))
    assert dropped >= set(Base.metadata.tables)
