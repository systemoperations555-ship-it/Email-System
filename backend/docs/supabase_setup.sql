BEGIN;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 0001

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE city AS ENUM ('BOS', 'NYC', 'SF', 'SLC', 'OTHER');

CREATE TYPE event_type AS ENUM ('vcrp', 'vip_dinner', 'ecom_brunch', 'ski', 'first_tracks', 'other');

CREATE TYPE audience AS ENUM ('founder', 'investor', 'ecom_founder', 'vip');

CREATE TYPE example_source AS ENUM ('approved', 'edited');

CREATE TYPE send_kind AS ENUM ('reply', 'followup');

CREATE TYPE mode AS ENUM ('shadow', 'review', 'auto');

CREATE TYPE switch_scope AS ENUM ('global', 'agent', 'campaign');

CREATE TYPE task_type AS ENUM ('inbound_reply', 'followup_candidate', 'daily_report', 'admin_question');

CREATE TYPE link_policy AS ENUM ('send_link', 'handoff_human');

CREATE TYPE rollover_policy AS ENUM ('human', 'next_same_city_type', 'none');

CREATE TYPE report_kind AS ENUM ('daily', 'adhoc');

CREATE TYPE review_kind AS ENUM ('draft', 'handoff', 'question');

CREATE TYPE review_status AS ENUM ('pending', 'approved', 'edited', 'rejected', 'handed_off', 'resolved');

CREATE TABLE campaign_memory (
    campaign_id VARCHAR(64) NOT NULL, 
    insights JSONB NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_campaign_memory PRIMARY KEY (campaign_id)
);

CREATE TABLE event_map_changes (
    id BIGSERIAL NOT NULL, 
    campaign_id VARCHAR(64) NOT NULL, 
    changed_by VARCHAR(320) NOT NULL, 
    action VARCHAR(64) NOT NULL, 
    before JSONB, 
    after JSONB, 
    at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_event_map_changes PRIMARY KEY (id)
);

CREATE TABLE events_inbox (
    id BIGSERIAL NOT NULL, 
    source VARCHAR(64) NOT NULL, 
    source_key VARCHAR(300) NOT NULL, 
    payload JSONB NOT NULL, 
    status VARCHAR(32) NOT NULL, 
    received_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_events_inbox PRIMARY KEY (id), 
    CONSTRAINT uq_events_inbox_source_key UNIQUE (workspace_id, source, source_key)
);

CREATE TABLE inbound_replies (
    id UUID NOT NULL, 
    instantly_email_id VARCHAR(64) NOT NULL, 
    thread_id VARCHAR(128), 
    campaign_id VARCHAR(64), 
    lead_email VARCHAR(320) NOT NULL, 
    eaccount VARCHAR(320) NOT NULL, 
    subject TEXT, 
    received_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    status VARCHAR(32) NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_inbound_replies PRIMARY KEY (id), 
    CONSTRAINT uq_inbound_replies_instantly_email_id UNIQUE (instantly_email_id)
);

CREATE TABLE instantly_campaigns (
    campaign_id VARCHAR(64) NOT NULL, 
    name VARCHAR(300) NOT NULL, 
    status INTEGER, 
    start_date TIMESTAMP WITH TIME ZONE, 
    end_date TIMESTAMP WITH TIME ZONE, 
    synced_at TIMESTAMP WITH TIME ZONE, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_instantly_campaigns PRIMARY KEY (campaign_id)
);

CREATE TABLE lead_memory (
    lead_email VARCHAR(320) NOT NULL, 
    facts JSONB NOT NULL, 
    summary TEXT, 
    offers JSONB NOT NULL, 
    registrations JSONB NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_lead_memory PRIMARY KEY (lead_email)
);

CREATE TABLE leads_state (
    lead_email VARCHAR(320) NOT NULL, 
    auto_messages_by_event JSONB NOT NULL, 
    do_not_contact BOOLEAN NOT NULL, 
    handed_off_to VARCHAR(320), 
    last_auto_at TIMESTAMP WITH TIME ZONE, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_leads_state PRIMARY KEY (lead_email)
);

