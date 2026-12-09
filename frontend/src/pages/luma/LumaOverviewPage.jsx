import React from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChevronRight, CircleCheck, Clock, Hourglass, Inbox, ListChecks, Megaphone, Plus, TicketCheck, UserCheck, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertStrip, Badge, EmptyState, KeyValues, MetricCard, MetricGrid, PageHeader, Panel, ProgressBar, ProvBadge, Section } from "../../components/ui.jsx";
import { Cv } from "../../data/seed.js";
import { LumaEventsPage } from "./LumaEventsPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";
import { Dg, Ds, Eb, Lj, Mg, On, Zj, _d, an, bP, ot, pl, u0, zt } from "../../lib/core.js";

const DAY = 86400000;
const TODAY = new Date(Cv + "T12:00:00Z").getTime();
const dayKey = offset => new Date(TODAY - offset * DAY).toISOString().slice(0, 10);

/* Registrations per day across every Luma event, last 30 days of the snapshot. */
const DAILY = Array.from({ length: 30 }, (_, i) => {
  const date = dayKey(29 - i);
  return { date, label: date.slice(5).replace("-", "/"), count: an.reduce((s, e) => s + (e.daily?.[date] ?? 0), 0) };
});
const last7 = DAILY.slice(-7).reduce((s, d) => s + d.count, 0);
const prev7 = DAILY.slice(-14, -7).reduce((s, d) => s + d.count, 0);

const OPEN = an.filter(e => e.bucket !== "Completed");
const UPCOMING = an.filter(e => e.bucket === "Upcoming").sort((a, b) => a.start.localeCompare(b.start));
const sum = (rows, f) => rows.reduce((s, e) => s + (f(e) ?? 0), 0);

const open = {
  registered: sum(OPEN, e => e.registered),
  approved: sum(OPEN, e => e.approved),
  pending: sum(OPEN, e => e.pending),
  waitlist: sum(OPEN, e => e.waitlist)
};
const withApprovalTarget = UPCOMING.filter(e => e.approvedTarget);
const upcomingApproved = sum(withApprovalTarget, e => e.approved);
const upcomingApprovalTarget = sum(withApprovalTarget, e => e.approvedTarget);

/* Show rate: checked in / approved, over the five most recent held events with Luma check-in. */
const HELD = an.filter(e => u0(e) !== null).sort((a, b) => b.start.localeCompare(a.start)).slice(0, 5);
const showRate = HELD.length ? sum(HELD, e => e.checkedIn) / Math.max(1, sum(HELD, e => e.approved)) : null;

/* Registrations that came through a Luma blast link (source code lm). */
const blastRegs = sum(an, e => e.sources?.lm);
const blastRegsOpen = sum(OPEN, e => e.sources?.lm);

const pctText = (n, d) => (d ? `${Math.round(n / d * 100)}%` : "—");

/** Approvals still needed per day to reach the target before the event. */
function approvalPace(e) {
  if (!e.approvedTarget) return null;
  const left = Math.max(0, e.approvedTarget - e.approved);
  const days = Math.max(1, Eb(e));
  return { left, perDay: Math.ceil(left / days) };
}

function UpcomingRow({ e }) {
  const pace = approvalPace(e);
  const days = Eb(e);
  return <li>
    <Link to={`/luma/events/${e.id}`} className="block px-5 py-3.5 hover:bg-muted transition">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-medium text-ink truncate" title={ot(e.name)}>{ot(e.name)}</div>
          <div className="text-xs text-sub mt-0.5">{Lj(e)} · {e.city || "—"} · {e.type}</div>
        </div>
        <Badge tone={days <= 3 ? "warn" : "brand"}>{days <= 0 ? "Today" : `In ${days} day${days === 1 ? "" : "s"}`}</Badge>
      </div>
      <div className="grid grid-cols-2 gap-4 mt-3">
        <div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-sub">Registered</span>
            <span className="num"><b className="text-ink">{e.registered}</b>{e.regTarget ? <span className="text-sub"> / {e.regTarget}</span> : null}</span>
          </div>
          <div className="mt-1">{e.regTarget ? <ProgressBar value={e.registered} max={e.regTarget} /> : <div className="h-1.5 rounded-full bg-muted" title="No registration target set" />}</div>
        </div>
        <div>
          <div className="flex items-baseline justify-between text-xs">
            <span className="text-sub">Approved</span>
            <span className="num"><b className="text-ink">{e.approved}</b>{e.approvedTarget ? <span className="text-sub"> / {e.approvedTarget}</span> : null}</span>
          </div>
          <div className="mt-1">{e.approvedTarget ? <ProgressBar value={e.approved} max={e.approvedTarget} /> : <div className="h-1.5 rounded-full bg-muted" title="No approval target set" />}</div>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2.5 text-xs text-sub">
        <span><b className="num text-ink font-medium">{e.pending}</b> pending</span>
        <span><b className="num text-ink font-medium">{e.waitlist}</b> waitlist</span>
        {pace && (pace.left > 0
          ? <span className={pace.perDay > 15 ? "text-warning" : ""}>Needs <b className="num font-medium">{pace.perDay}</b> approvals a day to hit target</span>
          : <span className="text-success">Approval target reached</span>)}
      </div>
    </Link>
  </li>;
}

