from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.connectors import ConnectorError, instantly
from app.settings import get_settings

SECRET = "sk-test-not-a-real-key"


def _client(monkeypatch: pytest.MonkeyPatch, **env: str) -> TestClient:
    for k in ("ANTHROPIC_API_KEY", "INSTANTLY_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    from app.api.main import create_app

    return TestClient(create_app())


def test_campaigns_need_instantly_key(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch).get("/api/connections/instantly/campaigns")
    assert r.status_code == 409
    assert "Integrations page" in r.json()["detail"]


def test_campaigns_follow_pages_sort_and_name_statuses(monkeypatch: pytest.MonkeyPatch) -> None:
    pages = {
        None: {"items": [{"id": "b", "name": "Zeta NYC", "status": 1}], "next_starting_after": "b"},
        "b": {
            "items": [{"id": "a", "name": "alpha SF", "status": 2}, {"name": "no id"}],
            "next_starting_after": None,
        },
    }
    seen: list[Any] = []

    async def fake(search: Any = None, limit: int = 50, starting_after: Any = None) -> Any:
        seen.append(starting_after)
        return pages[starting_after]

    monkeypatch.setattr(instantly, "list_campaigns", fake)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/campaigns")
    assert r.status_code == 200
    assert r.json() == [
        {"id": "a", "name": "alpha SF", "status": "Paused"},
        {"id": "b", "name": "Zeta NYC", "status": "Active"},
    ]
    assert seen == [None, "b"]
    assert SECRET not in r.text


def test_campaigns_report_instantly_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken(**_: Any) -> Any:
        raise ConnectorError("Instantly answered 401: bad key")

    monkeypatch.setattr(instantly, "list_campaigns", broken)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/connections/instantly/campaigns")
    assert r.status_code == 502
    assert "401" in r.json()["detail"]


def test_instantly_test_counts_campaigns(monkeypatch: pytest.MonkeyPatch) -> None:
    async def one(**_: Any) -> Any:
        return {"items": [{"id": "x", "name": "Only", "status": 0}]}

    monkeypatch.setattr(instantly, "list_campaigns", one)
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).post("/api/connections/instantly/test")
    assert r.json() == {"ok": True, "detail": "Key works. 1 campaign found."}


def test_claude_test_without_key_spends_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch).post("/api/connections/claude/test")
    assert r.status_code == 200
    assert r.json() == {"ok": False, "detail": "No Claude key is saved."}


def test_unknown_service_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    assert _client(monkeypatch).post("/api/connections/luma/test").status_code == 422
