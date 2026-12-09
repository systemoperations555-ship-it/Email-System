"""Agent registry: the one place that maps an agent role to its model and limits.

Rule from the build prompt: model IDs come from config and this registry, never hard-coded elsewhere.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.settings import Settings


@dataclass(frozen=True)
class AgentSpec:
    role: str
    model: str
    max_turns: int
    max_budget_usd: float
    wall_clock_s: float  # hard deadline for the whole run, enforced by the runner


def spec_for(role: str, settings: Settings) -> AgentSpec:
    """Limits per role. Assistant roles answer in one pass and never use tools."""
    if role not in ROLES:
        raise KeyError(f"unknown agent role: {role}")
    return AgentSpec(
        role=role,
        model=settings.DEFAULT_MODEL,
        max_turns=2,
        max_budget_usd=min(settings.SPECIALIST_MAX_BUDGET_USD, 0.25),
        wall_clock_s=90.0,
    )


ROLES = frozenset({"reply_drafter", "brain"})