const TABS = [{ id: "overview", label: "Overview" }, { id: "events", label: "Event analysis" }];

/** Luma overview, with Event analysis as a second tab (?tab=events). */
function LumaOverviewPage() {
  const [tab, setTab] = useTabParam(["overview", "events"], "overview");
  const toolbar = actions => <SectionTabs tabs={TABS} value={tab} onChange={setTab} actions={actions} />;
  if (tab === "events") {
    return <React.Fragment>
      <PageHeader title="Event Analysis" />
      <LumaEventsPage embedded toolbar={toolbar} />
    </React.Fragment>;
  }
  return <OverviewBody toolbar={toolbar} />;
}

function OverviewBody({ toolbar }) {
  const chart = Ds();
  const { blasts } = bP();
  const inbox = Dg();
  const followBack = _d();
  const followMessages = pl();
  const decisions = Mg();

  const blastsSent = blasts.filter(b => b.status === "sent");
  const blastsPending = blasts.filter(b => b.status === "pending_approval").length;
  const withPerf = blastsSent.filter(b => b.perf);
  const perf = {
    recipients: sum(blastsSent, b => b.recipients),
    opens: sum(withPerf, b => b.perf.opens),
    clicks: sum(withPerf, b => b.perf.clicks),
    apps: sum(withPerf, b => b.perf.applications48h)
  };
  const recentBlasts = [...blastsSent].sort((a, b) => String(b.sentAt ?? "").localeCompare(String(a.sentAt ?? ""))).slice(0, 4);

  const approvalsWaiting = Zj.filter(g => !decisions.byId[g.id]).length + blastsPending + followMessages.items.filter(m => m.status === "pending_approval").length;
  const inboxNew = inbox.items.filter(m => m.status === "new").length;
  const inboxWaiting = inbox.items.filter(m => m.status === "waiting_approval").length;
  const inboxAnswered = inbox.items.filter(m => m.status === "answered").length;
  const fbDue = followBack.items.filter(p => ["due_today", "overdue"].includes(On(p))).length;
  const fbOverdue = followBack.items.filter(p => On(p) === "overdue").length;
  const fbReplied = followBack.items.filter(p => p.stage === "replied").length;
  const fbCompleted = followBack.items.filter(p => p.stage === "completed").length;

  const regDelta = prev7 ? Math.round((last7 - prev7) / prev7 * 100) : null;

  return <React.Fragment>
    <PageHeader
      title="Luma"
      sub="Registrations, approvals and attendance for every F&F event on Luma, plus blasts, guest replies and follow-back."
    />
    {toolbar(<Link to="/luma/blasts?new=1" className="btn-primary"><Plus size={15} />New blast</Link>)}

    <AlertStrip items={[
      { count: approvalsWaiting, label: "approvals waiting", to: "/luma/approval", tone: "warn" },
      { count: inboxNew, label: `inbox message${inboxNew === 1 ? "" : "s"} to answer`, to: "/luma/inbox", tone: "bad" },
      { count: fbDue, label: "follow-backs due", to: "/luma/follow-back", tone: "warn" },
      { count: blastsPending, label: `blast${blastsPending === 1 ? "" : "s"} awaiting approval`, to: "/luma/blasts", tone: "info" }
    ]} />

    <Section title="Registrations" sub={`Events not yet held, from the Luma snapshot of ${zt(Cv)}.`}>
      <MetricGrid cols={4}>
        <MetricCard icon={TicketCheck} label="Registrations" value={open.registered.toLocaleString()} prov="live" hint={`${OPEN.filter(e => e.registered > 0).length} open events with registrations`} />
        <MetricCard icon={UserCheck} label="Approved" value={open.approved.toLocaleString()} hint={`${pctText(open.approved, open.registered)} of registrations`} />
        <MetricCard icon={Hourglass} label="Pending review" value={open.pending.toLocaleString()} tone={open.pending > open.approved ? "warn" : undefined} hint="Guests waiting for a decision on Luma" to="/luma/approval" />
        <MetricCard icon={ListChecks} label="Waitlist" value={open.waitlist.toLocaleString()} hint="Across open events" />
        <MetricCard icon={CalendarDays} label="Last 7 days" value={last7.toLocaleString()} delta={regDelta === null ? undefined : `${regDelta > 0 ? "+" : ""}${regDelta}%`} deltaTone={regDelta === null ? undefined : regDelta >= 0 ? "good" : "bad"} hint="vs the 7 days before" />
        <MetricCard icon={CircleCheck} label="Approved vs target" value={pctText(upcomingApproved, upcomingApprovalTarget)} tone={upcomingApprovalTarget && upcomingApproved / upcomingApprovalTarget < 0.6 ? "warn" : "good"} hint={`${upcomingApproved} of ${upcomingApprovalTarget} · next 14 days`} />
        <MetricCard icon={Users} label="Show rate" value={showRate === null ? "—" : `${Math.round(showRate * 100)}%`} tone={showRate !== null && showRate < 0.6 ? "warn" : "good"} hint={`Checked in / approved · last ${HELD.length} held events`} />
        <MetricCard icon={Megaphone} label="Registrations from blasts" value={blastRegsOpen.toLocaleString()} hint={`Source code lm · ${blastRegs.toLocaleString()} all time`} />
      </MetricGrid>

      <Panel className="mt-4" title="Registrations per day" sub="All Luma events, last 30 days" action={<ProvBadge prov="live" />}>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={DAILY} margin={{ left: -12, right: 8, top: 8 }}>
              <CartesianGrid stroke={chart.grid} vertical={false} />
              <XAxis dataKey="label" {...chart.axis} interval={3} />
              <YAxis {...chart.axis} allowDecimals={false} />
              <Tooltip {...chart.tooltip} />
              <Bar isAnimationActive={false} dataKey="count" name="Registrations" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={12} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </Section>

    <Section title="Upcoming events" sub="Next 14 days: fill against target and the approval pace still needed." action={<Link to="/luma?tab=events" className="btn">All events<ChevronRight size={14} /></Link>}>
      <Panel flush>
        {UPCOMING.length
          ? <ul className="divide-y divide-line">{UPCOMING.map(e => <UpcomingRow e={e} key={e.id} />)}</ul>
          : <EmptyState icon={CalendarDays} title="No events in the next 14 days">Future events appear here two weeks before they happen.</EmptyState>}
      </Panel>
    </Section>

    <Section title="Blasts, inbox and follow-back">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Blasts" sub="Sent from this system" action={<Link to="/luma/blasts" className="btn !py-1">Open<ChevronRight size={14} /></Link>}>
          {blasts.length ? <>
            <KeyValues items={[
              ["Sent", <b className="num">{blastsSent.length}</b>],
              ["Recipients", <span className="num">{perf.recipients.toLocaleString()}</span>],
              ["Opens", withPerf.length ? <span className="num">{perf.opens.toLocaleString()} <span className="text-sub">({pctText(perf.opens, perf.recipients)})</span></span> : "Not recorded"],
              ["Clicks", withPerf.length ? <span className="num">{perf.clicks.toLocaleString()}</span> : "Not recorded"],
              ["Applications in 48 h", withPerf.length ? <span className="num">{perf.apps.toLocaleString()}</span> : "Not recorded"],
              ["Awaiting approval", <span className="num">{blastsPending}</span>]
            ]} />
            {recentBlasts.length > 0 && <ul className="mt-4 pt-3 border-t border-line space-y-2">
              {recentBlasts.map(b => (
                <li className="text-[13px]" key={b.id}>
                  <div className="truncate text-ink" title={b.subject}>{b.subject || "Untitled blast"}</div>
                  <div className="text-xs text-sub num">{zt(b.sentAt)} · {(b.recipients ?? 0).toLocaleString()} recipients</div>
                </li>
              ))}
            </ul>}
          </> : <EmptyState icon={Megaphone} title="No blasts yet" action={<Link to="/luma/blasts?new=1" className="btn"><Plus size={14} />New blast</Link>}>Blasts you draft and send here show their performance.</EmptyState>}
        </Panel>

        <Panel title="Inbox" sub="Guest replies and questions" action={<Link to="/luma/inbox" className="btn !py-1">Open<ChevronRight size={14} /></Link>}>
          {inbox.loading ? <p className="text-sm text-sub">Loading inbox…</p> : inbox.items.length ? <KeyValues items={[
            ["New, unanswered", <b className={inboxNew ? "num text-danger" : "num"}>{inboxNew}</b>],
            ["Reply awaiting approval", <span className="num">{inboxWaiting}</span>],
            ["Answered", <span className="num">{inboxAnswered}</span>],
            ["Total messages", <span className="num">{inbox.items.length}</span>]
          ]} /> : <EmptyState icon={Inbox} title="Inbox is empty" />}
        </Panel>

        <Panel title="Follow-back" sub="Following up with guests after events" action={<Link to="/luma/follow-back" className="btn !py-1">Open<ChevronRight size={14} /></Link>}>
          {followBack.loading ? <p className="text-sm text-sub">Loading follow-back…</p> : followBack.items.length ? <KeyValues items={[
            ["Due now", <b className={fbDue ? "num text-warning" : "num"}>{fbDue}</b>],
            ["Overdue", <span className={fbOverdue ? "num text-danger" : "num"}>{fbOverdue}</span>],
            ["Replied", <span className="num">{fbReplied} <span className="text-sub">({pctText(fbReplied, followBack.items.length)})</span></span>],
            ["Completed", <span className="num">{fbCompleted}</span>],
            ["People in follow-back", <span className="num">{followBack.items.length}</span>]
          ]} /> : <EmptyState icon={Clock} title="Nobody to follow up yet" />}
        </Panel>
      </div>
    </Section>

    <p className="text-[11px] text-sub mt-6">Registrations, approvals and check-ins are live from Luma (read-only snapshot, {zt(Cv)}). Show rate excludes events without Luma check-in. Blast performance is what was recorded on each blast.</p>
  </React.Fragment>;
}

export { LumaOverviewPage };
export default LumaOverviewPage;
