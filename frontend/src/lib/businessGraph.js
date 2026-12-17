/*
  Business Graph model: every part of the system as nodes and the facts that connect them as directed edges.
  Pure functions, no React: GraphSettingsPage feeds in live data and draws the result.

  Nodes (one column each, left to right): integrations → AI agents → workflows → campaigns → events.
  Edges, all taken from real configuration:
  - integration → agent   the agent's tools call that service (tool names instantly_*, luma_*, gmail_*, …);
                          every agent runs on Claude
  - agent → agent         delegation (agents.delegates_to, from backend/agents/registry.py)
  - integration → workflow a workflow's trigger comes from that service
  - workflow → integration / agent   a workflow step writes to that service or runs that agent
  - integration → campaign Instantly sends the campaign
  - agent → campaign      the Orchestrator handles every campaign's replies (CAMPAIGN_AGENTS on the old graph)
  - campaign → event      the Event Map: which event a campaign invites people to
  - integration → event   Luma hosts the event page
  Status per node: active · attention · inactive · disconnected · error.
*/
import { ACTIONS, TRIGGERS, workflowIssues } from "./workflows.js";
import { GOOGLE_SERVICES } from "./integrations.js";

export const TYPES = {
  integration: { label: "Integration", plural: "Integrations", col: 0, color: "var(--node-integration)" },
  agent: { label: "AI agent", plural: "AI agents", col: 1, color: "var(--node-agent)" },
  workflow: { label: "Workflow", plural: "Workflows", col: 2, color: "var(--node-workflow)" },
  campaign: { label: "Campaign", plural: "Campaigns", col: 3, color: "var(--node-campaign)" },
  event: { label: "Event", plural: "Events", col: 4, color: "var(--node-event)" },
};
export const TYPE_ORDER = ["integration", "agent", "workflow", "campaign", "event"];

export const STATES = {
  active: { label: "Active", hint: "Connected and working" },
  attention: { label: "Needs attention", hint: "Working, but something it depends on isn't ready" },
  inactive: { label: "Inactive", hint: "Planned, draft or finished" },
  disconnected: { label: "Disconnected", hint: "Not connected yet" },
  error: { label: "Error", hint: "Failing: a refused key or a broken setup" },
};

/* Which integration a tool, trigger or step talks to. */
const TOOL_PREFIX = { instantly: "instantly", luma: "luma", sheets: "google", gmail: "google", calendar: "google", slack: "slack" };
const TRIGGER_SOURCE = {
  reply_received: "instantly", lead_interested: "instantly", no_reply: "instantly", email_bounced: "instantly",
  unsubscribed: "instantly", lead_added: "instantly", luma_registered: "luma",
};
const STEP_TARGET = {
  send_reply: "instantly", add_to_campaign: "instantly", remove_from_campaign: "instantly", set_interest: "instantly", blocklist: "instantly",
  send_email: "google", sheets_row: "google", slack: "slack", luma_lookup: "luma", classify_reply: "claude", draft_reply: "claude",
};
const REPLY_HANDLER = "orchestrator";
const ACTIVE_CAMPAIGN = /^(active|running|1)$/i;

const INTEGRATION_STATE = { connected: "active", added: "active", error: "error", partial: "attention", ready: "attention", missing: "disconnected", unknown: "inactive", checking: "inactive" };

const walkSteps = (steps, fn) => (steps ?? []).forEach((s) => { fn(s); s.branches?.forEach((b) => walkSteps(b.steps, fn)); });

/**
 * Build the whole graph.
 * integrations: installed items from useIntegrations(); agents: from useAgentSetup(); workflows: from useWorkflows();
 * events: from useEventMap(); campaigns: live Instantly campaigns [{ id, name, status }] (may be empty).
 */
