import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  Activity as ActivityIcon,
  AlertTriangle as AlertTriangleIcon,
  ArrowRight as ArrowRightIcon,
  CalendarCheck as CalendarCheckIcon,
  CalendarPlus as CalendarPlusIcon,
  ChartColumn as ChartColumnIcon,
  Eye as EyeIcon,
  MailCheck as MailCheckIcon,
  MessageSquare as MessageSquareIcon,
  Percent as PercentIcon,
  Reply as ReplyIcon,
  Send as SendIcon,
  ThumbsUp as ThumbsUpIcon,
  Ticket as TicketIcon,
  Trophy as TrophyIcon,
  UserCheck as UserCheckIcon,
  UserPlus as UserPlusIcon,
  Users as UsersIcon,
} from "lucide-react";
import {
  Badge, DateInput, EmptyState, Field, FilterBar, KeyValues, MetricCard, MetricGrid, Panel, ProgressBar, ProvBadge,
  Section, Segmented, SimpleTable,
} from "../../components/ui.jsx";
import { He, _v } from "../../data/seed.js";
import { An, Ds } from "../../lib/core.js";
import {
  CITIES, DATA_START, DEFAULT_RANGE, EMAIL_LIVE_FROM, LINKEDIN_LIVE_FROM, RANGE_PRESETS, SNAPSHOT,
  emailRegistrationsOf, eventsInRange, formatDay, formatRange, registrationsBySource, resolveRange, summarize, summarizeWithPrevious, timeSeries,
} from "./channelData.js";

/* ---------------------------------------------------------------- */
/* Static reference tables kept from the previous page               */
/* ---------------------------------------------------------------- */

/** Lead source performance, all time (not split by date). */
const LEAD_SOURCES = [
  { source: "Past registrants (warm)", leads: 640, registrations: 22, prov: "live" },
  { source: "Sales Nav / LinkedIn", leads: 820, registrations: 8, prov: "live" },
  { source: "Data Moon · founder titles", leads: 5200, registrations: 41, prov: "sample" },
  { source: "Data Moon · VC intent", leads: 1900, registrations: 23, prov: "sample" },
  { source: "Crunchbase → Data Moon", leads: 1100, registrations: 17, prov: "sample" },
  { source: "Store Leads (e-com)", leads: 326, registrations: 6, prov: "sample" },
  { source: "Meta ads", leads: 0, registrations: 41, prov: "live" },
];

/** Campaign channels shown in each channel tab. */
const CAMPAIGN_CHANNELS = {
  email: ["Instantly", "Team email"],
  linkedin: ["LinkedIn (Ulinc)"],
  events: ["Luma blast"],
};

/** Neutral/negative split of non-positive replies (sample classifier output: 84 neutral, 41 negative). */
const NEUTRAL_SHARE = 84 / 125;

/* ---------------------------------------------------------------- */
/* Formatting and deltas                                             */
/* ---------------------------------------------------------------- */

const fmt = (n) => (n == null ? "—" : Math.round(n).toLocaleString());
const pct = (r, digits = 1) => (r == null ? "—" : `${(r * 100).toFixed(digits)}%`);

/** Percent change for counts. `better` is "up" or "down". Returns MetricCard delta props. */
function countDelta(current, previous, better = "up") {
  if (previous == null || previous === 0 || current == null) return {};
  const change = (current - previous) / previous;
  const rounded = Math.round(change * 100);
  if (rounded === 0) return { delta: "0%" };
  const improved = better === "up" ? change > 0 : change < 0;
  // Above +500% a multiple reads better than a huge percentage.
  const label = change > 5 ? `${(current / previous).toFixed(0)}x` : `${rounded > 0 ? "+" : ""}${rounded}%`;
  return { delta: label, deltaTone: improved ? "good" : "bad" };
}

/** Percentage-point change for rates. */
function rateDelta(current, previous, better = "up") {
  if (current == null || previous == null) return {};
  const points = (current - previous) * 100;
  if (Math.abs(points) < 0.05) return { delta: "0 pts" };
  const improved = better === "up" ? points > 0 : points < 0;
  return { delta: `${points > 0 ? "+" : ""}${points.toFixed(1)} pts`, deltaTone: improved ? "good" : "bad" };
}

const numberTooltip = (value) => (typeof value === "number" ? value.toLocaleString() : value);
const percentTooltip = (value) => (typeof value === "number" ? `${value.toFixed(1)}%` : value);

/* ---------------------------------------------------------------- */
/* URL state: date range and city (shared by every analysis view)    */
/* ---------------------------------------------------------------- */

/** Query keys that carry the date range. Kept when linking between analysis views. */
export const RANGE_KEYS = ["range", "from", "to"];

/** Merge changes into the current search params (null or "" removes a key). Replaces history. */
export function useParamUpdater() {
  const [params, setParams] = useSearchParams();
  const update = React.useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(changes)) {
        if (value == null || value === "") next.delete(key);
        else next.set(key, value);
      }
      return next;
    }, { replace: true });
  }, [setParams]);
  return [params, update];
}

