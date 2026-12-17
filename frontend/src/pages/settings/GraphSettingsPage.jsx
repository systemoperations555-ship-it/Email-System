/*
  Business Graph: one record in the middle, everything it is connected to in a ring around it.
  Click any node to move it to the centre (it glides there and its own links fan out); Back retraces your path.
  Records: integrations, AI agents, workflows, campaigns, events, plus each agent's skills and tools.
  Every line is a real link from lib/businessGraph.js (tool use, delegation, workflow steps, the Event Map).
  The record in the centre is shared with Ask the Brain on the right.
*/
import React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowLeft as BackIcon, BookOpen as SkillIcon, Bot as BotIcon, CalendarDays as CalendarIcon, ChevronRight as ChevronIcon,
  GitBranch as WorkflowIcon, Mail as MailIcon, Plug as PlugIcon, Search as SearchIcon, Settings2 as SettingsIcon,
  Sparkles as SparklesIcon, Wrench as ToolIcon, Zap as ZapIcon,
} from "lucide-react";
import { PageHeader } from "../../components/ui.jsx";
import { BrandLogo } from "../../components/BrandLogo.jsx";
import { useBrainContext, useBrainDock } from "../../components/brain/BrainDock.jsx";
import { useAgentSetup } from "../../lib/agentSetup.js";
import { useBackend } from "../../lib/brain.js";
import { useEventMap } from "../../lib/eventMap.js";
import { useWorkflows } from "../../lib/workflows.js";
import { testConnection, useIntegrations } from "../../lib/integrations.js";
import { STATES, TYPES, TYPE_ORDER, buildGraph, describeNode, graphSummary, neighbours } from "../../lib/businessGraph.js";

const KINDS = {
  ...TYPES,
  skill: { label: "Skill", plural: "Skills", color: "#a855f7" },
  tool: { label: "Tool", plural: "Tools", color: "#d99a00" },
};
const KIND_ORDER = [...TYPE_ORDER, "skill", "tool"];
const ICON = { integration: PlugIcon, agent: BotIcon, workflow: WorkflowIcon, campaign: MailIcon, event: CalendarIcon, skill: SkillIcon, tool: ToolIcon };
const STATE_COLOR = { active: "#10b981", attention: "#d97706", error: "#e5484d", disconnected: "rgb(var(--sub))", inactive: "rgb(var(--sub))" };
const MAX_RING = 24;
const W = 920, H = 580, CX = 460, CY = 282;
const trunc = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s ?? "");
const enc = encodeURIComponent;

const SUGGEST = {
  integration: (n) => [`Is ${n.label} working?`, `What depends on ${n.label}?`],
  agent: (n) => [`What does ${n.label} do?`, `What is ${n.label} waiting on?`],
  workflow: (n) => [`Explain the ${n.label} workflow`, `Why isn't ${n.label} running?`],
  campaign: (n) => [`How is ${n.label} performing?`, `Which event does ${n.label} invite to?`],
  event: (n) => [`How many people registered for ${n.label}?`, `Which campaigns invite to ${n.label}?`],
  skill: (n) => [`What does the ${n.label} skill do?`, `Which agents should use ${n.label}?`],
  tool: (n) => [`What does the ${n.label} tool do?`, `Which agents can call ${n.label}?`],
};
const PAGE_SUGGESTIONS = ["What in my system needs attention?", "Explain how replies flow through the agents", "Which integrations are blocking agents?"];

/* ---------------------------------------------------------------- model */

/** A graph node, or a skill / tool record built from the agents that carry it. */
function resolve(graph, agents, id) {
  if (!id) return null;
  if (graph.byId.has(id)) return graph.byId.get(id);
  const cut = id.indexOf(":");
  const kind = id.slice(0, cut);
  const name = id.slice(cut + 1);
  if (kind !== "skill" && kind !== "tool") return null;
  const field = kind === "skill" ? "skills" : "tools";
  const users = agents.filter((a) => a[field].some((x) => x.name === name));
  if (!users.length) return null;
  const rec = users[0][field].find((x) => x.name === name);
  return {
    id, type: kind, ref: name, label: name, status: "active", users,
    sub: `${kind === "tool" && rec.access ? `${rec.access} · ` : ""}used by ${users.length} agent${users.length === 1 ? "" : "s"}`,
    detail: rec.description ?? rec.summary ?? "",
  };
}

