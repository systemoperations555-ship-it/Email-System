import React from "react";
import clsx from "clsx";
import { ArrowDown as ArrowDownIcon, ChevronRight as ChevronRightIcon, Hourglass as HourglassIcon, TrendingDown as TrendingDownIcon, UserRound as UserRoundIcon } from "lucide-react";
import { PageHeader, Panel, ProvBadge, Section, StatStrip } from "../../components/ui.jsx";

/* Email work, stage by stage. Each row hands off to the next. */
const u2 = [{
  dept: "List building",
  steps: [
    { s: "Leads sourced", vol: 16874, wait: "1d" },
    { s: "Enriched", vol: 14200, wait: "6h" },
    { s: "Verified", vol: 10900, wait: "2d", hot: true },
    { s: "Deduped", vol: 10857, wait: "1h" },
  ]
}, {
  dept: "Sequencing & sending",
  steps: [
    { s: "Copy drafted", vol: 8, wait: "4h" },
    { s: "Copy approved", vol: 7, wait: "1d" },
    { s: "Loaded in Instantly", vol: 7, wait: "2h" },
    { s: "Sent", vol: 15133, wait: "daily caps" },
  ]
}, {
  dept: "Reply handling",
  steps: [
    { s: "Replies received", vol: 301, wait: "—" },
    { s: "Classified", vol: 301, wait: "5 min" },
    { s: "Draft approved", vol: 210, wait: "3h", hot: true },
    { s: "Answered", vol: 218, wait: "—" },
  ]
}, {
  dept: "Follow-up & conversion",
  steps: [
    { s: "Interested", vol: 93, wait: "—" },
    { s: "Follow-up sent", vol: 71, wait: "2d", hot: true },
    { s: "Meeting booked", vol: 22, wait: "4d" },
    { s: "Registered", vol: 75, wait: "—" },
  ]
}];

const FINDINGS = [{
  icon: HourglassIcon,
  title: "Biggest bottleneck",
  body: <><b>Lead verification</b> waits ~2 days because NeverBounce credits ran out. New lists sit unverified and campaigns start late.</>
}, {
  icon: UserRoundIcon,
  title: "Slowest human step",
  body: <><b>Approving reply drafts</b> takes ~3 hours on average. Interested leads cool off; a twice-daily approval pass is proposed.</>
}, {
  icon: TrendingDownIcon,
  title: "Biggest drop-off",
  body: <><b>Interested → follow-up sent</b> loses ~24%: follow-ups slip when the owner is out. The Follow-Up agent can draft them the same day.</>
}];

function WorkflowsPage() {
  const steps = u2.flatMap(e => e.steps);
  return <React.Fragment>
    <PageHeader title="Workflow Intelligence" sub="How cold email work moves from list to registration. Volume, average wait, and where work piles up (red = bottleneck)." actions={<ProvBadge prov="sample" />} />

    <StatStrip items={[
      { label: "Stages in flow", value: u2.length },
      { label: "Steps tracked", value: steps.length },
      { label: "Bottlenecks", value: steps.filter(n => n.hot).length, tone: "bad" }
    ]} />

    <Section title="What to fix first">
      <div className="grid gap-4 md:grid-cols-3">
        {FINDINGS.map(f => (
          <Panel title={<span className="inline-flex items-center gap-2"><span className="h-7 w-7 rounded-[8px] bg-danger-soft text-danger inline-flex items-center justify-center"><f.icon size={15} /></span>{f.title}</span>} key={f.title}>
            <p className="text-sm">{f.body}</p>
          </Panel>
        ))}
      </div>
    </Section>

    <Section title="Flow map" sub="Each row is a stage; work hands off to the next row.">
      <Panel flush>
        <div className="overflow-x-auto scroll-thin">
          <ol className="divide-y divide-line min-w-[720px]">
            {u2.map((e, t) => (
              <li className="px-5 py-4" key={e.dept}>
                <div className="flex items-baseline justify-between gap-3 mb-2.5">
                  <h4 className="text-sm font-semibold">{e.dept}</h4>
                  {t < u2.length - 1 && <span className="text-xs text-sub inline-flex items-center gap-1"><ArrowDownIcon size={12} />Hands off to {u2[t + 1].dept}</span>}
                </div>
                <div className="flex items-center gap-2">
                  {e.steps.map((n, r) => (
                    <div className="flex items-center gap-2 flex-1 min-w-0" key={n.s}>
                      <div className={clsx("rounded-[10px] px-3 py-2.5 flex-1 min-w-0", n.hot ? "bg-danger-soft" : "bg-muted")}>
                        <div className={clsx("text-sm font-medium truncate", n.hot && "text-danger")} title={n.s}>{n.s}</div>
                        <div className="text-xs text-sub num mt-0.5">{n.vol.toLocaleString()} items · wait {n.wait}</div>
                      </div>
                      {r < e.steps.length - 1 && <ChevronRightIcon size={16} className="text-sub shrink-0" />}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Panel>
    </Section>
  </React.Fragment>;
}

export { WorkflowsPage };
export default WorkflowsPage;
