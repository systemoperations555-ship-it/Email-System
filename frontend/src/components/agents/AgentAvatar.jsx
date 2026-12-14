import clsx from "clsx";
import { Bot, BrainCircuit, CalendarClock, ChartColumn, Inbox, MessagesSquare, Sparkles, Zap } from "lucide-react";

/** One icon per agent in the registry (backend/agents/registry.py), chosen for what it does. */
const AGENT_ICONS = {
  orchestrator: BrainCircuit,
  inbox_manager: Inbox,
  reply_agent: MessagesSquare,
  followup_agent: CalendarClock,
  campaign_analyzer: ChartColumn,
  brain: Sparkles,
};

/** Each group gets its own gradient so a team reads as a group at a glance. */
export const POD_STYLES = {
  Specialists: { from: "#0a84ff", to: "#5e5ce6", tint: "10 132 255" },
  Assistants: { from: "#bf5af2", to: "#5e5ce6", tint: "191 90 242" },
};
const COORDINATOR_STYLE = { from: "#1d1d1f", to: "#48484a", tint: "29 29 31" };

export const STATUS_DOT = {
  Working: "bg-emerald-500",
  Idle: "bg-sky-500",
  Paused: "bg-amber-500",
  "Not deployed": "bg-zinc-400",
};

export function agentIcon(agent) {
  if (agent.kind === "job") return Zap;
  if (agent.kind === "subagent") return Bot;
  return AGENT_ICONS[agent.id] ?? Bot;
}

export function agentGradient(agent) {
  if (agent.kind === "coordinator") return COORDINATOR_STYLE;
  return POD_STYLES[agent.pod] ?? POD_STYLES.Specialists;
}

const SIZES = {
  xs: { box: "h-6 w-6 rounded-[7px]", icon: 13, dot: "h-2 w-2 -right-0.5 -bottom-0.5" },
  sm: { box: "h-9 w-9 rounded-[10px]", icon: 17, dot: "h-2.5 w-2.5 -right-0.5 -bottom-0.5" },
  md: { box: "h-11 w-11 rounded-[12px]", icon: 21, dot: "h-3 w-3 -right-0.5 -bottom-0.5" },
  lg: { box: "h-16 w-16 rounded-[18px]", icon: 30, dot: "h-3.5 w-3.5 right-0 bottom-0" },
};

/**
 * App-icon style avatar: a squircle with the pod's gradient, a soft top highlight
 * and a status dot. "Working" agents get a gentle pulse on the dot.
 */
export function AgentAvatar({ agent, size = "md", showStatus = true, className }) {
  const Icon = agentIcon(agent);
  const g = agentGradient(agent);
  const s = SIZES[size];
  const working = agent.status === "Working";
  return (
    <span className={clsx("relative inline-flex shrink-0", className)}>
      <span
        className={clsx("agent-avatar inline-flex items-center justify-center text-white", s.box)}
        style={{ backgroundImage: `linear-gradient(160deg, ${g.from}, ${g.to})`, "--tint": g.tint }}
        aria-hidden="true"
      >
        <Icon size={s.icon} strokeWidth={2} />
      </span>
      {showStatus && agent.status && (
        <span className={clsx("absolute rounded-full ring-2 ring-panel", s.dot, STATUS_DOT[agent.status] ?? "bg-zinc-400")}>
          {working && <span className="status-pulse absolute inset-0 rounded-full bg-emerald-500" />}
        </span>
      )}
    </span>
  );
}

export default AgentAvatar;
