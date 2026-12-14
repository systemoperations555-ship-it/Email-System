/*
  Deliverability: inbox and domain health across the sending accounts.
  Shows nothing until Instantly is connected; no numbers are made up here.
*/
import React from "react";
import { Link } from "react-router-dom";
import { Globe as GlobeIcon, Inbox as InboxIcon, PauseCircle as PauseCircleIcon, Plug as PlugIcon, TrendingDown as TrendingDownIcon } from "lucide-react";
import { EmptyState, MetricCard, MetricGrid, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { He } from "../../data/seed.js";

/**
 * Standalone page, or the Deliverability tab inside Sequences & A/B (embedded: no PageHeader;
 * `toolbar(actions)` renders the host's tab row).
 */
function DeliverabilityPage({ embedded = false, toolbar } = {}) {
  return (
    <React.Fragment>
      {embedded
        ? toolbar?.(null)
        : <PageHeader title="Deliverability" sub="Inbox and domain health across your sending accounts." />}
      <MetricGrid cols={4}>
        <MetricCard icon={InboxIcon} label="Sending inboxes" value="—" />
        <MetricCard icon={GlobeIcon} label="Sending domains" value="—" />
        <MetricCard icon={TrendingDownIcon} label="Bounce rate" value={He.sent ? `${((He.bounces / He.sent) * 100).toFixed(1)}%` : "—"} hint="target under 2%" />
        <MetricCard icon={PauseCircleIcon} label="Inboxes paused" value="—" />
      </MetricGrid>

      <Section className="mt-8" title="Domains and inboxes">
        <Panel>
          <EmptyState icon={PlugIcon} title="No sending accounts yet" action={<Link to="/settings/integrations" className="btn"><PlugIcon size={15} />Open Integrations</Link>}>
            Connect Instantly to see each domain and inbox with its bounce rate, warm-up health and status.
          </EmptyState>
        </Panel>
      </Section>
    </React.Fragment>
  );
}

export { DeliverabilityPage };
export default DeliverabilityPage;
