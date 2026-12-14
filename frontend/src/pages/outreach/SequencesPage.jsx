import React from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import { FlaskConical as FlaskConicalIcon, ListOrdered as ListOrderedIcon, Sparkles } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { Ds, yr } from "../../lib/core.js";
import { CopyAnalysisDrawer } from "./CopyAnalysisDrawer.jsx";
import { DeliverabilityPage } from "./DeliverabilityPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";

const X6 = [];

/* A/B experiments. `variants` holds the copy for each arm so the Copy analysis drawer can score it. */
const experiments = [];

/** Edge-to-edge table for a flush Panel. cols: [label, align] */
function FlushTable({ cols, children }) {
  return (
    <div className="overflow-x-auto scroll-thin border-t border-line/60">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-sub">
            {cols.map(([label, align], i) => (
              <th key={i} className={clsx("h-10 whitespace-nowrap px-4 font-medium", align === "right" && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

const td = "px-4 py-3";
const tdNum = "px-4 py-3 text-right num whitespace-nowrap";

const TABS = [{ id: "sequences", label: "Sequences & A/B" }, { id: "deliverability", label: "Deliverability" }];

/** Sequences & A/B, with Deliverability as a second tab (?tab=deliverability). */
function SequencesPage() {
  const [tab, setTab] = useTabParam(["sequences", "deliverability"], "sequences");
  const toolbar = (actions) => <SectionTabs tabs={TABS} value={tab} onChange={setTab} actions={actions} />;
  if (tab === "deliverability") {
    return (
      <React.Fragment>
        <PageHeader title="Deliverability" />
        <DeliverabilityPage embedded toolbar={toolbar} />
      </React.Fragment>
    );
  }
  return <SequencesBody toolbar={toolbar} />;
}

function SequencesBody({ toolbar }) {
  const chart = Ds();
  // The experiment shown in the Copy analysis drawer. Kept after closing so the drawer can animate out.
  const [analysisTest, setAnalysisTest] = React.useState(null);
  const [analysisOpen, setAnalysisOpen] = React.useState(false);
  const openAnalysis = (test) => { setAnalysisTest(test); setAnalysisOpen(true); };
  return (
    <React.Fragment>
      <PageHeader title="Sequences & A/B tests" sub="Which steps, subject lines and messaging frameworks win, from your Instantly campaigns." />
      {toolbar(null)}

      <Section title="Step performance">
        {!X6.length ? (
          <Panel><EmptyState icon={ListOrderedIcon} title="No sequence data yet">Connect Instantly to see sent, reply and positive rate for every step.</EmptyState></Panel>
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
            <Panel flush title="Steps" sub="Sent, reply and positive rate per email">
              <FlushTable cols={[["#"], ["Subject line"], ["Framework"], ["Timing"], ["Sent", "right"], ["Reply %", "right"], ["Positive %", "right"]]}>
                {X6.map((t) => (
                  <tr key={t.step}>
                    <td className={clsx(td, "num text-sub")}>{t.step}</td>
                    <td className={clsx(td, "min-w-[200px] font-medium text-ink")}>{t.subject}</td>
                    <td className={clsx(td, "min-w-[160px] text-sub")}>{t.frame}</td>
                    <td className={clsx(td, "whitespace-nowrap")}>{t.delay}</td>
                    <td className={tdNum}>{t.sent ? t.sent.toLocaleString() : <span className="text-sub">scheduled</span>}</td>
                    <td className={tdNum}>{t.sent ? `${t.reply}%` : "—"}</td>
                    <td className={tdNum}>{t.sent ? `${t.positive}%` : "—"}</td>
                  </tr>
                ))}
              </FlushTable>
            </Panel>
            <Panel title="Reply rate by step">
              <div className="h-60">
                <ResponsiveContainer>
                  <BarChart data={X6.filter((t) => t.sent)} margin={{ left: -18 }}>
                    <CartesianGrid stroke={chart.grid} vertical={false} />
                    <XAxis dataKey="step" {...chart.axis} tickFormatter={(t) => `Step ${t}`} />
                    <YAxis {...chart.axis} unit="%" />
                    <Tooltip {...chart.tooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar isAnimationActive={false} name="Reply %" dataKey="reply" fill={chart.s1} radius={[4, 4, 0, 0]} />
                    <Bar isAnimationActive={false} name="Positive %" dataKey="positive" fill={chart.s3} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        )}
      </Section>

      <Section title="Experiments" sub="Open Copy analysis to see why a variant wins and what to change.">
        {!experiments.length ? (
          <Panel><EmptyState icon={FlaskConicalIcon} title="No A/B tests yet">A/B tests from your Instantly campaigns appear here with their lift and confidence.</EmptyState></Panel>
        ) : (
          <Panel flush title="All experiments">
            <FlushTable cols={[["Experiment"], ["Status"], ["A", "right"], ["B", "right"], ["Sample size", "right"], ["Lift", "right"], ["Confidence", "right"], [""]]}>
              {experiments.map((t) => (
                <tr key={t.name}>
                  <td className={clsx(td, "min-w-[260px] text-ink")}>{t.name}</td>
                  <td className={td}><Badge tone={yr(t.status === "Concluded" ? "done" : t.status)}>{t.status}</Badge></td>
                  <td className={tdNum}>{t.a}</td>
                  <td className={tdNum}>{t.b}</td>
                  <td className={tdNum}>{t.n}</td>
                  <td className={tdNum}>{t.lift}</td>
                  <td className={tdNum}>{t.conf}</td>
                  <td className={clsx(td, "text-right")}>
                    {t.variants && (
                      <button type="button" className="btn whitespace-nowrap !py-1 !text-xs" onClick={() => openAnalysis(t)} aria-label={`Copy analysis: ${t.name}`}>
                        <Sparkles size={13} />Copy analysis
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </FlushTable>
          </Panel>
        )}
      </Section>

      <CopyAnalysisDrawer test={analysisTest} open={analysisOpen} onClose={() => setAnalysisOpen(false)} />
    </React.Fragment>
  );
}

export { SequencesPage };
export default SequencesPage;
