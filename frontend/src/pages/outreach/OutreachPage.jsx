import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarCheck, CalendarDays, ChartColumn, LayoutList, Mail, MailWarning, MessageSquareReply, Plus as PlusIcon, Send, Sparkles as SparklesIcon, ThumbsUp, TicketCheck, Users, Zap } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertStrip, Badge, DataTable, EmptyState, MetricCard, MetricGrid, PageHeader, Panel, ProvBadge, Section, Segmented, Select } from "../../components/ui.jsx";
import { He, _v } from "../../data/seed.js";
import { Ds, Jx, ML, Xi, b0, fn, js, yr } from "../../lib/core.js";
import { AnalysisToolbar, EmailAnalysis, EventAnalysis, useParamUpdater } from "../analytics/ChannelViews.jsx";

/* Email sources. Instantly = cold campaigns; Manual = team (warm) email sent by hand. */
const SOURCES = {
  Instantly: { label: "Instantly", channels: ["Instantly"] },
  Manual: { label: "Manual email", channels: ["Team email"] }
};
const EMAIL_CHANNELS = [...SOURCES.Instantly.channels, ...SOURCES.Manual.channels];
const EMAIL_CAMPAIGNS = _v.filter(c => EMAIL_CHANNELS.includes(c.channel));
const sourceOf = c => (SOURCES.Instantly.channels.includes(c.channel) ? "Instantly" : "Manual");
const STATUSES = ["All", "Active", "Paused", "Completed", "Scheduled", "Stopped"];

/* Views on this page, URL ?view= (campaigns is the default and leaves the param out). */
const VIEWS = [
  { value: "campaigns", label: <><LayoutList size={14} />Campaigns</> },
  { value: "analysis", label: <><ChartColumn size={14} />Email analysis</> },
  { value: "events", label: <><CalendarDays size={14} />Event analysis</> }
];

const pct = (n, d, digits = 1) => (d ? `${(n / d * 100).toFixed(digits)}%` : "—");
const fmt = n => (n ?? 0).toLocaleString();

function totals(rows) {
  return rows.reduce((t, c) => ({
    leads: t.leads + (c.leads ?? 0),
    sent: t.sent + (c.sent ?? 0),
    replies: t.replies + (c.replies ?? 0),
    positive: t.positive + (c.positive ?? 0),
    bounces: t.bounces + (c.bounces ?? 0),
    registrations: t.registrations + (c.registrations ?? 0),
    active: t.active + (c.status === "Active" ? 1 : 0),
    count: t.count + 1
  }), { leads: 0, sent: 0, replies: 0, positive: 0, bounces: 0, registrations: 0, active: 0, count: 0 });
}

const shortName = name => (name.length > 22 ? `${name.slice(0, 21)}…` : name);

/** Leads → sent → replies → positive → registrations, as proportional bars. */
function FunnelPanel({ title, sub, t }) {
  const steps = [
    ["Leads", t.leads],
    ["Sent", t.sent],
    ["Replies", t.replies],
    ["Positive replies", t.positive],
    ["Registrations", t.registrations]
  ];
  const max = Math.max(1, ...steps.map(s => s[1]));
  return <Panel title={title} sub={sub}>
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
  </Panel>;
}

