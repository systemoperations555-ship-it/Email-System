import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight, CircleCheck, CircleX, DollarSign, MousePointerClick, Target, TicketCheck, TriangleAlert } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { U1, _Component93 as AdsManagerButton } from "../../components/shared.jsx";
import { EmptyState, KeyValues, MetricCard, MetricGrid, PageHeader, Panel, ProvBadge, Section, StatStrip } from "../../components/ui.jsx";
import { An, Ds, Va, an, ph, xr } from "../../lib/core.js";

const DAILY_ROWS = [["2026-10-28", 39.76, 883, 77, 95, 1], ["2026-10-29", 68.88, 1005, 27, 19, 2], ["2026-10-30", 41.29, 799, 15, 9, 2], ["2026-10-31", 19.19, 357, 11, 8, 2], ["2026-11-01", 78.76, 1320, 44, 34, 3], ["2026-11-02", 50.65, 1255, 32, 21, 3], ["2026-11-03", 69.43, 1740, 31, 21, 4], ["2026-11-04", 110.15, 2884, 54, 37, 1], ["2026-11-05", 20.08, 549, 9, 8, 2], ["2026-11-17", 9.03, 190, 5, 2, 0], ["2026-11-18", 86.29, 1596, 51, 36, 2], ["2026-11-19", 128.02, 2380, 82, 42, 6], ["2026-11-20", 121.1, 2304, 71, 52, 8], ["2026-11-21", 95.6, 1996, 46, 34, 8], ["2026-11-22", 147.82, 3526, 97, 62, 4], ["2026-11-23", 96.22, 2512, 77, 53, 6], ["2026-11-24", 58.65, 1442, 46, 22, 8], ["2026-11-25", 69.95, 1570, 40, 31, 6]];

const DAILY = DAILY_ROWS.map(([date, spend, impressions, clicks, linkClicks, registrations]) => ({
  date,
  spend,
  impressions,
  clicks,
  linkClicks,
  registrations
}));

const LAST_7 = DAILY.filter(d => d.date >= "2026-11-19");

const last7 = {
  spend: LAST_7.reduce((s, d) => s + d.spend, 0),
  registrations: LAST_7.reduce((s, d) => s + d.registrations, 0)
};

const LUMA_META_REGS = an.reduce((s, ev) => s + (ev.sources.ig ?? 0) + (ev.sources.fb ?? 0), 0);

const SeverityIcon = ({ s }) =>
  s === "ok" ? <CircleCheck size={16} className="text-success shrink-0 mt-0.5" aria-label="OK" />
    : s === "warn" ? <TriangleAlert size={16} className="text-warning shrink-0 mt-0.5" aria-label="Warning" />
      : <CircleX size={16} className="text-danger shrink-0 mt-0.5" aria-label="Problem" />;

function AdsPage() {
  const chart = Ds();
  const issues = ph().filter(c => c.severity !== "ok");
  const onTarget = An.costPerResult <= 19;
  return <React.Fragment>
    <PageHeader title="Ads" sub="Meta ads for F&F events: spend, results, cost per registration and what needs attention." actions={<AdsManagerButton />} />

    <MetricGrid cols={4}>
      <MetricCard icon={DollarSign} label="Spend (90 days)" value={xr(An.spend, 0)} prov="live" hint={`${xr(An.cpc)} per click`} />
      <MetricCard icon={TicketCheck} label="Registrations" value={An.results} hint="Meta-attributed" />
      <MetricCard icon={Target} label="Cost / registration" value={xr(An.costPerResult)} tone={onTarget ? "good" : "warn"} hint="Target $13–19" />
      <MetricCard icon={MousePointerClick} label="CTR" value={`${An.ctr.toFixed(2)}%`} hint={`${Va(An.clicks)} clicks · ${Va(An.linkClicks)} link clicks`} />
    </MetricGrid>

    <StatStrip className="mt-3" items={[
      { label: "Impressions", value: Va(An.impressions) },
      { label: "Reach", value: Va(An.reach) },
      { label: "Clicks", value: Va(An.clicks), hint: `${Va(An.linkClicks)} link clicks` },
      { label: "CPC", value: xr(An.cpc) }
    ]} />

    <Section title="Performance">
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Panel title="Spend and registrations by day" sub="Account level, days with delivery" action={<ProvBadge prov="live" />}>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={DAILY.map(d => ({ ...d, label: d.date.slice(5) }))} margin={{ left: -6, right: 8, top: 8 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="label" {...chart.axis} />
                <YAxis yAxisId="l" {...chart.axis} />
                <YAxis yAxisId="r" orientation="right" {...chart.axis} />
                <Tooltip {...chart.tooltip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="l" isAnimationActive={false} name="Spend ($)" dataKey="spend" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={14} />
                <Line yAxisId="r" isAnimationActive={false} name="Registrations" dataKey="registrations" stroke={chart.s2} strokeWidth={2} dot={{ r: 2.5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Last 7 days" sub="19–25 Nov">
          <dl className="grid grid-cols-3 gap-2">
            {[["Spend", xr(last7.spend, 0)], ["Registrations", String(last7.registrations)], ["Per registration", xr(last7.spend / Math.max(1, last7.registrations))]].map(([label, value]) => (
              <div className="rounded-[10px] bg-muted px-3 py-3" key={label}>
                <dt className="text-xs text-sub">{label}</dt>
                <dd className="text-lg font-semibold num mt-0.5">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 pt-4 border-t border-line">
            <h4 className="text-sm font-semibold">Meta vs Luma</h4>
            <p className="text-xs text-sub mt-0.5 mb-2">Same registrations, counted two ways</p>
            <KeyValues items={[
              ["Meta-attributed (90 days)", <b className="num">{An.results}</b>],
              [<span>Luma source <code className="text-xs bg-muted px-1 rounded">ig</code> / <code className="text-xs bg-muted px-1 rounded">fb</code></span>, <b className="num">{LUMA_META_REGS}</b>]
            ]} />
            <p className="text-xs text-sub mt-2">Meta counts by click and view; Luma counts only people who arrived through a tagged ad link. Use both when judging cost per registrant.</p>
          </div>
        </Panel>
      </div>
    </Section>

    <Section title="Needs attention" sub="Checks that are not passing" action={<Link to="/ads/monitoring" className="btn">All {issues.length} checks<ChevronRight size={14} /></Link>}>
      <Panel flush>
        {issues.length ? (
          <ul className="divide-y divide-line">
            {issues.slice(0, 4).map(c => (
              <li className="flex gap-3 px-5 py-3 text-sm" key={c.id}>
                <SeverityIcon s={c.severity} />
                <span className="min-w-0"><b className="font-medium">{c.scope}:</b> {c.rule} <span className="text-sub">({c.value})</span></span>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={CircleCheck} title="All checks passing">Nothing needs attention right now.</EmptyState>}
      </Panel>
    </Section>

    <U1 />
  </React.Fragment>;
}

export { AdsPage };
export default AdsPage;
