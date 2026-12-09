/*
  Overview: the Dashboard overview and the Email overview combined into one page.
  Needs-you strip → one set of key metrics → activity charts → active campaigns and latest replies →
  manual email → all campaigns → drafts → email agents. Email and event analysis are views of the same page.
*/
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity as ActivityIcon, ArrowRight as ArrowRightIcon, CalendarCheck as CalendarCheckIcon, ChartColumn as ChartColumnIcon,
  CalendarDays as CalendarDaysIcon, Check as CheckIcon, ChevronRight as ChevronRightIcon, Clock as ClockIcon, Inbox as InboxIcon,
  LayoutList as LayoutListIcon, Mail as MailIcon, MailWarning as MailWarningIcon, MessageSquareReply as ReplyIcon,
  Plus as PlusIcon, Send as SendIcon, Sparkles as SparklesIcon, ThumbsUp as ThumbsUpIcon, TicketCheck as TicketCheckIcon,
  Users as UsersIcon, Zap as ZapIcon,
} from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  AlertStrip, Badge, DataTable, Drawer, EmptyState, MetricCard, MetricGrid, PageHeader, Panel, ProgressBar, ProvBadge, ScoreRing,
  Section, Segmented, Select, toTen,
} from "../../components/ui.jsx";
import { He, _v, cP, wa, xn } from "../../data/seed.js";
import { Ds, Jx, ML, Pg, Xi, b0, fn, js, yr } from "../../lib/core.js";
import { AnalysisToolbar, EmailAnalysis, EventAnalysis, useParamUpdater } from "../analytics/ChannelViews.jsx";
import { CONVERSATIONS } from "../outreach/OutreachInboxPage.jsx";

/* Agents that work on email. Their actions are the only ones shown in this app. */
export const EMAIL_AGENTS = new Set(["reply", "followup", "campaign", "deliver", "guardian", "reporting"]);

/* A reply draft is waiting for a person when the lead answered and we have not replied yet. */
export const awaitingApproval = (c) => !c.archived && !c.noReply && !c.weReplied && c.draft && !c.draft.startsWith("(");

/* Email sources. Instantly = cold campaigns; Manual = team (warm) email sent by hand. */
const SOURCES = {
  Instantly: { label: "Instantly", channels: ["Instantly"] },
  Manual: { label: "Manual email", channels: ["Team email"] },
};
const EMAIL_CHANNELS = [...SOURCES.Instantly.channels, ...SOURCES.Manual.channels];
const EMAIL_CAMPAIGNS = _v.filter((c) => EMAIL_CHANNELS.includes(c.channel));
const sourceOf = (c) => (SOURCES.Instantly.channels.includes(c.channel) ? "Instantly" : "Manual");
const STATUSES = ["All", "Active", "Paused", "Completed", "Scheduled", "Stopped"];

const VIEWS = [
  { value: "overview", label: <><LayoutListIcon size={14} />Overview</> },
  { value: "analysis", label: <><ChartColumnIcon size={14} />Email analysis</> },
  { value: "events", label: <><CalendarDaysIcon size={14} />Event analysis</> },
];

const pct = (n, d, digits = 1) => (d ? `${(n / d * 100).toFixed(digits)}%` : "—");
const fmt = (n) => (n ?? 0).toLocaleString();
const shortName = (name) => (name.length > 22 ? `${name.slice(0, 21)}…` : name);
const isFollowUpDue = (e, t = Date.now()) => e.status !== "completed" && (new Date(e.nextAt).getTime() <= t + 86400000 || e.status === "needs_attention");

function totals(rows) {
  return rows.reduce((t, c) => ({
    leads: t.leads + (c.leads ?? 0),
    sent: t.sent + (c.sent ?? 0),
    replies: t.replies + (c.replies ?? 0),
    positive: t.positive + (c.positive ?? 0),
    bounces: t.bounces + (c.bounces ?? 0),
    registrations: t.registrations + (c.registrations ?? 0),
    active: t.active + (c.status === "Active" ? 1 : 0),
    count: t.count + 1,
  }), { leads: 0, sent: 0, replies: 0, positive: 0, bounces: 0, registrations: 0, active: 0, count: 0 });
}