CREATE TABLE luma_events (
    api_id VARCHAR(64) NOT NULL, 
    name VARCHAR(500) NOT NULL, 
    url VARCHAR(1000) NOT NULL, 
    start_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    end_at TIMESTAMP WITH TIME ZONE, 
    timezone VARCHAR(64) NOT NULL, 
    city city, 
    event_type event_type, 
    require_approval BOOLEAN NOT NULL, 
    registration_open BOOLEAN NOT NULL, 
    spots_remaining INTEGER, 
    waitlist_status VARCHAR(64), 
    tags VARCHAR(100)[] NOT NULL, 
    raw JSONB NOT NULL, 
    synced_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_luma_events PRIMARY KEY (api_id)
);

CREATE TABLE notifications (
    id UUID NOT NULL, 
    severity VARCHAR(16) NOT NULL, 
    title VARCHAR(300) NOT NULL, 
    body TEXT, 
    link VARCHAR(500), 
    audience_role VARCHAR(32) NOT NULL, 
    read_by JSONB NOT NULL, 
    emailed BOOLEAN NOT NULL, 
    at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_notifications PRIMARY KEY (id)
);

CREATE TABLE playbooks (
    id SERIAL NOT NULL, 
    audience audience NOT NULL, 
    event_type event_type NOT NULL, 
    approved_facts JSONB NOT NULL, 
    forbidden_claims TEXT[] NOT NULL, 
    signoff_template TEXT, 
    version INTEGER NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_playbooks PRIMARY KEY (id), 
    CONSTRAINT uq_playbooks_key UNIQUE (workspace_id, audience, event_type, version)
);

CREATE TABLE reply_examples (
    id UUID NOT NULL, 
    intent VARCHAR(64) NOT NULL, 
    event_type event_type, 
    audience audience, 
    lead_message TEXT NOT NULL, 
    approved_reply TEXT NOT NULL, 
    source example_source NOT NULL, 
    outcome VARCHAR(64), 
    embedding VECTOR(1024), 
    pinned BOOLEAN NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_reply_examples PRIMARY KEY (id)
);

CREATE TABLE sends (
    id UUID NOT NULL, 
    job_key VARCHAR(300) NOT NULL, 
    reply_id UUID, 
    kind send_kind NOT NULL, 
    lead_email VARCHAR(320) NOT NULL, 
    event_id VARCHAR(64), 
    link VARCHAR(1200), 
    body TEXT NOT NULL, 
    mode mode NOT NULL, 
    instantly_sent_email_id VARCHAR(64), 
    status VARCHAR(32) NOT NULL, 
    at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_sends PRIMARY KEY (id), 
    CONSTRAINT uq_sends_instantly_sent_email_id UNIQUE (instantly_sent_email_id), 
    CONSTRAINT uq_sends_job_key UNIQUE (job_key), 
    CONSTRAINT uq_sends_reply_id UNIQUE (reply_id)
);

CREATE TABLE switches (
    id SERIAL NOT NULL, 
    scope switch_scope NOT NULL, 
    key VARCHAR(200) NOT NULL, 
    enabled BOOLEAN NOT NULL, 
    updated_by VARCHAR(320), 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_switches PRIMARY KEY (id), 
    CONSTRAINT uq_switches_scope_key UNIQUE (workspace_id, scope, key)
);

CREATE TABLE tasks (
    id UUID NOT NULL, 
    type task_type NOT NULL, 
    subject_key VARCHAR(300) NOT NULL, 
    status VARCHAR(32) NOT NULL, 
    budget_used_usd FLOAT NOT NULL, 
    result JSONB, 
    started_at TIMESTAMP WITH TIME ZONE, 
    ended_at TIMESTAMP WITH TIME ZONE, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_tasks PRIMARY KEY (id), 
    CONSTRAINT uq_tasks_subject UNIQUE (workspace_id, type, subject_key)
);

