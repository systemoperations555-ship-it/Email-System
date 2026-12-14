/*
  Skills: the SKILL.md files in backend/agents/skills/ that are assigned to an agent.
  Source of truth is the agent registry (GET /api/agents, or the saved snapshot), so this page
  lists exactly the skills agents use, nothing more.
*/
import React from "react";
import { Bot as BotIcon, Puzzle as PuzzleIcon, Search as SearchIcon } from "lucide-react";
import { Badge, Drawer, EmptyState, KeyValues, PageHeader } from "../../components/ui.jsx";
import { useAgentSetup } from "../../lib/agentSetup.js";

function useSkills() {
  const { agents, source } = useAgentSetup();
  const skills = React.useMemo(() => {
    const byName = new Map();
    for (const a of agents) {
      for (const s of a.skills) {
        const cur = byName.get(s.name) ?? { ...s, agents: [] };
        cur.agents.push(a.name);
        byName.set(s.name, cur);
      }
    }
    return [...byName.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [agents]);
  return { skills, source };
}

function SkillsSettingsPage() {
  const { skills, source } = useSkills();
  const [q, setQ] = React.useState("");
  const [open, setOpen] = React.useState(null);
  const shown = skills.filter((s) => `${s.name} ${s.description} ${s.agents.join(" ")}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <React.Fragment>
      <PageHeader
        title="Skills"
        sub={<>The playbooks agents work from, one per <code>SKILL.md</code>. Click a skill to read it. Upload new skills in Agent Setup → Skills.</>}
        actions={<Badge tone={source === "live" ? "good" : "neutral"}>{skills.length} skills · {source === "live" ? "live" : "saved copy"}</Badge>}
      />
      <label className="relative block max-w-sm mb-4">
        <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a skill" aria-label="Find a skill" className="ctl w-full !pl-8" />
      </label>
      {!shown.length ? (
        <div className="card"><EmptyState icon={PuzzleIcon} title="No skills match">Try another search.</EmptyState></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <button type="button" onClick={() => setOpen(s)} className="card p-4 text-left flex flex-col min-w-0 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40" key={s.name}>
              <div className="flex items-center gap-2 min-w-0">
                <PuzzleIcon size={16} className="text-accent shrink-0" />
                <code className="text-sm font-semibold truncate" title={s.name}>{s.name}</code>{s.uploaded && <Badge tone="brand">Uploaded</Badge>}
              </div>
              <p className="text-sm text-sub mt-2 flex-1 line-clamp-3">{s.description}</p>
              <div className="mt-3 pt-3 border-t border-line flex flex-wrap gap-1.5 items-center text-xs text-sub">
                <BotIcon size={12} />
                {s.agents.map((a) => <span className="chip bg-muted" key={a}>{a}</span>)}
              </div>
            </button>
          ))}
        </div>
      )}
      <Drawer open={!!open} onClose={() => setOpen(null)} title={open?.name} sub={open?.description}>
        {open && (
          <div>
            <KeyValues items={[["Used by", open.agents.join(", ")], ["File", <code key="f" className="text-[12px]">{open.path}</code>]]} />
            <pre className="mt-4 whitespace-pre-wrap text-[13px] leading-relaxed font-sans">{open.body}</pre>
          </div>
        )}
      </Drawer>
    </React.Fragment>
  );
}

export { SkillsSettingsPage };
export default SkillsSettingsPage;
