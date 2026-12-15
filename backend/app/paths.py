"""Where the backend keeps files it writes at run time.

On a normal computer that is the backend folder itself (agents/behavior, agents/skill_edits,
agents/uploaded_skills, integrations/custom.json, data/). On Vercel the code folder is read-only, so they go
under /tmp, and app/private_store.py copies them to and from Supabase so every server instance sees the same.
"""

from __future__ import annotations

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
ON_VERCEL = bool(os.environ.get("VERCEL"))
STATE_DIR = Path("/tmp/fnf-state") if ON_VERCEL else BACKEND_DIR  # noqa: S108 - Vercel's only writable folder