CREATE TABLE agent_runs (
    id UUID NOT NULL, 
    task_id UUID, 
    agent VARCHAR(64) NOT NULL, 
    model VARCHAR(100) NOT NULL, 
    prompt_version VARCHAR(64) NOT NULL, 
    skills_version VARCHAR(64) NOT NULL, 
    turns INTEGER NOT NULL, 
    cost_usd FLOAT NOT NULL, 
    status VARCHAR(32) NOT NULL, 
    result JSONB, 
    error TEXT, 
    started_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    ended_at TIMESTAMP WITH TIME ZONE, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_agent_runs PRIMARY KEY (id), 
    CONSTRAINT fk_agent_runs_task_id_tasks FOREIGN KEY(task_id) REFERENCES tasks (id)
);

CREATE TABLE delegations (
    id BIGSERIAL NOT NULL, 
    task_id UUID NOT NULL, 
    seq INTEGER NOT NULL, 
    specialist VARCHAR(64) NOT NULL, 
    instructions TEXT NOT NULL, 
    allowed BOOLEAN NOT NULL, 
    policy_reason TEXT, 
    run_id UUID, 
    result JSONB, 
    at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_delegations PRIMARY KEY (id), 
    CONSTRAINT fk_delegations_task_id_tasks FOREIGN KEY(task_id) REFERENCES tasks (id), 
    CONSTRAINT uq_delegations_task_seq UNIQUE (task_id, seq)
);

CREATE TABLE event_map (
    campaign_id VARCHAR(64) NOT NULL, 
    audience audience, 
    city city, 
    event_type event_type, 
    primary_event_id VARCHAR(64), 
    link_policy link_policy NOT NULL, 
    handoff_to VARCHAR(200), 
    rollover_policy rollover_policy NOT NULL, 
    allow_city_switch BOOLEAN NOT NULL, 
    playbook_skill VARCHAR(100), 
    utm_campaign VARCHAR(200), 
    auto_intents VARCHAR(64)[] NOT NULL, 
    mode mode NOT NULL, 
    notes TEXT, 
    version INTEGER NOT NULL, 
    updated_by VARCHAR(320), 
    confirmed_by VARCHAR(320), 
    confirmed_at TIMESTAMP WITH TIME ZONE, 
    confirmed_version INTEGER, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_event_map PRIMARY KEY (campaign_id), 
    CONSTRAINT ck_event_map_version_positive CHECK (version >= 1), 
    CONSTRAINT fk_event_map_campaign_id_instantly_campaigns FOREIGN KEY(campaign_id) REFERENCES instantly_campaigns (campaign_id), 
    CONSTRAINT fk_event_map_primary_event_id_luma_events FOREIGN KEY(primary_event_id) REFERENCES luma_events (api_id), 
    CONSTRAINT uq_event_map_utm_campaign UNIQUE (utm_campaign)
);

CREATE TABLE reports (
    id UUID NOT NULL, 
    kind report_kind NOT NULL, 
    period VARCHAR(64) NOT NULL, 
    content JSONB NOT NULL, 
    rendered_md TEXT NOT NULL, 
    created_by_task UUID, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_reports PRIMARY KEY (id), 
    CONSTRAINT fk_reports_created_by_task_tasks FOREIGN KEY(created_by_task) REFERENCES tasks (id)
);

CREATE TABLE review_items (
    id UUID NOT NULL, 
    task_id UUID, 
    kind review_kind NOT NULL, 
    is_shadow BOOLEAN NOT NULL, 
    lead_email VARCHAR(320), 
    campaign_id VARCHAR(64), 
    event_id VARCHAR(64), 
    draft TEXT, 
    filled_body TEXT, 
    failed_checks JSONB NOT NULL, 
    assignee VARCHAR(320), 
    status review_status NOT NULL, 
    decided_by VARCHAR(320), 
    edited_body TEXT, 
    due_at TIMESTAMP WITH TIME ZONE, 
    decided_at TIMESTAMP WITH TIME ZONE, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_review_items PRIMARY KEY (id), 
    CONSTRAINT fk_review_items_task_id_tasks FOREIGN KEY(task_id) REFERENCES tasks (id)
);