/* Sends and replies per day (sample series for the last three weeks). */
const SEND_SERIES = Array.from({ length: 21 }, (_, i) => {
  const d = new Date("2026-11-06");
  d.setDate(d.getDate() + i);
  const base = [520, 610, 680, 640, 720, 300, 120, 700, 760, 810, 790, 830, 340, 140, 820, 880, 860, 900, 910, 380, 150][i];
  return { day: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }), Sent: base, Replies: Math.round(base * 0.02), Interested: Math.round(base * 0.008) };
});

/* Email health: explainable weighted composite (0–100, shown out of 10). */
const bounceRate = He.bounces / He.sent;
const replyRate = He.replies / He.contacted;
const HEALTH_PARTS = [
  { label: "Deliverability", score: bounceRate < 0.02 ? 84 : 60, weight: 0.3, prov: "live", note: `${pct(He.bounces, He.sent)} bounce rate (keep under 2%)` },
  { label: "Reply rate", score: Math.min(100, Math.round(replyRate / 0.03 * 100)), weight: 0.25, prov: "live", note: `${pct(He.replies, He.contacted)} human replies (target 3%)` },
  { label: "Positive replies", score: Math.min(100, Math.round(He.interested / He.replies * 100)), weight: 0.2, prov: "live", note: `${He.interested} interested of ${He.replies} replies` },
  { label: "Reply speed", score: 72, weight: 0.1, prov: "sample", note: "Most replies answered within 2 hours" },
  { label: "Follow-up discipline", score: 58, weight: 0.15, prov: "sample", note: "Overdue email follow-ups" },
];
const HEALTH_SCORE = Math.round(HEALTH_PARTS.reduce((s, p) => s + p.score * p.weight, 0));
const healthStatus = (s) => (s >= 75 ? { label: "Healthy", tone: "good" } : s >= 55 ? { label: "Needs attention", tone: "warn" } : { label: "At risk", tone: "bad" });
const TONE_TEXT = { bad: "text-danger", warn: "text-warning", good: "text-success" };

