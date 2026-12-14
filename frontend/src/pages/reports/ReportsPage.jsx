/*
  Reports: a morning brief built from the campaign data. Empty until Instantly is connected.
*/
import React from "react";
import { Link } from "react-router-dom";
import { FileBarChart as FileBarChartIcon, Plug as PlugIcon } from "lucide-react";
import { EmptyState, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { He, _v, cP } from "../../data/seed.js";

function BriefBlock({ title, children }) {
  return <div className="py-4 first:pt-0 last:pb-0">
    <h4 className="text-sm font-semibold mb-1.5">{title}</h4>
    <ul className="list-disc pl-5 space-y-1 text-sm">{children}</ul>
  </div>;
}

const pct = (n, d) => (d ? `${(n / d * 100).toFixed(1)}%` : "—");
const EMAIL_CAMPAIGNS = _v.filter(c => ["Instantly", "Team email"].includes(c.channel));

function ReportsPage() {
  const active = EMAIL_CAMPAIGNS.filter(c => c.status === "Active");
  const risky = EMAIL_CAMPAIGNS.filter(c => c.sent && c.bounces / c.sent > 0.02);
  return <React.Fragment>
    <PageHeader title="Reports" sub="A daily brief built from your campaign data." />

    <Section title="Today">
      {!EMAIL_CAMPAIGNS.length ? (
        <Panel>
          <EmptyState icon={FileBarChartIcon} title="Nothing to report yet" action={<Link to="/settings/integrations" className="btn"><PlugIcon size={15} />Open Integrations</Link>}>
            The morning brief fills in once Instantly is connected and campaigns are sending.
          </EmptyState>
        </Panel>
      ) : (
        <Panel title={`Morning brief: ${cP}`}>
          <p className="text-sm rounded-[10px] bg-muted px-4 py-3 mb-4"><b>Headline:</b> {He.sent.toLocaleString()} emails sent, {pct(He.replies, He.contacted)} reply rate, {He.interested} interested and {He.meetings} meetings. Bounce rate is {pct(He.bounces, He.sent)}.</p>
          <div className="divide-y divide-line">
            <BriefBlock title="Active campaigns">
              {active.map(c => <li key={c.id}>{c.name}: {(c.sent ?? 0).toLocaleString()} of {(c.leads ?? 0).toLocaleString()} sent, {c.replies ?? 0} replies ({pct(c.replies, c.sent)}), {c.positive ?? 0} positive, {c.registrations ?? 0} registrations</li>)}
              {!active.length && <li>No campaigns are running.</li>}
            </BriefBlock>
            <BriefBlock title="Deliverability">
              {risky.length ? risky.map(c => <li key={c.id}>{c.name} is at {pct(c.bounces, c.sent)} bounce. Clean the list before the next step.</li>) : <li>Every campaign is under 2% bounce.</li>}
            </BriefBlock>
          </div>
        </Panel>
      )}
    </Section>
  </React.Fragment>;
}

export { ReportsPage };
export default ReportsPage;
