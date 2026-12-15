/*
  Agent Activity: every agent in the registry with its status, and the log of what the agents did
  (GET /api/activity). The Brain reads the same log, so it can answer "what did the agents do?".
*/
import React from "react";
import { Link } from "react-router-dom";
import { Activity as ActivityIcon, Check as CheckIcon, RefreshCw as RefreshIcon } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Section, StatStrip } from "../../components/ui.jsx";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { useAgentSetup } from "../../lib/agentSetup.js";
import { TOOL_LABELS, ago, useShared } from "../../lib/brain.js";

const KIND_LABEL = { ask: "Answered", action: "Action" };

/** Registry row → the shape AgentAvatar expects. */
const asAvatar = (a) => ({
  id: a.key,
  name: a.name,
  kind: a.kind === "head" ? "coordinator" : "agent",
  pod: a.kind === "assistant" ? "Assistants" : "Specialists",
  status: a.status === "live" ? "Working" : "Not deployed",
});

function AgentQueuePage() {
  const { agents } = useAgentSetup();
  const log = useShared("activity", 300);
  const [filter, setFilter] = React.useState("all");
  const names = Object.fromEntries(agents.map((a) => [a.key, a.name]));
  const live = agents.filter((a) => a.status === "live");
  const rows = filter === "all" ? log.data : log.data.filter((r) => r.agent === filter);
  const spent = log.data.reduce((sum, r) => sum + (r.cost_usd ?? 0), 0);
  const failed = log.data.filter((r) => r.status !== "ok").length;

  return <React.Fragment>
    <PageHeader
      title="Agent Activity"
      sub="Each agent's status and what it did. Actions agents propose wait in the Approval Center."
      actions={<>
        {!log.cloud && <button type="button" className="btn" onClick={log.reload}><RefreshIcon size={14} />Refresh</button>}
        <Link to="/dashboard/approvals?view=agents" className="btn-primary"><CheckIcon size={14} />Approval Center</Link>
      </>}
    />
    <StatStrip items={[
      { label: "Agents", value: agents.length },
      { label: "Live", value: live.length, tone: live.length ? "good" : undefined },
      { label: "Actions logged", value: log.data.length },
      { label: "Failed", value: failed, tone: failed ? "bad" : undefined },
      { label: "Claude spend", value: `$${spent.toFixed(2)}` },
    ]} />

    <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)] items-start">
      <Panel title="Agents" sub={`${agents.length} in the registry · pick one to filter`} flush>
        <ul className="divide-y divide-line">
          {agents.map((a) => {
            const count = log.data.filter((r) => r.agent === a.key).length;
            const isLive = a.status === "live";
            return (
              <li key={a.key}>
                <button
                  type="button"
                  onClick={() => setFilter(filter === a.key ? "all" : a.key)}
                  aria-pressed={filter === a.key}
                  className={`w-full text-left flex items-center gap-3 px-4 py-2.5 transition-colors ${filter === a.key ? "bg-accent/10" : "hover:bg-muted/60"}`}
                >
                  <AgentAvatar agent={asAvatar(a)} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-medium text-ink truncate">{a.name}</span>
                    <span className="block text-[12px] text-sub truncate" title={a.role}>{count ? `${count} logged` : a.role}</span>
                  </span>
                  <Badge tone={isLive ? "good" : "neutral"}>{isLive ? "Live" : "Planned"}</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>
      <Section
        title={filter === "all" ? "Activity log" : `Activity log · ${names[filter] ?? filter}`}
        action={filter !== "all" && <button type="button" className="btn !py-1 !text-xs" onClick={() => setFilter("all")}>Show all</button>}
        className="!mt-0"
      >
        <Panel flush>
          {log.state === "offline" ? (
            <EmptyState icon={ActivityIcon} title="Backend offline">Start the backend to see what the agents did.</EmptyState>
          ) : rows.length === 0 ? (
            <EmptyState icon={ActivityIcon} title="No agent activity yet">
              Every question the Brain answers and every action you approve is logged here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map((r) => (
                <li key={r.id} className="px-4 py-3 flex items-start gap-3">
                  <span className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${r.status === "ok" ? "bg-emerald-500" : "bg-red-500"}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-sub">
                      <span className="font-medium text-ink">{names[r.agent] ?? r.agent}</span>
                      <Badge tone={r.kind === "action" ? "brand" : "neutral"}>{KIND_LABEL[r.kind] ?? r.kind}</Badge>
                      <span>{ago(r.ended)}</span>
                      {r.cost_usd != null && <span>· ${r.cost_usd.toFixed(3)}</span>}
                    </div>
                    <p className="text-[13.5px] text-ink mt-0.5 break-words">{r.summary}</p>
                    {r.error && <p className="text-[12.5px] text-red-600 mt-0.5">Failed: {r.error}</p>}
                    {r.tools?.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {[...new Set(r.tools.map((t) => TOOL_LABELS[t] ?? t))].map((t) => (
                          <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[11.5px] text-sub">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </Section>
    </div>
  </React.Fragment>;
}

export { AgentQueuePage };
export default AgentQueuePage;
