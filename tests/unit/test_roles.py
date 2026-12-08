from __future__ import annotations

from fastapi.testclient import TestClient

from app.roles import main


def test_unknown_role_rejected() -> None:
    assert main(["x", "bogus"]) == 2


def test_live_health_reports_outbound_off() -> None:
    from app.api.main import create_app

    r = TestClient(create_app()).get("/health/live")
    assert r.status_code == 200
    assert r.json()["outbound_send_enabled"] is False
