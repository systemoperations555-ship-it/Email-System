"""Full data model (build prompt §8). Every table: workspace_id, created_at, updated_at."""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from typing import Any

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, WorkspaceMixin

# ---------------------------------------------------------------- enums


class Audience(enum.StrEnum):
    founder = "founder"
    investor = "investor"
    ecom_founder = "ecom_founder"
    vip = "vip"


class City(enum.StrEnum):
    BOS = "BOS"
    NYC = "NYC"
    SF = "SF"
    SLC = "SLC"
    OTHER = "OTHER"


class EventType(enum.StrEnum):
    vcrp = "vcrp"
    vip_dinner = "vip_dinner"
    ecom_brunch = "ecom_brunch"
    ski = "ski"
    first_tracks = "first_tracks"
    other = "other"


class LinkPolicy(enum.StrEnum):
    send_link = "send_link"
    handoff_human = "handoff_human"


class RolloverPolicyDb(enum.StrEnum):
    human = "human"
    next_same_city_type = "next_same_city_type"
    none = "none"


class Mode(enum.StrEnum):
    shadow = "shadow"
    review = "review"
    auto = "auto"


class TaskType(enum.StrEnum):
    inbound_reply = "inbound_reply"
    followup_candidate = "followup_candidate"
    daily_report = "daily_report"
    admin_question = "admin_question"


class SendKind(enum.StrEnum):
    reply = "reply"
    followup = "followup"


class ReviewKind(enum.StrEnum):
    draft = "draft"
    handoff = "handoff"
    question = "question"


class ReviewStatus(enum.StrEnum):
    pending = "pending"
    approved = "approved"
    edited = "edited"
    rejected = "rejected"
    handed_off = "handed_off"
    resolved = "resolved"


class ExampleSource(enum.StrEnum):
    approved = "approved"
    edited = "edited"


class ReportKind(enum.StrEnum):
    daily = "daily"
    adhoc = "adhoc"


class SwitchScope(enum.StrEnum):
    global_ = "global"
    agent = "agent"
    campaign = "campaign"


def _enum(e: type[enum.Enum], name: str) -> Enum:
    return Enum(e, name=name, values_callable=lambda x: [m.value for m in x], validate_strings=True)


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


TZ = DateTime(timezone=True)

# ---------------------------------------------------------------- campaigns and events


class InstantlyCampaign(WorkspaceMixin, Base):
    __tablename__ = "instantly_campaigns"
    campaign_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[int | None] = mapped_column(Integer)
    start_date: Mapped[datetime | None] = mapped_column(TZ)
    end_date: Mapped[datetime | None] = mapped_column(TZ)
    synced_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (Index("ix_instantly_campaigns_ws_campaign", "workspace_id", "campaign_id"),)


class LumaEvent(WorkspaceMixin, Base):
    __tablename__ = "luma_events"
    api_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(500), nullable=False)
    url: Mapped[str] = mapped_column(String(1000), nullable=False)
    start_at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    end_at: Mapped[datetime | None] = mapped_column(TZ)
    timezone: Mapped[str] = mapped_column(String(64), nullable=False)
    city: Mapped[City | None] = mapped_column(_enum(City, "city"))
    event_type: Mapped[EventType | None] = mapped_column(_enum(EventType, "event_type"))
    require_approval: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    registration_open: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    spots_remaining: Mapped[int | None] = mapped_column(Integer)
    waitlist_status: Mapped[str | None] = mapped_column(String(64))
    tags: Mapped[list[str]] = mapped_column(ARRAY(String(100)), nullable=False, default=list)
    raw: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    synced_at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (
        Index("ix_luma_events_ws_city_type_start", "workspace_id", "city", "event_type", "start_at"),
    )


