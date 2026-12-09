import React from "react";
import { Link } from "react-router-dom";
import { Building2, CalendarDays, ChevronRight, Handshake, Megaphone, MessageSquareReply, Send, ShieldAlert, TicketCheck, TriangleAlert as TriangleAlertIcon, UserPlus } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Cd, Lh } from "../../components/shared.jsx";
import { AlertStrip, Badge, DataTable, EmptyState, MetricCard, MetricGrid, PageHeader, Panel, ProvBadge, Section } from "../../components/ui.jsx";
import { $b, Ei, _v } from "../../data/seed.js";
import { AP, Bt, Ds, Rb, Xj, _P, uo, yi } from "../../lib/core.js";

const um = {
  companyFollowers: "46.6k",
  engagementTarget: "4%",
  eventRegsPerDay: "~2",
  adsCost: "$45–50 per registrant (paused)"
};

const LI_CAMPAIGNS = _v.filter(c => c.channel.startsWith("LinkedIn"));
const CLOSED = ["replied", "interested", "registered", "not_interested"];

function LinkedInPage() {
  const chart = Ds();
  const pipeline = Xj();
  const replies = _P();
  const warned = Ei.filter(a => a.health !== "ok");
  const overLimit = Ei.filter(a => a.sentToday > a.dailyLimit);
  const newReplies = replies.items.filter(r => r.status === "new").length;
  const followUpsDue = pipeline.items.filter(p => p.nextAt && !CLOSED.includes(p.stage) && ["overdue", "today"].includes(yi(p))).length;

  const stageData = $b.map(s => ({ id: s.id, label: s.label, count: pipeline.items.filter(p => p.stage === s.id).length }));
  const stageMax = Math.max(1, ...stageData.map(s => s.count));
  const senderData = Ei.map(a => ({
    name: a.name.split(" ")[0],
    full: a.name,
    accept: Bt(a.accepted30, a.sent30),
    reply: Bt(a.replies30, a.messages30)
  }));
  const regsByEvent = AP.slice().sort((a, b) => b.count - a.count).slice(0, 8);

  const cols = [{
    key: "name",
    label: "Sender",
    sort: a => a.name,
    render: a => <span className="inline-flex items-center gap-2 font-semibold text-ink"><Cd id={a.id} size={22} />{a.name}</span>
  }, {
    key: "sn",
    label: "Type",
    render: a => (a.salesNav ? <Badge>Sales Nav</Badge> : <Badge tone="warn">Standard</Badge>)
  }, {
    key: "today",
    label: "Sent today",
    align: "right",
    sort: a => a.sentToday,
    render: a => <span className={a.sentToday > a.dailyLimit ? "text-danger font-semibold" : ""}>{a.sentToday} / {a.dailyLimit}</span>
  }, {
    key: "sent",
    label: "Requests (30 d)",
    align: "right",
    sort: a => a.sent30,
    render: a => a.sent30
  }, {
    key: "acc",
    label: "Accepted",
    align: "right",
    sort: a => a.accepted30 / a.sent30,
    render: a => `${Bt(a.accepted30, a.sent30)}%`
  }, {
    key: "rep",
    label: "Replies",
    align: "right",
    sort: a => a.replies30,
    render: a => `${a.replies30} (${Bt(a.replies30, a.messages30)}%)`
  }, {
    key: "health",
    label: "Health",
    sort: a => a.health,
    render: a => <span className="inline-flex items-center gap-1.5"><Badge tone={a.health === "ok" ? "good" : "bad"}>{a.health === "ok" ? "OK" : "Warning"}</Badge><ProvBadge prov={a.healthProv} compact /></span>
  }];

  return <React.Fragment>
    <PageHeader title="LinkedIn" sub="Outreach from the team's LinkedIn accounts: connection requests, messages, replies, and the registrations LinkedIn drives." />

    <AlertStrip items={[
      { count: warned.length, label: `account${warned.length === 1 ? "" : "s"} with a LinkedIn warning`, to: "/linkedin", tone: "bad" },
      { count: overLimit.length, label: "over today's limit", to: "/linkedin", tone: "bad" },
      { count: newReplies, label: `new repl${newReplies === 1 ? "y" : "ies"}`, to: "/linkedin/replies", tone: "info" },
      { count: followUpsDue, label: "follow-ups due", to: "/linkedin/follow-ups", tone: "warn" }
    ]} />

    <Section title="Last 30 days" sub="All sender accounts combined.">
      <MetricGrid cols={3}>
        <MetricCard icon={UserPlus} label="Connection requests" value={uo.sent.toLocaleString()} prov="sample" hint={`${Ei.length} sender accounts`} />
        <MetricCard icon={Handshake} label="Acceptance rate" value={`${Bt(uo.accepted, uo.sent)}%`} hint={`${uo.accepted.toLocaleString()} accepted`} />
        <MetricCard icon={Send} label="Messages sent" value={uo.messages.toLocaleString()} hint="To accepted connections" />
        <MetricCard icon={MessageSquareReply} label="Replies" value={uo.replies} hint={`${Bt(uo.replies, uo.messages)}% reply rate`} to="/linkedin/replies" />
        <MetricCard icon={TicketCheck} label="Registrations from LinkedIn" value={Rb} prov="live" tone="good" hint="Luma source codes lnkevnt and in" />
        <MetricCard icon={ShieldAlert} label="Accounts with warnings" value={warned.length} prov="live" tone={warned.length ? "bad" : "good"} hint={warned.length ? "Keep requests low on these" : "All accounts healthy"} />
      </MetricGrid>
    </Section>

    {(warned.length > 0 || overLimit.length > 0) && <Section title="Account monitoring">
      <Panel flush>
        <ul className="divide-y divide-line">
          {warned.map(a => (
            <li className="flex gap-3 px-5 py-3 text-sm" key={a.id}>
              <TriangleAlertIcon size={16} className="text-danger shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0"><b className="font-medium">{a.name}:</b> {a.note}</span>
            </li>
          ))}
          {overLimit.map(a => (
            <li className="flex gap-3 px-5 py-3 text-sm" key={a.id + "o"}>
              <TriangleAlertIcon size={16} className="text-warning shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0"><b className="font-medium">{a.name}:</b> {a.sentToday} requests today, over the limit of {a.dailyLimit}. Pause this account for today.</span>
            </li>
          ))}
        </ul>
      </Panel>
    </Section>}

    <Section title="Performance">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Registrations from LinkedIn, by event" sub="Luma source codes lnkevnt and in" action={<ProvBadge prov="live" />}>
          {regsByEvent.length ? <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={regsByEvent} layout="vertical" margin={{ left: 8, right: 12 }}>
                <CartesianGrid stroke={chart.grid} horizontal={false} />
                <XAxis type="number" {...chart.axis} allowDecimals={false} />
                <YAxis type="category" dataKey="name" {...chart.axis} width={150} />
                <Tooltip {...chart.tooltip} />
                <Bar isAnimationActive={false} dataKey="count" name="Registrations" fill={chart.s2} radius={[0, 4, 4, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <EmptyState icon={TicketCheck} title="No LinkedIn registrations yet" />}
        </Panel>
        <Panel title="Acceptance and reply rate by sender" sub="Last 30 days" action={<ProvBadge prov="sample" />}>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={senderData} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="name" {...chart.axis} interval={0} />
                <YAxis {...chart.axis} unit="%" />
                <Tooltip {...chart.tooltip} formatter={v => `${v}%`} labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="accept" name="Accepted" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={12} />
                <Bar isAnimationActive={false} dataKey="reply" name="Replied" fill={chart.s3} radius={[3, 3, 0, 0]} barSize={12} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
    </Section>

    <Section title="Pipeline" sub="From connection request to registered on Luma." action={<Link to="/linkedin/pipeline" className="btn">Open pipeline<ChevronRight size={14} /></Link>}>
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="People by stage" sub={`${pipeline.items.length} people in the pipeline`} action={<ProvBadge prov="sample" />}>
          {pipeline.loading ? <p className="text-sm text-sub">Loading pipeline…</p> : pipeline.items.length ? <ul className="space-y-3">
            {stageData.map(s => (
              <li key={s.id}>
                <div className="flex items-baseline justify-between text-[13px]">
                  <span className="text-sub">{s.label}</span>
                  <span className="num font-semibold text-ink">{s.count}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-muted overflow-hidden">
                  <div className={s.id === "not_interested" ? "h-full rounded-full bg-sub/40" : "h-full rounded-full bg-accent"} style={{ width: `${s.count / stageMax * 100}%` }} />
                </div>
              </li>
            ))}
          </ul> : <EmptyState icon={UserPlus} title="Pipeline is empty">People appear here once connection requests go out.</EmptyState>}
        </Panel>
        <Panel title="LinkedIn campaigns" flush>
          {LI_CAMPAIGNS.length ? <ul className="divide-y divide-line">
            {LI_CAMPAIGNS.map(c => (
              <li className="px-5 py-3" key={c.id}>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium text-ink truncate" title={c.name}>{c.name}</span>
                  <Badge tone={c.status === "Active" ? "good" : "neutral"}>{c.status}</Badge>
                </div>
                <div className="text-xs text-sub mt-1 num">
                  {c.sent ? `${c.sent.toLocaleString()} sent · ${c.replies} replies (${Bt(c.replies, c.sent)}%) · ${c.positive} positive · ` : `${c.channel} · `}{c.registrations} registrations
                </div>
              </li>
            ))}
          </ul> : <EmptyState title="No LinkedIn campaigns" />}
        </Panel>
      </div>
    </Section>

    <Section id="li-accounts" title="Sender accounts" sub="Daily limits, 30-day activity and LinkedIn account health.">
      <DataTable id="li-accounts-table" rows={Ei} cols={cols} initialSort={{ key: "sent", dir: "desc" }} />
    </Section>

    <Section title="Company page, events and ads">
      <MetricGrid cols={3}>
        <MetricCard icon={Building2} label="Company page followers" value={um.companyFollowers} prov="live" hint={`Target engagement ${um.engagementTarget}`} />
        <MetricCard icon={CalendarDays} label="LinkedIn event registrations" value={`${um.eventRegsPerDay} a day`} prov="live" hint="From LinkedIn Events invites" />
        <MetricCard icon={Megaphone} label="LinkedIn ads" value="Paused" prov="live" hint={um.adsCost} />
      </MetricGrid>
    </Section>

    <Lh />
  </React.Fragment>;
}

export { LinkedInPage };
export default LinkedInPage;
