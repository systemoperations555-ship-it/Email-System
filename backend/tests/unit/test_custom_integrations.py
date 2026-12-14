"""Third-party integrations added from the Integrations page: stored without secrets, status is a boolean."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.api import integrations
from app.api.main import create_app

HUBSPOT = {
    "name": "HubSpot",
    "category": "CRM",
    "purpose": "Sync interested leads into the CRM.",
    "base_url": "https://api.hubapi.com",
    "key_env": "hubspot_api_key",
}


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(integrations, "CUSTOM_FILE", tmp_path / "custom.json")
    monkeypatch.setattr(integrations, "ENV_FILE", tmp_path / ".env")
    monkeypatch.delenv("HUBSPOT_API_KEY", raising=False)
    return TestClient(create_app())


def test_add_list_remove(client: TestClient) -> None:
    r = client.post("/api/integrations/custom", json=HUBSPOT)
    assert r.status_code == 201
    row = r.json()
    assert row["id"] == "hubspot" and row["key_env"] == "HUBSPOT_API_KEY" and row["configured"] is False
    assert [x["id"] for x in client.get("/api/integrations/custom").json()] == ["hubspot"]
    assert client.post("/api/integrations/custom", json=HUBSPOT).status_code == 409
    assert client.delete("/api/integrations/custom/hubspot").status_code == 204
    assert client.get("/api/integrations/custom").json() == []
    assert client.delete("/api/integrations/custom/hubspot").status_code == 404


def test_status_reads_env_without_returning_the_key(client: TestClient) -> None:
    client.post("/api/integrations/custom", json=HUBSPOT)
    integrations.ENV_FILE.write_text("HUBSPOT_API_KEY=secret-value\n", encoding="utf-8")
    body = client.get("/api/integrations/custom").json()
    assert body[0]["configured"] is True
    assert "secret-value" not in json.dumps(body)
    assert "secret-value" not in integrations.CUSTOM_FILE.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    "patch",
    [
        {"key_env": "PATH"},
        {"key_env": "lower case"},
        {"base_url": "http://insecure.example"},
        {"base_url": "https://api.example.com/v1?api_key=abc"},
        {"name": "x"},
        {"category": "Payments"},
    ],
)
def test_validation(client: TestClient, patch: dict) -> None:
    assert client.post("/api/integrations/custom", json={**HUBSPOT, **patch}).status_code == 422


def test_cannot_shadow_builtin(client: TestClient) -> None:
    r = client.post("/api/integrations/custom", json={**HUBSPOT, "name": "Instantly"})
    assert r.status_code == 409
