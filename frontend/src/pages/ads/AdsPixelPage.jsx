import React from "react";
import { Clock, Fingerprint, Radio, Server, ShieldCheck, TrendingUp, TriangleAlert } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { U1, _Component93 as AdsManagerButton } from "../../components/shared.jsx";
import { Badge, KeyValues, MetricCard, MetricGrid, PageHeader, Panel, ProvBadge, Section } from "../../components/ui.jsx";
import { vr as pixel } from "../../data/seed.js";
import { Ds, Va } from "../../lib/core.js";

const VOLUME_ROWS = [["11-02", 568, 52], ["11-03", 675, 56], ["11-04", 658, 56], ["11-05", 946, 73], ["11-06", 726, 20], ["11-07", 331, 12], ["11-08", 222, 9], ["11-09", 1187, 75], ["11-10", 902, 104], ["11-11", 590, 48], ["11-12", 655, 71], ["11-13", 380, 24], ["11-14", 165, 12], ["11-15", 170, 30], ["11-16", 552, 67], ["11-17", 729, 52], ["11-18", 560, 38], ["11-19", 519, 34], ["11-20", 625, 84], ["11-21", 330, 32], ["11-22", 429, 29], ["11-23", 1078, 78], ["11-24", 970, 97], ["11-25", 893, 87], ["11-26", 349, 22]];

const VOLUME = VOLUME_ROWS.map(([day, pageViews, registrations]) => ({ day, pageViews, registrations }));

const fmtTime = iso => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Standalone page, or the Pixel health tab inside Monitoring (embedded: no PageHeader;
 * `toolbar(actions)` renders the host's tab row).
 */
function AdsPixelPage({ embedded = false, toolbar } = {}) {
  const chart = Ds();
  const hoursAgo = Math.round((Date.parse("2026-11-27T12:00:00Z") - Date.parse(pixel.lastFired)) / 3600000);
  const reg = pixel.events.find(ev => ev.name === "CompleteRegistration");

  return <React.Fragment>
    {embedded
      ? toolbar?.(<AdsManagerButton />)
      : <PageHeader title="Pixel Health" sub="Is tracking working? The F&F Luma pixel and server connection: when it last fired, how well events match people, and what to fix." actions={<AdsManagerButton />} />}

    <MetricGrid cols={3}>
      <MetricCard icon={Clock} label="Last fired" value={`${hoursAgo} h ago`} tone={hoursAgo <= 24 ? "good" : "bad"} prov="live" hint={`Status: Active · ${fmtTime(pixel.lastFired)}`} />
      <MetricCard icon={Fingerprint} label="Registration match quality" value={`${reg.emq}/10`} tone="good" hint="CompleteRegistration" />
      <MetricCard icon={Fingerprint} label="Page view match quality" value={`${pixel.events[0].emq}/10`} tone="warn" hint="Expected: page views come before the form" />
      <MetricCard icon={Server} label="Server coverage" value={`${reg.coverage}%`} tone="good" hint="Goal 75%" />
      <MetricCard icon={TrendingUp} label="Extra conversions from server" value={`+${reg.acrLift}%`} hint="Last 7 days" />
      <MetricCard icon={ShieldCheck} label="Status" value="Active" tone="good" hint="Pixel and Conversions API" />
    </MetricGrid>

    <Section title="Tracking">
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel title="Event volume" sub="Events received per day (last 26 days)" action={<ProvBadge prov="live" />}>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={VOLUME} margin={{ left: -6, right: 8, top: 8 }}>
                <CartesianGrid stroke={chart.grid} vertical={false} />
                <XAxis dataKey="day" {...chart.axis} interval={3} />
                <YAxis {...chart.axis} />
                <Tooltip {...chart.tooltip} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} name="Page views" dataKey="pageViews" fill={chart.s1} radius={[2, 2, 0, 0]} />
                <Bar isAnimationActive={false} name="Registrations" dataKey="registrations" fill={chart.s3} radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs text-sub mt-2">The pixel sees every Luma registration (ads, email, LinkedIn and direct), so its registration count is higher than Meta-attributed results.</p>
        </Panel>

        <Panel title="Setup" action={<Badge tone="good"><Radio size={12} />Connected</Badge>}>
          <KeyValues items={[
            ["Dataset", `${pixel.name} (${pixel.id})`],
            ["Created", pixel.created],
            ["Server events (Conversions API)", `Last ${fmtTime(pixel.serverLastFired)} · ${pixel.uploadFrequency}`],
            ["Cookies", pixel.cookie],
            ["Data use", pixel.dataUse],
            ["Deduplication", pixel.dedupe],
            ["Delayed events", "0% over 2 hours"]
          ]} />
        </Panel>
      </div>
    </Section>

    <Section title="Match quality by event" sub="Share of events that carry each customer key. More keys means Meta matches more people.">
      <div className="grid gap-4 lg:grid-cols-2">
        {pixel.events.map(ev => (
          <Panel
            key={ev.name}
            title={ev.name}
            sub={`${Va(ev.total28d)} events checked for match quality${"usedBy" in ev && ev.usedBy ? ` · optimises ${ev.usedBy.length} ad sets` : ""}`}
            action={<Badge tone={ev.emq >= 8 ? "good" : ev.emq >= 6 ? "warn" : "bad"}><span className="num">{ev.emq}/10</span></Badge>}
          >
            <div className="space-y-3">
              {Object.entries(ev.keys).map(([key, pct]) => (
                <div key={key}>
                  <div className="flex justify-between text-sm"><span>{key}</span><span className="num">{pct}%</span></div>
                  <div className="h-1.5 rounded-full bg-muted mt-1.5 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: pct >= 60 ? "var(--success)" : pct >= 25 ? "var(--warning)" : "var(--danger)" }} />
                  </div>
                </div>
              ))}
            </div>
            {ev.emq < 8 && <p className="text-sm mt-4 flex gap-2"><TriangleAlert size={15} className="text-warning shrink-0 mt-0.5" />Few page views include email or phone, so Meta matches fewer people. Page views happen before the form, so this is expected; registrations match well.</p>}
            {ev.diagnostics.map(d => (
              <div className="mt-3 rounded-[10px] bg-warning-soft p-3 text-sm" key={d.name}>
                <div className="font-semibold flex items-center gap-1.5"><TriangleAlert size={14} className="text-warning" />{d.name} <span className="font-normal text-sub">· {d.affected}</span></div>
                <div className="text-sub mt-1">{d.detail}</div>
                <div className="mt-1"><b>Fix:</b> {d.fix}</div>
              </div>
            ))}
          </Panel>
        ))}
      </div>
    </Section>

    <U1 />
  </React.Fragment>;
}

export { AdsPixelPage };
export default AdsPixelPage;