/** Everything linked to the centre: [{ node, labels, dir: "in" | "out" | "both" }], sorted by kind then name. */
function linksOf(graph, agents, centre) {
  const out = new Map();
  const add = (node, label, dir) => {
    if (!node || node.id === centre.id) return;
    const cur = out.get(node.id);
    if (cur) { if (!cur.labels.includes(label)) cur.labels.push(label); if (cur.dir !== dir) cur.dir = "both"; return; }
    out.set(node.id, { node, labels: [label], dir });
  };
  if (centre.type === "skill" || centre.type === "tool") {
    centre.users.forEach((a) => add(graph.byId.get(`agent:${a.key}`), centre.type === "skill" ? "has this skill" : "can call this tool", "in"));
  } else {
    const { incoming, outgoing } = neighbours(graph, centre.id);
    incoming.forEach(({ node, edge }) => edge.labels.forEach((l) => add(node, l, "in")));
    outgoing.forEach(({ node, edge }) => edge.labels.forEach((l) => add(node, l, "out")));
    if (centre.type === "agent") {
      centre.agent.skills.forEach((s) => add(resolve(graph, agents, `skill:${s.name}`), "has skill", "out"));
      centre.agent.tools.forEach((t) => add(resolve(graph, agents, `tool:${t.name}`), "calls tool", "out"));
    }
  }
  return [...out.values()].sort((a, b) => KIND_ORDER.indexOf(a.node.type) - KIND_ORDER.indexOf(b.node.type) || a.node.label.localeCompare(b.node.label));
}

/** Ring positions: one ellipse, or two staggered ones when crowded so labels don't collide. */
function ringPos(i, n) {
  const a = (i / Math.max(n, 1)) * Math.PI * 2 - Math.PI / 2;
  const R = n > 12 ? (i % 2 ? 248 : 172) : n > 6 ? 214 : 190;
  return [CX + R * 1.45 * Math.cos(a), CY + R * 0.86 * Math.sin(a)];
}

function openPath(n) {
  if (n.type === "integration") return `/settings/integrations?focus=${enc(n.ref)}`;
  if (n.type === "agent") return `/agents/setup?agent=${enc(n.ref)}`;
  if (n.type === "workflow") return `/workflows/${enc(n.ref)}`;
  if (n.type === "campaign" || n.type === "event") return "/outreach/event-map";
  if (n.type === "skill") return "/settings/skills";
  return null;
}

/* ---------------------------------------------------------------- pieces */

