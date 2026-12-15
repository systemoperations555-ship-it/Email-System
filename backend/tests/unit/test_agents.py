"""Agent setup: every agent has a role, tasks, skills and (if not an assistant) tools, and the rules hold."""

from __future__ import annotations

import re

import pytest
from fastapi.testclient import TestClient

from agents import registry
from agents.skills import SkillError, available_skills, load_prompt, load_skill, with_skills
from app.api.main import create_app
from app.settings import Settings
from scripts import export_agents

PLANNED = ["orchestrator", "inbox_manager", "reply_agent", "followup_agent", "campaign_analyzer"]
FORBIDDEN_IN_SKILLS = re.compile(
    r"https?://|www\.|luma\.(com|co)|lu\.ma|\$\s?\d|\b\d{1,2}[/-]\d{1,2}\b|"
    r"\b(january|february|march|april|june|july|august|september|october|november|december)\b",
    re.I,
)


def test_all_planned_agents_from_the_build_prompt_exist() -> None:
    assert set(PLANNED) <= registry.ROLES
    assert registry.definition("orchestrator").kind == "head"


@pytest.mark.parametrize("key", sorted(registry.ROLES))
def test_every_agent_has_role_tasks_skills(key: str) -> None:
    d = registry.definition(key)
    assert d.role and d.tasks and d.skills and d.output
    for s in d.skills:
        load_skill(s)  # raises if missing or malformed


@pytest.mark.parametrize("key", PLANNED)
def test_planned_agents_have_tools_prompt_and_tool_server(key: str) -> None:
    d = registry.definition(key)
    assert d.tools and d.folder and d.tool_server
    assert load_prompt(d.folder)
    names = [t.name for t in d.tools]
    assert len(names) == len(set(names))


def test_build_prompt_skill_lists() -> None:
    assert registry.definition("reply_agent").skills == (
        "vcrp-founder-reply",
        "vip-dinner-reply",
        "ecom-brunch-reply",
        "objection-handling",
        "fnf-voice",
    )
    assert registry.definition("inbox_manager").skills == (
        "triage-rules",
        "unsubscribe-and-compliance",
        "ooo-handling",
        "handoff-routing",
    )
    assert registry.definition("followup_agent").skills == ("followup-cadence", "fnf-voice")
    assert registry.definition("orchestrator").skills == (
        "orchestration-playbook",
        "team-supervision",
        "escalation-rules",
    )


def test_only_reply_and_followup_agents_can_send() -> None:
    senders = {d.key for d in registry.DEFINITIONS for t in d.tools if t.access == "send"}
    assert senders == {"reply_agent", "followup_agent"}
    for d in registry.DEFINITIONS:
        for t in d.tools:
            if t.access == "send":
                assert "guarded_send" in t.guard


def test_head_never_writes_or_sends() -> None:
    access = {t.access for t in registry.definition("orchestrator").tools}
    assert access <= {"read", "delegate", "human"}


def test_reply_drafter_is_removed() -> None:
    assert "reply_drafter" not in registry.ROLES
    assert [d.key for d in registry.DEFINITIONS if d.kind == "assistant"] == ["brain"]


def test_orchestrator_supervises_the_team() -> None:
    d = registry.definition("orchestrator")
    tools = {t.name: t.access for t in d.tools}
    assert tools["set_specialist_access"] == "delegate"
    assert tools["check_specialist_result"] == "read"
    assert tools["get_error_reports"] == "read"
    assert tools["report_to_admin"] == "human"
    assert "never add" in next(t.guard for t in d.tools if t.name == "set_specialist_access")
    assert set(d.delegates_to) == {k for k in PLANNED if k != "orchestrator"}


@pytest.mark.parametrize("key", [k for k in PLANNED if k != "orchestrator"])
def test_every_specialist_reports_problems_to_the_orchestrator(key: str) -> None:
    d = registry.definition(key)
    report = [t for t in d.tools if t.access == "report"]
    assert [t.name for t in report] == ["report_problem"]
    assert "report_problem" in load_prompt(d.folder or "")


def test_only_specialists_have_report_access() -> None:
    for d in registry.DEFINITIONS:
        if d.kind != "specialist":
            assert all(t.access != "report" for t in d.tools)


def test_analyzer_has_no_instantly_or_luma_writes() -> None:
    tools = registry.definition("campaign_analyzer").tools
    writes = {t.name for t in tools if t.access not in ("read", "report")}
    assert writes == {"save_report", "save_campaign_insights"}


def test_brain_reads_everything_but_never_sends_or_changes_by_itself() -> None:
    d = registry.definition("brain")
    assert d.status == "live" and d.tool_server == "app/brain/tools.py"
    access = {t.name: t.access for t in d.tools}
    assert "send" not in access.values()
    writes = {n for n, a in access.items() if a == "write"}
    assert writes == {"remember"}  # its own memory only
    assert access["propose_action"] == "human"
    assert "Approval Center" in next(t.guard for t in d.tools if t.name == "propose_action")


def test_no_tool_name_hints_at_luma_writes() -> None:
    for d in registry.DEFINITIONS:
        for t in d.tools:
            assert not re.search(r"luma.*(create|update|delete|invite)", t.name)


def test_every_skill_file_is_assigned_and_clean() -> None:
    assigned = {s for d in registry.DEFINITIONS for s in d.skills}
    assert assigned == set(available_skills())
    for name in available_skills():
        s = load_skill(name)
        assert not FORBIDDEN_IN_SKILLS.search(s.body), name  # no URLs, dates or prices in skills


def test_skill_loader_rejects_bad_names() -> None:
    with pytest.raises(SkillError):
        load_skill("../secrets")
    with pytest.raises(SkillError):
        load_skill("does-not-exist")


def test_with_skills_appends_tagged_blocks() -> None:
    out = with_skills("BASE", ("fnf-voice",))
    assert out.startswith("BASE") and '<skill name="fnf-voice">' in out
    assert with_skills("BASE", ()) == "BASE"


def test_limits_come_from_settings() -> None:
    s = Settings(_env_file=None, HEAD_MAX_TURNS=7, SPECIALIST_MAX_BUDGET_USD=0.4)  # type: ignore[call-arg]
    assert registry.spec_for("orchestrator", s).max_turns == 7
    assert registry.spec_for("reply_agent", s).max_budget_usd == 0.4
    assert registry.spec_for("brain", s).max_budget_usd == 0.4  # has tools: specialist limits
    assert registry.spec_for("reply_agent", s).model == s.DEFAULT_MODEL


def test_api_lists_agents() -> None:
    r = TestClient(create_app()).get("/api/agents")
    assert r.status_code == 200
    rows = {a["key"]: a for a in r.json()}
    reply = rows["reply_agent"]
    assert [s["name"] for s in reply["skills"]][-1] == "fnf-voice"
    assert reply["skills"][0]["body"] and reply["prompt"]
    assert rows["orchestrator"]["limits"]["max_delegations_per_task"] >= 1


def test_frontend_snapshot_is_up_to_date() -> None:
    current = export_agents.SNAPSHOT.read_text(encoding="utf-8")
    assert current == export_agents.render(), "run: python -m scripts.export_agents"