/** Leads → sent → replies → positive → registrations, as proportional bars. */
function FunnelPanel({ title, sub, t }) {
  const steps = [["Leads", t.leads], ["Sent", t.sent], ["Replies", t.replies], ["Positive replies", t.positive], ["Registrations", t.registrations]];
  const max = Math.max(1, ...steps.map((s) => s[1]));
  return (
    <Panel title={title} sub={sub}>
      <ul className="space-y-3">
        {steps.map(([label, value], i) => (
          <li key={label}>
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="text-sub">{label}</span>
              <span className="num font-semibold text-ink">{fmt(value)}{i > 1 && <span className="text-sub font-normal ml-1.5">{pct(value, steps[i - 1][1])}</span>}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-muted overflow-hidden">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(value ? 2 : 0, value / max * 100)}%`, opacity: 1 - i * 0.14 }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-sub mt-4">Percentages compare each step with the one above it.</p>
    </Panel>
  );
}

function HomePage() {
  const chart = Ds();
  const navigate = useNavigate();
  const { open: openEntity } = Xi();
  const [whyOpen, setWhyOpen] = React.useState(false);
  const drafts = fn("campaigns");
  const [source, setSource] = React.useState("All");
  const [status, setStatus] = React.useState("All");
  const [creating, setCreating] = React.useState(false);
  const [params, updateParams] = useParamUpdater();
  const view = VIEWS.some((v) => v.value === params.get("view")) ? params.get("view") : "overview";
  const setView = (value) => updateParams({ view: value === "overview" ? null : value });
  const viewSwitch = <Segmented label="View" value={view} onChange={setView} options={VIEWS} />;

  const createCampaign = async () => {
    setCreating(true);
    const draft = ML({ name: "New campaign" });
    await b0(draft);
    navigate(`/outreach/campaigns/${draft.id}`);
  };

  const followUps = Pg();
  const followUpsDue = followUps.items.filter((f) => isFollowUpDue(f)).length;
  const draftsWaiting = CONVERSATIONS.filter(awaitingApproval).length;
  const newReplies = CONVERSATIONS.filter((c) => !c.archived && !c.noReply && !c.weReplied).length;
  const instantly = EMAIL_CAMPAIGNS.filter((c) => sourceOf(c) === "Instantly");
  const manual = EMAIL_CAMPAIGNS.filter((c) => sourceOf(c) === "Manual");
  const tI = totals(instantly);
  const tM = totals(manual);
  const active = EMAIL_CAMPAIGNS.filter((c) => c.status === "Active");
  const highBounce = EMAIL_CAMPAIGNS.filter((c) => c.sent && c.bounces / c.sent > 0.02);
  const emailActions = wa.filter((a) => EMAIL_AGENTS.has(a.agent));
  const health = healthStatus(HEALTH_SCORE);
  const tableRows = EMAIL_CAMPAIGNS.filter((c) => (source === "All" || sourceOf(c) === source) && (status === "All" || c.status === status));
  const draftRows = [...drafts.docs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const byCampaign = instantly.filter((c) => c.sent > 0).map((c) => ({
    name: shortName(c.name), full: c.name, replyRate: +(c.replies / c.sent * 100).toFixed(1), bounceRate: +(c.bounces / c.sent * 100).toFixed(1),
  }));

  const cols = [
    { key: "name", label: "Campaign", sort: (c) => c.name, render: (c) => <div className="min-w-[180px]"><div className="font-medium text-ink">{c.name}</div>{c.event && js[c.event] && <div className="text-xs text-sub truncate max-w-[260px]" title={js[c.event].name}>{js[c.event].name}</div>}</div> },
    { key: "source", label: "Source", sort: (c) => sourceOf(c), render: (c) => <span className="text-sub whitespace-nowrap">{SOURCES[sourceOf(c)].label}</span> },
    { key: "status", label: "Status", sort: (c) => c.status, render: (c) => <Badge tone={yr(c.status)}>{c.status}</Badge> },
    { key: "leads", label: "Leads", align: "right", sort: (c) => c.leads ?? 0, render: (c) => (c.leads ? fmt(c.leads) : "—") },
    { key: "sent", label: "Sent", align: "right", sort: (c) => c.sent ?? 0, render: (c) => (c.sent ? fmt(c.sent) : "—") },
    { key: "reply", label: "Reply rate", align: "right", sort: (c) => (c.sent ? c.replies / c.sent : -1), render: (c) => (c.sent ? pct(c.replies, c.sent) : "—") },
    { key: "positive", label: "Positive", align: "right", sort: (c) => c.positive ?? 0, render: (c) => fmt(c.positive) },
    { key: "bounce", label: "Bounce rate", align: "right", sort: (c) => (c.sent ? c.bounces / c.sent : -1), render: (c) => (c.sent ? <span className={c.bounces / c.sent > 0.02 ? "text-danger font-medium" : ""}>{pct(c.bounces, c.sent)}</span> : "—") },
    { key: "regs", label: "Registrations", align: "right", sort: (c) => c.registrations ?? 0, render: (c) => <span className="font-semibold">{fmt(c.registrations)}</span> },
    { key: "prov", label: "", render: (c) => <ProvBadge prov={c.prov} compact /> },
  ];

  const draftCols = [
    { key: "name", label: "Campaign", sort: (d) => d.name, render: (d) => <span className="font-medium text-ink">{d.name}</span> },
    { key: "status", label: "Status", sort: (d) => Jx(d), render: (d) => <Badge tone={yr(Jx(d).includes("attention") ? "blocked" : "pending")}>{Jx(d)}</Badge> },
    { key: "contacts", label: "Contacts", align: "right", sort: (d) => d.contactCount ?? 0, render: (d) => fmt(d.contactCount ?? 0) },
    { key: "emails", label: "Emails", align: "right", sort: (d) => d.steps?.length ?? 0, render: (d) => d.steps?.length ?? 0 },
    { key: "starts", label: "Starts", sort: (d) => d.schedule?.startDate ?? "", render: (d) => <span className="num whitespace-nowrap">{d.schedule?.startDate || "—"}</span> },
    { key: "updated", label: "Updated", sort: (d) => String(d.updatedAt ?? ""), render: (d) => <span className="text-sub whitespace-nowrap">{String(d.updatedAt ?? "").slice(0, 16).replace("T", " ")}</span> },
  ];

  return (
    <React.Fragment>
      <PageHeader
        title="Overview"
        sub={`Where cold email stands right now: metrics, campaigns, drafts and what needs you. Snapshot ${cP}.`}
        actions={<>
          <Link to="/reports" className="btn">Morning brief</Link>
          <button type="button" className="btn-primary" onClick={createCampaign} disabled={creating}><PlusIcon size={15} />{creating ? "Creating…" : "Create a campaign"}</button>
        </>}
      />

      <AlertStrip
        className="mb-6"
        title="Needs you today"
        items={[
          { count: draftsWaiting, label: "replies waiting for approval", to: "/outreach/inbox?filter=approval", tone: "warn" },
          { count: newReplies, label: "replies in the inbox", to: "/outreach/inbox", tone: "info" },
          { count: followUpsDue, label: "follow-ups due", to: "/outreach/follow-ups", tone: followUpsDue ? "bad" : "info" },
          { count: highBounce.length, label: "campaigns over 2% bounce", to: "/outreach/sequences?tab=deliverability", tone: highBounce.length ? "bad" : "info" },
        ]}
      />

      {view === "analysis" && <>
        <AnalysisToolbar left={viewSwitch} note="Instantly cold email and manual team email combined." />
        <EmailAnalysis />
      </>}

      {view === "events" && <>
        <AnalysisToolbar left={viewSwitch} note="Events held in the range, with registrations traced to email." />
        <EventAnalysis emailFocus />
      </>}

      {view === "overview" && <>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-3">{viewSwitch}</div>

        <Section
          title="Key metrics"
          sub={`Instantly cold email · ${He.window}`}
          action={<Link to="/analytics" className="text-[13px] text-accent font-medium inline-flex items-center gap-1">Full analytics <ArrowRightIcon size={14} /></Link>}
        >
          <MetricGrid cols={5}>
            <MetricCard
              icon={ActivityIcon}
              label="Email health"
              value={`${toTen(HEALTH_SCORE).toFixed(1)} / 10`}
              tone={health.tone}
              hint={health.label}
              onClick={() => setWhyOpen(true)}
              footer={<span className="text-[12px] font-medium text-accent inline-flex items-center gap-0.5">Why? <ChevronRightIcon size={13} /></span>}
            />
            <MetricCard icon={SendIcon} label="Emails sent" value={fmt(He.sent)} prov="live" hint={`${fmt(He.contacted)} people contacted`} />
            <MetricCard icon={ReplyIcon} label="Reply rate" value={pct(He.replies, He.contacted)} prov="live" hint={`${He.replies} human · ${He.autoReplies} auto-replies excluded`} to="/outreach/inbox" />
            <MetricCard icon={ThumbsUpIcon} label="Interested" value={fmt(He.interested)} prov="live" tone="good" hint={`${pct(He.interested, He.replies, 0)} of human replies`} to="/outreach/inbox" />
            <MetricCard icon={MailWarningIcon} label="Bounce rate" value={pct(He.bounces, He.sent)} prov="live" tone={bounceRate > 0.02 ? "bad" : "good"} hint={`${fmt(He.bounces)} bounced · keep under 2%`} to="/outreach/sequences?tab=deliverability" />
            <MetricCard icon={CalendarCheckIcon} label="Meetings booked" value={fmt(He.meetings)} prov="live" hint="From interested replies" />
            <MetricCard icon={TicketCheckIcon} label="Registrations" value={fmt(tI.registrations + tM.registrations)} prov="sample" hint={`${fmt(tI.registrations)} Instantly · ${fmt(tM.registrations)} manual`} to="/analytics?view=events" />
            <MetricCard icon={UsersIcon} label="Leads in campaigns" value={fmt(tI.leads)} hint={`${tI.count} Instantly campaigns`} />
            <MetricCard icon={ZapIcon} label="Active campaigns" value={active.length} hint={`${EMAIL_CAMPAIGNS.filter((c) => c.status === "Scheduled").length} scheduled`} />
            <MetricCard icon={ClockIcon} label="Follow-ups due" value={followUpsDue} prov={followUps.mode === "db" ? "live" : "sample"} tone={followUpsDue ? "warn" : undefined} hint="Overdue or due within 24 h" to="/outreach/follow-ups" />
          </MetricGrid>
        </Section>

        <Section title="Activity" sub="Sends, replies and how each campaign is doing" action={<Link to="/outreach/sequences?tab=deliverability" className="btn">Deliverability</Link>}>
          <div className="grid gap-4">
            <Panel title="Sends and replies per day" sub="Last three weeks" action={<ProvBadge prov="sample" />}>
              <div className="h-56">
                <ResponsiveContainer>
                  <AreaChart data={SEND_SERIES} margin={{ left: -12, right: 8, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="day" {...chart.axis} interval={3} />
                    <YAxis yAxisId="sent" {...chart.axis} />
                    <YAxis yAxisId="replies" orientation="right" {...chart.axis} />
                    <Tooltip {...chart.tooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} iconType="square" />
                    <Area isAnimationActive={false} yAxisId="sent" type="monotone" dataKey="Sent" stroke={chart.s1} fill={chart.s1} fillOpacity={0.22} strokeWidth={2} />
                    <Area isAnimationActive={false} yAxisId="replies" type="monotone" dataKey="Replies" stroke={chart.s2} fill={chart.s2} fillOpacity={0.22} strokeWidth={2} />
                    <Area isAnimationActive={false} yAxisId="replies" type="monotone" dataKey="Interested" stroke={chart.s3} fill={chart.s3} fillOpacity={0.22} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
              <Panel title="Reply and bounce rate by campaign" sub="Instantly campaigns that have sent" action={<ProvBadge prov="sample" />}>
                {byCampaign.length ? <div className="h-72">
                  <ResponsiveContainer>
                    <BarChart data={byCampaign} margin={{ left: -8, right: 8, top: 8 }}>
                      <CartesianGrid stroke={chart.grid} vertical={false} />
                      <XAxis dataKey="name" {...chart.axis} interval={0} tick={{ ...chart.axis.tick, fontSize: 10 }} />
                      <YAxis {...chart.axis} unit="%" />
                      <Tooltip {...chart.tooltip} formatter={(v) => `${v}%`} labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""} />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar isAnimationActive={false} dataKey="replyRate" name="Reply rate" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={14} />
                      <Bar isAnimationActive={false} dataKey="bounceRate" name="Bounce rate" fill={chart.s2} radius={[3, 3, 0, 0]} barSize={14} />
                    </BarChart>
                  </ResponsiveContainer>
                </div> : <EmptyState icon={ZapIcon} title="No sends yet">Campaign rates appear once an Instantly campaign has sent.</EmptyState>}
              </Panel>
              <FunnelPanel title="Instantly funnel" sub="All Instantly campaigns" t={tI} />
            </div>
          </div>
        </Section>

        <Section title="Right now" sub="Campaigns running and the newest replies">
          <div className="grid gap-4 lg:grid-cols-2 items-start">
            <Panel title="Active campaigns" sub="Sent against leads, with reply rate" flush>
              {active.length ? (
                <ul className="divide-y divide-line">
                  {active.map((c) => (
                    <li key={c.id}>
                      <button type="button" onClick={() => openEntity({ kind: "campaign", id: c.id, label: c.name })} className="w-full text-left block px-5 py-3 transition-colors hover:bg-muted/60">
                        <div className="flex justify-between text-[14px] gap-3">
                          <span className="truncate font-medium text-ink" title={c.name}>{c.name}</span>
                          <span className="num text-sub shrink-0">{pct(c.replies, c.sent)} replies</span>
                        </div>
                        <div className="mt-2"><ProgressBar value={c.sent ?? 0} max={c.leads || 1} /></div>
                        <div className="text-[12px] text-sub mt-1 num">{fmt(c.sent)} of {fmt(c.leads)} sent · {c.positive ?? 0} positive{c.inboxes ? ` · ${c.inboxes} inboxes` : ""}</div>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={SendIcon} title="No active campaigns">Create a campaign to get started.</EmptyState>
              )}
            </Panel>
            <Panel title="Latest replies" sub="Newest first, classified by intent" action={<Link to="/outreach/inbox" className="text-[12px] text-accent font-medium inline-flex items-center gap-1">Open inbox <ArrowRightIcon size={12} /></Link>} flush>
              <ul className="divide-y divide-line">
                {CONVERSATIONS.filter((c) => !c.archived && !c.noReply).slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <Link to="/outreach/inbox" className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-muted/60">
                      <span className="h-8 w-8 rounded-[9px] bg-accent/10 text-accent flex items-center justify-center shrink-0"><InboxIcon size={15} /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-3">
                          <span className="text-[14px] font-medium text-ink truncate" title={c.intent}>{c.intent}</span>
                          <span className="text-[12px] text-sub shrink-0">{c.received}</span>
                        </span>
                        <span className="block text-[12px] text-sub line-clamp-2" title={c.snippet}>{c.snippet}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </Section>

        <Section title="Manual email" sub="Warm emails the team sends by hand, mostly to past registrants.">
          {manual.length ? <>
            <MetricGrid cols={5}>
              <MetricCard icon={SendIcon} label="Sent" value={fmt(tM.sent)} prov="live" hint={`${fmt(tM.leads)} people on the lists`} />
              <MetricCard icon={ReplyIcon} label="Replies" value={fmt(tM.replies)} hint={`${pct(tM.replies, tM.sent)} reply rate`} />
              <MetricCard icon={ThumbsUpIcon} label="Positive replies" value={fmt(tM.positive)} hint={`${pct(tM.positive, tM.replies, 0)} of replies`} />
              <MetricCard icon={MailWarningIcon} label="Bounce rate" value={pct(tM.bounces, tM.sent)} tone={tM.sent && tM.bounces / tM.sent > 0.02 ? "bad" : "good"} hint={`${fmt(tM.bounces)} bounces`} />
              <MetricCard icon={MailIcon} label="Active campaigns" value={tM.active} hint={`${tM.count} in total`} />
            </MetricGrid>
            <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] mt-4">
              <Panel title="Manual campaigns" flush>
                <ul className="divide-y divide-line">
                  {manual.map((c) => (
                    <li key={c.id}>
                      <button type="button" className="w-full text-left px-5 py-3 hover:bg-muted transition flex items-center gap-4" onClick={() => openEntity({ kind: "campaign", id: c.id, label: c.name })}>
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-ink truncate">{c.name}</span>
                          <span className="block text-xs text-sub truncate">{c.event && js[c.event] ? js[c.event].name : c.channel}</span>
                        </span>
                        <Badge tone={yr(c.status)}>{c.status}</Badge>
                        <span className="text-right text-[13px] num w-28 shrink-0"><b className="text-ink">{c.registrations}</b> <span className="text-sub">regs</span></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </Panel>
              <FunnelPanel title="Manual email funnel" sub="All manual campaigns" t={tM} />
            </div>
          </> : <Panel><EmptyState icon={MailIcon} title="No manual email campaigns">Team emails appear here once they are logged.</EmptyState></Panel>}
        </Section>

        <Section id="email-campaigns" title="All campaigns" sub="Instantly and manual email. Click a campaign for details.">
          <DataTable
            id="email-campaigns-table"
            rows={tableRows}
            cols={cols}
            search={(c) => `${c.name} ${c.channel} ${js[c.event]?.name ?? ""}`}
            searchPlaceholder="Search campaigns"
            toolbar={<div className="flex flex-wrap gap-2">
              <Segmented label="Email source" value={source} onChange={setSource} options={[
                { value: "All", label: "All", count: EMAIL_CAMPAIGNS.length },
                { value: "Instantly", label: <><ZapIcon size={14} />Instantly</>, count: instantly.length },
                { value: "Manual", label: <><MailIcon size={14} />Manual</>, count: manual.length },
              ]} />
              <Select label="Status" value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: s === "All" ? "All statuses" : s }))} />
            </div>}
            onRow={(c) => openEntity({ kind: "campaign", id: c.id, label: c.name })}
            initialSort={{ key: "sent", dir: "desc" }}
            empty={<EmptyState icon={SendIcon} title="No campaigns in this view">Try another status or source.</EmptyState>}
          />
        </Section>

        <Section
          title={<span className="inline-flex items-center gap-2">Your drafts <Badge>{drafts.docs.length}</Badge></span>}
          sub={drafts.mode === "db" ? "Saved for your team in this workspace. Drafts only send after you launch them in Instantly." : "Saved in this browser (local preview). Drafts only send after you launch them in Instantly."}
        >
          {drafts.loading ? <Panel><p className="text-sm text-sub">Loading drafts…</p></Panel>
            : drafts.error ? <Panel><p className="text-sm text-danger">{drafts.error}</p></Panel>
              : <DataTable
                id="email-drafts-table"
                rows={draftRows}
                cols={draftCols}
                onRow={(d) => navigate(`/outreach/campaigns/${d.id}`)}
                empty={<EmptyState icon={PlusIcon} title="No drafts yet" action={<button type="button" className="btn" onClick={createCampaign} disabled={creating}><PlusIcon size={15} />Create a campaign</button>}>Create a campaign to start a draft.</EmptyState>}
              />}
        </Section>

        <Section title="Email agents" sub="What the email agents did today" action={<Link to="/agents/activity" className="text-[13px] text-accent font-medium inline-flex items-center gap-1">Agent activity <ArrowRightIcon size={14} /></Link>}>
          <Panel flush>
            {emailActions.length ? (
              <ul className="divide-y divide-line">
                {emailActions.map((a) => (
                  <li className="flex items-start gap-3 px-5 py-3" key={a.id}>
                    <span className="h-8 w-8 rounded-[9px] bg-accent/10 text-accent flex items-center justify-center shrink-0"><SparklesIcon size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium text-ink">{a.action}</div>
                      <div className="text-[12px] text-sub mt-0.5 line-clamp-2" title={a.rationale}>{xn.find((x) => x.id === a.agent)?.name} · {a.at} · {a.rationale}</div>
                    </div>
                    <Badge tone={yr(a.state)}>{a.state}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={CheckIcon} title="No agent activity">Email agent actions appear here.</EmptyState>
            )}
          </Panel>
        </Section>
      </>}

      <Drawer open={whyOpen} onClose={() => setWhyOpen(false)} title="Email health" sub="Explainable composite score" width={480}>
        <div className="flex items-center gap-4">
          <ScoreRing score={toTen(HEALTH_SCORE)} size={76} label="Email health" />
          <div className="min-w-0">
            <div className={`text-[15px] font-semibold ${TONE_TEXT[health.tone]}`}>{health.label}</div>
            <p className="text-[13px] text-sub mt-1">Deliverability is healthy. Reply rate and overdue follow-ups are dragging the score.</p>
          </div>
        </div>
        <h3 className="text-[13px] font-semibold text-sub mt-6 mb-1">How the score is built</h3>
        <ul className="divide-y divide-line">
          {HEALTH_PARTS.map((p) => (
            <li className="py-3" key={p.label}>
              <div className="flex items-center justify-between gap-3 text-[14px]">
                <span className="text-ink">{p.label} <span className="text-sub text-[12px]">weight {Math.round(p.weight * 100)}%</span></span>
                <span className="flex items-center gap-1.5 num font-semibold">{toTen(p.score).toFixed(1)}<span className="text-sub font-normal text-[12px]">/10</span><ProvBadge prov={p.prov} compact /></span>
              </div>
              <div className="mt-2"><ProgressBar value={p.score} max={100} /></div>
              <div className="text-[12px] text-sub mt-1">{p.note}</div>
            </li>
          ))}
        </ul>
      </Drawer>
    </React.Fragment>
  );
}

export { HomePage };
export default HomePage;