export function buildGraph({ integrations = [], agents = [], workflows = [], events = [], campaigns = [], now = Date.now() }) {
  const nodes = [];
  const edges = [];
  const byId = new Map();
  const add = (n) => { if (!byId.has(n.id)) { byId.set(n.id, n); nodes.push(n); } return byId.get(n.id); };
  const link = (from, to, kind, label, extra = {}) => {
    if (!byId.has(from) || !byId.has(to) || from === to) return;
    const id = `${from}>${to}`;
    const existing = edges.find((e) => e.id === id);
    if (existing) { if (!existing.labels.includes(label)) existing.labels.push(label); return; }
    edges.push({ id, from, to, kind, label, labels: [label], ...extra });
  };
  const intId = (key) => `int:${key}`;
  const intState = (key) => byId.get(intId(key))?.status;

  /* Integrations. An unconnected optional AI provider is left out, unless an agent is set to run on it. */
  const providerOf = (a) => (a.model_choice?.provider && a.model_choice.provider !== "anthropic" ? a.model_choice.provider : "claude");
  const chosenProviders = new Set(agents.map(providerOf));
  for (const i of integrations) {
    if (i.optional && i.status === "missing" && !chosenProviders.has(i.key)) continue;
    add({
      id: intId(i.key), type: "integration", ref: i.key, label: i.name, sub: i.vendor ?? "", status: INTEGRATION_STATE[i.status] ?? "inactive",
      rawStatus: i.status, detail: i.detail, logo: i.logo, mono: i.mono, hue: i.hue, item: i,
      children: i.key === "google" ? GOOGLE_SERVICES.map((g) => ({ id: `gsvc:${g.key}`, label: g.name, sub: i.google?.services?.[g.key] ? "Allowed" : "Not allowed", logo: g.logo, status: i.google?.services?.[g.key] ? "active" : "disconnected" })) : [],
    });
  }

  /* Agents */
  for (const a of agents) {
    const provider = providerOf(a);
    const deps = new Set([provider]);
    a.tools.forEach((t) => { const p = TOOL_PREFIX[t.name.split("_")[0]]; if (p) deps.add(p); });
    const missing = [...deps].filter((d) => byId.has(intId(d)) && intState(d) !== "active");
    const live = a.status === "live";
    const status = !live ? "inactive" : intState(provider) === "error" ? "error" : missing.length ? "attention" : "active";
    add({
      id: `agent:${a.key}`, type: "agent", ref: a.key, label: a.name, sub: `${a.kind === "head" ? "Head" : a.kind === "assistant" ? "Assistant" : "Specialist"} · ${live ? "live" : a.milestone ? `planned (${a.milestone})` : "planned"}`,
      status, deps: [...deps], missing, agent: a,
      children: [
        ...a.skills.map((s) => ({ id: `skill:${a.key}:${s.name}`, label: s.name, sub: "Skill", kind: "skill" })),
        ...a.tools.map((t) => ({ id: `tool:${a.key}:${t.name}`, label: t.name, sub: `Tool · ${t.access}`, kind: "tool" })),
      ],
    });
  }
  for (const a of agents) {
    const id = `agent:${a.key}`;
    byId.get(id)?.deps.forEach((d) => link(intId(d), id, "data", d === "claude" || byId.get(intId(d))?.item?.category === "ai" ? "runs on" : "provides data to"));
    a.delegates_to.forEach((k) => link(id, `agent:${k}`, "delegate", "delegates to"));
  }

  /* Workflows */
  for (const wf of workflows) {
    const issues = workflowIssues(wf);
    const sources = new Set();
    const targets = new Set();
    const runs = new Set();
    const steps = [];
    (wf.triggers ?? []).forEach((t) => { if (TRIGGER_SOURCE[t.type]) sources.add(TRIGGER_SOURCE[t.type]); steps.push({ id: `wfstep:${wf.id}:${t.id}`, label: TRIGGERS[t.type]?.label ?? t.type, sub: "Trigger", kind: "trigger" }); });
    walkSteps(wf.steps, (s) => {
      if (STEP_TARGET[s.type]) targets.add(STEP_TARGET[s.type]);
      if (s.type === "run_agent" && s.config?.agent) runs.add(s.config.agent);
      steps.push({ id: `wfstep:${wf.id}:${s.id}`, label: ACTIONS[s.type]?.label ?? s.type, sub: "Step", kind: "step" });
    });
    const published = wf.status === "published";
    const deps = [...new Set([...sources, ...targets])];
    const missing = deps.filter((d) => byId.has(intId(d)) && intState(d) !== "active");
    const status = !published ? "inactive" : issues.length ? "error" : missing.length ? "attention" : "active";
    add({
      id: `wf:${wf.id}`, type: "workflow", ref: wf.id, label: wf.name || "Untitled workflow", sub: `${published ? "Published" : "Draft"} · ${steps.length} step${steps.length === 1 ? "" : "s"}`,
      status, issues, missing, workflow: wf, children: steps.slice(0, 12),
    });
    sources.forEach((k) => link(intId(k), `wf:${wf.id}`, "trigger", "triggers"));
    targets.forEach((k) => link(`wf:${wf.id}`, intId(k), "write", k === "claude" ? "asks" : "writes to"));
    runs.forEach((k) => link(`wf:${wf.id}`, `agent:${k}`, "run", "runs"));
  }

  /* Campaigns: the live Instantly list, plus any campaign an event points to. */
  const campaignById = new Map();
  for (const c of campaigns) campaignById.set(String(c.id), { id: String(c.id), name: c.name, status: c.status, live: true });
  for (const e of events) {
    const c = e.instantlyCampaign;
    if (c?.id && !campaignById.has(String(c.id))) campaignById.set(String(c.id), { id: String(c.id), name: c.name, status: null, live: false });
  }
  const instantly = intState("instantly");
  for (const c of campaignById.values()) {
    const status = instantly && instantly !== "active" ? "disconnected" : c.status == null ? "inactive" : ACTIVE_CAMPAIGN.test(String(c.status)) ? "active" : "inactive";
    add({
      id: `camp:${c.id}`, type: "campaign", ref: c.id, label: c.name, sub: c.status ? `Instantly · ${String(c.status).toLowerCase()}` : "Linked on the Event Map", status, campaign: c,
    });
    link(intId("instantly"), `camp:${c.id}`, "send", "sends");
    link(`agent:${REPLY_HANDLER}`, `camp:${c.id}`, "handle", "handles replies for");
  }

  /* Events */
  for (const e of events) {
    const start = e.date ? new Date(`${e.date}T18:00:00`).getTime() : null;
    const past = start !== null && start < now;
    const linked = e.instantlyCampaign?.id ? `camp:${e.instantlyCampaign.id}` : null;
    const status = past ? "inactive" : !linked ? "attention" : "active";
    add({
      id: `ev:${e.id}`, type: "event", ref: e.id, label: e.name, sub: [e.city, e.date].filter(Boolean).join(" · "), status, event: e, past,
    });
    if (linked) link(linked, `ev:${e.id}`, "invite", "invites to");
    if (e.slug) link(intId("luma"), `ev:${e.id}`, "host", "hosts");
  }

  return { nodes, edges, byId };
}

