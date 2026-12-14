"""Render migrations/versions/0001 from app.db.models using Alembic's own op renderer.

Used once because no database was available to autogenerate against. Enum types are created
explicitly first (shared enums appear in several tables) and referenced with create_type=False.
"""

from __future__ import annotations

import re
from pathlib import Path

from alembic.autogenerate import render_python_code
from alembic.operations import ops
from sqlalchemy import Enum

from app.db import models  # noqa: F401
from app.db.base import Base

tables = Base.metadata.sorted_tables
enums: dict[str, list[str]] = {}
for t in tables:
    for c in t.columns:
        if isinstance(c.type, Enum):
            enums[c.type.name] = list(c.type.enums)

up = ops.UpgradeOps(
    ops=[ops.CreateTableOp.from_table(t) for t in tables]
    + [ops.CreateIndexOp.from_index(i) for t in tables for i in sorted(t.indexes, key=lambda x: x.name or "")]
)
down = ops.DowngradeOps(ops=[ops.DropTableOp.from_table(t) for t in reversed(tables)])
up_code = render_python_code(up, render_as_batch=False)
down_code = render_python_code(down, render_as_batch=False)

up_code = up_code.replace("astext_type=Text()", "astext_type=sa.Text()")
down_code = down_code.replace("astext_type=Text()", "astext_type=sa.Text()")

# sa.Enum(...) -> postgresql.ENUM(..., create_type=False)
up_code = re.sub(
    r"sa\.Enum\((.*?), name='(\w+)'\)", r"postgresql.ENUM(\1, name='\2', create_type=False)", up_code
)

enum_lines = "\n".join(
    f"    postgresql.ENUM({', '.join(repr(v) for v in vals)}, name={name!r}).create(bind, checkfirst=False)"
    for name, vals in enums.items()
)
drop_enums = "\n".join(f"    op.execute('DROP TYPE IF EXISTS {name}')" for name in enums)

body = f'''"""initial schema

Revision ID: 0001
Revises:
Create Date: 2026-12-09
"""
from __future__ import annotations

import pgvector.sqlalchemy
import sqlalchemy as sa
from alembic import op
from sqlalchemy import String, Text  # used unprefixed inside ARRAY(...)
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")
    bind = op.get_bind()
{enum_lines}
{up_code}


def downgrade() -> None:
{down_code}
{drop_enums}
'''
Path("migrations/versions/20261209_0001_initial_schema.py").write_text(body, encoding="utf-8")
print("tables:", len(tables), "enums:", len(enums))