/** URL-backed date range: ?range=7d|30d|90d|6m|custom, plus ?from&to for custom. */
export function useDateRange() {
  const [params, update] = useParamUpdater();
  const range = resolveRange({ range: params.get("range"), from: params.get("from"), to: params.get("to") });
  const setPreset = (preset) => {
    if (preset === "custom") update({ range: "custom", from: range.from, to: range.to });
    else update({ range: preset === DEFAULT_RANGE ? null : preset, from: null, to: null });
  };
  const setCustom = (key, value) => update({ range: "custom", from: range.from, to: range.to, [key]: value });
  const previousLabel = range.preset === "6m" ? "previous 6 months" : `previous ${range.days} day${range.days === 1 ? "" : "s"}`;
  return { range, setPreset, setCustom, previousLabel };
}

/** URL-backed city filter for event analysis: ?city=. */
export function useCityParam() {
  const [params, update] = useParamUpdater();
  const city = CITIES.includes(params.get("city")) ? params.get("city") : "all";
  const setCity = (value) => update({ city: value === "all" ? null : value });
  return [city, setCity];
}

/** Build a link to `path` (may carry its own query) that keeps the current date range params. */
export function withRangeParams(path, params) {
  const [base, query = ""] = path.split("?");
  const next = new URLSearchParams(query);
  for (const key of RANGE_KEYS) if (params.get(key)) next.set(key, params.get(key));
  const qs = next.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Date range presets plus custom dates. Uses the URL-backed range unless props are passed. */
export function DateRangeControl(props) {
  const own = useDateRange();
  const range = props.range ?? own.range;
  const onPreset = props.onPreset ?? own.setPreset;
  const onCustom = props.onCustom ?? own.setCustom;
  return (
    <div className="flex flex-wrap items-center gap-2 justify-end">
      <Segmented
        label="Date range"
        value={range.preset}
        onChange={onPreset}
        options={[...RANGE_PRESETS.map((p) => ({ value: p.value, label: p.label })), { value: "custom", label: "Custom" }]}
      />
      {range.preset === "custom" && (
        <div className="flex items-center gap-2">
          <DateInput label="From date" value={range.from} onChange={(v) => v && onCustom("from", v)} />
          <span className="text-sub text-sm" aria-hidden="true">to</span>
          <DateInput label="To date" value={range.to} onChange={(v) => v && onCustom("to", v)} />
        </div>
      )}
    </div>
  );
}

/**
 * Content toolbar for analysis views: `left` (a view switch) on the left, the date range on the right,
 * and the resolved range with its comparison period underneath (plus an optional `note`).
 */
export function AnalysisToolbar({ left, note }) {
  const { range, previousLabel } = useDateRange();
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">{left}</div>
        <DateRangeControl />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mt-2 text-[13px] text-sub">
        <span>{note}</span>
        <span className="num"><span className="text-ink font-medium">{formatRange(range.from, range.to)}</span>, vs {previousLabel}</span>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Shared building blocks                                            */
/* ---------------------------------------------------------------- */

function ChartEmpty({ children = "No activity in this date range." }) {
  return <EmptyState icon={ChartColumnIcon} title="No data for this range">{children}</EmptyState>;
}

/** Horizontal funnel with a square-root scale so small stages stay visible. */
function Funnel({ stages, color }) {
  const top = stages[0]?.value ?? 0;
  if (!top) return <ChartEmpty>Nothing entered this funnel in the selected range.</ChartEmpty>;
  return (
    <ul className="space-y-3">
      {stages.map((stage, i) => (
        <li key={stage.label}>
          <div className="flex justify-between text-[14px] gap-2">
            <span className="text-ink truncate" title={stage.label}>{stage.label}</span>
            <span className="num flex items-center gap-1.5 shrink-0">
              <b className="font-semibold">{fmt(stage.value)}</b>
              {i > 0 && stages[i - 1].value > 0 && <span className="text-[12px] text-sub">({Math.round(stage.value / stages[i - 1].value * 100)}%)</span>}
              {stage.prov && <ProvBadge prov={stage.prov} compact />}
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted mt-1.5 overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.sqrt(stage.value / top) * 100)}%`, background: color }} />
          </div>
          {stage.note && <div className="text-[12px] text-sub mt-1">{stage.note}</div>}
        </li>
      ))}
    </ul>
  );
}

function CampaignTable({ channel }) {
  const rows = _v.filter((c) => CAMPAIGN_CHANNELS[channel].includes(c.channel) && c.sent).sort((a, b) => b.registrations - a.registrations);
  return (
    <Panel title="Campaign comparison" sub="Campaign-to-date totals, sorted by registrations. Not split by date.">
      {rows.length ? (
        <SimpleTable head={["Campaign", "Sent", "Reply %", "Bounce %", "Regs", ""]}>
          {rows.map((c) => (
            <tr key={c.id}>
              <td className="py-2 pr-3 whitespace-nowrap">{c.name}</td>
              <td className="pr-3 num">{c.sent.toLocaleString()}</td>
              <td className="pr-3 num">{(c.replies / c.sent * 100).toFixed(1)}%</td>
              <td className={clsx("pr-3 num", c.bounces / c.sent > 0.02 && "text-danger")}>{(c.bounces / c.sent * 100).toFixed(1)}%</td>
              <td className="pr-3 num font-medium">{c.registrations}</td>
              <td><ProvBadge prov={c.prov} compact /></td>
            </tr>
          ))}
        </SimpleTable>
      ) : (
        <EmptyState title="No campaigns with sends">Campaigns for this channel appear here once they start sending.</EmptyState>
      )}
    </Panel>
  );
}

/** Fallback approval and show rates (whole history) for estimating downstream funnel stages. */
const HISTORY_EVENTS = summarize("events", DATA_START, SNAPSHOT);
const HISTORY_APPROVAL_RATE = HISTORY_EVENTS.registeredHeld ? HISTORY_EVENTS.approvedHeld / HISTORY_EVENTS.registeredHeld : 0;
const HISTORY_SHOW_RATE = HISTORY_EVENTS.showRate ?? 0;

/* ---------------------------------------------------------------- */
/* Overview                                                          */
/* ---------------------------------------------------------------- */

export function OverviewAnalysis({ range: rangeProp, chart: chartProp, emailTo = "/outreach?view=analysis" }) {
  const own = useDateRange();
  const range = rangeProp ?? own.range;
  const chart = chartProp ?? Ds();
  const [params] = useSearchParams();
  const emailLink = withRangeParams(emailTo, params);
  const { current: now, previous: prev } = summarizeWithPrevious("overview", range.from, range.to);
  const { email, linkedin, events } = now.channels;
  const series = timeSeries(range.from, range.to);
  const hasConversions = series.rows.some((r) => r.emailConversions || r.linkedinConversions || r.eventConversions);

  const channels = [
    { key: "email", name: "Email", volumeLabel: "emails sent", responseLabel: "replies", color: chart.s1, ...pickRates(email), prov: email.prov.sent },
    { key: "linkedin", name: "LinkedIn", volumeLabel: "connection requests", responseLabel: "replies", color: chart.s2, ...pickRates(linkedin), prov: linkedin.prov.requests },
    { key: "events", name: "Events (Luma invites)", volumeLabel: "invitations", responseLabel: "opened or clicked", color: chart.s3, ...pickRates(events), prov: events.prov.invitations },
  ];
  const ranked = [...channels].sort((a, b) => (b.conversionRate ?? -1) - (a.conversionRate ?? -1));
  const best = ranked[0]?.conversionRate ? ranked[0].key : null;
  const hasVolume = channels.some((c) => c.volume > 0);
  const comparisonData = channels.map((c) => ({
    channel: c.name.replace(" (Luma invites)", ""),
    "Response rate": c.responseRate == null ? 0 : +(c.responseRate * 100).toFixed(2),
    "Conversion rate": c.conversionRate == null ? 0 : +(c.conversionRate * 100).toFixed(2),
  }));

  return (
    <>
      <Section title="Performance overview" sub="All outreach channels combined, compared with the previous period">
        <MetricGrid cols={5}>
          <MetricCard icon={SendIcon} label="Total touches" value={fmt(now.touches)} prov={now.prov.touches} {...countDelta(now.touches, prev.touches)} hint="emails, LinkedIn, invites" />
          <MetricCard icon={ReplyIcon} label="Total responses" value={fmt(now.responses)} prov={now.prov.responses} {...countDelta(now.responses, prev.responses)} hint={`${pct(now.responseRate)} of touches`} />
          <MetricCard icon={TicketIcon} label="Conversions (registrations)" value={fmt(now.registrations)} prov="live" {...countDelta(now.registrations, prev.registrations)} hint={`${fmt(now.attributed)} traced to a channel`} />
          <MetricCard icon={PercentIcon} label="Blended conversion rate" value={pct(now.conversionRate, 2)} prov={now.prov.conversionRate} {...rateDelta(now.conversionRate, prev.conversionRate)} hint="traced regs ÷ touches" />
          <MetricCard icon={UsersIcon} label="Attendance" value={fmt(now.attendance)} prov="live" {...countDelta(now.attendance, prev.attendance)} hint={`${now.eventsHeld} event${now.eventsHeld === 1 ? "" : "s"} held`} />
        </MetricGrid>
        <p className="text-[12px] text-sub mt-3">
          A conversion is a Luma registration. "Traced" means the registration carried an email, LinkedIn or Luma-blast source code; most registrations carry no code, so channel numbers undercount.
        </p>
      </Section>

      <Section title="Channel comparison" sub="Which channel turns outreach into registrations best">
        <div className="grid gap-4 lg:grid-cols-[1fr_1.3fr] items-start">
          <Panel title="Response and conversion rate" sub="Per channel, as a share of volume">
            {hasVolume ? (
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={comparisonData} margin={{ left: -12, right: 8, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="channel" {...chart.axis} />
                    <YAxis {...chart.axis} tickFormatter={(v) => `${v}%`} />
                    <Tooltip {...chart.tooltip} formatter={percentTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12, color: chart.text }} />
                    <Bar isAnimationActive={false} dataKey="Response rate" fill={chart.s1} radius={[4, 4, 0, 0]} />
                    <Bar isAnimationActive={false} dataKey="Conversion rate" fill={chart.s3} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <ChartEmpty />}
          </Panel>
          <Panel title="Channel ranking" sub="Sorted by conversion rate">
            {hasVolume ? (
              <>
                <SimpleTable head={["Channel", "Volume", "Responses", "Response rate", "Conversions", "Conv. rate"]}>
                  {ranked.map((c) => (
                    <tr key={c.key} className={clsx(c.key === best && "font-medium")}>
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: c.color }} aria-hidden="true" />
                          {c.key === "email"
                            ? <Link to={emailLink} className="text-accent hover:underline" title="Open email analysis">{c.name}</Link>
                            : <span>{c.name}</span>}
                          <ProvBadge prov={c.prov} compact />
                        </div>
                        {c.key === best && <div className="mt-1"><Badge tone="good"><TrophyIcon size={11} />Best conversion rate</Badge></div>}
                      </td>
                      <td className="pr-3 num" title={c.volumeLabel}>{fmt(c.volume)}</td>
                      <td className="pr-3 num" title={c.responseLabel}>{fmt(c.responses)}</td>
                      <td className="pr-3 num">{pct(c.responseRate)}</td>
                      <td className="pr-3 num">{fmt(c.conversions)}</td>
                      <td className={clsx("num", c.key === best && "text-success")}>{pct(c.conversionRate, 2)}</td>
                    </tr>
                  ))}
                </SimpleTable>
                <p className="text-[12px] text-sub mt-3">
                  <Link to={emailLink} className="inline-flex items-center gap-1 text-accent font-medium hover:underline mr-1.5">Email analysis<ArrowRightIcon size={12} /></Link>
                  Volume: emails sent, connection requests, Luma invitations. Responses: human replies, LinkedIn replies, invitations opened or clicked.
                  Cost per conversion is not tracked for these channels; for reference, Meta ads cost ${An.costPerResult.toFixed(2)} per registration (all time).
                </p>
              </>
            ) : <ChartEmpty />}
          </Panel>
        </div>
      </Section>

      <Section title="Conversions over time" sub={`Registrations traced to each channel, ${series.granularity === "day" ? "daily" : "weekly"}`}>
        <Panel title="Registrations by channel" action={<ProvBadge prov="live" />}>
          {hasConversions ? (
            <div className="h-72">
              <ResponsiveContainer>
                <LineChart data={series.rows} margin={{ left: -18, right: 8, top: 8 }}>
                  <CartesianGrid stroke={chart.grid} vertical={false} />
                  <XAxis dataKey="label" {...chart.axis} minTickGap={16} />
                  <YAxis {...chart.axis} allowDecimals={false} />
                  <Tooltip {...chart.tooltip} formatter={numberTooltip} />
                  <Legend wrapperStyle={{ fontSize: 12, color: chart.text }} iconType="plainline" />
                  <Line isAnimationActive={false} type="monotone" name="Email" dataKey="emailConversions" stroke={chart.s1} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  <Line isAnimationActive={false} type="monotone" name="LinkedIn" dataKey="linkedinConversions" stroke={chart.s2} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                  <Line isAnimationActive={false} type="monotone" name="Luma invites" dataKey="eventConversions" stroke={chart.s3} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <ChartEmpty>No registrations carried a channel source code in this range. Source codes have been used consistently since October 2026.</ChartEmpty>}
        </Panel>
      </Section>

      <Section title="Funnels by channel" sub="Where people drop out, per channel">
        <div className="grid gap-4 lg:grid-cols-3 items-start">
          <Panel title="Email" sub="Sent to registered" action={<Link to={emailLink} className="inline-flex items-center gap-1 text-[13px] text-accent font-medium hover:underline">Email analysis<ArrowRightIcon size={13} /></Link>}>
            <Funnel color={chart.s1} stages={[
              { label: "Sent", value: email.sent, prov: email.prov.sent },
              { label: "Replied", value: email.replied, prov: email.prov.replied },
              { label: "Positive replies", value: email.positive, prov: email.prov.positive },
              { label: "Registered", value: email.conversions, prov: "live" },
            ]} />
          </Panel>
          <Panel title="LinkedIn" sub="Request to registered">
            <Funnel color={chart.s2} stages={[
              { label: "Connection requests", value: linkedin.requests, prov: linkedin.prov.requests },
              { label: "Accepted", value: linkedin.accepted, prov: linkedin.prov.accepted },
              { label: "Replied", value: linkedin.replies, prov: linkedin.prov.replies },
              { label: "Registered", value: linkedin.conversions, prov: "live" },
            ]} />
          </Panel>
          <Panel title="Events" sub="Events held in this range">
            <Funnel color={chart.s3} stages={[
              { label: "Registered", value: events.registeredHeld, prov: "live" },
              { label: "Approved", value: events.approvedHeld, prov: "live" },
              { label: "Attended", value: events.attendance, prov: "live" },
            ]} />
          </Panel>
        </div>
      </Section>

    </>
  );
}

function pickRates(summary) {
  return {
    volume: summary.volume,
    responses: summary.responses,
    responseRate: summary.responseRate,
    conversions: summary.conversions,
    conversionRate: summary.conversionRate,
  };
}

/* ---------------------------------------------------------------- */
/* Email                                                             */
/* ---------------------------------------------------------------- */

export function EmailAnalysis({ range: rangeProp, chart: chartProp }) {
  const own = useDateRange();
  const range = rangeProp ?? own.range;
  const chart = chartProp ?? Ds();
  const { current: now, previous: prev } = summarizeWithPrevious("email", range.from, range.to);
  const heldEvents = summarize("events", range.from, range.to);
  const approvalRate = heldEvents.registeredHeld ? heldEvents.approvedHeld / heldEvents.registeredHeld : HISTORY_APPROVAL_RATE;
  const showRate = heldEvents.showRate ?? HISTORY_SHOW_RATE;
  const approved = Math.round(now.conversions * approvalRate);
  const attended = Math.round(approved * showRate);
  const series = timeSeries(range.from, range.to);
  const hasSends = now.sent > 0;
  const nonPositive = Math.max(0, now.replied - now.positive);
  const neutral = Math.round(nonPositive * NEUTRAL_SHARE);
  const sentiment = [
    { label: "Positive", value: now.positive, prov: now.prov.positive },
    { label: "Neutral", value: neutral, prov: "sample" },
    { label: "Negative", value: nonPositive - neutral, prov: "sample" },
    { label: "Auto-reply", value: now.autoReplies, prov: now.prov.autoReplies },
  ];
  const liveNote = range.from >= EMAIL_LIVE_FROM ? `Instantly, live from ${He.window}` : `Live Instantly data starts ${formatDay(EMAIL_LIVE_FROM, true)}; earlier days are sample`;

  return (
    <>
      <Section title="Email performance" sub={`Instantly cold email and team email. ${liveNote}.`}>
        <MetricGrid cols={4}>
          <MetricCard icon={SendIcon} label="Emails sent" value={fmt(now.sent)} prov={now.prov.sent} {...countDelta(now.sent, prev.sent)} hint="all campaigns" />
          <MetricCard icon={MailCheckIcon} label="Delivered" value={fmt(now.delivered)} prov={now.prov.delivered} {...countDelta(now.delivered, prev.delivered)} hint={`${pct(now.deliveryRate)} of sent`} />
          <MetricCard icon={EyeIcon} label="Opened" value={fmt(now.opened)} prov="estimate" {...countDelta(now.opened, prev.opened)} hint={`~${pct(now.openRate, 0)} modelled, no open tracking`} />
          <MetricCard icon={ReplyIcon} label="Replied" value={fmt(now.replied)} prov={now.prov.replied} {...countDelta(now.replied, prev.replied)} hint={`${pct(now.replyRate)} of delivered`} />
          <MetricCard icon={ThumbsUpIcon} label="Positive replies" value={fmt(now.positive)} prov={now.prov.positive} {...countDelta(now.positive, prev.positive)} hint={`${pct(now.positiveRate, 0)} of replies`} />
          <MetricCard
            icon={AlertTriangleIcon}
            label="Bounce rate"
            value={pct(now.bounceRate, 2)}
            tone={now.bounceRate > 0.02 ? "bad" : undefined}
            prov={now.prov.bounces}
            {...rateDelta(now.bounceRate, prev.bounceRate, "down")}
            hint={`${fmt(now.bounces)} bounced, keep under 2%`}
          />
          <MetricCard icon={TicketIcon} label="Conversions" value={fmt(now.conversions)} prov="live" {...countDelta(now.conversions, prev.conversions)} hint="Luma regs with email codes" />
        </MetricGrid>
      </Section>

      <Section title="Trend and funnel" sub="Volume over time and where people drop out">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] items-start">
          <Panel title={`Sent, replies and conversions (${series.granularity === "day" ? "daily" : "weekly"})`} sub="Sent on the left axis, replies and registrations on the right" action={<ProvBadge prov={now.prov.sent} />}>
            {hasSends ? (
              <div className="h-72">
                <ResponsiveContainer>
                  <ComposedChart data={series.rows} margin={{ left: -6, right: -6, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="label" {...chart.axis} minTickGap={16} />
                    <YAxis yAxisId="volume" {...chart.axis} />
                    <YAxis yAxisId="outcome" orientation="right" {...chart.axis} allowDecimals={false} />
                    <Tooltip {...chart.tooltip} formatter={numberTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12, color: chart.text }} />
                    <Bar yAxisId="volume" isAnimationActive={false} name="Sent" dataKey="emailSent" fill={chart.s1} radius={[4, 4, 0, 0]} />
                    <Line yAxisId="outcome" isAnimationActive={false} type="monotone" name="Replies" dataKey="emailReplies" stroke={chart.s2} strokeWidth={2} dot={false} />
                    <Line yAxisId="outcome" isAnimationActive={false} type="monotone" name="Conversions" dataKey="emailConversions" stroke={chart.s3} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : <ChartEmpty />}
          </Panel>
          <Panel title="Funnel: email to founders in the room" sub="Where people drop out">
            <Funnel color={chart.s1} stages={[
              { label: "Sent", value: now.sent, prov: now.prov.sent },
              { label: "Delivered", value: now.delivered, prov: now.prov.delivered },
              { label: "Opened", value: now.opened, prov: "estimate", note: "no open tracking on cold email" },
              { label: "Human replies", value: now.replied, prov: now.prov.replied },
              { label: "Interested", value: now.positive, prov: now.prov.positive },
              { label: "Registered (from email)", value: now.conversions, prov: "live", note: "only registrations with an email source code" },
              { label: "Approved", value: approved, prov: "estimate", note: `at ${pct(approvalRate, 0)} approval` },
              { label: "Attended", value: attended, prov: "estimate", note: `at ${pct(showRate, 0)} show rate` },
            ]} />
            {hasSends && <p className="text-[12px] text-sub mt-4">Bar widths use a square-root scale so small stages stay visible.</p>}
          </Panel>
        </div>
      </Section>

      <Section title="Replies and campaigns">
        <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr] items-start">
          <Panel title="Reply sentiment" sub={`${fmt(now.replied + now.autoReplies)} replies classified`}>
            {now.replied + now.autoReplies > 0 ? (
              <>
                <ul className="space-y-3">
                  {sentiment.map((s) => (
                    <li key={s.label}>
                      <div className="flex justify-between text-[14px]">
                        <span className="text-ink">{s.label}</span>
                        <span className="num flex items-center gap-1.5"><b className="font-semibold">{fmt(s.value)}</b><ProvBadge prov={s.prov} compact /></span>
                      </div>
                      <div className="mt-1.5"><ProgressBar value={s.value} max={now.replied} tone="brand" /></div>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-line mt-4 pt-3">
                  <KeyValues items={[
                    ["Leads contacted", fmt(now.contacted)],
                    ["Meetings booked", fmt(now.meetings)],
                    ["Reply to interested", pct(now.positiveRate, 0)],
                  ]} />
                </div>
              </>
            ) : <EmptyState icon={ReplyIcon} title="No replies in this range" />}
          </Panel>
          <CampaignTable channel="email" />
        </div>
      </Section>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* LinkedIn                                                          */
/* ---------------------------------------------------------------- */

export function LinkedInAnalysis({ range: rangeProp, chart: chartProp }) {
  const own = useDateRange();
  const range = rangeProp ?? own.range;
  const chart = chartProp ?? Ds();
  const { current: now, previous: prev } = summarizeWithPrevious("linkedin", range.from, range.to);
  const series = timeSeries(range.from, range.to);
  const liveNote = range.from >= LINKEDIN_LIVE_FROM
    ? "Live per-account totals for the last 30 days"
    : `Live per-account data covers the last 30 days (from ${formatDay(LINKEDIN_LIVE_FROM)}); earlier days are sample`;

  return (
    <>
      <Section title="LinkedIn performance" sub={`Connection requests and messages across all team accounts. ${liveNote}.`}>
        <MetricGrid cols={5}>
          <MetricCard icon={UserPlusIcon} label="Connection requests" value={fmt(now.requests)} prov={now.prov.requests} {...countDelta(now.requests, prev.requests)} hint="all accounts" />
          <MetricCard icon={UserCheckIcon} label="Accepted connections" value={fmt(now.accepted)} prov={now.prov.accepted} {...countDelta(now.accepted, prev.accepted)} hint={`${pct(now.acceptanceRate)} acceptance`} />
          <MetricCard icon={MessageSquareIcon} label="Messages sent" value={fmt(now.messages)} prov={now.prov.messages} {...countDelta(now.messages, prev.messages)} hint="after connecting" />
          <MetricCard icon={ReplyIcon} label="Replies" value={fmt(now.replies)} prov={now.prov.replies} {...countDelta(now.replies, prev.replies)} hint={`${pct(now.replyRate)} of messages`} />
          <MetricCard icon={TicketIcon} label="Conversions" value={fmt(now.conversions)} prov="live" {...countDelta(now.conversions, prev.conversions)} hint={`${pct(now.conversionRate, 2)} of requests`} />
        </MetricGrid>
      </Section>

      <Section title="Trend and funnel" sub="Activity over time and where people drop out">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] items-start">
          <Panel title={`Requests, accepted, replies and conversions (${series.granularity === "day" ? "daily" : "weekly"})`} sub="Requests and accepted on the left axis, replies and registrations on the right" action={<ProvBadge prov={now.prov.requests} />}>
            {now.requests > 0 ? (
              <div className="h-72">
                <ResponsiveContainer>
                  <ComposedChart data={series.rows} margin={{ left: -6, right: -6, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="label" {...chart.axis} minTickGap={16} />
                    <YAxis yAxisId="volume" {...chart.axis} />
                    <YAxis yAxisId="outcome" orientation="right" {...chart.axis} allowDecimals={false} />
                    <Tooltip {...chart.tooltip} formatter={numberTooltip} />
                    <Legend wrapperStyle={{ fontSize: 12, color: chart.text }} />
                    <Bar yAxisId="volume" isAnimationActive={false} name="Requests" dataKey="linkedinRequests" fill={chart.s1} radius={[4, 4, 0, 0]} />
                    <Line yAxisId="volume" isAnimationActive={false} type="monotone" name="Accepted" dataKey="linkedinAccepted" stroke={chart.other} strokeWidth={2} dot={false} />
                    <Line yAxisId="outcome" isAnimationActive={false} type="monotone" name="Replies" dataKey="linkedinReplies" stroke={chart.s2} strokeWidth={2} dot={false} />
                    <Line yAxisId="outcome" isAnimationActive={false} type="monotone" name="Conversions" dataKey="linkedinConversions" stroke={chart.s3} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : <ChartEmpty />}
          </Panel>
          <Panel title="Funnel: request to registration" sub="Where people drop out">
            <Funnel color={chart.s2} stages={[
              { label: "Connection requests", value: now.requests, prov: now.prov.requests },
              { label: "Accepted", value: now.accepted, prov: now.prov.accepted },
              { label: "Messaged", value: now.messages, prov: now.prov.messages, note: "includes follow-ups to earlier connections" },
              { label: "Replied", value: now.replies, prov: now.prov.replies },
              { label: "Registered (from LinkedIn)", value: now.conversions, prov: "live", note: "Luma source codes lnkevnt, in, li" },
            ]} />
          </Panel>
        </div>
      </Section>

      <Section title="Campaigns">
        <CampaignTable channel="linkedin" />
      </Section>
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Events                                                            */
/* ---------------------------------------------------------------- */

/**
 * Event analysis. `emailFocus` adds email-sourced registrations per event (Luma codes "is" and "em")
 * for the Email section's event view.
 */
export function EventAnalysis({ range: rangeProp, chart: chartProp, city: cityProp, onCity: onCityProp, emailFocus = false }) {
  const own = useDateRange();
  const [ownCity, setOwnCity] = useCityParam();
  const range = rangeProp ?? own.range;
  const chart = chartProp ?? Ds();
  const city = cityProp ?? ownCity;
  const onCity = onCityProp ?? setOwnCity;
  const { current: now, previous: prev } = summarizeWithPrevious("events", range.from, range.to, { city });
  const held = eventsInRange(range.from, range.to, city);
  const series = timeSeries(range.from, range.to, city);
  const bySource = Object.entries(registrationsBySource(range.from, range.to, city)).sort((a, b) => b[1] - a[1]);
  const sourceTotal = bySource.reduce((a, [, n]) => a + n, 0);
  const fromEmail = Object.fromEntries(held.map((e) => [e.id, emailRegistrationsOf(e)]));
  const eventChart = held.map((e) => ({
    name: e.name,
    label: `${e.name} · ${formatDay(e.date)}`,
    Registered: e.registered,
    ...(emailFocus ? { "From email": fromEmail[e.id].total } : {}),
    Approved: e.approved,
    Attended: e.checkedIn,
  }));
  const heldEmailTotal = held.reduce((a, e) => a + fromEmail[e.id].total, 0);
  const heldRegTotal = held.reduce((a, e) => a + e.registered, 0);

  return (
    <>
      <FilterBar
        onClear={() => onCity("all")}
        active={city !== "all"}
        right={<span className="h-9 inline-flex items-center text-[12px] text-sub">The city filter applies to every number in this tab</span>}
      >
        <Field label="City">
          <select value={city} onChange={(e) => onCity(e.target.value)} className="ctl pr-8 h-9" aria-label="City">
            <option value="all">All cities</option>
            {CITIES.map((c) => <option value={c} key={c}>{c}</option>)}
          </select>
        </Field>
      </FilterBar>

      <Section title="Event performance" sub="Luma events: pages, invitations, registrations and who showed up">
        <MetricGrid cols={5}>
          <MetricCard icon={CalendarPlusIcon} label="Events created" value={fmt(now.created)} prov="estimate" {...countDelta(now.created, prev.created)} hint="dated by first registration" />
          <MetricCard icon={SendIcon} label="Invitations sent" value={fmt(now.invitations)} prov="sample" {...countDelta(now.invitations, prev.invitations)} hint="Luma blasts" />
          <MetricCard icon={TicketIcon} label="Registrations" value={fmt(now.registrations)} prov="live" {...countDelta(now.registrations, prev.registrations)} hint="all sources, by sign-up date" />
          <MetricCard icon={CalendarCheckIcon} label="Attendance" value={fmt(now.attendance)} prov="live" {...countDelta(now.attendance, prev.attendance)} hint={now.showRate == null ? "no events held" : `${pct(now.showRate, 0)} show rate`} />
          <MetricCard icon={ActivityIcon} label="Engagement" value={pct(now.engagement, 0)} prov="live" {...rateDelta(now.engagement, prev.engagement)} hint="attended ÷ registered" />
        </MetricGrid>
        <p className="text-[12px] text-sub mt-3">
          Engagement is the share of registrants who checked in, for events held in this range that recorded check-ins ({now.eventsWithCheckIn} of {now.eventsHeld}). Show rate is checked in ÷ approved.
        </p>
      </Section>

      <Section title="Events in this range" sub="Events held between these dates, by event date">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] items-start">
          <Panel title="Registrations vs attendance by event" action={<ProvBadge prov="live" />}>
            {eventChart.length ? (
              <div className="h-72">
                <ResponsiveContainer>
                  <BarChart data={eventChart} margin={{ left: -12, right: 8, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="name" {...chart.axis} interval={0} tickFormatter={(v) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
                    <YAxis {...chart.axis} allowDecimals={false} />
                    <Tooltip {...chart.tooltip} formatter={numberTooltip} labelFormatter={(_, payload) => payload?.[0]?.payload?.label ?? ""} />
                    <Legend wrapperStyle={{ fontSize: 12, color: chart.text }} />
                    <Bar isAnimationActive={false} dataKey="Registered" fill={chart.s1} radius={[4, 4, 0, 0]} />
                    {emailFocus && <Bar isAnimationActive={false} dataKey="From email" fill={chart.other} radius={[4, 4, 0, 0]} />}
                    <Bar isAnimationActive={false} dataKey="Approved" fill={chart.s2} radius={[4, 4, 0, 0]} />
                    <Bar isAnimationActive={false} dataKey="Attended" fill={chart.s3} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyState icon={CalendarCheckIcon} title="No events held in this range">Pick a longer range to compare events.</EmptyState>}
          </Panel>
          <Panel title="Conversion by event" action={<ProvBadge prov="live" />}>
            {held.length ? (
              <SimpleTable head={emailFocus ? ["Event", "Date", "Regs", "From email", "Reg → appr.", "Appr. → in room"] : ["Event", "Date", "Regs", "Reg → appr.", "Appr. → in room"]}>
                {held.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2 pr-3"><span className="block max-w-[180px] truncate" title={e.fullName}>{e.name}</span></td>
                    <td className="pr-3 whitespace-nowrap text-sub">{formatDay(e.date)}</td>
                    <td className="pr-3 num">{fmt(e.registered)}</td>
                    {emailFocus && (
                      <td className="pr-3 num" title={`Instantly ${fmt(fromEmail[e.id].instantly)} · team email ${fmt(fromEmail[e.id].team)}`}>
                        {fmt(fromEmail[e.id].total)} <span className="text-[12px] text-sub">({pct(e.registered ? fromEmail[e.id].total / e.registered : null, 0)})</span>
                      </td>
                    )}
                    <td className="pr-3 num">{pct(e.registered ? e.approved / e.registered : null, 0)}</td>
                    <td className="num">{e.checkInRecorded ? pct(e.approved ? e.checkedIn / e.approved : null, 0) : <span className="text-sub">Not recorded</span>}</td>
                  </tr>
                ))}
              </SimpleTable>
            ) : <EmptyState icon={CalendarCheckIcon} title="No events held in this range" />}
          </Panel>
        </div>
        {emailFocus && held.length > 0 && (
          <p className="text-[12px] text-sub mt-3">
            From email: {fmt(heldEmailTotal)} of {fmt(heldRegTotal)} registrations ({pct(heldRegTotal ? heldEmailTotal / heldRegTotal : null, 1)}) for these events carried an email source code on Luma
            (Instantly "is", team email "em"), counted over each event's whole sign-up window. Registrations with no code are not attributed, so this undercounts email's real share.
          </p>
        )}
      </Section>

      <Section title="Registrations">
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] items-start">
          <Panel title={`Registrations over time (${series.granularity === "day" ? "daily" : "weekly"})`} sub="All events, by sign-up date" action={<ProvBadge prov="live" />}>
            {now.registrations > 0 ? (
              <div className="h-64">
                <ResponsiveContainer>
                  <AreaChart data={series.rows} margin={{ left: -18, right: 8, top: 8 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="label" {...chart.axis} minTickGap={16} />
                    <YAxis {...chart.axis} allowDecimals={false} />
                    <Tooltip {...chart.tooltip} formatter={numberTooltip} />
                    <Area isAnimationActive={false} type="monotone" name="Registrations" dataKey="registrations" stroke={chart.s1} fill={chart.s1} fillOpacity={0.15} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : <ChartEmpty>No registrations in this range.</ChartEmpty>}
          </Panel>
          <Panel title="Registrations by source" sub="From Luma source codes, this range" action={<ProvBadge prov="live" />}>
            {sourceTotal ? (
              <ul className="space-y-3">
                {bySource.map(([source, n]) => (
                  <li key={source}>
                    <div className="flex justify-between text-[14px] gap-2">
                      <span className="text-ink truncate" title={source}>{source}</span>
                      <span className="num shrink-0"><b className="font-semibold">{fmt(n)}</b> <span className="text-[12px] text-sub">({pct(n / sourceTotal, 0)})</span></span>
                    </div>
                    <div className="mt-1.5"><ProgressBar value={n} max={sourceTotal} tone="brand" /></div>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={TicketIcon} title="No registrations in this range" />}
          </Panel>
        </div>
      </Section>

      <Section title="Lead sources and campaigns">
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <Panel title="Lead source performance" sub="Registrations per 100 leads, all time. Not split by date or city.">
            <SimpleTable head={["Source", "Leads", "Regs", "Per 100", ""]}>
              {LEAD_SOURCES.map((s) => (
                <tr key={s.source}>
                  <td className="py-2 pr-3 whitespace-nowrap">{s.source}</td>
                  <td className="pr-3 num">{s.leads ? s.leads.toLocaleString() : "n/a"}</td>
                  <td className="pr-3 num">{s.registrations}</td>
                  <td className="pr-3 num font-medium">{s.leads ? (s.registrations / s.leads * 100).toFixed(1) : s.source === "Meta ads" ? "$13–19/reg" : "—"}</td>
                  <td><ProvBadge prov={s.prov} compact /></td>
                </tr>
              ))}
            </SimpleTable>
          </Panel>
          <CampaignTable channel="events" />
        </div>
      </Section>
    </>
  );
}