/** Neighbours of a node: { incoming: [{ node, edge }], outgoing: [{ node, edge }] }. */
export function neighbours(graph, id) {
  const incoming = [];
  const outgoing = [];
  for (const e of graph.edges) {
    if (e.to === id && graph.byId.has(e.from)) incoming.push({ node: graph.byId.get(e.from), edge: e });
    if (e.from === id && graph.byId.has(e.to)) outgoing.push({ node: graph.byId.get(e.to), edge: e });
  }
  return { incoming, outgoing };
}

/**
 * What is drawn: the graph after hiding types, collapsing types into one summary node each, and expanding nodes
 * into their children. Returns { nodes, edges } with x/y/w/h on every node.
 */
export const LAYOUT = { w: 212, h: 54, childH: 34, gapY: 14, childGap: 6, colGap: 132, top: 56, left: 24 };

export function layoutGraph(graph, { hidden = new Set(), collapsed = new Set(), expanded = new Set() } = {}) {
  const L = LAYOUT;
  const columns = TYPE_ORDER.filter((t) => !hidden.has(t));
  const drawn = [];
  const alias = new Map(); // real node id → drawn node id (summary nodes for collapsed types)
  const rank = { error: 0, attention: 1, active: 2, disconnected: 3, inactive: 4 };

  columns.forEach((type, col) => {
    const list = graph.nodes.filter((n) => n.type === type).sort((a, b) => rank[a.status] - rank[b.status] || a.label.localeCompare(b.label));
    const x = L.left + col * (L.w + L.colGap);
    let y = L.top;
    if (collapsed.has(type)) {
      const counts = list.reduce((m, n) => ({ ...m, [n.status]: (m[n.status] ?? 0) + 1 }), {});
      const worst = Object.keys(rank).find((s) => counts[s] && (s === "error" || s === "attention")) ?? (counts.active ? "active" : list[0]?.status ?? "inactive");
      const id = `group:${type}`;
      drawn.push({ id, type, group: true, label: `${list.length} ${TYPES[type].plural.toLowerCase()}`, sub: Object.entries(counts).map(([s, n]) => `${n} ${STATES[s].label.toLowerCase()}`).join(" · ") || "None yet", status: worst, x, y, w: L.w, h: L.h, members: list.map((n) => n.id) });
      list.forEach((n) => alias.set(n.id, id));
      return;
    }
    for (const n of list) {
      drawn.push({ ...n, x, y, w: L.w, h: L.h });
      alias.set(n.id, n.id);
      y += L.h + L.gapY;
      if (expanded.has(n.id) && n.children?.length) {
        for (const c of n.children) {
          drawn.push({ ...c, type, child: true, parent: n.id, status: c.status ?? n.status, x: x + 18, y, w: L.w - 18, h: L.childH });
          y += L.childH + L.childGap;
        }
        y += L.gapY - L.childGap;
      }
    }
  });

  /* Centre each column vertically against the tallest one. */
  const heights = columns.map((t) => {
    const col = drawn.filter((n) => n.type === t);
    return col.length ? Math.max(...col.map((n) => n.y + n.h)) - L.top : 0;
  });
  const tallest = Math.max(0, ...heights);
  columns.forEach((t, i) => {
    const shift = (tallest - heights[i]) / 2;
    drawn.filter((n) => n.type === t).forEach((n) => { n.y += shift; });
  });

  const seen = new Map();
  for (const e of graph.edges) {
    const from = alias.get(e.from);
    const to = alias.get(e.to);
    if (!from || !to || from === to) continue;
    const id = `${from}>${to}`;
    const row = seen.get(id);
    if (row) { row.count += 1; row.sources.push(e); continue; }
    seen.set(id, { ...e, id, from, to, count: 1, sources: [e] });
  }
  for (const n of drawn) if (n.child) seen.set(`${n.parent}>${n.id}`, { id: `${n.parent}>${n.id}`, from: n.parent, to: n.id, kind: "child", label: "contains", labels: ["contains"], count: 1, child: true, sources: [] });

  const width = L.left * 2 + Math.max(1, columns.length) * L.w + Math.max(0, columns.length - 1) * L.colGap;
  const height = L.top + tallest + 40;
  return { nodes: drawn, edges: [...seen.values()], columns, width, height };
}