function OutreachPage() {
  const navigate = useNavigate();
  const { open: openEntity } = Xi();
  const chart = Ds();
  const drafts = fn("campaigns");
  const [source, setSource] = React.useState("All");
  const [status, setStatus] = React.useState("All");
  const [creating, setCreating] = React.useState(false);
  const [params, updateParams] = useParamUpdater();
  const view = VIEWS.some(v => v.value === params.get("view")) ? params.get("view") : "campaigns";
  const setView = value => updateParams({ view: value === "campaigns" ? null : value });
  const viewSwitch = <Segmented label="View" value={view} onChange={setView} options={VIEWS} />;

  const createCampaign = async () => {
    setCreating(true);
    const draft = ML({ name: "New campaign" });
    await b0(draft);
    navigate(`/outreach/campaigns/${draft.id}`);
  };

  const instantly = EMAIL_CAMPAIGNS.filter(c => sourceOf(c) === "Instantly");
  const manual = EMAIL_CAMPAIGNS.filter(c => sourceOf(c) === "Manual");
  const tI = totals(instantly);
  const tM = totals(manual);
  const showInstantly = source !== "Manual";
  const showManual = source !== "Instantly";

  const tableRows = EMAIL_CAMPAIGNS.filter(c => (source === "All" || sourceOf(c) === source) && (status === "All" || c.status === status));
  const highBounce = EMAIL_CAMPAIGNS.filter(c => c.sent && c.bounces / c.sent > 0.02);
  const draftRows = [...drafts.docs].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  const byCampaign = instantly.filter(c => c.sent > 0).map(c => ({
    name: shortName(c.name),
    full: c.name,
    replyRate: +(c.replies / c.sent * 100).toFixed(1),
    bounceRate: +(c.bounces / c.sent * 100).toFixed(1)
  }));

  const cols = [{
    key: "name",
    label: "Campaign",
    sort: c => c.name,
    render: c => <div className="min-w-[180px]"><div className="font-medium text-ink">{c.name}</div>{c.event && js[c.event] && <div className="text-xs text-sub truncate max-w-[260px]" title={js[c.event].name}>{js[c.event].name}</div>}</div>
  }, {
    key: "source",
    label: "Source",
    sort: c => sourceOf(c),
    render: c => <span className="text-sub whitespace-nowrap">{SOURCES[sourceOf(c)].label}</span>
  }, {
    key: "status",
    label: "Status",
    sort: c => c.status,
    render: c => <Badge tone={yr(c.status)}>{c.status}</Badge>
  }, {
    key: "leads",
    label: "Leads",
    align: "right",
    sort: c => c.leads ?? 0,
    render: c => (c.leads ? fmt(c.leads) : "—")
  }, {
    key: "sent",
    label: "Sent",
    align: "right",
    sort: c => c.sent ?? 0,
    render: c => (c.sent ? fmt(c.sent) : "—")
  }, {
    key: "reply",
    label: "Reply rate",
    align: "right",
    sort: c => (c.sent ? c.replies / c.sent : -1),
    render: c => (c.sent ? pct(c.replies, c.sent) : "—")
  }, {
    key: "positive",
    label: "Positive",
    align: "right",
    sort: c => c.positive ?? 0,
    render: c => fmt(c.positive)
  }, {
    key: "bounce",
    label: "Bounce rate",
    align: "right",
    sort: c => (c.sent ? c.bounces / c.sent : -1),
    render: c => (c.sent ? <span className={c.bounces / c.sent > 0.02 ? "text-danger font-medium" : ""}>{pct(c.bounces, c.sent)}</span> : "—")
  }, {
    key: "regs",
    label: "Registrations",
    align: "right",
    sort: c => c.registrations ?? 0,
    render: c => <span className="font-semibold">{fmt(c.registrations)}</span>
  }, {
    key: "prov",
    label: "",
    render: c => <ProvBadge prov={c.prov} compact />
  }];

  const draftCols = [{
    key: "name",
    label: "Campaign",
    sort: d => d.name,
    render: d => <span className="font-medium text-ink">{d.name}</span>
  }, {
    key: "status",
    label: "Status",
    sort: d => Jx(d),
    render: d => <Badge tone={yr(Jx(d).includes("attention") ? "blocked" : "pending")}>{Jx(d)}</Badge>
  }, {
    key: "contacts",
    label: "Contacts",
    align: "right",
    sort: d => d.contactCount ?? 0,
    render: d => fmt(d.contactCount ?? 0)
  }, {
    key: "emails",
    label: "Emails",
    align: "right",
    sort: d => d.steps?.length ?? 0,
    render: d => d.steps?.length ?? 0
  }, {
    key: "starts",
    label: "Starts",
    sort: d => d.schedule?.startDate ?? "",
    render: d => <span className="num whitespace-nowrap">{d.schedule?.startDate || "—"}</span>
  }, {
    key: "built",
    label: "Built with",
    sort: d => d.source ?? "",
    render: d => (d.source === "assistant" ? <span className="inline-flex items-center gap-1 text-accent"><SparklesIcon size={12} />Assistant</span> : "By hand")
  }, {
    key: "updated",
    label: "Updated",
    sort: d => String(d.updatedAt ?? ""),
    render: d => <span className="text-sub whitespace-nowrap">{String(d.updatedAt ?? "").slice(0, 16).replace("T", " ")}</span>
  }];

  return <React.Fragment>
    <PageHeader
      title="Email"
      sub="Instantly cold campaigns and manual team email, side by side. Drafts are saved here and only send after you launch them in Instantly."
      actions={<>
        <button type="button" className="btn" onClick={createCampaign} disabled={creating}><PlusIcon size={15} />{creating ? "Creating…" : "Create a campaign"}</button>
        <Link to="/outreach/assistant" className="btn-primary"><SparklesIcon size={15} />AI Campaign Assistant</Link>
      </>}
    />

    {view === "analysis" && <>
      <AnalysisToolbar left={viewSwitch} note="Instantly cold email and manual team email combined." />
      <EmailAnalysis />
    </>}

    {view === "events" && <>
      <AnalysisToolbar left={viewSwitch} note="Events held in the range, with registrations traced to email." />
      <EventAnalysis emailFocus />
    </>}

    {view === "campaigns" && <>
    <div className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {viewSwitch}
        <Segmented label="Email source" value={source} onChange={setSource} options={[
          { value: "All", label: "All", count: EMAIL_CAMPAIGNS.length },
          { value: "Instantly", label: <><Zap size={14} />Instantly</>, count: instantly.length },
          { value: "Manual", label: <><Mail size={14} />Manual</>, count: manual.length }
        ]} />
      </div>
      <p className="text-xs text-sub mt-2 text-right">Instantly cold email and manual team email.</p>
    </div>

    <AlertStrip items={[
      { count: highBounce.length, label: `campaign${highBounce.length === 1 ? "" : "s"} over 2% bounce`, to: "/outreach/sequences?tab=deliverability", tone: "bad" }
    ]} />

    {showInstantly && <Section title="Instantly" sub={`Cold email from the Instantly workspace, ${He.window}.`} action={<Link to="/outreach/sequences?tab=deliverability" className="btn">Deliverability</Link>}>
      <MetricGrid cols={4}>
        <MetricCard icon={Send} label="Sent" value={fmt(He.sent)} prov="live" hint={`${fmt(He.contacted)} people contacted`} />
        <MetricCard icon={MessageSquareReply} label="Human replies" value={fmt(He.replies)} hint={`${pct(He.replies, He.sent)} reply rate · ${He.autoReplies} auto-replies excluded`} />
        <MetricCard icon={ThumbsUp} label="Interested" value={fmt(He.interested)} hint={`${pct(He.interested, He.replies, 0)} of human replies`} />
        <MetricCard icon={MailWarning} label="Bounce rate" value={pct(He.bounces, He.sent)} tone={He.bounces / He.sent > 0.02 ? "bad" : "good"} hint={`${fmt(He.bounces)} bounces · keep under 2%`} />
        <MetricCard icon={CalendarCheck} label="Meetings" value={fmt(He.meetings)} hint="Booked from replies" />
        <MetricCard icon={TicketCheck} label="Registrations" value={fmt(tI.registrations)} prov="sample" hint="Summed across campaigns" />
        <MetricCard icon={Users} label="Leads in campaigns" value={fmt(tI.leads)} hint={`${tI.count} campaigns`} />
        <MetricCard icon={Zap} label="Active campaigns" value={tI.active} hint={`${instantly.filter(c => c.status === "Scheduled").length} scheduled`} />
      </MetricGrid>
      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] mt-4">
        <Panel title="Reply and bounce rate by campaign" sub="Campaigns that have sent" action={<ProvBadge prov="sample" />}>
          {byCampaign.length ? <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={byCampaign} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="name" {...chart.axis} interval={0} tick={{ ...chart.axis.tick, fontSize: 10 }} />
                <YAxis {...chart.axis} unit="%" />
                <Tooltip {...chart.tooltip} formatter={v => `${v}%`} labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="replyRate" name="Reply rate" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={14} />
                <Bar isAnimationActive={false} dataKey="bounceRate" name="Bounce rate" fill={chart.s2} radius={[3, 3, 0, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <EmptyState icon={Zap} title="No sends yet">Campaign rates appear once an Instantly campaign has sent.</EmptyState>}
        </Panel>
        <FunnelPanel title="Instantly funnel" sub="All Instantly campaigns" t={tI} />
      </div>
    </Section>}

    {showManual && <Section title="Manual email" sub="Warm emails the team sends by hand, mostly to past registrants.">
      {manual.length ? <>
        <MetricGrid cols={4}>
          <MetricCard icon={Send} label="Sent" value={fmt(tM.sent)} prov="live" hint={`${fmt(tM.leads)} people on the lists`} />
          <MetricCard icon={MessageSquareReply} label="Replies" value={fmt(tM.replies)} hint={`${pct(tM.replies, tM.sent)} reply rate`} />
          <MetricCard icon={ThumbsUp} label="Positive replies" value={fmt(tM.positive)} hint={`${pct(tM.positive, tM.replies, 0)} of replies`} />
          <MetricCard icon={MailWarning} label="Bounce rate" value={pct(tM.bounces, tM.sent)} tone={tM.sent && tM.bounces / tM.sent > 0.02 ? "bad" : "good"} hint={`${fmt(tM.bounces)} bounces`} />
          <MetricCard icon={TicketCheck} label="Registrations" value={fmt(tM.registrations)} hint={`${pct(tM.registrations, tM.sent)} of emails sent`} />
          <MetricCard icon={Mail} label="Active campaigns" value={tM.active} hint={`${tM.count} in total`} />
        </MetricGrid>
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr] mt-4">
          <Panel title="Manual campaigns" flush>
            <ul className="divide-y divide-line">
              {manual.map(c => (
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
      </> : <Panel><EmptyState icon={Mail} title="No manual email campaigns">Team emails appear here once they are logged.</EmptyState></Panel>}
    </Section>}

    <Section id="email-campaigns" title="Campaigns" sub="Click a campaign for details.">
      <DataTable
        id="email-campaigns-table"
        rows={tableRows}
        cols={cols}
        search={c => `${c.name} ${c.channel} ${js[c.event]?.name ?? ""}`}
        searchPlaceholder="Search campaigns"
        toolbar={<Select label="Status" value={status} onChange={setStatus} options={STATUSES.map(s => ({ value: s, label: s === "All" ? "All statuses" : s }))} />}
        onRow={c => openEntity({ kind: "campaign", id: c.id, label: c.name })}
        initialSort={{ key: "sent", dir: "desc" }}
        empty={<EmptyState icon={Send} title="No campaigns in this view">Try another status or source.</EmptyState>}
      />
    </Section>

    <Section
      title={<span className="inline-flex items-center gap-2">Your drafts <Badge>{drafts.docs.length}</Badge></span>}
      sub={drafts.mode === "db" ? "Saved for your team in this workspace" : drafts.mode === "local" ? "Saved in this browser (local preview)" : undefined}
    >
      {drafts.loading ? <Panel><p className="text-sm text-sub">Loading drafts…</p></Panel>
        : drafts.error ? <Panel><p className="text-sm text-danger">{drafts.error}</p></Panel>
          : <DataTable
            id="email-drafts-table"
            rows={draftRows}
            cols={draftCols}
            onRow={d => navigate(`/outreach/campaigns/${d.id}`)}
            empty={<EmptyState icon={PlusIcon} title="No drafts yet" action={<button type="button" className="btn" onClick={createCampaign} disabled={creating}><PlusIcon size={15} />Create a campaign</button>}>Start one yourself or with the AI Campaign Assistant.</EmptyState>}
          />}
    </Section>
    </>}
  </React.Fragment>;
}

export { OutreachPage };
export default OutreachPage;
