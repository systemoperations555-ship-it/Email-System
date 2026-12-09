"""Schema checks against build prompt §8 (no database needed)."""

from __future__ import annotations

from sqlalchemy import UniqueConstraint

from app.db import models
from app.db.base import Base

EXPECTED_TABLES = {
    "instantly_campaigns",
    "event_map",
    "event_map_changes",
    "luma_events",
    "playbooks",
    "events_inbox",
    "inbound_replies",
    "tasks",
    "delegations",
    "agent_runs",
    "agent_transcripts",
    "tool_calls",
    "sends",
    "review_items",
    "leads_state",
    "lead_memory",
    "campaign_memory",
    "reply_examples",
    "reports",
    "switches",
    "notifications",
}


def _unique_cols(table_name: str) -> set[tuple[str, ...]]:
    t = Base.metadata.tables[table_name]
    out = {tuple(c.name for c in con.columns) for con in t.constraints if isinstance(con, UniqueConstraint)}
    out |= {(c.name,) for c in t.columns if c.unique}
    return out


def test_all_tables_present() -> None:
    assert set(Base.metadata.tables) == EXPECTED_TABLES


def test_every_table_has_workspace_and_timestamps() -> None:
    for name, t in Base.metadata.tables.items():
        for col in ("workspace_id", "created_at", "updated_at"):
            assert col in t.columns, f"{name} missing {col}"
            assert not t.columns[col].nullable, f"{name}.{col} must be NOT NULL"


def test_unique_keys() -> None:
    assert ("instantly_email_id",) in _unique_cols("inbound_replies")
    assert ("job_key",) in _unique_cols("sends")
    assert ("reply_id",) in _unique_cols("sends")  # R5: at most one outbound per inbound reply
    assert ("instantly_sent_email_id",) in _unique_cols("sends")
    assert ("utm_campaign",) in _unique_cols("event_map")
    assert ("workspace_id", "source", "source_key") in _unique_cols("events_inbox")
    assert ("workspace_id", "type", "subject_key") in _unique_cols("tasks")  # tasks are safe to create twice
    assert ("workspace_id", "scope", "key") in _unique_cols("switches")


def test_event_map_confirmation_rule() -> None:
    row = models.EventMapRow(campaign_id="c1", version=3, confirmed_version=3)
    assert row.is_confirmed
    row.version = 4  # any edit bumps the version and un-confirms (R3)
    assert not row.is_confirmed
    assert not models.EventMapRow(campaign_id="c2", version=1, confirmed_version=None).is_confirmed


def test_event_map_keyed_by_campaign_id() -> None:
    t = Base.metadata.tables["event_map"]
    assert [c.name for c in t.primary_key.columns] == ["campaign_id"]
    fks = {fk.target_fullname for fk in t.foreign_keys}
    assert fks == {"instantly_campaigns.campaign_id", "luma_events.api_id"}


def test_reply_examples_has_vector_column() -> None:
    col = Base.metadata.tables["reply_examples"].columns["embedding"]
    assert col.nullable
    assert getattr(col.type, "dim", None) == 1024


def test_required_indexes() -> None:
    names = {i.name for t in Base.metadata.tables.values() for i in t.indexes}
    for required in (
        "ix_inbound_replies_ws_campaign",
        "ix_inbound_replies_ws_lead",
        "ix_inbound_replies_status_created",
        "ix_sends_ws_lead",
        "ix_review_items_ws_campaign",
        "ix_review_items_status_created",
    ):
        assert required in names
