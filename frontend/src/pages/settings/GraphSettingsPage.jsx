/*
  Business Graph: the relationships that drive the cold email system, and only those.
  Campaign → event (from the Event Map), agent → skills, tools and delegates, skill → agents.
  Click a campaign, event, agent or skill node to re-centre on it.
*/
import React from "react";
import { PageHeader, Panel, Section } from "../../components/ui.jsx";
import { useAgentSetup } from "../../lib/agentSetup.js";
import { EMAIL_CAMPAIGNS, LUMA_EVENTS, useEventMap } from "../../lib/eventMap.js";

const COLORS = {
  Campaigns: "rgb(var(--accent))",
  Events: "#0ea5e9",
  Agents: "#14b8a6",
  Skills: "#a855f7",
  Tools: "#f59e0b",
};

const EVENT = Object.fromEntries(LUMA_EVENTS.map((e) => [e.id, e]));
const shortEvent = (e) => (e ? `${e.name.replace(" VC Reverse Pitch", " VCRP")} ${e.date?.slice(5) ?? ""}`.trim() : "");
/* Agents that work every email campaign's replies and results. */
const CAMPAIGN_AGENTS = ["inbox_manager", "reply_agent", "followup_agent", "campaign_analyzer"];

function neighbours(center, { agents, map }) {
  const out = [];
  const add = (ref, group) => { if (ref.label && !out.some((o) => o.ref.kind === ref.kind && o.ref.id === ref.id)) out.push({ ref, group }); };
  const agentByKey = Object.fromEntries(agents.map((a) => [a.key, a]));

  if (center.kind === "campaign") {
    const ev = EVENT[map[center.id]?.eventId];
    if (ev) add({ kind: "event", id: ev.id, label: shortEvent(ev) }, "Events");
    CAMPAIGN_AGENTS.forEach((k) => agentByKey[k] && add({ kind: "agent", id: k, label: agentByKey[k].name }, "Agents"));
  } else if (center.kind === "event") {
    EMAIL_CAMPAIGNS.filter((c) => map[c.id]?.eventId === center.id).forEach((c) => add({ kind: "campaign", id: c.id, label: c.name }, "Campaigns"));
  } else if (center.kind === "agent") {
    const a = agentByKey[center.id];
    if (a) {
      a.delegates_to.forEach((k) => agentByKey[k] && add({ kind: "agent", id: k, label: agentByKey[k].name }, "Agents"));
      agents.filter((x) => x.delegates_to.includes(a.key)).forEach((x) => add({ kind: "agent", id: x.key, label: x.name }, "Agents"));
      a.skills.forEach((s) => add({ kind: "skill", id: s.name, label: s.name }, "Skills"));
      a.tools.forEach((t) => add({ kind: "tool", id: t.name, label: t.name }, "Tools"));
    }
  } else if (center.kind === "skill") {
    agents.filter((a) => a.skills.some((s) => s.name === center.id)).forEach((a) => add({ kind: "agent", id: a.key, label: a.name }, "Agents"));
  }
  return out.slice(0, 18);
}

function GraphSettingsPage() {
  const { agents } = useAgentSetup();
  const { map } = useEventMap();
  const starts = React.useMemo(() => [
    ...EMAIL_CAMPAIGNS.slice(0, 3).map((c) => ({ kind: "campaign", id: c.id, label: c.name })),
    ...agents.filter((a) => a.kind !== "assistant").slice(0, 3).map((a) => ({ kind: "agent", id: a.key, label: a.name })),
  ], [agents]);
  const [center, setCenter] = React.useState(null);
  const c = center ?? starts[0];
  const nodes = React.useMemo(() => (c ? neighbours(c, { agents, map }) : []), [c, agents, map]);

  const W = 760, H = 520, cx = W / 2, cy = H / 2, R = 200;
  const pos = (i) => {
    const a = (i / Math.max(nodes.length, 1)) * Math.PI * 2 - Math.PI / 2;
    return [cx + R * Math.cos(a), cy + R * 0.82 * Math.sin(a)];
  };
  const clickable = (k) => ["campaign", "event", "agent", "skill"].includes(k);

  if (!c) return <PageHeader title="Business Graph" sub="Loading…" />;
  return (
    <React.Fragment>
      <PageHeader title="Business Graph" sub="How campaigns, events, agents, skills and tools connect. Click a node to centre on it." />
      <Section title="Centre on">
        <div className="overflow-x-auto scroll-thin">
          <div className="seg seg-lg flex-nowrap" role="radiogroup" aria-label="Centre on">
            {starts.map((d) => (
              <button type="button" role="radio" aria-checked={c.id === d.id} onClick={() => setCenter(d)} className="seg-item whitespace-nowrap" key={d.kind + d.id}>{d.label}</button>
            ))}
          </div>
        </div>
      </Section>
      <Section>
        <Panel title={`Connections of ${c.label}`} sub={`${nodes.length} linked record${nodes.length === 1 ? "" : "s"}`} flush>
          <div className="overflow-x-auto scroll-thin px-2">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[620px] max-h-[600px]" role="img" aria-label={`Graph centred on ${c.label}`}>
              {nodes.map((_, i) => { const [x, y] = pos(i); return <line x1={cx} y1={cy} x2={x} y2={y} stroke="rgb(var(--line))" strokeWidth={1.5} key={"l" + i} />; })}
              <circle cx={cx} cy={cy} r={48} fill="rgb(var(--accent))" />
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" fill="white" fontSize={12} fontWeight={600}>{c.label.slice(0, 18)}</text>
              {nodes.map((n, i) => {
                const [x, y] = pos(i);
                const can = clickable(n.ref.kind);
                return (
                  <g className={can ? "cursor-pointer" : undefined} onClick={() => can && setCenter(n.ref)} key={n.ref.kind + n.ref.id}>
                    <circle cx={x} cy={y} r={9} fill={COLORS[n.group]} />
                    <text x={x} y={y + 22} textAnchor="middle" fontSize={11} className="fill-current text-ink">{n.ref.label.slice(0, 26)}</text>
                    <text x={x} y={y + 35} textAnchor="middle" fontSize={9} fill="rgb(var(--sub))">{n.group}</text>
                  </g>
                );
              })}
              {!nodes.length && <text x={cx} y={cy + 80} textAnchor="middle" fontSize={12} fill="rgb(var(--sub))">No links yet. Map this campaign to an event in Event Map.</text>}
            </svg>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-2 px-5 py-3 border-t border-line text-xs text-sub">
            {Object.entries(COLORS).map(([k, v]) => <span className="inline-flex items-center gap-1.5" key={k}><span className="h-2.5 w-2.5 rounded-full" style={{ background: v }} />{k}</span>)}
          </div>
        </Panel>
      </Section>
    </React.Fragment>
  );
}

export { GraphSettingsPage };
export default GraphSettingsPage;