class EventMapRow(WorkspaceMixin, Base):
    """The campaign registry. Confirmed only when confirmed_version == version (R3)."""

    __tablename__ = "event_map"
    campaign_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("instantly_campaigns.campaign_id"), primary_key=True
    )
    audience: Mapped[Audience | None] = mapped_column(_enum(Audience, "audience"))
    city: Mapped[City | None] = mapped_column(_enum(City, "city"))
    event_type: Mapped[EventType | None] = mapped_column(_enum(EventType, "event_type"))
    primary_event_id: Mapped[str | None] = mapped_column(String(64), ForeignKey("luma_events.api_id"))
    link_policy: Mapped[LinkPolicy] = mapped_column(
        _enum(LinkPolicy, "link_policy"), nullable=False, default=LinkPolicy.send_link
    )
    handoff_to: Mapped[str | None] = mapped_column(String(200))
    rollover_policy: Mapped[RolloverPolicyDb] = mapped_column(
        _enum(RolloverPolicyDb, "rollover_policy"), nullable=False, default=RolloverPolicyDb.human
    )
    allow_city_switch: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    playbook_skill: Mapped[str | None] = mapped_column(String(100))
    utm_campaign: Mapped[str | None] = mapped_column(String(200), unique=True)
    auto_intents: Mapped[list[str]] = mapped_column(ARRAY(String(64)), nullable=False, default=list)
    mode: Mapped[Mode] = mapped_column(_enum(Mode, "mode"), nullable=False, default=Mode.shadow)
    notes: Mapped[str | None] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    updated_by: Mapped[str | None] = mapped_column(String(320))
    confirmed_by: Mapped[str | None] = mapped_column(String(320))
    confirmed_at: Mapped[datetime | None] = mapped_column(TZ)
    confirmed_version: Mapped[int | None] = mapped_column(Integer)
    __table_args__ = (
        CheckConstraint("version >= 1", name="version_positive"),
        Index("ix_event_map_ws_campaign", "workspace_id", "campaign_id"),
    )

    @property
    def is_confirmed(self) -> bool:
        return self.confirmed_version is not None and self.confirmed_version == self.version


class EventMapChange(WorkspaceMixin, Base):
    """Append-only history of Event Map edits."""

    __tablename__ = "event_map_changes"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    campaign_id: Mapped[str] = mapped_column(String(64), nullable=False)
    changed_by: Mapped[str] = mapped_column(String(320), nullable=False)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    before: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (Index("ix_event_map_changes_ws_campaign", "workspace_id", "campaign_id"),)


class Playbook(WorkspaceMixin, Base):
    __tablename__ = "playbooks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    audience: Mapped[Audience] = mapped_column(_enum(Audience, "audience"), nullable=False)
    event_type: Mapped[EventType] = mapped_column(_enum(EventType, "event_type"), nullable=False)
    approved_facts: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    forbidden_claims: Mapped[list[str]] = mapped_column(ARRAY(Text), nullable=False, default=list)
    signoff_template: Mapped[str | None] = mapped_column(Text)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    __table_args__ = (
        UniqueConstraint("workspace_id", "audience", "event_type", "version", name="uq_playbooks_key"),
    )


# ---------------------------------------------------------------- ingest


class EventInbox(WorkspaceMixin, Base):
    __tablename__ = "events_inbox"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    source: Mapped[str] = mapped_column(String(64), nullable=False)
    source_key: Mapped[str] = mapped_column(String(300), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="received")
    received_at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (
        UniqueConstraint("workspace_id", "source", "source_key", name="uq_events_inbox_source_key"),
        Index("ix_events_inbox_status_created", "status", "created_at"),
    )


class InboundReply(WorkspaceMixin, Base):
    __tablename__ = "inbound_replies"
    id: Mapped[uuid.UUID] = _uuid_pk()
    instantly_email_id: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    thread_id: Mapped[str | None] = mapped_column(String(128))
    campaign_id: Mapped[str | None] = mapped_column(String(64))
    lead_email: Mapped[str] = mapped_column(String(320), nullable=False)
    eaccount: Mapped[str] = mapped_column(String(320), nullable=False)
    subject: Mapped[str | None] = mapped_column(Text)
    received_at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="received")
    __table_args__ = (
        Index("ix_inbound_replies_ws_campaign", "workspace_id", "campaign_id"),
        Index("ix_inbound_replies_ws_lead", "workspace_id", "lead_email"),
        Index("ix_inbound_replies_status_created", "status", "created_at"),
    )


# ---------------------------------------------------------------- orchestration and audit


