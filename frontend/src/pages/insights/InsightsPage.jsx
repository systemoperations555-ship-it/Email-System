import React from "react";
import { Lightbulb } from "lucide-react";
import { ED, _Component17 as PersonName } from "../../components/shared.jsx";
import { EmptyState, PageHeader, Panel, ProgressBar, ProvBadge, Section, StatStrip, Tabs } from "../../components/ui.jsx";
import { Hu as recommendations } from "../../data/seed.js";
import { ir } from "../../lib/core.js";

const REVENUE = [["Annual partners (Listo, Carta)", 50000], ["Per-lead (Ramp $500/approved)", 12000], ["Per-event sponsors (~$3k)", 14000], ["Rev-share (GNOMI)", 1500]];

const UNIT_ECONOMICS = [
  ["Cost per registrant — Meta", "$13–19"],
  ["Cost per registrant — LinkedIn ads", "$45–50"],
  ["Tool stack / month", "$1,459"],
  ["Est. cost per approved founder", "~$31"],
  ["Ramp pays per approved founder", "$500"]
];

const CONVERSION = [["Registered → approved", "72% (Boston) · 61% (NYC)"], ["Approved → checked in", "68% · 64%"], ["Cold email → reply (new copy)", "10%+"], ["Interested → registered", "~40% (est.)"]];

function RowList({ rows }) {
  return <ul className="divide-y divide-line">
    {rows.map(([label, value]) => (
      <li className="flex justify-between gap-3 px-5 py-2.5 text-sm" key={label}>
        <span className="text-sub">{label}</span>
        <b className="font-semibold num text-right">{value}</b>
      </li>
    ))}
  </ul>;
}

function InsightsPage() {
  const [tab, setTab] = React.useState("recs");
  const sorted = [...recommendations].sort((a, b) => a.priority.localeCompare(b.priority));
  const byPriority = p => recommendations.filter(r => r.priority === p).length;
  const overloaded = Object.values(ir).filter(p => p.capacity > 95).sort((a, b) => b.capacity - a.capacity);

  return <React.Fragment>
    <PageHeader title="Insights & Recommendations" sub="Explainable recommendations. Every number says whether it is data from a system or an AI estimate." />

    <StatStrip items={[
      { label: "Recommendations", value: recommendations.length },
      { label: "P0", value: byPriority("P0"), tone: byPriority("P0") ? "bad" : undefined },
      { label: "P1", value: byPriority("P1"), tone: byPriority("P1") ? "warn" : undefined },
      { label: "P2 and lower", value: recommendations.length - byPriority("P0") - byPriority("P1") }
    ]} />

    <Tabs tabs={[{ id: "recs", label: "Business recommendations", count: recommendations.length }, { id: "analysis", label: "Analysis" }]} value={tab} onChange={setTab} />

    {tab === "recs" && <Section title="Recommendations" sub="Sorted by priority. Accept to create a task, or reject.">
      {sorted.length
        ? <div className="grid gap-4 lg:grid-cols-2 items-start">{sorted.map(r => <ED r={r} key={r.id} />)}</div>
        : <div className="card"><EmptyState icon={Lightbulb} title="No recommendations yet">The Brain adds recommendations as it finds them.</EmptyState></div>}
    </Section>}

    {tab === "analysis" && <Section title="Analysis">
      <div className="grid gap-4 md:grid-cols-2 items-start">
        <Panel title="Revenue mix" sub="Monthly, by revenue type" action={<ProvBadge prov="estimate" />}>
          <div className="space-y-3">
            {REVENUE.map(([label, value]) => (
              <div key={label}>
                <div className="flex justify-between gap-3 text-sm mb-1.5"><span>{label}</span><span className="num font-medium">${value.toLocaleString()}/mo</span></div>
                <ProgressBar value={value} max={50000} tone="brand" />
              </div>
            ))}
          </div>
          <p className="text-xs text-sub mt-4">Annual values from Slack/Fathom; others estimated from per-event rates × December calendar. F&F books not connected.</p>
        </Panel>

        <Panel title="Unit economics" action={<ProvBadge prov="estimate" />} flush>
          <RowList rows={UNIT_ECONOMICS} />
        </Panel>

        <Panel title="Conversion by stage" sub="November events" action={<ProvBadge prov="live" />} flush>
          <RowList rows={CONVERSION} />
        </Panel>

        <Panel title="Workload distribution" sub="People above 95% capacity" action={<ProvBadge prov="sample" />}>
          {overloaded.length ? <div className="space-y-3">
            {overloaded.map(p => (
              <div key={p.id}>
                <div className="flex justify-between items-center gap-3 text-sm mb-1.5">
                  <PersonName id={p.id} />
                  <span className={p.capacity > 110 ? "num font-semibold text-danger" : "num"}>{p.capacity}%</span>
                </div>
                <ProgressBar value={Math.min(p.capacity, 130)} max={130} tone="brand" />
              </div>
            ))}
          </div> : <p className="text-sm text-sub">Nobody is above 95% capacity.</p>}
        </Panel>
      </div>
    </Section>}
  </React.Fragment>;
}

export { InsightsPage };
export default InsightsPage;
