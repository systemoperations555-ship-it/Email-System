import React from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, Bot, ChevronRight, CircleCheck, ClipboardList, MessageSquare, TriangleAlert } from "lucide-react";
import { ED, G0, TD, _Component14 as RefChip, _Component17 as PersonName } from "../../components/shared.jsx";
import { Badge, EmptyState, HealthRing, MetricCard, MetricGrid, PageHeader, Panel, ProvBadge, Section } from "../../components/ui.jsx";
import { Hu as recommendations, ch as decisions, xn as agents, yn as tasks } from "../../data/seed.js";
import { Kj, Xi, Zr, _D, _g, _o, ir, yr } from "../../lib/core.js";

function OpenWorkTable({ list }) {
  const { open } = Xi();
  return <div className="overflow-x-auto scroll-thin">
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-sub border-y border-line bg-muted/60">
          {["Task", "Priority", "Status", "Owner", "Due", "Department"].map(h => <th className="h-9 px-4 font-medium whitespace-nowrap first:pl-5" key={h}>{h}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {list.map(t => (
          <tr className="hover:bg-muted/70 cursor-pointer" onClick={() => open({ kind: "task", id: t.id, label: t.title })} key={t.id}>
            <td className="py-3 pl-5 pr-4 min-w-[240px]">
              <div className="font-medium">{t.title}</div>
              {t.blocker && <div className="text-xs text-danger mt-0.5">Blocked: {t.blocker}</div>}
              {t.blockedBy?.length ? <div className="text-xs text-sub mt-0.5">Depends on: {t.blockedBy.map(id => tasks.find(x => x.id === id)?.title).join(", ")}</div> : null}
            </td>
            <td className="py-3 px-4"><G0 p={t.priority} /></td>
            <td className="py-3 px-4 whitespace-nowrap"><Badge tone={yr(t.status)}>{t.status}</Badge></td>
            <td className="py-3 px-4 whitespace-nowrap">{t.assigneeType === "agent"
              ? <span className="text-sm inline-flex items-center gap-1"><Bot size={13} className="shrink-0 text-sub" />{agents.find(a => a.id === t.assignee)?.name}</span>
              : <PersonName id={t.assignee} />}</td>
            <td className="py-3 px-4 whitespace-nowrap num">{t.due.slice(5)}</td>
            <td className="py-3 px-4 whitespace-nowrap text-sub">{Zr[t.department]?.name}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>;
}

function DepartmentDetailPage() {
  const { id } = useParams();
  const dept = Kj().find(d => d.id === Zr[id ?? ""]?.id);
  const [question, setQuestion] = React.useState("");
  const [answer, setAnswer] = React.useState(null);

  if (!dept) {
    return <React.Fragment>
      <PageHeader title="Department" />
      <div className="card"><EmptyState icon={TriangleAlert} title="Department not found" action={<Link className="btn" to="/departments">Back to Departments</Link>} /></div>
    </React.Fragment>;
  }

  const openWork = tasks.filter(t => _o(t.department) === dept.id);
  const deptAgents = agents.filter(a => _o(a.department) === dept.id);
  const recs = recommendations.filter(r => _o(r.department) === dept.id);
  const deptDecisions = decisions.filter(d => _o(d.department) === dept.id);

  return <React.Fragment>
    <PageHeader
      title={<span className="inline-flex items-center gap-2 flex-wrap">{dept.name}{dept.status === "planned" && <Badge>Planned</Badge>}</span>}
      sub={<>{dept.genericName} · {dept.mission}</>}
      actions={<>
        <Link to="/departments" className="btn"><ArrowLeft size={14} />Departments</Link>
        {dept.workspace && <Link to={dept.workspace} className="btn-primary"><ArrowUpRight size={15} />Open {dept.name} workspace</Link>}
      </>}
    />

    <div className="grid gap-3 grid-cols-1 sm:grid-cols-[auto_1fr] items-stretch">
      <div className="card metric items-center justify-center !min-h-0 px-6">
        <HealthRing value={dept.health} size={64} />
        <span className="text-xs text-sub">Health</span>
      </div>
      <MetricGrid cols={Math.min(4, Math.max(2, dept.kpis.length))}>
        {dept.kpis.map(k => <MetricCard key={k.label} label={k.label} value={k.value} prov={k.prov} hint={k.target ? `Target ${k.target}` : undefined} />)}
      </MetricGrid>
    </div>

    <div className="grid gap-4 lg:grid-cols-3 mt-8 items-start">
      <div className="lg:col-span-2 min-w-0">
        <Section title="Current problems">
          <Panel flush>
            {dept.problems.length ? (
              <ul className="divide-y divide-line">
                {dept.problems.map((p, i) => (
                  <li className="flex gap-3 items-start text-sm px-5 py-3.5" key={i}>
                    <TriangleAlert size={16} className="text-warning shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <span>{p.text}</span> <ProvBadge prov={p.prov} compact />
                      {p.refs?.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2">{p.refs.map((r, j) => <RefChip r={r} key={j} />)}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={CircleCheck} title="No open problems" />}
          </Panel>
        </Section>

        <Section title="Open work" sub={`${openWork.length} task${openWork.length === 1 ? "" : "s"}`}>
          <Panel flush>
            {openWork.length ? <OpenWorkTable list={openWork} /> : <EmptyState icon={ClipboardList} title="No open tasks" />}
          </Panel>
        </Section>

        {recs.length > 0 && <Section title="Recommendations">
          <Panel>{recs.map(r => <ED r={r} compact={true} key={r.id} />)}</Panel>
        </Section>}

        <Section title="Ask this department" sub="Scoped to this department’s knowledge, tasks and conversations">
          <Panel>
            <form className="flex gap-2" onSubmit={ev => {
              ev.preventDefault();
              if (question.trim()) setAnswer(_D(`${question} ${dept.name}`));
            }}>
              <input value={question} onChange={ev => setQuestion(ev.target.value)} placeholder={`e.g. What’s blocking ${dept.name}?`} aria-label="Question" className="input flex-1" />
              <button className="btn-primary"><MessageSquare size={14} />Ask</button>
            </form>
            {answer && <div className="mt-4 pt-4 border-t border-line text-sm space-y-2">
              <div className="font-semibold">{answer.title}</div>
              {answer.blocks.map((b, i) => b.type === "bullets"
                ? <ul className="space-y-1" key={i}>{b.items.map((it, j) => <li className="flex gap-2" key={j}>{it.prov && <ProvBadge prov={it.prov} compact />}<span>{it.text}</span></li>)}</ul>
                : b.type === "p" ? <p key={i}>{b.text}</p> : null)}
              <div className="flex flex-wrap gap-1.5">{answer.refs.map((r, i) => <RefChip r={r} key={i} />)}</div>
            </div>}
          </Panel>
        </Section>
      </div>

      <Section title="About" className="min-w-0"><div className="space-y-4">
        <Panel title="Owners" action={<ProvBadge prov={dept.ownersProv} />} flush>
          <ul className="divide-y divide-line">
            {dept.owners.map(o => (
              <li className="flex items-center justify-between gap-2 px-5 py-2.5" key={o}>
                <PersonName id={o} />
                <span className="text-xs text-sub truncate">{ir[o]?.role.split("·")[0]}</span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Agents & subagents">
          <div className="space-y-3">
            {dept.agents.map(a => (
              <div key={a.name}>
                <div className="flex items-center gap-2 text-sm font-medium"><Bot size={15} className="text-accent" />{a.name}</div>
                <ul className="mt-1 ml-6 text-sm text-sub space-y-0.5 list-disc">{a.subagents.map(s => <li key={s}>{s}</li>)}</ul>
              </div>
            ))}
          </div>
          {deptAgents.length > 0 && <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-line">{deptAgents.map(a => <RefChip r={{ kind: "agent", id: a.id, label: `${a.name} · ${a.status}` }} key={a.id} />)}</div>}
        </Panel>

        <Panel title="Responsibilities">
          <ul className="text-sm space-y-1 list-disc pl-4">{dept.responsibilities.map(r => <li key={r}>{r}</li>)}</ul>
        </Panel>

        <Panel title="Workflows" action={<Link to="/workflows" className="text-xs font-medium text-accent inline-flex items-center gap-0.5">Flow map<ChevronRight size={13} /></Link>}>
          <div className="flex flex-wrap gap-1.5">{dept.workflows.map(w => <Badge key={w}>{w}</Badge>)}</div>
        </Panel>

        <Panel title="Knowledge & SOPs">
          {dept.knowledge.length
            ? <div className="flex flex-wrap gap-1.5">{dept.knowledge.map(k => <RefChip r={{ kind: "doc", id: k, label: _g[k]?.title ?? k }} key={k} />)}</div>
            : <p className="text-sm text-sub">No documents ingested yet.</p>}
        </Panel>

        <Panel title="Pending decisions" flush>
          {dept.pendingDecisions.length ? (
            <ul className="divide-y divide-line">
              {dept.pendingDecisions.map(d => <li className="flex justify-between items-center gap-2 text-sm px-5 py-2.5" key={d}><span>{d}</span><button className="btn !py-1 !text-xs shrink-0">Decide</button></li>)}
            </ul>
          ) : <p className="px-5 pb-4 text-sm text-sub">No pending decisions.</p>}
          {deptDecisions.length > 0 && <div className="px-5 py-3 border-t border-line">
            <div className="text-xs font-medium text-sub mb-1.5">Decision history</div>
            <div className="flex flex-wrap gap-1.5">{deptDecisions.map(d => <RefChip r={{ kind: "decision", id: d.id, label: `${d.date}: ${d.title.slice(0, 40)}…` }} key={d.id} />)}</div>
          </div>}
        </Panel>
      </div></Section>
    </div>
  </React.Fragment>;
}

export { DepartmentDetailPage };
export default DepartmentDetailPage;
