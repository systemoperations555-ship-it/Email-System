from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.settings import CampaignMode, InvestorLinkPolicy, RolloverPolicy, Settings


def make(**kw: object) -> Settings:
    return Settings(_env_file=None, **kw)  # type: ignore[call-arg]


def test_defaults_are_safe() -> None:
    s = make()
    assert s.OUTBOUND_SEND_ENABLED is False
    assert s.DEFAULT_CAMPAIGN_MODE is CampaignMode.shadow
    assert s.DEFAULT_ROLLOVER_POLICY is RolloverPolicy.human
    assert s.DEFAULT_ALLOW_CITY_SWITCH is False
    assert s.INVESTOR_LINK_POLICY is InvestorLinkPolicy.handoff_human
    assert s.MAX_AUTO_MESSAGES_PER_LEAD == 2
    assert s.LINK_CUTOFF_HOURS == 24
    assert s.EVENT_MAP_WARN_HOURS == 72
    assert s.MAX_DELEGATIONS_PER_TASK == 4
    assert (s.HEAD_MAX_TURNS, s.HEAD_MAX_BUDGET_USD) == (10, 0.30)
    assert (s.SPECIALIST_MAX_TURNS, s.SPECIALIST_MAX_BUDGET_USD) == (12, 0.50)
    assert s.TASK_MAX_BUDGET_USD == 1.50
    assert s.DEFAULT_MODEL == "claude-opus-5-5"
    assert s.WORKSPACE_ID == "fnf"


def test_csv_lists_are_parsed_and_lowercased() -> None:
    s = make(SENDING_DOMAIN_ALLOWLIST="FoundersAndFunders.com, getff.co ,", ADMIN_EMAILS="Ian@x.com")
    assert s.SENDING_DOMAIN_ALLOWLIST == ["foundersandfunders.com", "getff.co"]
    assert s.ADMIN_EMAILS == ["ian@x.com"]


def test_send_window_parsed() -> None:
    start, end = make(SEND_WINDOW_LOCAL="09:30-18:00").send_window
    assert (start.hour, start.minute, end.hour) == (9, 30, 18)


@pytest.mark.parametrize("bad", ["8-20", "08:00-24:00", "08:00", "aa:bb-cc:dd"])
def test_send_window_rejected(bad: str) -> None:
    with pytest.raises(ValidationError):
        make(SEND_WINDOW_LOCAL=bad)


def test_delay_order_enforced() -> None:
    with pytest.raises(ValidationError):
        make(SEND_DELAY_MIN_SECONDS=1000, SEND_DELAY_MAX_SECONDS=10)


def test_warn_hours_must_cover_cutoff() -> None:
    with pytest.raises(ValidationError):
        make(LINK_CUTOFF_HOURS=48, EVENT_MAP_WARN_HOURS=24)


def test_production_requires_secrets() -> None:
    with pytest.raises(ValidationError) as exc:
        make(ENVIRONMENT="production")
    msg = str(exc.value)
    for name in ("ANTHROPIC_API_KEY", "INSTANTLY_API_KEY", "SENDING_DOMAIN_ALLOWLIST", "ADMIN_EMAILS"):
        assert name in msg


def test_production_ok_when_complete() -> None:
    s = make(
        ENVIRONMENT="production",
        ANTHROPIC_API_KEY="a",
        INSTANTLY_API_KEY="b",
        LUMA_API_KEY="c",
        WEBHOOK_SHARED_SECRET="d",
        GOOGLE_OAUTH_CLIENT_ID="e",
        GOOGLE_OAUTH_CLIENT_SECRET="f",
        SESSION_SECRET="g",
        SENDING_DOMAIN_ALLOWLIST="ff.com",
        ADMIN_EMAILS="ian@ff.com",
    )
    assert s.OUTBOUND_SEND_ENABLED is False  # still off unless set explicitly


def test_secrets_not_in_repr() -> None:
    s = make(INSTANTLY_API_KEY="super-secret-value")
    assert "super-secret-value" not in repr(s)


def test_sync_url() -> None:
    assert make(DATABASE_URL="postgresql+asyncpg://u:p@h/d").sync_database_url == "postgresql://u:p@h/d"
