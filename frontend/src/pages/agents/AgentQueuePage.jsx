import React from "react";
import { CircleAlert as CircleAlertIcon, Clock as ClockIcon, Bot as BotIcon, Check as CheckIcon, CircleCheck as CircleCheckIcon, Power as PowerIcon } from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, ProvBadge, Section, StatStrip, Tabs } from "../../components/ui.jsx";
import { Rj as allJobs, wa as allActions, xn as allAgents, yn as allTasks } from "../../data/seed.js";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Xi, Zr, yr } from "../../lib/core.js";

/* Email-only app: show the email agents and their work only. */
const EMAIL_AGENT_IDS = new Set(["orchestrator", "reply", "followup", "campaign", "deliver", "guardian", "reporting"]);
const agents = allAgents.filter(a => EMAIL_AGENT_IDS.has(a.id));
const agentNames = new Set(agents.map(a => a.name));
const actions = allActions.filter(a => EMAIL_AGENT_IDS.has(a.agent));
const jobs = allJobs.filter(j => EMAIL_AGENT_IDS.has(j.owner));
const tasks = allTasks.filter(t => EMAIL_AGENT_IDS.has(t.assignee) || t.history.some(h => agentNames.has(h.who)));

const LEVELS = {
  L0: "Observe & alert",
  L1: "Draft → one-click approval",
  L2: "Act, notify, undo",
  L3: "Act silently"
};

const CHAIN = [["reply.received", "Reply Classifier: “Interested, asks which VCs” (0.95)"], ["guardian.check", "Not already registered; under contact cap ✓"], ["draft.created", "Reply drafted with the VC lineup and event link (L1)"], ["draft.approved", "Approved in the Approval Center, sent from the same inbox"], ["pipeline.moved", "Lead moved to Interested"], ["followup.scheduled", "Follow-Up agent: nudge in 2 days if no registration"], ["deliverability.checked", "Deliverability: inbox bounce under 2% ✓"], ["brief.compiled", "Reporting: included in tomorrow’s email brief"]];

const agentName = id => agents.find(a => a.id === id)?.name;

const STATUS_TONE = { Running: "good", Idle: "neutral", Shadow: "brand", Planned: "warn" };
const RUN_TONE = { succeeded: "good", failed: "bad", running: "brand" };
const fmtRun = (iso) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");

/** Live monitor: who is running, scheduled job execution status, and the latest actions. */
function LiveMonitor({ decided, open }) {
  const counts = ["Running", "Shadow", "Idle", "Planned"].map(s => [s, agents.filter(a => a.status === s).length]);
  const busiest = [...agents].sort((a, b) => b.actionsToday - a.actionsToday).slice(0, 6);
  return <Section title="Live now" sub="Agent status, scheduled job runs and the most recent actions" action={<ProvBadge prov="sample" />}>
    <div className="flex flex-wrap gap-2 mb-4">
      {counts.map(([s, n]) => <span className="chip border-line bg-muted text-[13px] gap-2" key={s}><span className={"h-2 w-2 rounded-full " + (s === "Shadow" ? "bg-accent" : s === "Idle" ? "bg-sub/50" : "")} style={s === "Running" ? { background: "var(--success)" } : s === "Planned" ? { background: "var(--warning)" } : undefined} aria-hidden="true" /><b className="num">{n}</b> {s.toLowerCase()}</span>)}
    </div>
    <div className="grid gap-4 xl:grid-cols-3 items-start">
      <Panel title="Most active today" sub="Actions taken since midnight" flush>
        <ul className="divide-y divide-line">
          {busiest.map(a => <li key={a.id}><button className="w-full text-left flex items-center gap-3 px-5 py-2.5 hover:bg-muted/60 transition-colors" onClick={() => open({ kind: "agent", id: a.id, label: a.name })}>
            <AgentAvatar agent={a} size="sm" />
            <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium text-ink truncate">{a.name}</span><span className="block text-[12px] text-sub truncate">{a.triggers}</span></span>
            <span className="text-right shrink-0"><span className="block num text-[15px] font-semibold text-ink">{a.actionsToday}</span><Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge></span>
          </button></li>)}
        </ul>
      </Panel>
      <Panel title="Scheduled jobs" sub="Last run result and next run" flush>
        {jobs.length ? <ul className="divide-y divide-line">
          {jobs.map(j => <li className="px-5 py-3" key={j.triggerId}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-medium text-ink truncate" title={j.name}>{j.name}</span>
              {j.enabled ? <Badge tone={RUN_TONE[j.lastRun?.status] ?? "neutral"}>{j.lastRun?.status ?? "never run"}</Badge> : <Badge>paused</Badge>}
            </div>
            <div className="text-[12px] text-sub mt-0.5 flex flex-wrap gap-x-3"><span>{j.scheduleHuman}</span><span className="inline-flex items-center gap-1"><ClockIcon size={11} />last {fmtRun(j.lastRun?.at)}</span><span>next {fmtRun(j.nextRun)}</span></div>
          </li>)}
        </ul> : <EmptyState icon={ClockIcon} title="No scheduled jobs" />}
      </Panel>
      <Panel title="Recent actions" sub="Newest first" flush>
        <ul className="divide-y divide-line">
          {actions.slice(0, 7).map(a => <li key={a.id}><button className="w-full text-left px-5 py-2.5 hover:bg-muted/60 transition-colors" onClick={() => open({ kind: "recommendation", id: a.id, label: a.action })}>
            <div className="flex items-center gap-2 text-[12px] text-sub"><span className="num">{a.at}</span><span className="truncate">{agentName(a.agent)}</span><span className="ml-auto shrink-0"><Badge tone={yr(decided[a.id] ?? a.state)}>{decided[a.id] ?? a.state}</Badge></span></div>
            <div className="text-[13.5px] text-ink mt-0.5 line-clamp-2">{a.risk === "high" && <CircleAlertIcon size={13} className="inline text-danger mr-1 -mt-0.5" />}{a.action}</div>
          </button></li>)}
        </ul>
      </Panel>
    </div>
  </Section>;
}

