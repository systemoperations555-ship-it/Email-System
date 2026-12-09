import React from "react";
import clsx from "clsx";
import { Globe as GlobeIcon, Inbox as InboxIcon, MousePointerClick as MousePointerClickIcon, PauseCircle as PauseCircleIcon, TrendingDown as TrendingDownIcon } from "lucide-react";
import { Badge, MetricCard, MetricGrid, PageHeader, Panel, ProgressBar, ProvBadge, Section } from "../../components/ui.jsx";
import { He } from "../../data/seed.js";

const DOMAINS = ["foundersandfundershq.com", "meetfoundersandfunders.com", "joinfoundersandfunders.com", "foundersandfunderscircle.com", "getfoundersandfunders.com", "foundersandfundersnetwork.com", "foundersandfundersgrow.co", "foundersandfundersnow.com", "founderandfunders.co", "foundersnfunders.co", "founderfunders.co", "heyfoundersandfunders.com"];

const COMPLIANCE = [
  ["Unsubscribe header on cold campaigns", "Off on 8 of 8", "bad"],
  ["Opt-out line in email body", "Check", "warn"],
  ["Stop on reply", "On", "good"],
  ["Bounce protection", "On", "good"],
];

const ROLLOUT = [
  ["Buy domains", "Waiting on purchase approval", "warn"],
  ["Create inboxes (Inboxology)", "Not started", "neutral"],
  ["Warm up 3 weeks", "Not started", "neutral"],
  ["100 inboxes per core city", "Target early January", "neutral"],
];

/**
 * Standalone page, or the Deliverability tab inside Sequences & A/B (embedded: no PageHeader;
 * `toolbar(actions)` renders the host's tab row).
 */
function DeliverabilityPage({ embedded = false, toolbar } = {}) {
  const rows = DOMAINS.map((d, i) => ({
    d,
    inboxes: [4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3][i],
    bounce: [1.2, 1.6, 1.4, 1.9, 1.7, 2.2, 3.4, 3.1, 1.1, 1.3, 1.5, 1.8][i],
    warm: [98, 96, 97, 94, 95, 91, 82, 85, 99, 99, 97, 93][i],
  }));
  const th = "h-10 whitespace-nowrap px-4 font-medium";
  return (
    <React.Fragment>
      {embedded
        ? toolbar?.(null)
        : <PageHeader title="Deliverability" sub="Inbox and domain health across your sending accounts. The Deliverability agent pauses any inbox over 3% bounce and rebalances load." />}
      <MetricGrid cols={5}>
        <MetricCard icon={InboxIcon} label="Sending inboxes" value="111" prov="live" hint="~350 planned for January" />
        <MetricCard icon={GlobeIcon} label="Sending domains" value="~35" prov="live" hint="look-alike F&F domains" />
        <MetricCard icon={TrendingDownIcon} label="Bounce rate" value={`${((He.bounces / He.sent) * 100).toFixed(1)}%`} prov="live" tone="good" hint="target under 2%" />
        <MetricCard icon={PauseCircleIcon} label="Inboxes paused today" value="2" prov="sample" tone="warn" />
        <MetricCard icon={MousePointerClickIcon} label="Open / click tracking" value="Off" prov="live" hint="good for deliverability" />
      </MetricGrid>

      <Section className="mt-8" title="Domains and compliance">
        <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Panel flush title="Domains" sub="Showing 12 of ~35" action={<ProvBadge prov="sample" />}>
            <div className="overflow-x-auto scroll-thin border-t border-line/60">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-sub">
                    <th className={th}>Domain</th>
                    <th className={clsx(th, "text-right")}>Inboxes</th>
                    <th className={clsx(th, "text-right")}>Bounce %</th>
                    <th className={th}>Warm-up health</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((t) => (
                    <tr key={t.d}>
                      <td className="whitespace-nowrap px-4 py-3 font-medium text-ink">{t.d}</td>
                      <td className="px-4 py-3 text-right num">{t.inboxes}</td>
                      <td className={clsx("px-4 py-3 text-right num", t.bounce > 3 && "font-medium text-danger")}>{t.bounce.toFixed(1)}%</td>
                      <td className="min-w-[140px] px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1"><ProgressBar value={t.warm} max={100} /></div>
                          <span className="w-7 text-right text-xs num">{t.warm}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone={t.bounce > 3 ? "bad" : t.bounce > 2 ? "warn" : "good"}>{t.bounce > 3 ? "Paused" : t.bounce > 2 ? "Watch" : "Healthy"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title="Compliance checks" action={<ProvBadge prov="live" />}>
              <ul className="divide-y divide-line text-sm">
                {COMPLIANCE.map(([label, value, tone]) => (
                  <li key={label} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="min-w-0">{label}</span>
                    <Badge tone={tone}>{value}</Badge>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-line/60 pt-3 text-xs text-sub">From the Instantly campaign settings, 26 Nov.</p>
            </Panel>
            <Panel title="Rollout to ~350 inboxes">
              <ol className="divide-y divide-line text-sm">
                {ROLLOUT.map(([label, value, tone], i) => (
                  <li key={label} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-sub num">{i + 1}</span>
                    <span className="min-w-0 flex-1">{label}</span>
                    <Badge tone={tone}>{value}</Badge>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </div>
      </Section>
    </React.Fragment>
  );
}

export { DeliverabilityPage };
export default DeliverabilityPage;
