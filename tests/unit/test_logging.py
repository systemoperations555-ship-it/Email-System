from __future__ import annotations

from app.logging import redact_processor


def test_secrets_always_redacted() -> None:
    out = redact_processor(None, "debug", {"event": "x", "api_key": "k", "Authorization": "Bearer z"})
    assert out["api_key"] == "<redacted>"
    assert out["Authorization"] == "<redacted>"


def test_emails_masked_above_debug() -> None:
    out = redact_processor(None, "info", {"event": "reply from a@b.com", "lead_email": "a@b.com", "n": 3})
    assert out["lead_email"] == "<email>"
    assert "a@b.com" not in out["event"]
    assert out["n"] == 3


def test_emails_visible_at_debug() -> None:
    out = redact_processor(None, "debug", {"event": "x", "lead_email": "a@b.com"})
    assert out["lead_email"] == "a@b.com"


def test_nested_secrets_redacted() -> None:
    out = redact_processor(None, "info", {"event": "x", "payload": {"token": "t", "to": ["c@d.io"]}})
    assert out["payload"]["token"] == "<redacted>"
    assert out["payload"]["to"] == ["<email>"]
