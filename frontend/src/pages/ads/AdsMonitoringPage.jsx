import React from "react";
import { Activity, CircleCheck } from "lucide-react";
import { U1, _Component93 as AdsManagerButton } from "../../components/shared.jsx";
import { Badge, DataTable, EmptyState, PageHeader, Panel, Section, Segmented, StatStrip } from "../../components/ui.jsx";
import { ph } from "../../lib/core.js";
import { AdsPixelPage } from "./AdsPixelPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";

const SEVERITY_TONE = { ok: "good", warn: "warn", bad: "bad" };
const SEVERITY_LABEL = { ok: "OK", warn: "Watch", bad: "Act now" };

const RULES = [
  "Pause any campaign below 2 registrations a day.",
  "Cost per registration target: $13–19 (Meta has delivered at this level).",
  "Frequency above 3 means the audience is saturated.",
  "CTR below 0.8% means the hook isn't working.",
  "The pixel must fire at least daily; match quality should stay at 6 or higher."
];

const TABS = [{ id: "monitoring", label: "Monitoring" }, { id: "pixel", label: "Pixel health" }];

/** Monitoring, with Pixel health as a second tab (?tab=pixel). */
function AdsMonitoringPage() {
  const [tab, setTab] = useTabParam(["monitoring", "pixel"], "monitoring");
  const toolbar = actions => <SectionTabs tabs={TABS} value={tab} onChange={setTab} actions={actions} />;
  if (tab === "pixel") {
    return <React.Fragment>
      <PageHeader title="Pixel Health" />
      <AdsPixelPage embedded toolbar={toolbar} />
    </React.Fragment>;
  }
  return <MonitoringBody toolbar={toolbar} />;
}

function MonitoringBody({ toolbar }) {
  const checks = React.useMemo(() => ph(), []);
  const [show, setShow] = React.useState("issues");
  const rows = (show === "issues" ? checks.filter(c => c.severity !== "ok") : checks).map(c => ({ ...c }));
  const count = sev => checks.filter(c => c.severity === sev).length;

  const cols = [{
    key: "sev",
    label: "Status",
    sort: c => ({ bad: 0, warn: 1, ok: 2 })[c.severity],
    render: c => <Badge tone={SEVERITY_TONE[c.severity]}>{SEVERITY_LABEL[c.severity]}</Badge>
  }, {
    key: "scope",
    label: "Where",
    sort: c => c.scope,
    render: c => <span className="font-medium whitespace-nowrap">{c.scope}</span>
  }, {
    key: "rule", label: "Check", render: c => c.rule
  }, {
    key: "value", label: "Now", render: c => <span className="num whitespace-nowrap">{c.value}</span>
  }, {
    key: "action", label: "Recommended action", render: c => <span className="text-sub">{c.action}</span>
  }];

  return <React.Fragment>
    <PageHeader title="Monitoring" sub="Automatic checks on campaigns, budget, frequency and tracking. Recommendations only: changes are made in Ads Manager by a person." />
    {toolbar(<AdsManagerButton />)}

    <StatStrip prov="live" items={[
      { label: "Checks run", value: checks.length },
      { label: "Act now", value: count("bad"), tone: count("bad") ? "bad" : "good" },
      { label: "Watch", value: count("warn"), tone: count("warn") ? "warn" : "good" },
      { label: "OK", value: count("ok"), tone: "good" }
    ]} />

    <Section title="Checks">
      <DataTable
        id="ads-monitoring"
        rows={rows}
        cols={cols}
        toolbar={<Segmented label="Show" value={show} onChange={setShow} options={[
          { value: "issues", label: "Issues", count: count("bad") + count("warn") },
          { value: "all", label: "All checks", count: checks.length }
        ]} />}
        initialSort={{ key: "sev", dir: "asc" }}
        empty={<EmptyState icon={CircleCheck} title="No issues">Every check is passing. Switch to All checks to see them.</EmptyState>}
      />
    </Section>

    <Section title="Rules" sub="Thresholds from the F&F paid-ads playbook">
      <Panel flush>
        <ul className="divide-y divide-line">
          {RULES.map(r => <li className="px-5 py-3 text-sm" key={r}>{r}</li>)}
        </ul>
        <p className="px-5 py-3 border-t border-line text-xs text-sub flex items-center gap-1.5"><Activity size={13} />Re-run by refreshing the snapshot from a Claude session with the Meta Ads connector.</p>
      </Panel>
    </Section>

    <U1 />
  </React.Fragment>;
}

export { AdsMonitoringPage };
export default AdsMonitoringPage;
