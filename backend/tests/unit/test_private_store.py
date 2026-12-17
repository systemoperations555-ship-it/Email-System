"""Server-only Supabase storage: keys overlaid on the environment, run-time files synced both ways.

Supabase is replaced by an in-memory table answering the same SQL, and STATE_DIR by a temp folder.
"""

from __future__ import annotations

import os
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from app import private_store as ps
from app.settings import get_settings


class FakeTable:
    def __init__(self) -> None:
        self.rows: dict[tuple[str, str], str] = {}
        self.statements: list[str] = []

    async def __call__(self, method: str, query: str, *args: Any) -> Any:
        q = " ".join(query.split()).lower()
        self.statements.append(q)
        if q.startswith("create table"):
            return None
        if q.startswith("insert"):
            kind = "env" if "'env'" in q else "file"
            self.rows[(kind, args[0])] = args[1]
            return None
        if q.startswith("delete"):
            kind = "env" if "'env'" in q else "file"
            self.rows.pop((kind, args[0]), None)
            return None
        if "where kind = 'env'" in q:
            return [{"name": n} for (k, n) in self.rows if k == "env"]
        return [{"kind": k, "name": n, "value": v} for (k, n), v in self.rows.items()]


@pytest.fixture
def table(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[FakeTable]:
    t = FakeTable()
    monkeypatch.setattr(ps, "_sql", t)
    monkeypatch.setattr(ps, "STATE_DIR", tmp_path)
    monkeypatch.setattr(ps, "use_cloud", lambda: True)
    monkeypatch.setattr(ps, "_ready", False)
    monkeypatch.setattr(ps, "_loaded_at", 0.0)
    monkeypatch.setattr(ps, "_lock", None)
    monkeypatch.setattr(ps, "_known", {})
    monkeypatch.setattr(ps, "_env_applied", {})
    monkeypatch.delenv("FF_TEST_KEY", raising=False)
    yield t
    for name in list(ps._env_applied):
        ps._set_env(name, None)
    get_settings.cache_clear()


def _write(root: Path, rel: str, text: str) -> None:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


async def test_does_nothing_when_supabase_is_not_in_use(monkeypatch: pytest.MonkeyPatch) -> None:
    async def boom(*_a: Any) -> Any:
        raise AssertionError("no SQL expected")

    monkeypatch.setattr(ps, "_sql", boom)
    monkeypatch.setattr(ps, "use_cloud", lambda: False)
    assert ps.enabled() is False
    await ps.refresh(force=True)
    await ps.push()


async def test_table_is_created_once_and_locked_to_the_backend(table: FakeTable) -> None:
    await ps.env_names()
    await ps.env_names()
    creates = [s for s in table.statements if s.startswith("create table")]
    assert len(creates) == 1
    assert "enable row level security" in creates[0] and "revoke all" in creates[0]


async def test_set_and_delete_env_overlay_then_restore(
    table: FakeTable, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("FF_TEST_KEY", "from-dotenv")
    await ps.set_env("FF_TEST_KEY", "from-supabase")
    assert os.environ["FF_TEST_KEY"] == "from-supabase"
    assert await ps.env_names() == {"FF_TEST_KEY"}
    await ps.set_env("FF_TEST_KEY", "from-supabase")  # same value: no change
    await ps.delete_env("FF_TEST_KEY")
    assert os.environ["FF_TEST_KEY"] == "from-dotenv"
    assert await ps.env_names() == set()


async def test_env_that_did_not_exist_is_removed_again(table: FakeTable) -> None:
    await ps.set_env("FF_TEST_KEY", "v")
    await ps.delete_env("FF_TEST_KEY")
    assert "FF_TEST_KEY" not in os.environ
    await ps.delete_env("FF_TEST_KEY")  # already gone: harmless


async def test_refresh_applies_env_rows_and_drops_removed_ones(table: FakeTable) -> None:
    table.rows[("env", "FF_TEST_KEY")] = "k1"
    await ps.refresh(force=True)
    assert os.environ["FF_TEST_KEY"] == "k1"
    del table.rows[("env", "FF_TEST_KEY")]
    await ps.refresh(force=True)
    assert "FF_TEST_KEY" not in os.environ


async def test_refresh_is_throttled_unless_forced(table: FakeTable) -> None:
    await ps.refresh(force=True)
    n = len(table.statements)
    await ps.refresh()
    assert len(table.statements) == n
    await ps.refresh(force=True)
    assert len(table.statements) == n + 1


async def test_push_then_refresh_round_trips_files(table: FakeTable, tmp_path: Path) -> None:
    _write(tmp_path, "agents/behavior/brain.md", "be brief")
    _write(tmp_path, "agents/models.json", "{}")
    _write(tmp_path, "agents/behavior/.tmp-123", "half written")
    _write(tmp_path, "secrets.txt", "not persisted")
    await ps.push()
    assert set(table.rows) == {("file", "agents/behavior/brain.md"), ("file", "agents/models.json")}

    n = len(table.statements)
    await ps.push()  # nothing changed: no writes
    assert not [s for s in table.statements[n:] if s.startswith("insert")]

    table.rows[("file", "agents/behavior/brain.md")] = "be bold"  # another instance edited it
    await ps.refresh(force=True)
    assert (tmp_path / "agents/behavior/brain.md").read_text(encoding="utf-8") == "be bold"


async def test_refresh_ignores_rows_outside_the_persisted_folders(table: FakeTable, tmp_path: Path) -> None:
    table.rows[("file", "agents/behavior/../../../evil.txt")] = "x"
    table.rows[("file", "app/main.py")] = "x"
    await ps.refresh(force=True)
    assert not (tmp_path / "app").exists()
    assert not (tmp_path.parent / "evil.txt").exists()


async def test_remote_delete_removes_unchanged_copy_and_empty_folders(
    table: FakeTable, tmp_path: Path
) -> None:
    _write(tmp_path, "agents/uploaded_skills/s1/SKILL.md", "skill")
    await ps.push()
    table.rows.clear()
    await ps.refresh(force=True)
    assert not (tmp_path / "agents/uploaded_skills").exists()


async def test_remote_delete_keeps_a_copy_changed_here(table: FakeTable, tmp_path: Path) -> None:
    _write(tmp_path, "integrations/custom.json", "[]")
    await ps.push()
    table.rows.clear()
    _write(tmp_path, "integrations/custom.json", '[{"name": "new"}]')
    await ps.refresh(force=True)
    assert (tmp_path / "integrations/custom.json").exists()
    await ps.push()
    assert table.rows[("file", "integrations/custom.json")] == '[{"name": "new"}]'


async def test_local_delete_is_pushed(table: FakeTable, tmp_path: Path) -> None:
    _write(tmp_path, "data/google.json", "{}")
    await ps.push()
    (tmp_path / "data/google.json").unlink()
    await ps.push()
    assert table.rows == {}


async def test_unreadable_files_are_skipped(table: FakeTable, tmp_path: Path) -> None:
    p = tmp_path / "agents/skill_edits/bin.md"
    p.parent.mkdir(parents=True)
    p.write_bytes(b"\xff\xfe\x00bad")
    await ps.push()
    assert table.rows == {}
