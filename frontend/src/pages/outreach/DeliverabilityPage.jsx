/*
  Deliverability: every sending inbox from Instantly (status, warm-up, daily limit), grouped by domain,
  and the bounce rate of every campaign. Read-only.
*/
import React from "react";
import clsx from "clsx";
import { Link } from "react-router-dom";
import {
  AlertTriangle as AlertIcon,
  Flame as FlameIcon,
  Globe as GlobeIcon,
  Inbox as InboxIcon,
  PauseCircle as PauseCircleIcon,
  Plug as PlugIcon,
  RefreshCw as RefreshIcon,
  Search as SearchIcon,
  TrendingDown as TrendingDownIcon,
} from "lucide-react";
import { Badge, EmptyState, MetricCard, MetricGrid, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { liveTotals, useInstantly } from "../../lib/instantlyLive.js";
import { rate, useAccounts } from "../../lib/outreachLive.js";

const td = "px-4 py-2.5";
const tdNum = "px-4 py-2.5 text-right num whitespace-nowrap";
const pct = (v) => (v == null ? "—" : `${v}%`);
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

function Table({ cols, children }) {
  return (
    <div className="overflow-x-auto scroll-thin border-t border-line/60">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-sub">
            {cols.map(([l, a], i) => <th key={i} className={clsx("h-10 whitespace-nowrap px-4 font-medium", a === "right" && "text-right")}>{l}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

/**
 * Standalone page, or the Deliverability tab inside Sequences & A/B (embedded: no PageHeader;
 * `toolbar(actions)` renders the host's tab row).
 */
function DeliverabilityPage({ embedded = false, toolbar } = {}) {
  const acc = useAccounts();
  const live = useInstantly();
  const [query, setQuery] = React.useState("");
  const accounts = acc.data?.accounts ?? [];
  const totals = liveTotals(live.campaigns);
  const bounce = rate(totals.bounces, totals.sent);

  const domains = React.useMemo(() => {
    const by = {};
    for (const a of accounts) {
      const d = (by[a.domain] ||= { domain: a.domain, inboxes: 0, problems: 0, warm: 0, scores: [], limit: 0 });
      d.inboxes += 1;
      if (!a.ok) d.problems += 1;
      if (a.warmup_on) d.warm += 1;
      if (Number.isFinite(a.warmup_score)) d.scores.push(a.warmup_score);
      d.limit += a.daily_limit || 0;
    }
    return Object.values(by).sort((a, b) => b.problems - a.problems || a.domain.localeCompare(b.domain));
  }, [accounts]);

  const problems = accounts.filter((a) => !a.ok);
  const scores = accounts.map((a) => a.warmup_score).filter(Number.isFinite);
  const lowWarm = accounts.filter((a) => Number.isFinite(a.warmup_score) && a.warmup_score < 90);
  const dailyCap = accounts.filter((a) => a.ok).reduce((t, a) => t + (a.daily_limit || 0), 0);
  const q = query.trim().toLowerCase();
  const shown = accounts
    .filter((a) => !q || a.email.toLowerCase().includes(q))
    .sort((a, b) => Number(a.ok) - Number(b.ok) || (a.warmup_score ?? 101) - (b.warmup_score ?? 101));
  const campaignRows = live.campaigns.filter((c) => c.sent).map((c) => ({ ...c, rate: rate(c.bounces, c.sent) })).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));

  const refresh = (
    <button type="button" className="btn" onClick={() => { acc.reload(true); live.reload(); }} disabled={acc.busy}>
      <RefreshIcon size={14} className={clsx(acc.busy && "animate-spin motion-reduce:animate-none")} />{acc.busy ? "Refreshing…" : "Refresh"}
    </button>
  );

  return (
    <React.Fragment>
      {embedded ? toolbar?.(refresh) : <PageHeader title="Deliverability" actions={refresh} />}

      {acc.error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-[10px] border border-warning/30 bg-warning/5 px-3 py-2 text-[13px] text-ink">
          <AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />
          <span>
            {acc.data ? "Couldn't refresh, showing the last copy: " : "Couldn't read the sending accounts: "}{acc.error}
            {/isn't connected/i.test(acc.error) && <React.Fragment> <Link to="/settings/integrations" className="font-medium underline">Open Integrations</Link></React.Fragment>}
          </span>
        </div>
      )}

      <MetricGrid cols={4}>
        <MetricCard icon={InboxIcon} label="Sending inboxes" value={acc.data ? accounts.length.toLocaleString() : "—"} hint={acc.data ? `${dailyCap.toLocaleString()} emails a day at most` : undefined} />
        <MetricCard icon={GlobeIcon} label="Sending domains" value={acc.data ? domains.length.toLocaleString() : "—"} />
        <MetricCard icon={TrendingDownIcon} label="Bounce rate" value={pct(bounce)} hint={`${totals.bounces.toLocaleString()} of ${totals.sent.toLocaleString()} sent · target under 2%`} tone={bounce > 2 ? "bad" : undefined} />
        <MetricCard icon={PauseCircleIcon} label="Inboxes with a problem" value={acc.data ? problems.length.toLocaleString() : "—"} hint={acc.data ? (problems.length ? "paused or failing to send" : "every inbox is active") : undefined} tone={problems.length ? "bad" : undefined} />
      </MetricGrid>

      <Section className="mt-8" title="Warm-up" sub={scores.length ? `Average warm-up health ${avg(scores)}%. Inboxes under 90% are listed first below.` : undefined}>
        {!acc.data && acc.state === "loading" ? (
          <Panel><div className="h-24 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading sending accounts" /></Panel>
        ) : !accounts.length ? (
          <Panel>
            <EmptyState icon={PlugIcon} title="No sending accounts found" action={<Link to="/settings/integrations" className="btn"><PlugIcon size={15} />Open Integrations</Link>}>
              Connect Instantly to see each domain and inbox with its warm-up health and status.
            </EmptyState>
          </Panel>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
            <Panel flush title="Domains" sub={`${domains.length} domains`}>
              <Table cols={[["Domain"], ["Inboxes", "right"], ["Warm-up on", "right"], ["Avg health", "right"], ["Daily limit", "right"], ["Problems", "right"]]}>
                {domains.map((d) => (
                  <tr key={d.domain}>
                    <td className={clsx(td, "font-medium text-ink")}>{d.domain}</td>
                    <td className={tdNum}>{d.inboxes}</td>
                    <td className={tdNum}>{d.warm}</td>
                    <td className={clsx(tdNum, avg(d.scores) != null && avg(d.scores) < 90 && "text-warning")}>{pct(avg(d.scores))}</td>
                    <td className={tdNum}>{d.limit.toLocaleString()}</td>
                    <td className={clsx(tdNum, d.problems && "font-semibold text-danger")}>{d.problems}</td>
                  </tr>
                ))}
              </Table>
            </Panel>
            <Panel flush title="Inboxes" sub={`${problems.length} with a problem · ${lowWarm.length} under 90% warm-up health`}
              action={
                <div className="relative">
                  <SearchIcon size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sub" />
                  <input type="search" className="ctl !py-1 pl-7 text-xs" placeholder="Find an inbox" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find an inbox" />
                </div>
              }>
              <div className="max-h-[520px] overflow-y-auto scroll-thin">
                <Table cols={[["Inbox"], ["Status"], ["Warm-up", "right"], ["Health", "right"], ["Daily limit", "right"]]}>
                  {shown.map((a) => (
                    <tr key={a.email}>
                      <td className={clsx(td, "text-ink")}>{a.email}{a.tracking_domain && <div className={clsx("text-xs", a.tracking_ok ? "text-sub" : "text-danger")}>tracking: {a.tracking_domain}{a.tracking_ok ? "" : " (not verified)"}</div>}</td>
                      <td className={td}><Badge tone={a.ok ? "good" : "bad"}>{a.status}</Badge></td>
                      <td className={tdNum}>{a.warmup_on ? <span className="inline-flex items-center gap-1"><FlameIcon size={12} className="text-warning" />on</span> : <span className="text-sub">off</span>}</td>
                      <td className={clsx(tdNum, Number.isFinite(a.warmup_score) && a.warmup_score < 90 && "text-warning")}>{pct(a.warmup_score)}</td>
                      <td className={tdNum}>{a.daily_limit ?? "—"}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            </Panel>
          </div>
        )}
      </Section>

      <Section title="Bounces by campaign" sub="Above 2% hurts every inbox that sends it: clean that list before the next step.">
        {campaignRows.length ? (
          <Panel flush>
            <Table cols={[["Campaign"], ["Status"], ["Sent", "right"], ["Bounces", "right"], ["Bounce %", "right"], ["Unsubscribed", "right"]]}>
              {campaignRows.map((c) => (
                <tr key={c.id}>
                  <td className={clsx(td, "font-medium text-ink")}>{c.name}</td>
                  <td className={td}><Badge tone={c.status === "Active" ? "good" : "neutral"}>{c.status}</Badge></td>
                  <td className={tdNum}>{c.sent.toLocaleString()}</td>
                  <td className={tdNum}>{c.bounces.toLocaleString()}</td>
                  <td className={clsx(tdNum, c.rate > 2 ? "font-semibold text-danger" : "text-ink")}>{pct(c.rate)}</td>
                  <td className={tdNum}>{c.unsubscribed.toLocaleString()}</td>
                </tr>
              ))}
            </Table>
          </Panel>
        ) : (
          <Panel><EmptyState icon={TrendingDownIcon} title="Nothing sent yet">{live.error || "Bounce rates appear once campaigns send."}</EmptyState></Panel>
        )}
      </Section>
    </React.Fragment>
  );
}

export { DeliverabilityPage };
export default DeliverabilityPage;
