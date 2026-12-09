import React from "react";
import { Link } from "react-router-dom";
import { ChevronRight as ChevronRightIcon } from "lucide-react";
import { TD } from "../../components/shared.jsx";
import { HealthRing as Pv, PageHeader as Je, Section, StatStrip } from "../../components/ui.jsx";
import { Kj, ir } from "../../lib/core.js";

function DepartmentsPage() {
  const e = Kj();
  return <React.Fragment><Je title="Departments" sub="F&F runs as eight departments. Each has its owners, agents, KPIs, open work, problems and decisions, plus a link to the section where its work happens." /><StatStrip items={[{
      label: "Departments",
      value: e.length
    }, {
      label: "Average health",
      value: e.length ? Math.round(e.reduce((t, n) => t + n.health, 0) / e.length) : 0
    }, {
      label: "Below 55 health",
      value: e.filter(t => t.health < 55).length,
      tone: e.some(t => t.health < 55) ? "bad" : "good"
    }, {
      label: "Open problems",
      value: e.reduce((t, n) => t + n.problems.length, 0)
    }]} /><Section title="All departments" sub="Open a department for its owners, agents, KPIs and open work."><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{e.map(t => {
        var n;
        return <Link to={`/departments/${t.id}`} className="card p-5 hover:-translate-y-0.5 transition-transform duration-300 group flex flex-col min-w-0" data-dept={t.id} key={t.id}><div className="flex items-start justify-between gap-2"><div className="h-10 w-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center"><TD name={t.icon} size={19} /></div><Pv value={t.health} size={42} /></div><div className="mt-4 font-semibold text-[15px] text-ink truncate" title={t.name}>{t.name}</div><div className="text-xs text-sub truncate">{t.genericName}</div><p className="text-sm text-sub mt-3 line-clamp-3 flex-1" title={(n = t.problems[0]) == null ? undefined : n.text}>{(n = t.problems[0]) == null ? "No open problems." : n.text}</p><div className="flex items-center justify-between mt-4 pt-3 border-t border-line"><div className="flex -space-x-1.5">{t.owners.slice(0, 4).map(r => <span className="ring-2 ring-panel rounded-full inline-flex" key={r}><Fme id={r} /></span>)}</div><span className="text-xs font-medium text-accent inline-flex items-center gap-1">Open <ChevronRightIcon size={13} /></span></div></Link>;
      })}</div></Section></React.Fragment>;
}

function Fme({
  id: e
}) {
  const t = ir[e];
  const n = [...((t == null ? undefined : t.name) ?? e)].reduce((r, a) => r + a.charCodeAt(0), 0) % 360;
  return <span title={t == null ? undefined : t.name} className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[9px] font-semibold text-white" style={{
    background: `hsl(${n} 55% 48%)`
  }}>{t == null ? undefined : t.name.split(" ").map(r => r[0]).join("").slice(0, 2)}</span>;
}

export { DepartmentsPage };
export default DepartmentsPage;
