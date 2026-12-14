/*
  Team Overview: every agent in the registry at a glance (role, status, model, skills),
  the org chart, and a sortable table. Configuration lives in Agent Setup.
*/
import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity as ActivityIcon, Bot as BotIcon, ListChecks as ListChecksIcon, Puzzle as PuzzleIcon, Settings2 as Settings2Icon, Wrench as WrenchIcon } from "lucide-react";
import { TeamOrgChart } from "../../components/agents/TeamOrgChart.jsx";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Ft as StatStrip, Hp as StatusBadge, Je as PageHeader, _Component48 as DataTable, _Component9 as Badge } from "../../components/shared.jsx";
import { Ev, Tn, Yl, va } from "../../lib/core.js";
import { useAgentSetup } from "../../lib/agentSetup.js";

function AgentCard({ agent, live }) {
  const navigate = useNavigate();
  const open = (section) => navigate(`/agents/setup?agent=${agent.id}${section ? `&section=${section}` : ""}`);
  return (
    <div className="card p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <AgentAvatar agent={agent} size="sm" />
          <div className="min-w-0">
            <div className="font-semibold truncate">{agent.name}</div>
            <div className="text-xs text-sub truncate">{agent.role}</div>
          </div>
        </div>
        <StatusBadge s={agent.status} />
      </div>
      <p className="text-sm text-sub mt-2 line-clamp-2 flex-1">{agent.description}</p>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-xs">
        <span className="text-sub inline-flex items-center gap-1"><BotIcon size={12} />Model</span>
        <span className="truncate font-mono">{agent.model}</span>
        <span className="text-sub inline-flex items-center gap-1"><WrenchIcon size={12} />Tools</span>
        <span className="num">{live?.tools.length ?? agent.tools.length}</span>
        <span className="text-sub inline-flex items-center gap-1"><PuzzleIcon size={12} />Skills</span>
        <span className="num">{live?.skills.length ?? agent.skills.length}</span>
        <span className="text-sub inline-flex items-center gap-1"><ListChecksIcon size={12} />Tasks</span>
        <span className="num">{agent.responsibilities.length}</span>
      </div>
      {(live?.prompt_edited || live?.skills.some((s) => s.uploaded)) && (
        <div className="mt-2 flex gap-1.5">
          {live.prompt_edited && <Badge tone="brand">Behavior edited</Badge>}
          {live.skills.some((s) => s.uploaded) && <Badge tone="brand">Uploaded skills</Badge>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-1 mt-3">
        <button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={() => open()}><Settings2Icon size={13} />Configure</button>
        <button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={() => open("tools")}><WrenchIcon size={13} />Tools</button>
      </div>
    </div>
  );
}

function AgentsPage() {
  const navigate = useNavigate();
  const [pod, setPod] = React.useState("All");
  const { agents: liveAgents } = useAgentSetup();
  const liveByKey = Object.fromEntries(liveAgents.map((a) => [a.key, a]));
  const team = [Yl, ...va].filter(Boolean);
  const notDeployed = team.filter((a) => a.status === "Not deployed").length;
  return (
    <React.Fragment>
      <PageHeader
        title="Team Overview"
        sub="Every email agent at a glance: role, status, tools and skills."
        actions={<React.Fragment>
          <Link to="/agents/setup" className="btn"><Settings2Icon size={14} />Agent setup</Link>
          <Link to="/dashboard/approvals?view=agents" className="btn">Approval Center</Link>
          <Link to="/agents/activity" className="btn-primary"><ActivityIcon size={14} />Agent activity</Link>
        </React.Fragment>}
      />
      <StatStrip items={[
        { label: "Agents", value: team.length },
        { label: "Deployed", value: team.length - notDeployed, tone: "good" },
        { label: "Not deployed", value: notDeployed, hint: "designed, not running yet" },
      ]} />
      {Yl && <TeamOrgChart coordinator={Yl} specialists={va} pods={Ev} nodesById={Tn} />}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className="font-display font-semibold mr-2">Agents</h2>
        <div className="seg" role="group" aria-label="Filter agents by group">
          {["All", ...Ev].map((p) => <button type="button" onClick={() => setPod(p)} className="seg-item" aria-pressed={pod === p} key={p}>{p === "All" ? "All" : p}</button>)}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {team.filter((a) => pod === "All" || a.pod === pod || a.kind === "coordinator").map((a) => <AgentCard agent={a} live={liveByKey[a.id]} key={a.id} />)}
      </div>
      <h2 className="text-[17px] font-semibold text-head mt-8 mb-3">All agents</h2>
      <DataTable
        id="agent-table"
        rows={team}
        initialSort={{ key: "name", dir: "asc" }}
        onRow={(a) => navigate(`/agents/setup?agent=${a.id}`)}
        search={(a) => `${a.name} ${a.role}`}
        searchPlaceholder="Search agents"
        cols={[
          { key: "name", label: "Agent", sort: (a) => a.name, render: (a) => <div className="min-w-[180px]"><div className="font-semibold text-head">{a.name}</div><div className="text-xs text-sub truncate max-w-[260px]">{a.role}</div></div> },
          { key: "status", label: "Status", sort: (a) => a.status, render: (a) => <StatusBadge s={a.status} /> },
          { key: "tools", label: "Tools", align: "right", sort: (a) => a.tools.length, render: (a) => a.tools.length },
          { key: "skills", label: "Skills", align: "right", sort: (a) => (liveByKey[a.id] ?? a).skills.length, render: (a) => (liveByKey[a.id] ?? a).skills.length },
          { key: "model", label: "Model", render: (a) => <span className="text-xs text-sub whitespace-nowrap">{a.model}</span> },
        ]}
      />
    </React.Fragment>
  );
}

export { AgentsPage };
export default AgentsPage;
