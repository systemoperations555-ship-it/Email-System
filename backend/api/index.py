"""Vercel entry point: the whole FastAPI app as one Python function (see vercel.json, which sends every path
here). Vercel runs this file from the backend folder; the app's packages (app/, agents/) sit next to it."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.api.main import app

__all__ = ["app"]
