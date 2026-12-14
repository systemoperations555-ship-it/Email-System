from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.settings import get_settings

SECRET = "sk-test-not-a-real-key"


def _client(monkeypatch: pytest.MonkeyPatch, **env: str) -> TestClient:
    for k in ("ANTHROPIC_API_KEY", "INSTANTLY_API_KEY", "LUMA_API_KEY", "GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    get_settings.cache_clear()
    from app.api.main import create_app

    return TestClient(create_app())


def test_reports_only_which_keys_are_set(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch, INSTANTLY_API_KEY=SECRET).get("/api/integrations")
    assert r.status_code == 200
    status = {row["key"]: row["configured"] for row in r.json()}
    assert status["instantly"] is True
    assert status["luma"] is False
    assert status["claude"] is False
    assert status["google"] is False
    assert SECRET not in r.text


def test_google_needs_both_id_and_secret(monkeypatch: pytest.MonkeyPatch) -> None:
    r = _client(monkeypatch, GOOGLE_OAUTH_CLIENT_ID="id-only").get("/api/integrations")
    assert {row["key"]: row["configured"] for row in r.json()}["google"] is False
