"""Vercel entry point: the backend (backend/app, FastAPI) as one Python function, in the same Vercel project as
the website. vercel.json sends /api/* and /health/* here; everything else is the built website (frontend/dist).
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.api.main import app

__all__ = ["app"]
