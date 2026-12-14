"""Write the agent setup to frontend/src/data/agents.json for the admin UI (used when the API is offline).

Run from backend/:  python -m scripts.export_agents
A unit test fails when the snapshot is out of date.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from agents.registry import describe
from app.settings import Settings

SNAPSHOT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "data" / "agents.json"


def snapshot() -> list[dict[str, Any]]:
    # Defaults only: the snapshot must not depend on anyone's local .env.
    return describe(Settings(_env_file=None), include_uploaded=False)  # type: ignore[call-arg]


def render() -> str:
    return json.dumps(snapshot(), indent=2, ensure_ascii=False) + "\n"


def main() -> None:
    SNAPSHOT.write_text(render(), encoding="utf-8", newline="\n")
    print(f"wrote {SNAPSHOT}")


if __name__ == "__main__":
    main()
