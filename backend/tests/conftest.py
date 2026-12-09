from __future__ import annotations

import os

import pytest

# Tests never read a developer's real .env and never send anything.
os.environ.setdefault("OUTBOUND_SEND_ENABLED", "false")


@pytest.fixture(autouse=True)
def _isolated_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.settings import get_settings

    monkeypatch.chdir(os.path.dirname(os.path.dirname(__file__)))
    get_settings.cache_clear()