class Task(WorkspaceMixin, Base):
    __tablename__ = "tasks"
    id: Mapped[uuid.UUID] = _uuid_pk()
    type: Mapped[TaskType] = mapped_column(_enum(TaskType, "task_type"), nullable=False)
    subject_key: Mapped[str] = mapped_column(String(300), nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    budget_used_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    started_at: Mapped[datetime | None] = mapped_column(TZ)
    ended_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (
        UniqueConstraint("workspace_id", "type", "subject_key", name="uq_tasks_subject"),
        Index("ix_tasks_status_created", "status", "created_at"),
    )


class Delegation(WorkspaceMixin, Base):
    __tablename__ = "delegations"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    task_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("tasks.id"), nullable=False)
    seq: Mapped[int] = mapped_column(Integer, nullable=False)
    specialist: Mapped[str] = mapped_column(String(64), nullable=False)
    instructions: Mapped[str] = mapped_column(Text, nullable=False)
    allowed: Mapped[bool] = mapped_column(Boolean, nullable=False)
    policy_reason: Mapped[str | None] = mapped_column(Text)
    run_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (UniqueConstraint("task_id", "seq", name="uq_delegations_task_seq"),)


class AgentRun(WorkspaceMixin, Base):
    __tablename__ = "agent_runs"
    id: Mapped[uuid.UUID] = _uuid_pk()
    task_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("tasks.id"))
    agent: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(100), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(64), nullable=False)
    skills_version: Mapped[str] = mapped_column(String(64), nullable=False)
    turns: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="running")
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    error: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (Index("ix_agent_runs_status_created", "status", "created_at"),)


class AgentTranscript(WorkspaceMixin, Base):
    __tablename__ = "agent_transcripts"
    run_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("agent_runs.id"), primary_key=True
    )
    messages: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)  # zlib-compressed JSON


class ToolCall(WorkspaceMixin, Base):
    __tablename__ = "tool_calls"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    run_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("agent_runs.id"), nullable=False)
    tool: Mapped[str] = mapped_column(String(200), nullable=False)
    input: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    output: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    is_error: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    blocked_reason: Mapped[str | None] = mapped_column(Text)
    at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (Index("ix_tool_calls_run", "run_id"),)


# ---------------------------------------------------------------- outbound and review


class Send(WorkspaceMixin, Base):
    __tablename__ = "sends"
    id: Mapped[uuid.UUID] = _uuid_pk()
    job_key: Mapped[str] = mapped_column(String(300), nullable=False, unique=True)
    reply_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), unique=True)  # R5: one per reply
    kind: Mapped[SendKind] = mapped_column(_enum(SendKind, "send_kind"), nullable=False)
    lead_email: Mapped[str] = mapped_column(String(320), nullable=False)
    event_id: Mapped[str | None] = mapped_column(String(64))
    link: Mapped[str | None] = mapped_column(String(1200))
    body: Mapped[str] = mapped_column(Text, nullable=False)
    mode: Mapped[Mode] = mapped_column(_enum(Mode, "mode"), nullable=False)
    instantly_sent_email_id: Mapped[str | None] = mapped_column(String(64), unique=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="scheduled")
    at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (
        Index("ix_sends_ws_lead", "workspace_id", "lead_email"),
        Index("ix_sends_status_created", "status", "created_at"),
    )


class ReviewItem(WorkspaceMixin, Base):
    __tablename__ = "review_items"
    id: Mapped[uuid.UUID] = _uuid_pk()
    task_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("tasks.id"))
    kind: Mapped[ReviewKind] = mapped_column(_enum(ReviewKind, "review_kind"), nullable=False)
    is_shadow: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # never sendable
    lead_email: Mapped[str | None] = mapped_column(String(320))
    campaign_id: Mapped[str | None] = mapped_column(String(64))
    event_id: Mapped[str | None] = mapped_column(String(64))
    draft: Mapped[str | None] = mapped_column(Text)
    filled_body: Mapped[str | None] = mapped_column(Text)
    failed_checks: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    assignee: Mapped[str | None] = mapped_column(String(320))
    status: Mapped[ReviewStatus] = mapped_column(
        _enum(ReviewStatus, "review_status"), nullable=False, default=ReviewStatus.pending
    )
    decided_by: Mapped[str | None] = mapped_column(String(320))
    edited_body: Mapped[str | None] = mapped_column(Text)
    due_at: Mapped[datetime | None] = mapped_column(TZ)
    decided_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (
        Index("ix_review_items_ws_campaign", "workspace_id", "campaign_id"),
        Index("ix_review_items_ws_lead", "workspace_id", "lead_email"),
        Index("ix_review_items_status_created", "status", "created_at"),
    )


