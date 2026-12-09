/*
  Agent Setup: what each agent is allowed to do. Role, tasks, tools (with access level and the code rule that
  limits each one), skills (click to read the SKILL.md) and limits. Read-only: change it in backend/agents/.
*/
import React from "react";
import clsx from "clsx";
import { Bot as BotIcon, FileText as FileTextIcon, ListChecks as ListChecksIcon, Puzzle as PuzzleIcon, ShieldCheck as ShieldIcon, Wrench as WrenchIcon } from "lucide-react";
import { Badge, Drawer, KeyValues, PageHeader, Panel, StatStrip } from "../../components/ui.jsx";
import { ACCESS, KIND_LABEL, useAgentSetup } from "../../lib/agentSetup.js";

const ORDER = { head: 0, specialist: 1, assistant: 2 };
const usd = (n) => `$${Number(n).toFixed(2)}`;

function Section({ icon: Icon, title, count, children }) {
  return (
    <div className="mt-4">
      <div className="label mb-1.5 flex items-center gap-1.5">
        <Icon size={13} />
        {title}
        {count != null && <span className="text-sub font-normal">({count})</span>}
      </div>
      {children}
    </div>
  );
}

function AgentCard({ a, onSkill, onPrompt }) {
  const live = a.status === "live";
  return (
    <div className="card p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <BotIcon size={16} className="text-accent shrink-0" />
            <h3 className="font-semibold truncate">{a.name}</h3>
          </div>
          <div className="text-xs text-sub mt-0.5">
            {KIND_LABEL[a.kind]}
            {a.preview_of && <> · preview of {a.preview_of.replace("_", " ")}</>}
          </div>
        </div>
        <Badge tone={live ? "good" : "neutral"}>{live ? "Live" : `Planned · ${a.milestone}`}</Badge>
      </div>

      <p className="text-sm mt-3">{a.role}</p>

      <Section icon={ListChecksIcon} title="Tasks" count={a.tasks.length}>
        <ul className="text-sm space-y-1 list-disc pl-5">
          {a.tasks.map((t) => <li key={t}>{t.includes("_") && !t.includes(" ") ? <code className="text-[12px]">{t}</code> : t}</li>)}
        </ul>
      </Section>

      <Section icon={PuzzleIcon} title="Skills" count={a.skills.length}>
        <div className="flex flex-wrap gap-1.5">
          {a.skills.map((s) => (
            <button key={s.name} type="button" className="chip bg-accent/10 text-accent hover:bg-accent/20" title={s.description} onClick={() => onSkill(s, a)}>
              {s.name}
            </button>
          ))}
        </div>
      </Section>

      <Section icon={WrenchIcon} title="Tool access" count={a.tools.length}>
        {a.tools.length === 0 ? (
          <p className="text-sm text-sub">No tools. Answers in one pass from the context it is given; cannot read, change or send anything.</p>
        ) : (
          <ul className="divide-y divide-line border border-line rounded-lg">
            {a.tools.map((t) => (
              <li key={t.name} className="px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <code className="text-[12px] truncate">{t.name}</code>
                  <span title={ACCESS[t.access].hint}><Badge tone={ACCESS[t.access].tone}>{ACCESS[t.access].label}</Badge></span>
                </div>
                <div className="text-xs text-sub mt-0.5">{t.summary}</div>
                {t.guard && (
                  <div className="text-xs mt-1 flex gap-1 items-start">
                    <ShieldIcon size={12} className="text-success shrink-0 mt-0.5" />
                    <span>{t.guard}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section icon={FileTextIcon} title="Returns">
        <div className="flex flex-wrap gap-1">
          {a.output.map((o) => <code key={o} className="text-[11px] bg-muted rounded px-1.5 py-0.5">{o}</code>)}
        </div>
      </Section>

      <div className="mt-4 pt-3 border-t border-line flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sub">
        <span className="font-mono">{a.limits.model}</span>
        <span>{a.limits.max_turns} turns</span>
        <span>{usd(a.limits.max_budget_usd)} max</span>
        <span>{Math.round(a.limits.wall_clock_s)} s</span>
        {a.limits.max_delegations_per_task && <span>{a.limits.max_delegations_per_task} delegations</span>}
        {a.prompt && (
          <button type="button" className="ml-auto text-accent hover:underline" onClick={() => onPrompt(a)}>
            View prompt
          </button>
        )}
      </div>
    </div>
  );
}

function AgentSetupPage() {
  const { agents, source } = useAgentSetup();
  const [skill, setSkill] = React.useState(null);
  const [prompt, setPrompt] = React.useState(null);

  const sorted = [...agents].sort((x, y) => ORDER[x.kind] - ORDER[y.kind]);
  const skillNames = new Set(agents.flatMap((a) => a.skills.map((s) => s.name)));
  const usedBy = (name) => agents.filter((a) => a.skills.some((s) => s.name === name)).map((a) => a.name);
  const toolCount = agents.reduce((n, a) => n + a.tools.length, 0);

  return (
    <React.Fragment>
      <PageHeader
        title="Agent Setup"
        sub="What each agent does, which skills guide it, and exactly which tools it may use. Agents never send email directly: send tools go through guarded send, which checks the Event Map link, approvals and switches first."
        actions={
          <Badge tone={source === "live" ? "good" : source === "loading" ? "neutral" : "warn"}>
            {source === "live" ? "Live from backend" : source === "loading" ? "Loading…" : "Backend offline · showing saved copy"}
          </Badge>
        }
      />
      <StatStrip
        items={[
          { label: "Agents", value: agents.length },
          { label: "Live now", value: agents.filter((a) => a.status === "live").length, tone: "good", hint: "assistants in the app" },
          { label: "Planned", value: agents.filter((a) => a.status === "planned").length, hint: "built in M6–M8" },
          { label: "Skills", value: skillNames.size },
          { label: "Tools", value: toolCount },
          { label: "Send tools", value: agents.reduce((n, a) => n + a.tools.filter((t) => t.access === "send").length, 0), hint: "all via guarded send" },
        ]}
      />

      <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
        {sorted.map((a) => (
          <AgentCard key={a.key} a={a} onSkill={(s) => setSkill(s)} onPrompt={setPrompt} />
        ))}
      </div>

      <Panel className="mt-4" title="Tool access levels">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 text-sm">
          {Object.entries(ACCESS).map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1">
              <span><Badge tone={v.tone}>{v.label}</Badge></span>
              <span className="text-xs text-sub">{v.hint}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-sub mt-3">
          Skills live in <code>backend/agents/skills/</code> and change through reviewed pull requests. They never contain links, dates, prices or event names: those come from tools and the Event Map.
        </p>
      </Panel>

      <Drawer open={!!skill} onClose={() => setSkill(null)} title={skill?.name} sub={skill?.description}>
        {skill && (
          <div>
            <KeyValues items={[["Used by", usedBy(skill.name).join(", ")], ["File", <code key="f" className="text-[12px]">{skill.path}</code>]]} />
            <pre className={clsx("mt-4 whitespace-pre-wrap text-[13px] leading-relaxed font-sans")}>{skill.body}</pre>
          </div>
        )}
      </Drawer>

      <Drawer open={!!prompt} onClose={() => setPrompt(null)} title={prompt ? `${prompt.name} prompt` : ""} sub={prompt ? `backend/agents/${prompt.folder}/prompt.md` : ""}>
        {prompt && <pre className="whitespace-pre-wrap text-[13px] leading-relaxed font-sans">{prompt.prompt}</pre>}
      </Drawer>
    </React.Fragment>
  );
}

export { AgentSetupPage };
