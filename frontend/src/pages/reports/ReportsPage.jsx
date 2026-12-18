/*
  Reports: a daily brief built from the live Instantly numbers (the same data as the Overview).
*/
import React from "react";
import { Link } from "react-router-dom";
import { FileBarChart as FileBarChartIcon, Plug as PlugIcon } from "lucide-react";
import { EmptyState, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { liveTotals, useInstantly } from "../../lib/instantlyLive.js";

function BriefBlock({ title, children }) {
  return (
    <div className="py-4 first:pt-0 last:pb-0">
      <h4 className="mb-1.5 text-sm font-semibold">{title}</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm">{children}</ul>
    </div>
  );
}

const pct = (n, d) => (d ? `${((n / d) * 100).toFixed(1)}%` : "—");
const num = (v) => (v ?? 0).toLocaleString();

function ReportsPage() {
  const live = useInstantly();
  const campaigns = live.campaigns;
  const t = liveTotals(campaigns);
  const active = campaigns.filter((c) => c.status === "Active");
  const sending = campaigns.filter((c) => c.sent);
  const risky = sending.filter((c) => c.bounces / c.sent > 0.02);
  const ranked = sending
    .filter((c) => (c.contacted || c.sent) >= 100)
    .map((c) => ({ ...c, r: c.replies / (c.contacted || c.sent) }))
    .sort((a, b) => b.r - a.r);
  const last7 = (live.days ?? []).slice(-7);
  const week = last7.reduce((s, d) => ({ sent: s.sent + (d.sent || 0), replies: s.replies + (d.replied || 0) }), { sent: 0, replies: 0 });
  const today = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  return (
    <React.Fragment>
      <PageHeader title="Reports" />
      <Section title="Today" sub="A daily brief from your live Instantly numbers. Updates by itself.">
        {live.state === "loading" && !campaigns.length ? (
          <Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Loading" /></Panel>
        ) : !campaigns.length ? (
          <Panel>
            <EmptyState icon={FileBarChartIcon} title="Nothing to report yet" action={<Link to="/settings/integrations" className="btn"><PlugIcon size={15} />Open Integrations</Link>}>
              {live.error || "The brief fills in once Instantly is connected and campaigns are sending."}
            </EmptyState>
          </Panel>
        ) : (
          <Panel title={`Brief: ${today}`}>
            <p className="mb-4 rounded-[10px] bg-muted px-4 py-3 text-sm">
              <b>Headline:</b> {num(t.sent)} emails sent to {num(t.contacted)} people, {num(t.replies)} replies ({pct(t.replies, t.contacted || t.sent)}),{" "}
              {num(t.interested)} interested, {num(t.autoReplies)} automatic replies. Bounce rate is {pct(t.bounces, t.sent)}.
              {last7.length > 0 && <> Last 7 days: {num(week.sent)} sent, {num(week.replies)} replies.</>}
            </p>
            <div className="divide-y divide-line">
              <BriefBlock title={`Active campaigns (${active.length})`}>
                {active.map((c) => (
                  <li key={c.id}>
                    {c.name}: {num(c.sent)} sent to {num(c.contacted)} of {num(c.leads)} leads, {num(c.replies)} replies ({pct(c.replies, c.contacted || c.sent)}), {num(c.positive)} interested
                  </li>
                ))}
                {!active.length && <li>No campaigns are running.</li>}
              </BriefBlock>
              <BriefBlock title="Best and weakest reply rates (100+ people contacted)">
                {ranked.slice(0, 3).map((c) => <li key={c.id}>Best: {c.name} at {pct(c.replies, c.contacted || c.sent)}</li>)}
                {ranked.length > 5 && ranked.slice(-2).map((c) => <li key={`w-${c.id}`}>Weakest: {c.name} at {pct(c.replies, c.contacted || c.sent)}</li>)}
                {!ranked.length && <li>No campaign has contacted 100 people yet.</li>}
                <li><Link to="/outreach/sequences" className="underline">Compare subjects, hooks and follow-ups</Link></li>
              </BriefBlock>
              <BriefBlock title="Deliverability">
                {risky.length
                  ? risky.map((c) => <li key={c.id}>{c.name} is at {pct(c.bounces, c.sent)} bounce. Clean the list before the next step.</li>)
                  : <li>Every campaign is under 2% bounce.</li>}
              </BriefBlock>
              <BriefBlock title="Replies to handle">
                <li><Link to="/outreach/inbox" className="underline">Open the Inbox</Link> for the conversations that need a reply.</li>
                <li><Link to="/outreach/follow-ups" className="underline">Open Follow-ups</Link> for what is due today.</li>
              </BriefBlock>
            </div>
          </Panel>
        )}
      </Section>
    </React.Fragment>
  );
}

export { ReportsPage };
export default ReportsPage;