CREATE TABLE agent_transcripts (
    run_id UUID NOT NULL, 
    messages BYTEA NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_agent_transcripts PRIMARY KEY (run_id), 
    CONSTRAINT fk_agent_transcripts_run_id_agent_runs FOREIGN KEY(run_id) REFERENCES agent_runs (id)
);

CREATE TABLE tool_calls (
    id BIGSERIAL NOT NULL, 
    run_id UUID NOT NULL, 
    tool VARCHAR(200) NOT NULL, 
    input JSONB, 
    output JSONB, 
    is_error BOOLEAN NOT NULL, 
    blocked_reason TEXT, 
    at TIMESTAMP WITH TIME ZONE NOT NULL, 
    workspace_id VARCHAR(64) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_tool_calls PRIMARY KEY (id), 
    CONSTRAINT fk_tool_calls_run_id_agent_runs FOREIGN KEY(run_id) REFERENCES agent_runs (id)
);

CREATE INDEX ix_campaign_memory_ws_campaign ON campaign_memory (workspace_id, campaign_id);

CREATE INDEX ix_event_map_changes_ws_campaign ON event_map_changes (workspace_id, campaign_id);

CREATE INDEX ix_events_inbox_status_created ON events_inbox (status, created_at);

CREATE INDEX ix_inbound_replies_status_created ON inbound_replies (status, created_at);

CREATE INDEX ix_inbound_replies_ws_campaign ON inbound_replies (workspace_id, campaign_id);

CREATE INDEX ix_inbound_replies_ws_lead ON inbound_replies (workspace_id, lead_email);

CREATE INDEX ix_instantly_campaigns_ws_campaign ON instantly_campaigns (workspace_id, campaign_id);

CREATE INDEX ix_lead_memory_ws_lead ON lead_memory (workspace_id, lead_email);

CREATE INDEX ix_leads_state_ws_lead ON leads_state (workspace_id, lead_email);

CREATE INDEX ix_luma_events_ws_city_type_start ON luma_events (workspace_id, city, event_type, start_at);

CREATE INDEX ix_notifications_status_created ON notifications (audience_role, created_at);

CREATE INDEX ix_reply_examples_intent ON reply_examples (workspace_id, intent);

CREATE INDEX ix_sends_status_created ON sends (status, created_at);

CREATE INDEX ix_sends_ws_lead ON sends (workspace_id, lead_email);

CREATE INDEX ix_tasks_status_created ON tasks (status, created_at);

CREATE INDEX ix_agent_runs_status_created ON agent_runs (status, created_at);

CREATE INDEX ix_event_map_ws_campaign ON event_map (workspace_id, campaign_id);

CREATE INDEX ix_review_items_status_created ON review_items (status, created_at);

CREATE INDEX ix_review_items_ws_campaign ON review_items (workspace_id, campaign_id);

CREATE INDEX ix_review_items_ws_lead ON review_items (workspace_id, lead_email);

CREATE INDEX ix_tool_calls_run ON tool_calls (run_id);

INSERT INTO alembic_version (version_num) VALUES ('0001') RETURNING alembic_version.version_num;


-- Lock backend tables: only the backend (postgres role) may use them; the public API sees nothing.
ALTER TABLE public.alembic_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_map_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inbound_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instantly_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.luma_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reply_examples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tool_calls ENABLE ROW LEVEL SECURITY;

-- Frontend shared store: workflows, agent behavior edits, approvals and other app settings.
CREATE TABLE public.app_store (
    collection text NOT NULL,
    id text NOT NULL,
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (collection, id)
);
ALTER TABLE public.app_store ENABLE ROW LEVEL SECURITY;
CREATE POLICY "app can read" ON public.app_store FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "app can insert" ON public.app_store FOR INSERT TO anon, authenticated WITH CHECK (true);
CREATE POLICY "app can update" ON public.app_store FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "app can delete" ON public.app_store FOR DELETE TO anon, authenticated USING (true);
ALTER PUBLICATION supabase_realtime ADD TABLE public.app_store;

COMMIT;