# ---------------------------------------------------------------- lead state and memory


class LeadState(WorkspaceMixin, Base):
    __tablename__ = "leads_state"
    lead_email: Mapped[str] = mapped_column(String(320), primary_key=True)
    auto_messages_by_event: Mapped[dict[str, int]] = mapped_column(JSONB, nullable=False, default=dict)
    do_not_contact: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    handed_off_to: Mapped[str | None] = mapped_column(String(320))
    last_auto_at: Mapped[datetime | None] = mapped_column(TZ)
    __table_args__ = (Index("ix_leads_state_ws_lead", "workspace_id", "lead_email"),)


class LeadMemory(WorkspaceMixin, Base):
    __tablename__ = "lead_memory"
    lead_email: Mapped[str] = mapped_column(String(320), primary_key=True)
    facts: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    summary: Mapped[str | None] = mapped_column(Text)
    offers: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    registrations: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False, default=list)
    __table_args__ = (Index("ix_lead_memory_ws_lead", "workspace_id", "lead_email"),)


class CampaignMemory(WorkspaceMixin, Base):
    __tablename__ = "campaign_memory"
    campaign_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    insights: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, default=dict)
    __table_args__ = (Index("ix_campaign_memory_ws_campaign", "workspace_id", "campaign_id"),)


class ReplyExample(WorkspaceMixin, Base):
    __tablename__ = "reply_examples"
    id: Mapped[uuid.UUID] = _uuid_pk()
    intent: Mapped[str] = mapped_column(String(64), nullable=False)
    event_type: Mapped[EventType | None] = mapped_column(_enum(EventType, "event_type"))
    audience: Mapped[Audience | None] = mapped_column(_enum(Audience, "audience"))
    lead_message: Mapped[str] = mapped_column(Text, nullable=False)
    approved_reply: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[ExampleSource] = mapped_column(_enum(ExampleSource, "example_source"), nullable=False)
    outcome: Mapped[str | None] = mapped_column(String(64))
    embedding: Mapped[list[float] | None] = mapped_column(Vector(1024))
    pinned: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    __table_args__ = (Index("ix_reply_examples_intent", "workspace_id", "intent"),)


# ---------------------------------------------------------------- reports, switches, notifications


class Report(WorkspaceMixin, Base):
    __tablename__ = "reports"
    id: Mapped[uuid.UUID] = _uuid_pk()
    kind: Mapped[ReportKind] = mapped_column(_enum(ReportKind, "report_kind"), nullable=False)
    period: Mapped[str] = mapped_column(String(64), nullable=False)
    content: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    rendered_md: Mapped[str] = mapped_column(Text, nullable=False)
    created_by_task: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("tasks.id"))


class Switch(WorkspaceMixin, Base):
    __tablename__ = "switches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    scope: Mapped[SwitchScope] = mapped_column(_enum(SwitchScope, "switch_scope"), nullable=False)
    key: Mapped[str] = mapped_column(String(200), nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    updated_by: Mapped[str | None] = mapped_column(String(320))
    __table_args__ = (UniqueConstraint("workspace_id", "scope", "key", name="uq_switches_scope_key"),)


class Notification(WorkspaceMixin, Base):
    __tablename__ = "notifications"
    id: Mapped[uuid.UUID] = _uuid_pk()
    severity: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(300), nullable=False)
    body: Mapped[str | None] = mapped_column(Text)
    link: Mapped[str | None] = mapped_column(String(500))
    audience_role: Mapped[str] = mapped_column(String(32), nullable=False)
    read_by: Mapped[list[str]] = mapped_column(JSONB, nullable=False, default=list)
    emailed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    at: Mapped[datetime] = mapped_column(TZ, nullable=False)
    __table_args__ = (Index("ix_notifications_status_created", "audience_role", "created_at"),)
