/*
  Usage & cost: how many Claude tokens the system used and what they cost in US dollars.
  One row per Claude call (backend app/brain/store.py record_usage), with the tokens and dollars per model that
  Claude Code reports for that call. Shared and live through Supabase like the Brain's memory (lib/brain.js).
  Dollars are Anthropic's list prices for the tokens used; the invoice in the Claude Console is the final word.
*/
import React from "react";
import clsx from "clsx";
import { Coins as CoinsIcon } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Segmented, StatStrip } from "../../components/ui.jsx";
import { useAgentSetup } from "../../lib/agentSetup.js";
import { ago, useShared } from "../../lib/brain.js";

const RANGES = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "all", label: "All time" },
];

const usd = (n) => {
  const v = Number(n) || 0;
  if (v === 0) return "$0.00";
  if (v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const tokens = (n) => {
  const v = Number(n) || 0;
  if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(v >= 1e4 ? 0 : 1)}K`;
  return String(v);
};
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const EMPTY = { calls: 0, cost: 0, input: 0, output: 0, cache_read: 0, cache_write: 0 };

function sumRows(rows) {
  return rows.reduce(
    (t, r) => ({
      calls: t.calls + 1,
      cost: t.cost + (Number(r.cost_usd) || 0),
      input: t.input + (r.input || 0),
      output: t.output + (r.output || 0),
      cache_read: t.cache_read + (r.cache_read || 0),
      cache_write: t.cache_write + (r.cache_write || 0),
    }),
    { ...EMPTY },
  );
}

/* Daily cost, one bar per day, oldest left. Hover or focus a bar for the day's figures. */
function DailyCost({ days }) {
  const [hover, setHover] = React.useState(null);
  const max = Math.max(...days.map((d) => d.cost), 0);
  const top = max > 0 ? max : 1;
  return (
    <div>
      <div className="relative">
        <div className="flex h-40 items-end gap-[2px] border-b border-line" role="list" aria-label="Cost per day">
          {days.map((d, i) => (
            <button
              key={d.key}
              type="button"
              role="listitem"
              className="group relative flex h-full flex-1 items-end focus-visible:outline-none"
              aria-label={`${d.label}: ${usd(d.cost)}, ${d.calls} calls`}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            >
              <span
                className={clsx(
                  "w-full rounded-t-[4px] bg-accent transition-opacity group-focus-visible:ring-2 group-focus-visible:ring-accent/50",
                  hover !== null && hover !== i ? "opacity-40" : "opacity-90",
                )}
                style={{ height: d.cost > 0 ? `max(3px, ${(d.cost / top) * 100}%)` : "0px" }}
              />
            </button>
          ))}
        </div>
        {hover !== null && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-[10px] border border-line bg-panel px-3 py-2 text-xs shadow-lg"
            style={{ left: `${Math.min(92, Math.max(8, ((hover + 0.5) / days.length) * 100))}%` }}
          >
            <div className="font-medium text-ink">{days[hover].label}</div>
            <div className="mt-0.5 text-ink num">{usd(days[hover].cost)}</div>
            <div className="text-sub">{days[hover].calls} {days[hover].calls === 1 ? "call" : "calls"} · {tokens(days[hover].tokens)} tokens</div>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-sub">
        <span>{days[0]?.label}</span>
        <span>Highest day {usd(max)}</span>
        <span>{days[days.length - 1]?.label}</span>
      </div>
    </div>
  );
}

function Breakdown({ title, sub, column, rows, nameOf }) {
  return (
    <Panel title={title} sub={sub} flush>
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-[13.5px] text-sub">Nothing in this period.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-sub">
                <th className="px-5 py-2.5 font-medium">{column}</th>
                <th className="px-3 py-2.5 text-right font-medium">Calls</th>
                <th className="px-3 py-2.5 text-right font-medium">Input</th>
                <th className="px-3 py-2.5 text-right font-medium">Output</th>
                <th className="px-3 py-2.5 text-right font-medium">Cache read</th>
                <th className="px-5 py-2.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(([key, t]) => (
                <tr key={key}>
                  <td className="whitespace-nowrap px-5 py-2.5 font-medium text-ink">{nameOf(key)}</td>
                  <td className="px-3 py-2.5 text-right num">{t.calls}</td>
                  <td className="px-3 py-2.5 text-right num">{tokens(t.input + t.cache_write)}</td>
                  <td className="px-3 py-2.5 text-right num">{tokens(t.output)}</td>
                  <td className="px-3 py-2.5 text-right num">{tokens(t.cache_read)}</td>
                  <td className="px-5 py-2.5 text-right font-medium num text-ink">{usd(t.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function UsageSettingsPage() {
  const log = useShared("usage");
  const { agents } = useAgentSetup();
  const [range, setRange] = React.useState("30");
  const names = Object.fromEntries(agents.map((a) => [a.key, a.name]));

  const since = range === "all" ? null : Date.now() - Number(range) * 86400000;
  const rows = since ? log.data.filter((r) => new Date(r.created).getTime() >= since) : log.data;
  const total = sumRows(rows);

  // Per day for the chart: the chosen range, or the last 30 days for "All time".
  const nDays = range === "all" ? 30 : Number(range);
  const days = Array.from({ length: nDays }, (_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (nDays - 1 - i));
    return { key: dayKey(d), label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), cost: 0, calls: 0, tokens: 0 };
  });
  const byDay = Object.fromEntries(days.map((d) => [d.key, d]));
  for (const r of rows) {
    const d = byDay[dayKey(new Date(r.created))];
    if (!d) continue;
    d.cost += Number(r.cost_usd) || 0;
    d.calls += 1;
    d.tokens += (r.input || 0) + (r.output || 0) + (r.cache_read || 0) + (r.cache_write || 0);
  }

  const byModel = {};
  for (const r of rows) {
    for (const [model, m] of Object.entries(r.models ?? {})) {
      const t = (byModel[model] ??= { ...EMPTY });
      t.calls += 1;
      t.cost += Number(m.cost_usd) || 0;
      t.input += m.input || 0;
      t.output += m.output || 0;
      t.cache_read += m.cache_read || 0;
      t.cache_write += m.cache_write || 0;
    }
  }
  const byAgent = {};
  for (const r of rows) (byAgent[r.agent] ??= []).push(r);
  const sortByCost = (entries) => entries.sort((a, b) => b[1].cost - a[1].cost);

  const offline = log.state === "offline";
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const thisMonth = sumRows(log.data.filter((r) => new Date(r.created) >= monthStart)).cost;

  return (
    <React.Fragment>
      <PageHeader
        title="Usage & cost"
        sub="Claude tokens used by the Brain and the agents, and what they cost in US dollars at Anthropic's API prices."
        actions={<Segmented label="Period" value={range} onChange={setRange} options={RANGES} />}
      />

      {offline && (
        <div className="card mb-4 p-4 text-[13.5px] text-sub">
          {log.cloud ? `Usage could not be loaded from Supabase: ${log.error}` : "Usage is kept by the backend. Start it to see tokens and cost."}
        </div>
      )}

      <StatStrip
        items={[
          { label: "Cost", value: usd(total.cost), hint: range === "all" ? "all time" : `last ${range} days` },
          { label: "This month", value: usd(thisMonth), hint: monthStart.toLocaleDateString(undefined, { month: "long" }) },
          { label: "Claude calls", value: total.calls, hint: total.calls ? `${usd(total.cost / total.calls)} per call` : undefined },
          { label: "Input tokens", value: tokens(total.input + total.cache_write), hint: total.cache_write ? `${tokens(total.cache_write)} written to cache` : undefined },
          { label: "Output tokens", value: tokens(total.output) },
          { label: "Cache read", value: tokens(total.cache_read), hint: "cheaper than new input" },
        ]}
      />

      {log.state !== "loading" && log.data.length === 0 && !offline ? (
        <Panel>
          <EmptyState icon={CoinsIcon} title="No Claude calls yet">
            Each question to Ask the Brain, and each agent run, shows here with its tokens and cost.
          </EmptyState>
        </Panel>
      ) : (
        <div className="flex flex-col gap-4">
          <Panel title={`Cost per day, last ${nDays} days`} sub="US dollars at Anthropic's list prices. Hover a bar for that day.">
            <DailyCost days={days} />
          </Panel>

          <div className="grid items-start gap-4 2xl:grid-cols-2">
            <Breakdown title="By model" column="Model" sub="Which Claude models did the work." rows={sortByCost(Object.entries(byModel))} nameOf={(k) => k} />
            <Breakdown
              title="By agent"
              column="Agent"
              sub="Who used Claude."
              rows={sortByCost(Object.entries(byAgent).map(([k, list]) => [k, sumRows(list)]))}
              nameOf={(k) => names[k] ?? k}
            />
          </div>

          <Panel title="Recent calls" sub="Newest first. A failed call still costs what Claude used before it stopped." flush>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-sub">
                    <th className="px-5 py-2.5 font-medium">When</th>
                    <th className="px-3 py-2.5 font-medium">Agent</th>
                    <th className="px-3 py-2.5 font-medium">What</th>
                    <th className="px-3 py-2.5 text-right font-medium">Tokens in / out</th>
                    <th className="px-5 py-2.5 text-right font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.slice(0, 50).map((r) => (
                    <tr key={r.id} className="align-top">
                      <td className="whitespace-nowrap px-5 py-2.5 text-sub">{ago(r.created)}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-ink">{names[r.agent] ?? r.agent}</td>
                      <td className="px-3 py-2.5">
                        <div className="max-w-[420px] truncate text-ink" title={r.summary}>{r.summary}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-sub">
                          {Object.keys(r.models ?? {}).map((m) => <span key={m}>{m}</span>)}
                          {r.status !== "ok" && <Badge tone="bad">Failed</Badge>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right num">{tokens((r.input || 0) + (r.cache_write || 0) + (r.cache_read || 0))} / {tokens(r.output)}</td>
                      <td className="whitespace-nowrap px-5 py-2.5 text-right font-medium num text-ink">{usd(r.cost_usd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <p className="px-1 text-xs text-sub">
            Dollars are worked out by Claude Code from the tokens each call used and Anthropic's published API prices. Your bill in the Claude Console is the final word: it can differ by taxes, credits or discounts.
          </p>
        </div>
      )}
    </React.Fragment>
  );
}

export { UsageSettingsPage };
export default UsageSettingsPage;
