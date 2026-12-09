import React from "react";
import { CircleCheck, CircleX, DollarSign, Megaphone, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { U1, _Component93 as AdsManagerButton } from "../../components/shared.jsx";
import { Badge, DataTable, Drawer, EmptyState, MetricCard, MetricGrid, PageHeader, Section, Segmented } from "../../components/ui.jsx";
import { TP, fa as campaigns } from "../../data/seed.js";
import { Va, ph, xr } from "../../lib/core.js";

const SeverityIcon = ({ s }) =>
  s === "ok" ? <CircleCheck size={16} className="text-success shrink-0 mt-0.5" aria-label="OK" />
    : s === "warn" ? <TriangleAlert size={16} className="text-warning shrink-0 mt-0.5" aria-label="Warning" />
      : <CircleX size={16} className="text-danger shrink-0 mt-0.5" aria-label="Problem" />;

function CampaignDrawerBody({ c }) {
  const checks = ph().filter(k => k.scope === c.name);
  const funnel = [["Impressions", c.impressions], ["Link clicks", c.linkClicks], ["Landing page views", c.landingPageViews], ["Registrations", c.results]];
  return <div className="space-y-6">
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
      {[["Spend", xr(c.spend)], ["Impressions", Va(c.impressions)], ["Reach", Va(c.reach)], ["Frequency", c.frequency.toFixed(2)], ["Clicks (all)", Va(c.clicks)], ["Link clicks", Va(c.linkClicks)], ["Landing page views", Va(c.landingPageViews)], ["CTR", `${c.ctr.toFixed(2)}%`], ["CPC", xr(c.cpc)], ["CPM", xr(c.cpm)], ["Registrations", String(c.results)], ["Cost per registration", xr(c.costPerResult)]].map(([label, value]) => (
        <div className="rounded-[10px] bg-muted px-3 py-2.5 min-w-0" key={label}>
          <dt className="text-xs text-sub truncate" title={label}>{label}</dt>
          <dd className="text-[17px] font-semibold num mt-0.5">{value}</dd>
        </div>
      ))}
    </dl>

    <section>
      <h3 className="text-sm font-semibold mb-3">Funnel</h3>
      <div className="space-y-3">
        {funnel.map(([label, value], i, all) => (
          <div key={label}>
            <div className="flex justify-between text-sm">
              <span>{label}</span>
              <span className="num">{Va(value)}{i > 0 && <span className="text-xs text-sub"> ({(value / all[i - 1][1] * 100).toFixed(1)}%)</span>}</span>
            </div>
            <div className="h-1.5 rounded-full bg-muted mt-1.5 overflow-hidden">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(2, Math.sqrt(value / c.impressions) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </section>

    <section>
      <h3 className="text-sm font-semibold mb-2">Checks</h3>
      {checks.length ? (
        <ul className="divide-y divide-line">
          {checks.map(k => (
            <li className="text-sm flex gap-2.5 items-start py-2.5" key={k.id}>
              <SeverityIcon s={k.severity} />
              <span>{k.rule}: <b>{k.value}</b><span className="block text-xs text-sub mt-0.5">{k.action}</span></span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-sub">No checks for this campaign.</p>}
    </section>

    <p className="text-xs text-sub">Snapshot {TP}, last 90 days. Ad-set and ad breakdowns are in Ads Manager.</p>
  </div>;
}

function AdsCampaignsPage() {
  const [status, setStatus] = React.useState("all");
  const [selected, setSelected] = React.useState(null);
  const lastSelected = React.useRef(null);
  if (selected) lastSelected.current = selected;
  const shown = lastSelected.current;

  const rows = campaigns.filter(c => status === "all" || c.status === status);
  const active = campaigns.filter(c => c.status === "ACTIVE");
  const best = campaigns.reduce((a, b) => a.costPerResult < b.costPerResult ? a : b);
  const worst = campaigns.reduce((a, b) => a.costPerResult > b.costPerResult ? a : b);

  const cols = [{
    key: "name",
    label: "Campaign",
    sort: c => c.name,
    render: c => <div className="min-w-[200px] max-w-[320px]"><div className="font-semibold text-ink truncate" title={c.name}>{c.name}</div><div className="text-xs text-sub truncate">{c.objective} · started {c.start}</div></div>
  }, {
    key: "status",
    label: "Status",
    sort: c => c.status,
    render: c => <Badge tone={c.status === "ACTIVE" ? "good" : "neutral"}>{c.status === "ACTIVE" ? "Active" : "Paused"}</Badge>
  }, {
    key: "budget", label: "Daily budget", align: "right", sort: c => c.dailyBudget, render: c => xr(c.dailyBudget, 0)
  }, {
    key: "spend", label: "Spend", align: "right", sort: c => c.spend, render: c => xr(c.spend)
  }, {
    key: "imp", label: "Impressions", align: "right", sort: c => c.impressions, render: c => Va(c.impressions)
  }, {
    key: "ctr", label: "CTR", align: "right", sort: c => c.ctr, render: c => `${c.ctr.toFixed(2)}%`
  }, {
    key: "cpc", label: "CPC", align: "right", sort: c => c.cpc, render: c => xr(c.cpc)
  }, {
    key: "freq", label: "Frequency", align: "right", sort: c => c.frequency,
    render: c => <span className={c.frequency > 3 ? "text-warning font-medium" : ""}>{c.frequency.toFixed(2)}</span>
  }, {
    key: "res", label: "Registrations", align: "right", sort: c => c.results, render: c => c.results
  }, {
    key: "cpr", label: "Cost / reg.", align: "right", sort: c => c.costPerResult,
    render: c => <span className={c.costPerResult <= 19 ? "text-success font-semibold" : "text-warning font-semibold"}>{xr(c.costPerResult)}</span>
  }];

  return <React.Fragment>
    <PageHeader title="Campaign Performance" sub="Every Meta campaign in the last 90 days. Results are website registrations reported by the F&F Luma pixel." actions={<AdsManagerButton />} />

    <MetricGrid cols={4}>
      <MetricCard icon={Megaphone} label="Campaigns" value={campaigns.length} prov="live" hint={`${active.length} active`} />
      <MetricCard icon={DollarSign} label="Active daily budget" value={xr(active.reduce((s, c) => s + c.dailyBudget, 0), 0)} hint="Across active campaigns" />
      <MetricCard icon={TrendingDown} label="Best cost / reg." value={xr(best.costPerResult)} tone="good" hint={best.name} />
      <MetricCard icon={TrendingUp} label="Worst cost / reg." value={xr(worst.costPerResult)} tone="warn" hint={worst.name} />
    </MetricGrid>

    <Section title="Campaigns" sub="Click a campaign for its funnel and checks. Cost per registration target is $13–19.">
      <DataTable
        id="ads-campaigns"
        rows={rows}
        cols={cols}
        onRow={setSelected}
        search={c => `${c.name} ${c.objective}`}
        searchPlaceholder="Search campaigns…"
        toolbar={<Segmented label="Status" value={status} onChange={setStatus} options={[
          { value: "all", label: "All", count: campaigns.length },
          { value: "ACTIVE", label: "Active", count: active.length },
          { value: "PAUSED", label: "Paused", count: campaigns.filter(c => c.status === "PAUSED").length }
        ]} />}
        initialSort={{ key: "spend", dir: "desc" }}
        empty={<EmptyState icon={Megaphone} title="No campaigns match">Try another status or clear the search.</EmptyState>}
      />
    </Section>

    <Drawer
      open={!!selected}
      onClose={() => setSelected(null)}
      title={shown?.name}
      sub={shown ? `${shown.objective} · ${shown.status === "ACTIVE" ? "Active" : "Paused"} · $${shown.dailyBudget}/day` : undefined}
      footer={<AdsManagerButton />}
    >
      {shown && <CampaignDrawerBody c={shown} />}
    </Drawer>

    <U1 />
  </React.Fragment>;
}

export { AdsCampaignsPage };
export default AdsCampaignsPage;