function Mark({ node, size = 32 }) {
  if (node.type === "integration" && (node.logo || node.mono)) return <BrandLogo logo={node.logo} mono={node.mono} hue={node.hue} size={size} />;
  const Icon = ICON[node.type];
  const c = KINDS[node.type].color;
  return (
    <span className="shrink-0 inline-flex items-center justify-center rounded-[10px]" style={{ width: size, height: size, color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}>
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}

function StatusPill({ status }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-sub">
      <span className="h-2 w-2 rounded-full" style={{ background: STATE_COLOR[status] }} />
      {STATES[status]?.label ?? status}
    </span>
  );
}

function GraphNode({ node, x, y, centre, dim, hot, onPick, onHover }) {
  const color = KINDS[node.type].color;
  const Icon = ICON[node.type];
  const logo = node.type === "integration" && (node.logo || node.mono);
  const off = node.status === "inactive" || node.status === "disconnected";
  const flag = node.status === "attention" || node.status === "error";
  return (
    <g
      className={clsx("bg-node", dim && "is-dim", off && !centre && "is-off")}
      style={{ transform: `translate(${x}px, ${y}px)` }}
      role="button" tabIndex={0}
      aria-label={`${KINDS[node.type].label}: ${node.label}. ${STATES[node.status]?.label ?? ""}${centre ? ". In the centre" : ". Move to the centre"}`}
      onClick={() => onPick(node.id)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(node.id); } }}
      onMouseEnter={() => onHover(node.id)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(node.id)} onBlur={() => onHover(null)}
    >
      <g className="bg-pop">
        <g className="bg-disc" style={{ transform: `scale(${centre ? 1.8 : 1})` }}>
          <circle r={28} className="bg-halo" style={{ fill: color, opacity: hot && !centre ? 0.16 : 0 }} />
          <circle r={21} className="bg-fill" style={{ fill: centre && !logo ? color : `color-mix(in srgb, ${color} 13%, rgb(var(--panel)))`, stroke: color, strokeWidth: centre ? 1 : 1.4 }} />
          {logo
            ? <foreignObject x={-12} y={-12} width={24} height={24}><BrandLogo logo={node.logo} mono={node.mono} hue={node.hue} size={24} /></foreignObject>
            : <Icon x={-9} y={-9} width={18} height={18} strokeWidth={2} style={{ color: centre ? "#fff" : color }} />}
          {flag && <circle cx={15} cy={-15} r={5} style={{ fill: STATE_COLOR[node.status], stroke: "rgb(var(--panel))", strokeWidth: 2 }} />}
        </g>
        <g className="bg-label" style={{ transform: `translateY(${centre ? 58 : 36}px)` }}>
          <text textAnchor="middle" className="bg-text" style={{ fontSize: centre ? 14 : 11.5, fontWeight: centre ? 650 : 550, fill: "rgb(var(--ink))" }}>
            {trunc(node.label, centre ? 34 : 24)}
          </text>
          <text y={centre ? 17 : 14} textAnchor="middle" className="bg-text" style={{ fontSize: centre ? 11 : 9.5, fill: "rgb(var(--sub))" }}>
            {KINDS[node.type].label}{centre && node.status !== "active" ? ` · ${STATES[node.status]?.label}` : ""}
          </text>
        </g>
      </g>
    </g>
  );
}

/* ---------------------------------------------------------------- page */

function GraphSettingsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const integ = useIntegrations();
  const { agents } = useAgentSetup();
  const { workflows } = useWorkflows();
  const { events } = useEventMap();
  const live = useBackend(integ.backend.byKey?.instantly ? "/api/connections/instantly/campaigns" : null, []);
  const dock = useBrainDock();

  const graph = React.useMemo(
    () => buildGraph({ integrations: integ.installed, agents, workflows, events, campaigns: Array.isArray(live.data) ? live.data : [] }),
    [integ.installed, agents, workflows, events, live.data],
  );

  /* Every record you can centre on: graph nodes plus each distinct skill and tool. */
  const records = React.useMemo(() => {
    const list = [...graph.nodes];
    const seen = new Set();
    agents.forEach((a) => {
      a.skills.forEach((s) => { const id = `skill:${s.name}`; if (!seen.has(id)) { seen.add(id); list.push(resolve(graph, agents, id)); } });
      a.tools.forEach((t) => { const id = `tool:${t.name}`; if (!seen.has(id)) { seen.add(id); list.push(resolve(graph, agents, id)); } });
    });
    return list.filter(Boolean);
  }, [graph, agents]);

  const defaultId = React.useMemo(() => {
    if (graph.byId.has("agent:orchestrator")) return "agent:orchestrator";
    return graph.nodes.find((n) => n.type === "agent")?.id ?? graph.nodes[0]?.id ?? null;
  }, [graph]);
  const [pickedId, setPickedId] = React.useState(() => params.get("node"));
  const [trail, setTrail] = React.useState([]);
  const [hoverId, setHoverId] = React.useState(null);
  const [hiddenKinds, setHiddenKinds] = React.useState(() => new Set());

  const centre = resolve(graph, agents, pickedId) ?? resolve(graph, agents, defaultId);
  const links = React.useMemo(() => (centre ? linksOf(graph, agents, centre) : []), [graph, agents, centre]);
  const shown = links.filter((l) => !hiddenKinds.has(l.node.type));
  const ring = shown.slice(0, MAX_RING);
  const hiddenCount = shown.length - ring.length;
  const kindCounts = links.reduce((m, l) => ({ ...m, [l.node.type]: (m[l.node.type] ?? 0) + 1 }), {});

  const go = React.useCallback((id) => {
    if (!centre || id === centre.id) return;
    setTrail((t) => [...t, centre.id].slice(-12));
    setPickedId(id);
    setHoverId(null);
    setParams({ node: id }, { replace: true });
  }, [centre, setParams]);
  const back = () => {
    const prev = trail[trail.length - 1];
    if (!prev) return;
    setTrail((t) => t.slice(0, -1));
    setPickedId(prev);
    setParams({ node: prev }, { replace: true });
  };

  /* Quick picks: the head agent, the most connected agents, integrations with problems, upcoming events. */
  const starts = React.useMemo(() => {
    const degree = (n) => graph.edges.filter((e) => e.from === n.id || e.to === n.id).length;
    const pick = [];
    const push = (n) => n && !pick.some((p) => p.id === n.id) && pick.push(n);
    push(graph.byId.get("agent:orchestrator"));
    graph.nodes.filter((n) => n.type === "agent" && n.agent?.status === "live").sort((a, b) => degree(b) - degree(a)).slice(0, 2).forEach(push);
    push(graph.byId.get("int:instantly"));
    push(graph.byId.get("int:claude"));
    graph.nodes.filter((n) => n.type === "event" && !n.past).slice(0, 2).forEach(push);
    graph.nodes.filter((n) => n.status === "error" || n.status === "attention").slice(0, 2).forEach(push);
    return pick.slice(0, 8);
  }, [graph]);

  /* Search */
  const [query, setQuery] = React.useState("");
  const [searchOpen, setSearchOpen] = React.useState(false);
  const results = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return records.filter((r) => r.label.toLowerCase().includes(q) || KINDS[r.type].label.toLowerCase().includes(q)).slice(0, 8);
  }, [query, records]);
  const choose = (id) => { go(id); setQuery(""); setSearchOpen(false); };

  /* Ask the Brain */
  const summary = React.useMemo(() => graphSummary(graph), [graph]);
  const focus = React.useMemo(() => {
    if (!centre) return null;
    const context = graph.byId.has(centre.id)
      ? describeNode(graph, centre)
      : [`${KINDS[centre.type].label}: ${centre.label}.`, centre.detail, ...links.map((l) => `${l.node.label} (${KINDS[l.node.type].label}) ${l.labels.join(", ")}.`)].filter(Boolean).join("\n");
    const actions = [];
    if (centre.item?.test && centre.item.status !== "missing") {
      actions.push({ id: "test", label: "Test connection", icon: ZapIcon, confirm: `Ask the backend to check ${centre.label}'s saved key now? It changes nothing.`, confirmLabel: "Test", run: async () => { const r = await testConnection(centre.item.key); if (!r.ok) throw new Error(r.detail); return r.detail; } });
    }
    const isInt = centre.type === "integration";
    return {
      id: centre.id, kind: centre.type, kindLabel: KINDS[centre.type].label, label: centre.label,
      sub: `${STATES[centre.status]?.label ?? ""}${centre.sub ? ` · ${centre.sub}` : ""}`,
      logo: isInt ? centre.logo : undefined, mono: isInt ? centre.mono : undefined, hue: isInt ? centre.hue : undefined,
      icon: isInt ? undefined : ICON[centre.type],
      context, facts: context.split("\n"), suggestions: SUGGEST[centre.type](centre), actions,
    };
  }, [centre, graph, links]);
  useBrainContext({ page: "Business Graph", summary, suggestions: PAGE_SUGGESTIONS, focus, preferOpen: true });
  const askAbout = () => { if (!centre) return; dock?.setOpen(true); dock?.ask(SUGGEST[centre.type](centre)[0]); };

  if (!centre) return <PageHeader title="Business Graph" sub="Loading your agents, integrations and campaigns…" />;

  const placed = ring.map((l, i) => ({ ...l, pos: ringPos(i, ring.length) }));
  const hot = hoverId && hoverId !== centre.id ? hoverId : null;
  const open = openPath(centre);
  const grouped = KIND_ORDER.map((k) => ({ k, items: links.filter((l) => l.node.type === k) })).filter((g) => g.items.length);
  const trailNodes = trail.slice(-4).map((id) => resolve(graph, agents, id)).filter(Boolean);

  return (
    <React.Fragment>
      <PageHeader title="Business Graph" sub="Pick a record to put it in the centre and see everything it connects to. Click any node to move there." />

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <button type="button" className="btn !py-1.5" onClick={back} disabled={!trail.length} aria-label="Back to the previous record"><BackIcon size={14} />Back</button>
        <div className="relative w-full sm:w-72">
          <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub pointer-events-none" />
          <input
            className="input !pl-8 w-full" placeholder="Find an agent, skill, integration…" value={query} aria-label="Find a record"
            onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)} onBlur={() => window.setTimeout(() => setSearchOpen(false), 150)}
            onKeyDown={(e) => { if (e.key === "Enter" && results[0]) choose(results[0].id); if (e.key === "Escape") { setQuery(""); setSearchOpen(false); } }}
          />
          {searchOpen && results.length > 0 && (
            <div className="absolute z-20 mt-1 w-full rounded-xl bg-panel shadow-lg ring-1 ring-line overflow-hidden">
              {results.map((r) => (
                <button type="button" key={r.id} onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r.id)} className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-muted">
                  <Mark node={r} size={22} />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{r.label}</span>
                  <span className="text-[11px] text-sub">{KINDS[r.type].label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="overflow-x-auto scroll-thin max-w-full">
          <div className="seg flex-nowrap" role="radiogroup" aria-label="Centre on">
            {starts.map((d) => (
              <button type="button" role="radio" aria-checked={centre.id === d.id} onClick={() => go(d.id)} className="seg-item whitespace-nowrap" key={d.id}>{trunc(d.label, 22)}</button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        {/* Canvas */}
        <div className="card overflow-hidden">
          <div className="flex items-center gap-1 px-4 pt-3 text-xs text-sub min-h-[28px] flex-wrap">
            {trailNodes.map((n) => (
              <React.Fragment key={n.id}>
                <button type="button" className="hover:text-ink truncate max-w-[140px]" onClick={() => go(n.id)}>{n.label}</button>
                <ChevronIcon size={12} className="shrink-0" />
              </React.Fragment>
            ))}
            <span className="text-ink font-medium truncate">{centre.label}</span>
            <span className="ml-auto">{links.length} connection{links.length === 1 ? "" : "s"}</span>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[640px] select-none" role="group" aria-label={`Business Graph centred on ${centre.label}`}>
              <defs>
                <radialGradient id="bg-glow">
                  <stop offset="0%" stopColor={KINDS[centre.type].color} stopOpacity="0.14" />
                  <stop offset="100%" stopColor={KINDS[centre.type].color} stopOpacity="0" />
                </radialGradient>
              </defs>
              <ellipse cx={CX} cy={CY} rx={250} ry={170} fill="url(#bg-glow)" className="bg-glow" />
              {placed.map(({ node, pos: [x, y], labels }) => {
                const isHot = hot === node.id;
                const color = KINDS[node.type].color;
                return (
                  <g key={`${centre.id}>${node.id}`} className="bg-line">
                    <line x1={CX} y1={CY} x2={x} y2={y} style={{ stroke: isHot ? color : "rgb(var(--line))", strokeWidth: isHot ? 2 : 1.3, opacity: hot && !isHot ? 0.35 : 1, transition: "stroke .2s, opacity .2s" }} />
                    {isHot && (() => {
                      const mx = (CX + x) / 2, my = (CY + y) / 2;
                      const text = trunc(labels.join(" · "), 34);
                      const w = text.length * 5.9 + 16;
                      return (
                        <g transform={`translate(${mx}, ${my})`} className="pointer-events-none">
                          <rect x={-w / 2} y={-10} width={w} height={20} rx={10} style={{ fill: "rgb(var(--panel))", stroke: color, strokeWidth: 1 }} />
                          <text textAnchor="middle" dy={3.5} style={{ fontSize: 10.5, fill: "rgb(var(--ink))", fontWeight: 500 }}>{text}</text>
                        </g>
                      );
                    })()}
                  </g>
                );
              })}
              {placed.map(({ node, pos: [x, y] }) => (
                <GraphNode key={node.id} node={node} x={x} y={y} dim={hot && hot !== node.id} hot={hot === node.id} onPick={go} onHover={setHoverId} />
              ))}
              <GraphNode key={centre.id} node={centre} x={CX} y={CY} centre dim={false} hot={false} onPick={() => {}} onHover={() => {}} />
              {!ring.length && (
                <text x={CX} y={CY + 110} textAnchor="middle" style={{ fontSize: 12.5, fill: "rgb(var(--sub))" }}>
                  {links.length ? "Everything linked here is hidden by the filters below." : "No links yet. Connect it on its settings page, or map a campaign to an event in Event Map."}
                </text>
              )}
              {hiddenCount > 0 && <text x={W - 16} y={H - 14} textAnchor="end" style={{ fontSize: 11, fill: "rgb(var(--sub))" }}>+{hiddenCount} more in the list</text>}
            </svg>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 px-4 py-3 border-t border-line">
            {KIND_ORDER.filter((k) => kindCounts[k]).map((k) => {
              const off = hiddenKinds.has(k);
              return (
                <button
                  type="button" key={k} aria-pressed={!off}
                  onClick={() => setHiddenKinds((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                  className={clsx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs transition", off ? "text-sub/60 line-through" : "text-ink bg-muted hover:bg-muted/70")}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: KINDS[k].color, opacity: off ? 0.35 : 1 }} />
                  {KINDS[k].plural}<span className="text-sub">{kindCounts[k]}</span>
                </button>
              );
            })}
            <span className="ml-auto inline-flex items-center gap-3 text-[11px] text-sub">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STATE_COLOR.attention }} />Needs attention</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: STATE_COLOR.error }} />Error</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sub/40" />Off</span>
            </span>
          </div>
        </div>

        {/* Details of the record in the centre */}
        <aside className="card p-4 lg:sticky lg:top-4 space-y-4" aria-label={`Details of ${centre.label}`}>
          <div className="flex items-start gap-3">
            <Mark node={centre} size={38} />
            <div className="min-w-0">
              <div className="font-semibold text-ink leading-tight break-words">{centre.label}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-sub">
                <span>{KINDS[centre.type].label}</span>
                <StatusPill status={centre.status} />
              </div>
            </div>
          </div>
          {centre.sub && <p className="text-xs text-sub -mt-2">{centre.sub}</p>}
          {centre.detail && <p className="text-sm text-ink/80 leading-relaxed line-clamp-4">{centre.detail}</p>}
          {centre.missing?.length > 0 && (
            <p className="text-xs rounded-lg px-3 py-2" style={{ background: "var(--warning-bg)" }}>Waiting on: {centre.missing.join(", ")}</p>
          )}
          {centre.issues?.length > 0 && (
            <ul className="text-xs rounded-lg px-3 py-2 space-y-1 bg-rose-500/10">{centre.issues.map((i, k) => <li key={k}>{i.text}</li>)}</ul>
          )}
          <div className="flex flex-wrap gap-2">
            {open && <button type="button" className="btn-primary !py-1.5 !text-xs" onClick={() => navigate(open)}><SettingsIcon size={13} />Open</button>}
            <button type="button" className="btn !py-1.5 !text-xs" onClick={askAbout}><SparklesIcon size={13} />Ask the Brain</button>
          </div>

          <div className="border-t border-line pt-3">
            <div className="text-xs font-medium text-sub mb-2">Connections</div>
            {!grouped.length && <p className="text-xs text-sub">Nothing linked yet.</p>}
            <div className="space-y-3 max-h-[420px] overflow-y-auto scroll-thin -mx-1 px-1">
              {grouped.map(({ k, items }) => (
                <div key={k}>
                  <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-sub mb-1">
                    <span className="h-2 w-2 rounded-full" style={{ background: KINDS[k].color }} />{KINDS[k].plural} · {items.length}
                  </div>
                  <ul>
                    {items.map(({ node, labels }) => (
                      <li key={node.id}>
                        <button
                          type="button" onClick={() => go(node.id)} onMouseEnter={() => setHoverId(node.id)} onMouseLeave={() => setHoverId(null)}
                          className={clsx("w-full flex items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted", hot === node.id && "bg-muted")}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm text-ink">{node.label}</span>
                            <span className="block truncate text-[11px] text-sub">{labels.join(" · ")}</span>
                          </span>
                          {node.status !== "active" && <span className="h-2 w-2 rounded-full shrink-0" title={STATES[node.status]?.label} style={{ background: STATE_COLOR[node.status] }} />}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </React.Fragment>
  );
}

export { GraphSettingsPage };
export default GraphSettingsPage;
