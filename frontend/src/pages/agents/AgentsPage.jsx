import React from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Activity as ActivityIcon, Bot as BotIcon, CircleCheck as CircleCheckIcon, Clock as ClockIcon, FileText as FileTextIcon, ListTodo as ListTodoIcon, MessageSquare as MessageSquareIcon, Puzzle as PuzzleIcon, Settings2 as Settings2Icon } from "lucide-react";
import { TeamOrgChart } from "../../components/agents/TeamOrgChart.jsx";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Ft, Hp, Je, RL, _Component48, _Component9 } from "../../components/shared.jsx";
import { Bj } from "../../data/seed.js";
import { B1, Ev, Tn, Yl, Zr, va } from "../../lib/core.js";

function AgentCard({
  n: e,
  onChat: t
}) {
  const n = useNavigate();
  const r = B1(e.id);
  return <div className="card p-4 flex flex-col"><div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2 min-w-0"><AgentAvatar agent={e} size="sm" /><div className="min-w-0"><div className="font-semibold truncate">{r.merged.name ?? e.name}</div><div className="text-xs text-sub truncate">{e.role}</div></div></div><Hp s={e.status} /></div><p className="text-sm text-sub mt-2 line-clamp-2 flex-1">{e.description}</p><div className="grid grid-cols-2 gap-x-3 gap-y-1.5 mt-3 text-xs"><span className="text-sub inline-flex items-center gap-1"><BotIcon size={12} />Model</span><span className="truncate font-mono">{r.merged.model ?? e.model}</span><span className="text-sub inline-flex items-center gap-1"><CircleCheckIcon size={12} />Completed</span><span className="num">{e.completed}</span><span className="text-sub inline-flex items-center gap-1"><ListTodoIcon size={12} />Active</span><span className="num">{e.active}</span><span className="text-sub inline-flex items-center gap-1"><PuzzleIcon size={12} />Skills</span><span className="num">{e.skills.length}</span><span className="text-sub inline-flex items-center gap-1"><ClockIcon size={12} />Last active</span><span>{e.lastActive}</span></div>{r.customized && <div className="mt-2"><_Component9 tone="brand">Customized</_Component9></div>}<div className="grid grid-cols-4 gap-1 mt-3"><button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={t}><MessageSquareIcon size={13} />Chat</button><button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={() => n(`/agents/${e.id}?tab=activity`)}><ActivityIcon size={13} />Logs</button><button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={() => n(`/agents/${e.id}`)}><FileTextIcon size={13} />Details</button><button className="btn !px-1 !py-1 !text-[11px] justify-center" onClick={() => n(`/settings/agents?agent=${e.id}`)}><Settings2Icon size={13} />Configure</button></div></div>;
}

function AgentsPage() {
  const e = useNavigate();
  const [t, n] = React.useState(null);
  const [r, a] = React.useState("All");
  const s = Bj.filter(l => l.kind === "job");
  const o = l => va.filter(c => c.status === l).length;
  return <React.Fragment><Je title="Team Overview" sub="Every email agent: its role, status and performance. The coordinator delegates to email specialists, which delegate to sub-agents and the real scheduled jobs." actions={<React.Fragment><Link to="/settings/agents" className="btn"><Settings2Icon size={14} />Agent settings</Link><Link to="/dashboard/approvals?view=agents" className="btn">Approval Center</Link><Link to="/agents/activity" className="btn-primary"><ActivityIcon size={14} />Agent activity</Link></React.Fragment>} /><Ft items={[{
      label: "Specialists",
      value: va.length
    }, {
      label: "Working now",
      value: o("Working"),
      hint: "ran a live job in 24 h",
      tone: "good"
    }, {
      label: "Idle",
      value: o("Idle"),
      hint: "live, waiting for schedule"
    }, {
      label: "Not deployed",
      value: o("Not deployed"),
      hint: "designed, not running"
    }, {
      label: "Live jobs",
      value: s.filter(l => {
        var c;
        if ((c = l.job) == null) {
          return undefined;
        } else {
          return c.enabled;
        }
      }).length
    }, {
      label: "Tasks completed",
      value: va.reduce((l, c) => l + c.completed, 0)
    }, {
      label: "Tasks active",
      value: va.reduce((l, c) => l + c.active, 0)
    }]} /><TeamOrgChart coordinator={Yl} specialists={va} pods={Ev} nodesById={Tn} liveJobCount={Bj.filter(c => c.kind === "job").length} /><div className="flex flex-wrap items-center gap-2 mb-3"><h2 className="font-display font-semibold mr-2">Agents</h2><div className="seg" role="group" aria-label="Filter agents by pod">{["All", ...Ev].map(l => <button type="button" onClick={() => a(l)} className="seg-item" aria-pressed={r === l} key={l}>{l === "All" ? "All pods" : l}</button>)}</div></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">{[Yl, ...va].filter(l => r === "All" || l.pod === r || l.kind === "coordinator").map(l => <AgentCard n={l} onChat={() => n(l)} key={l.id} />)}</div><h2 className="text-[17px] font-semibold text-head mt-8 mb-3">Performance by department</h2><_Component48 id="agent-perf" rows={va} initialSort={{
      key: "dept",
      dir: "asc"
    }} onRow={l => e(`/agents/${l.id}`)} search={l => {
      var c;
      return `${l.name} ${l.role} ${((c = Zr[l.department]) == null ? undefined : c.name) ?? ""} `;
    }} searchPlaceholder="Search agents" cols={[{
      key: "name",
      label: "Agent",
      sort: l => l.name,
      render: l => <div className="min-w-[180px]"><div className="font-semibold text-head">{l.name}</div><div className="text-xs text-sub truncate max-w-[260px]">{l.role}</div></div>
    }, {
      key: "dept",
      label: "Department",
      sort: l => {
        var c;
        return ((c = Zr[l.department]) == null ? undefined : c.name) ?? "";
      },
      render: l => {
        var c;
        return <span className="whitespace-nowrap">{((c = Zr[l.department]) == null ? undefined : c.name) ?? "—"}</span>;
      }
    }, {
      key: "status",
      label: "Status",
      sort: l => l.status,
      render: l => <Hp s={l.status} />
    }, {
      key: "done",
      label: "Completed",
      align: "right",
      sort: l => l.completed,
      render: l => l.completed
    }, {
      key: "active",
      label: "Active",
      align: "right",
      sort: l => l.active,
      render: l => l.active
    }, {
      key: "model",
      label: "Model",
      render: l => <span className="text-xs text-sub whitespace-nowrap">{l.model}</span>
    }, {
      key: "last",
      label: "Last active",
      sort: l => l.lastActive,
      render: l => <span className="text-xs text-sub whitespace-nowrap">{l.lastActive}</span>
    }]} /><h2 className="font-display font-semibold mt-6 mb-3">Live scheduled jobs</h2><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{s.map(l => <AgentCard n={l} onChat={() => n(l)} key={l.id} />)}</div>{t && <RL n={t} onClose={() => n(null)} />}</React.Fragment>;
}

export { AgentsPage };
export default AgentsPage;
