/*
  Agent Activity: every agent in the registry with its status, and the log of what the agents did.
  The log is empty until the agents run against live data; nothing here is made up.
*/
import React from "react";
import { Link } from "react-router-dom";
import { Activity as ActivityIcon, Check as CheckIcon } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Section, StatStrip } from "../../components/ui.jsx";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Bj as team } from "../../data/seed.js";

const STATUS_TONE = { Working: "good", Idle: "neutral", Paused: "warn", "Not deployed": "neutral" };

function AgentQueuePage() {
  const deployed = team.filter((a) => a.status !== "Not deployed");
  return <React.Fragment>
    <PageHeader
      title="Agent Activity"
      sub="Each agent's status and what it did. Agent approvals are handled in the Approval Center."
      actions={<Link to="/dashboard/approvals?view=agents" className="btn-primary"><CheckIcon size={14} />Approval Center</Link>}
    />
    <StatStrip items={[
      { label: "Agents", value: team.length },
      { label: "Deployed", value: deployed.length, tone: deployed.length ? "good" : undefined },
      { label: "Actions logged", value: 0 },
    ]} />

    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
      <Panel title="Agents" sub={`${team.length} in the registry`} flush>
        <ul className="divide-y divide-line">
          {team.map((a) => (
            <li key={a.id}>
              <Link to={`/agents/setup?agent=${a.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/60 transition-colors">
                <AgentAvatar agent={a} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium text-ink truncate">{a.name}</span>
                  <span className="block text-[12px] text-sub truncate" title={a.statusReason}>{a.statusReason}</span>
                </span>
                <Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
      <Section title="Activity log" className="!mt-0">
        <Panel>
          <EmptyState icon={ActivityIcon} title="No agent activity yet">
            Agents log every action here once they are deployed and running against live data.
          </EmptyState>
        </Panel>
      </Section>
    </div>
  </React.Fragment>;
}

export { AgentQueuePage };
export default AgentQueuePage;
