"""Which address the shared store connects to (app/shared_store.py connect_url)."""

from __future__ import annotations

from app.api.health import _database_kind
from app.shared_store import connect_url

POOLER = "postgresql+asyncpg://postgres.abcdefghijklmnopqrst:pw@aws-0-eu-west-1.pooler.supabase.com"


def test_session_pooler_becomes_the_transaction_pooler() -> None:
    """Session mode (5432) ran out of slots with several serverless copies: 403/503s on the website."""
    assert connect_url(f"{POOLER}:5432/postgres") == f"{POOLER.replace('+asyncpg', '')}:6543/postgres"
    assert connect_url(f"{POOLER}:5432/postgres?sslmode=require").endswith(":6543/postgres?sslmode=require")


def test_other_addresses_are_left_alone() -> None:
    assert connect_url(f"{POOLER}:6543/postgres").endswith(":6543/postgres")
    local = "postgresql+asyncpg://ff:ff@localhost:5432/ff"
    assert connect_url(local) == "postgresql://ff:ff@localhost:5432/ff"
    direct = "postgresql://postgres:pw@db.abcdefghijklmnopqrst.supabase.co:5432/postgres"
    assert connect_url(direct) == direct


def test_health_says_which_port_is_used() -> None:
    assert _database_kind(f"{POOLER}:5432/postgres") == "supabase pooler (port 5432, connects on 6543)"
    assert _database_kind(f"{POOLER}:6543/postgres") == "supabase pooler (port 6543)"
