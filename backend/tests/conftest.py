from __future__ import annotations

import os

import pytest

# Tests never read a developer's real .env and never send anything.
os.environ.setdefault("OUTBOUND_SEND_ENABLED", "false")
# Shared Brain memory, chats and approvals stay in a temp folder, never in the real Supabase.
os.environ["SHARED_STORE"] = "local"


@pytest.fixture(autouse=True)
def _isolated_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.settings import get_settings

    monkeypatch.chdir(os.path.dirname(os.path.dirname(__file__)))
    get_settings.cache_clear()


@pytest.fixture(autouse=True)
def _isolated_data(tmp_path_factory: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch) -> None:
    """Brain memory, chats, activity, approvals and the Google token go to a temp folder in tests."""
    from app import local_data

    monkeypatch.setattr(local_data, "DATA_DIR", tmp_path_factory.mktemp("data"))