/** Per-agent monitor: pick an agent, see its status, recent actions, tasks and run history. */
function AgentMonitor({ open }) {
  const [selectedId, setSelectedId] = React.useState(() => {
    // Open on the agent with the most logged actions, so the first view has something to show.
    const logged = (id) => actions.filter(x => x.agent === id).length;
    return [...agents].sort((a, b) => logged(b.id) - logged(a.id) || b.actionsToday - a.actionsToday)[0]?.id;
  });
  const [pod, setPod] = React.useState("All");
  const pods = ["All", ...Array.from(new Set(agents.map(a => a.pod)))];
  const list = agents.filter(a => pod === "All" || a.pod === pod);
  const agent = list.find(a => a.id === selectedId) ?? list[0];
  if (!agent) return null;
  const agentActions = actions.filter(a => a.agent === agent.id);
  const agentTasks = tasks.filter(t => t.assignee === agent.id || t.history.some(h => h.who === agent.name));
  const agentJobs = jobs.filter(j => j.owner === agent.id);
  return <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)] items-start">
    <Panel title="Agents" sub={`${list.length} agents`} action={<select className="ctl !h-8 !text-[13px]" value={pod} onChange={e => setPod(e.target.value)} aria-label="Pod">{pods.map(p => <option key={p}>{p}</option>)}</select>} flush>
      <ul className="divide-y divide-line max-h-[680px] overflow-y-auto scroll-thin">
        {list.map(a => <li key={a.id}><button type="button" onClick={() => setSelectedId(a.id)} aria-current={a.id === agent.id} className={"w-full text-left flex items-center gap-3 px-4 py-2.5 transition-colors " + (a.id === agent.id ? "bg-accent/10" : "hover:bg-muted/60")}>
          <AgentAvatar agent={a} size="sm" />
          <span className="min-w-0 flex-1"><span className={"block text-[13.5px] truncate " + (a.id === agent.id ? "font-semibold text-accent" : "font-medium text-ink")}>{a.name}</span><span className="block text-[12px] text-sub truncate">{a.pod} · {a.actionsToday} actions today</span></span>
          <Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge>
        </button></li>)}
      </ul>
    </Panel>
    <div className="grid gap-4 min-w-0">
      <section className="card p-5">
        <div className="flex flex-wrap items-start gap-4">
          <AgentAvatar agent={agent} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="text-[18px] font-semibold text-ink">{agent.name}</h3><Badge tone={STATUS_TONE[agent.status]}>{agent.status}</Badge></div>
            <p className="text-[13.5px] text-sub mt-1">{agent.purpose}</p>
            <div className="text-[12.5px] text-sub mt-1.5">Runs on: <span className="text-ink">{agent.triggers}</span>{Zr[agent.department] ? ` · ${Zr[agent.department].name}` : ""}</div>
          </div>
          <a href={`#/agents/${agent.id}`} className="btn">Agent profile</a>
        </div>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-4">
          {[["Actions today", agent.actionsToday], ["Override rate", `${agent.overrideRate}%`], ["Cost today", `$${agent.costToday.toFixed(2)}`], ["Open tasks", agentTasks.filter(t => t.status !== "Done").length]].map(([k, v]) => <div className="rounded-[10px] bg-muted/70 px-3 py-2.5" key={k}><dt className="text-[12px] text-sub">{k}</dt><dd className="num text-[17px] font-semibold text-ink mt-0.5">{v}</dd></div>)}
        </dl>
      </section>
      <div className="grid gap-4 xl:grid-cols-2 items-start">
        <Panel title="Recent actions" sub="What this agent did or proposed" flush>
          {agentActions.length ? <ul className="divide-y divide-line">{agentActions.map(a => <li key={a.id}><button className="w-full text-left px-5 py-2.5 hover:bg-muted/60 transition-colors" onClick={() => open({ kind: "recommendation", id: a.id, label: a.action })}>
            <div className="flex items-center gap-2 text-[12px] text-sub"><span className="num">{a.at}</span><span>{a.level} · {a.risk} risk</span><span className="ml-auto"><Badge tone={yr(a.state)}>{a.state}</Badge></span></div>
            <div className="text-[13.5px] text-ink mt-0.5">{a.action}</div>
          </button></li>)}</ul> : <EmptyState icon={BotIcon} title="No actions logged">Actions appear here as the agent works.</EmptyState>}
        </Panel>
        <Panel title="Tasks" sub="Assigned to or worked on by this agent" flush>
          {agentTasks.length ? <ul className="divide-y divide-line">{agentTasks.map(t => <li key={t.id}><button className="w-full text-left px-5 py-2.5 hover:bg-muted/60 transition-colors" onClick={() => open({ kind: "task", id: t.id, label: t.title })}>
            <div className="flex items-center gap-2"><Badge tone={yr(t.status)}>{t.status}</Badge><span className="text-[13.5px] font-medium text-ink truncate flex-1" title={t.title}>{t.title}</span><span className="text-[12px] text-sub num shrink-0">{t.due}</span></div>
            <div className="text-[12px] text-sub mt-1 truncate">{t.history.slice(-1)[0]?.who}: {t.history.slice(-1)[0]?.what}</div>
          </button></li>)}</ul> : <EmptyState icon={CircleCheckIcon} title="No tasks">This agent has no tasks right now.</EmptyState>}
        </Panel>
      </div>
      <Panel title="Execution history" sub="Scheduled runs owned by this agent" flush>
        {agentJobs.length ? <ul className="divide-y divide-line">{agentJobs.map(j => <li className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1" key={j.triggerId}>
          <span className="text-[14px] font-medium text-ink min-w-0 flex-1 truncate" title={j.name}>{j.name}</span>
          <span className="text-[12px] text-sub">{j.scheduleHuman}</span>
          <span className="text-[12px] text-sub inline-flex items-center gap-1"><ClockIcon size={11} />last {fmtRun(j.lastRun?.at)}</span>
          <span className="text-[12px] text-sub">next {fmtRun(j.nextRun)}</span>
          {j.enabled ? <Badge tone={RUN_TONE[j.lastRun?.status] ?? "neutral"}>{j.lastRun?.status ?? "never run"}</Badge> : <Badge>paused</Badge>}
        </li>)}</ul> : <EmptyState icon={ClockIcon} title="No scheduled runs">This agent runs on triggers ({agent.triggers}), not on a schedule.</EmptyState>}
      </Panel>
    </div>
  </div>;
}