/** Plain-text description of a node and its links, for Ask the Brain. */
export function describeNode(graph, node) {
  if (!node) return "";
  const { incoming, outgoing } = neighbours(graph, node.id);
  const lines = [`${TYPES[node.type].label}: ${node.label}. Status: ${STATES[node.status].label}.${node.sub ? ` ${node.sub}.` : ""}`];
  if (node.detail) lines.push(node.detail);
  if (node.missing?.length) lines.push(`Depends on services that aren't ready: ${node.missing.join(", ")}.`);
  if (node.issues?.length) lines.push(`Setup problems: ${node.issues.map((i) => i.text).join("; ")}.`);
  incoming.forEach(({ node: n, edge }) => lines.push(`${n.label} (${TYPES[n.type].label}) ${edge.labels.join(", ")} it.`));
  outgoing.forEach(({ node: n, edge }) => lines.push(`It ${edge.labels.join(", ")} ${n.label} (${TYPES[n.type].label}).`));
  return lines.join("\n");
}

/** One line per node type with counts per status, for the page summary sent to the Brain. */
export function graphSummary(graph) {
  return TYPE_ORDER.map((t) => {
    const list = graph.nodes.filter((n) => n.type === t);
    const counts = list.reduce((m, n) => ({ ...m, [n.status]: (m[n.status] ?? 0) + 1 }), {});
    const problems = list.filter((n) => n.status === "error" || n.status === "attention").map((n) => n.label);
    return `- ${TYPES[t].plural}: ${list.length} (${Object.entries(counts).map(([s, n]) => `${n} ${STATES[s].label.toLowerCase()}`).join(", ") || "none"})${problems.length ? `. Needing attention: ${problems.slice(0, 8).join(", ")}` : ""}`;
  }).join("\n") + `\n- ${graph.edges.length} connections in total.`;
}
