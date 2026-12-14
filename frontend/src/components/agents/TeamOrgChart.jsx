import React from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Zap } from "lucide-react";
import { AgentAvatar, POD_STYLES, STATUS_DOT, agentIcon } from "./AgentAvatar.jsx";

const STATUSES = ["Working", "Idle", "Paused", "Not deployed"];

/*
  Vertical org chart of the agent team.

    Coordinator
         │
  ┌──────┼──────┬──────┐
  Pod    Pod    Pod    Pod      ← one column per pod
  │      │      │      │
  Agent  Agent  Agent  Agent    ← specialist cards, sub-agents and live jobs inside
  │      │
  Agent  Agent

  The chart grows in once on load (coordinator, then the trunk, then pods top to bottom).
  Connectors that lead to a "Working" agent carry a slow flowing dash, so the eye finds
  live work without the whole chart moving. Hovering an agent traces its branch.
*/
export function TeamOrgChart({ coordinator, specialists, pods, nodesById }) {
  const [pod, setPod] = React.useState("All");
  const [status, setStatus] = React.useState("All");
  const [hovered, setHovered] = React.useState(null);

  const visible = specialists.filter(
    (a) => (pod === "All" || a.pod === pod) && (status === "All" || a.status === status || a.children.some((c) => nodesById[c]?.status === status)),
  );
  const columns = pods.map((p) => ({ pod: p, agents: visible.filter((a) => a.pod === p) })).filter((c) => c.agents.length);
  const hoveredAgent = hovered ? nodesById[hovered] : null;
  const tracedSpecialist = hoveredAgent ? (hoveredAgent.kind === "specialist" ? hoveredAgent : nodesById[hoveredAgent.parentId]) : null;
  const tracedPod = tracedSpecialist?.pod ?? null;

  let order = 0; // drives the staggered entrance, top to bottom

  return (
    <section className="card p-4 sm:p-5 mb-6" aria-labelledby="team-architecture">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <h2 id="team-architecture" className="font-display font-semibold text-[17px] mr-2">
          Team architecture
        </h2>
        <div className="seg" role="group" aria-label="Filter by pod">
          {["All", ...pods].map((p) => (
            <button key={p} type="button" className="seg-item" aria-pressed={pod === p} onClick={() => setPod(p)}>
              {p === "All" ? "All pods" : p}
            </button>
          ))}
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="ctl !h-8 !text-xs ml-auto" aria-label="Filter by status">
          <option value="All">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-sub mb-5">
        {STATUSES.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={clsx("h-2 w-2 rounded-full", STATUS_DOT[s])} />
            {s}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <Zap size={11} className="text-emerald-600 dark:text-emerald-400" />
          Live scheduled job
        </span>
        <span className="hidden md:inline">Hover an agent to trace its branch. Click to open it.</span>
      </div>

      <div className="overflow-x-auto scroll-thin -mx-4 sm:-mx-5 px-4 sm:px-5 pb-2">
        <div className="min-w-[960px]">
          {/* Coordinator */}
          <div className="flex justify-center">
            <Link
              to={`/agents/setup?agent=${coordinator.id}`}
              className="org-enter org-coordinator group relative flex items-center gap-4 rounded-[20px] border border-line/70 bg-panel px-5 py-4 w-[420px] max-w-full"
              style={{ "--d": `${order++ * 60}ms` }}
              onMouseEnter={() => setHovered(null)}
            >
              <AgentAvatar agent={coordinator} size="lg" />
              <div className="min-w-0">
                <div className="font-display font-semibold text-[17px] leading-tight">{coordinator.name}</div>
                <div className="text-xs text-sub">Coordinator</div>
                <p className="text-xs text-sub mt-1.5 line-clamp-3">{coordinator.description}</p>
                <div className="text-xs mt-1.5">
                  Manages <b className="num">{coordinator.children.length}</b> specialists: gives them access, checks their work, collects their errors and reports to you
                </div>
              </div>
            </Link>
          </div>

          {/* Trunk */}
          <div className="flex justify-center">
            <span className="org-line org-line-v h-7" style={{ "--d": `${order++ * 60}ms` }} />
          </div>

          {/* Pods */}
          <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(0, 1fr))` }}>
            {columns.map((col, i) => {
              const podStyle = POD_STYLES[col.pod] ?? POD_STYLES.Ops;
              const podDim = tracedPod && tracedPod !== col.pod;
              const podLive = col.agents.some((a) => a.status === "Working");
              const first = i === 0;
              const last = i === columns.length - 1;
              return (
                <div key={col.pod} className={clsx("relative px-2 transition-opacity duration-300", podDim && "opacity-40")}>
                  {/* horizontal rail joining the columns */}
                  {columns.length > 1 && (
                    <span
                      className="org-line org-line-h absolute top-0"
                      style={{ left: first ? "50%" : 0, right: last ? "50%" : 0, "--d": `${order * 60}ms` }}
                    />
                  )}
                  <div className="flex justify-center">
                    <span className={clsx("org-line org-line-v h-5", podLive && "is-live")} style={{ "--d": `${(order + 1) * 60}ms` }} />
                  </div>
                  <div className="flex justify-center">
                    <span
                      className="org-enter inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                      style={{ "--d": `${(order + 2) * 60}ms`, background: `rgb(${podStyle.tint} / 0.14)`, color: `rgb(${podStyle.tint})` }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: `rgb(${podStyle.tint})` }} />
                      <span className="text-ink">{col.pod} pod</span>
                      <span className="text-sub font-medium num">{col.agents.length}</span>
                    </span>
                  </div>
                  {col.pod === "Assistants" && <p className="text-center text-[11px] text-sub mt-1">Answer people directly, not through the Orchestrator</p>}
                  <div className="flex flex-col items-stretch">
                    {col.agents.map((agent, j) => {
                      const d = (order + 3 + j * 1.5) * 60;
                      return (
                        <React.Fragment key={agent.id}>
                          <div className="flex justify-center">
                            <span className={clsx("org-line org-line-v h-4", agent.status === "Working" && "is-live")} style={{ "--d": `${d}ms` }} />
                          </div>
                          <SpecialistCard
                            agent={agent}
                            nodesById={nodesById}
                            delay={d + 40}
                            dim={!!tracedSpecialist && tracedSpecialist.id !== agent.id && !podDim}
                            highlighted={tracedSpecialist?.id === agent.id}
                            onHover={setHovered}
                          />
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          {columns.length === 0 && <p className="text-center text-sm text-sub py-10">No agents match these filters. Choose another pod or status.</p>}
        </div>
      </div>
    </section>
  );
}

function SpecialistCard({ agent, nodesById, delay, dim, highlighted, onHover }) {
  const navigate = useNavigate();
  const children = agent.children.map((id) => nodesById[id]).filter(Boolean);
  return (
    <div
      className={clsx("org-enter org-card rounded-2xl border bg-panel px-2.5 py-3 transition-[opacity,border-color,box-shadow] duration-300", dim && "opacity-45", highlighted ? "border-accent/60 is-traced" : "border-line/70")}
      style={{ "--d": `${delay}ms` }}
      onMouseEnter={() => onHover(agent.id)}
      onMouseLeave={() => onHover(null)}
    >
      <button
        type="button"
        className="w-full flex items-center gap-2 text-left rounded-xl -m-1 p-1"
        onClick={() => navigate(`/agents/setup?agent=${encodeURIComponent(agent.id)}`)}
        onFocus={() => onHover(agent.id)}
        onBlur={() => onHover(null)}
      >
        <AgentAvatar agent={agent} size="sm" />
        <span className="min-w-0">
          <span className="block font-semibold text-[12.5px] leading-snug line-clamp-3 tracking-[-0.01em]" lang="en" title={agent.name}>{agent.name}</span>
          <span className="block text-[11px] text-sub truncate">{agent.status}</span>
        </span>
      </button>
      {children.length > 0 && (
        <ul className="mt-2.5 pt-2.5 border-t border-line/60 flex flex-wrap gap-1">
          {children.map((c) => {
            const Icon = agentIcon(c);
            return (
              <li key={c.id} className="min-w-0 max-w-full">
                <button
                  type="button"
                  className={clsx(
                    "sub-chip inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] max-w-full min-w-0",
                    c.kind === "job" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-muted text-sub hover:text-ink",
                  )}
                  title={c.description}
                  onClick={() => navigate(`/agents/setup?agent=${encodeURIComponent(c.id)}`)}
                  onMouseEnter={() => onHover(c.id)}
                >
                  <Icon size={11} className="shrink-0" aria-hidden="true" />
                  <span className="truncate min-w-0">{c.name}</span>
                  <span className={clsx("h-1.5 w-1.5 rounded-full shrink-0", STATUS_DOT[c.status] ?? "bg-zinc-400")} aria-label={c.status} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default TeamOrgChart;