function AgentQueuePage() {
  const [tab, setTab] = React.useState("agents");
  const mode = tab;
  const [killed, setKilled] = React.useState(false);
  const decided = {};
  const { open } = Xi();

  const pods = Array.from(new Set(agents.map(a => a.pod)));
  const agentTasks = tasks.filter(t => t.assigneeType === "agent" || t.history.some(h => /agent|forecaster|classifier/i.test(h.who)));
  const ongoing = agentTasks.filter(t => t.status !== "Done");
  const done = agentTasks.filter(t => t.status === "Done");

  return <React.Fragment>
    <PageHeader
      title="Agent Activity"
      sub="What each agent is doing: current status, recent actions, tasks and run history. Agent approvals are handled in the Approval Center."
      actions={<>
        <button onClick={() => setKilled(k => !k)} aria-pressed={killed} className={killed ? "btn !text-white !border-transparent" : "btn"} style={killed ? { background: "var(--danger)" } : undefined}><PowerIcon size={14} />{killed ? "All outbound paused" : "Kill switch"}</button>
        <a href="#/dashboard/approvals?view=agents" className="btn-primary"><CheckIcon size={14} />Approval Center</a>
      </>}
    />
    <StatStrip prov="sample" items={[
      { label: "Running now", value: agents.filter(a => a.status === "Running").length, tone: "good" },
      { label: "Actions today", value: agents.reduce((s, a) => s + a.actionsToday, 0) },
      { label: "Ongoing tasks", value: ongoing.length, tone: "warn" },
      { label: "Completed tasks", value: done.length, tone: "good" },
      { label: "Avg override rate", value: `${Math.round(agents.reduce((s, a) => s + a.overrideRate, 0) / agents.length)}%` }
    ]} />
    <div className="mb-5"><Tabs value={tab} onChange={setTab} tabs={[
      { id: "agents", label: "By agent", count: agents.length },
      { id: "live", label: "Live overview" },
      { id: "log", label: "Activity log", count: actions.length },
      { id: "tasks", label: "Task history", count: agentTasks.length },
      { id: "roster", label: "Performance" },
      { id: "comms", label: "How agents connect" }
    ]} /></div>

    {mode === "agents" && <AgentMonitor open={open} />}
    {mode === "live" && <LiveMonitor decided={decided} open={open} />}

    {mode === "log" && <Section title="Activity log">
      <Panel flush>
        {actions.length ? <div className="overflow-x-auto scroll-thin">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-sub border-b border-line bg-muted/60">
              {["Time", "Agent", "Action", "Level", "State", "Risk"].map(h => <th className="h-10 px-4 first:pl-5 font-medium whitespace-nowrap" key={h}>{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-line">
              {actions.map(a => (
                <tr className="hover:bg-muted/70 cursor-pointer" onClick={() => open({ kind: "recommendation", id: a.id, label: a.action })} key={a.id}>
                  <td className="py-3 pl-5 pr-4 whitespace-nowrap text-sub num">{a.at}</td>
                  <td className="py-3 px-4 whitespace-nowrap">{agentName(a.agent)}</td>
                  <td className="py-3 px-4 min-w-[260px]">{a.action}</td>
                  <td className="py-3 px-4">{a.level}</td>
                  <td className="py-3 px-4 whitespace-nowrap"><Badge tone={yr(decided[a.id] ?? a.state)}>{decided[a.id] ?? a.state}</Badge></td>
                  <td className="py-3 px-4">{a.risk}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div> : <EmptyState title="No actions logged yet" />}
      </Panel>
    </Section>}

    {mode === "tasks" && <Section title="Task history">
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {[["Ongoing", ongoing], ["Completed", done]].map(([label, list]) => (
          <Panel title={label} sub={`${list.length} task${list.length === 1 ? "" : "s"}`} flush key={label}>
            {list.length ? <ul className="divide-y divide-line">
              {list.map(t => {
                const last = t.history.slice(-1)[0];
                return <li key={t.id}>
                  <button className="text-left w-full px-5 py-3 hover:bg-muted/70 transition-colors" onClick={() => open({ kind: "task", id: t.id, label: t.title })}>
                    <div className="flex items-center gap-2 min-w-0">
                      <Badge tone={yr(t.status)}>{t.status}</Badge>
                      <span className="text-sm font-medium flex-1 truncate" title={t.title}>{t.title}</span>
                      <span className="text-xs text-sub num shrink-0">{t.due}</span>
                    </div>
                    <div className="text-xs text-sub mt-1 truncate">{last?.who}: {last?.what}</div>
                  </button>
                </li>;
              })}
            </ul> : <p className="px-5 pb-4 text-sm text-sub">None.</p>}
          </Panel>
        ))}
      </div>
    </Section>}

    {mode === "roster" && <React.Fragment>
      {pods.map(pod => (
        <Section title={`${pod} pod`} key={pod}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {agents.filter(a => a.pod === pod).map(a => (
              <button onClick={() => open({ kind: "agent", id: a.id, label: a.name })} className="card p-5 text-left flex flex-col min-w-0 hover:-translate-y-0.5 transition-transform duration-300" key={a.id}>
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-center gap-2 font-semibold min-w-0"><BotIcon size={16} className="text-accent shrink-0" /><span className="truncate" title={a.name}>{a.name}</span></div>
                  <Badge tone={yr(a.status)}>{a.status}</Badge>
                </div>
                <p className="text-sm text-sub mt-1.5 line-clamp-2">{a.purpose}</p>
                <div className="text-xs mt-2"><span className="text-sub">Replaces:</span> {a.replaces}</div>
                <div className="flex flex-wrap gap-1 mt-2">{a.autonomy.map((au, i) => <span title={LEVELS[au.level]} className="chip border-line bg-muted" key={i}>{au.level} · {au.action}</span>)}</div>
                <dl className="grid grid-cols-3 gap-2 mt-auto pt-3 text-xs">
                  <div className="rounded-[8px] bg-muted px-2.5 py-2"><dt className="text-sub">Today</dt><dd className="font-semibold num">{a.actionsToday}</dd></div>
                  <div className="rounded-[8px] bg-muted px-2.5 py-2"><dt className="text-sub">Overrides</dt><dd className="font-semibold num">{a.overrideRate}%</dd></div>
                  <div className="rounded-[8px] bg-muted px-2.5 py-2"><dt className="text-sub">Cost</dt><dd className="font-semibold num">${a.costToday.toFixed(2)}</dd></div>
                </dl>
                <div className="text-[11px] text-sub mt-2 truncate">{a.model} · {Zr[a.department]?.name}</div>
              </button>
            ))}
          </div>
        </Section>
      ))}
      <p className="text-xs text-sub mt-4 flex items-center gap-1.5">Run stats are illustrative <ProvBadge prov="sample" compact={true} /></p>
    </React.Fragment>}

    {mode === "comms" && <Section title="How agents connect">
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Panel title="Shared services every agent uses" flush>
          <ul className="divide-y divide-line text-sm">
            <li className="px-5 py-3"><b>Business Graph</b> — every entity and relationship (lead → company → campaign → reply → follow-up → owner).</li>
            <li className="px-5 py-3"><b>Context Service</b> — <code className="text-xs bg-muted px-1 rounded">get_context(entity, purpose)</code> returns the 360° view so every agent sees the same truth.</li>
            <li className="px-5 py-3"><b>Memory</b> — 8 types with provenance, confidence and access policy.</li>
            <li className="px-5 py-3"><b>Event bus + task board</b> — agents never call each other directly; they publish events and create typed tasks.</li>
            <li className="px-5 py-3"><b>Playbook registry</b> — versioned rules (contact caps, do-not-contact, never email registrants, unsubscribe handling) read by agents and enforced by the Guardian.</li>
          </ul>
        </Panel>
        <Panel title="Example chain: reply → approval → follow-up" flush>
          <ol className="divide-y divide-line text-sm">
            {CHAIN.map(([evt, what], i) => (
              <li className="flex gap-3 px-5 py-2.5" key={evt}>
                <span className="h-5 w-5 rounded-full bg-accent/10 text-accent text-[11px] font-semibold num flex items-center justify-center shrink-0 mt-0.5">{i + 1}</span>
                <div className="min-w-0"><code className="text-xs text-accent">{evt}</code><div>{what}</div></div>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Autonomy levels" flush>
          <ul className="divide-y divide-line text-sm">
            {Object.entries(LEVELS).map(([lvl, what]) => <li className="flex gap-3 px-5 py-2.5" key={lvl}><b className="w-8 num">{lvl}</b><span>{what}</span></li>)}
          </ul>
          <p className="text-xs text-sub px-5 py-3 border-t border-line">Promotion: ≥95% approval over 50 actions with zero severe errors → up one level. One severe error → down one level. Global kill switch pauses all outbound.</p>
        </Panel>
        <Panel title="Conflict rules" flush>
          <ul className="divide-y divide-line text-sm">
            <li className="px-5 py-2.5">Single writer per field (only the Reply Classifier writes a reply category).</li>
            <li className="px-5 py-2.5">{"Precedence: human > Guardian > Orchestrator > pod agents."}</li>
            <li className="px-5 py-2.5">Per-person lock prevents two agents contacting the same founder.</li>
            <li className="px-5 py-2.5">Overrides become proposed playbook changes for Jeff/Patty sign-off.</li>
          </ul>
        </Panel>
      </div>
    </Section>}
  </React.Fragment>;
}

export { AgentQueuePage };
export default AgentQueuePage;
