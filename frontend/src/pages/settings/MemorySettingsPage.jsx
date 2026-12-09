import React from "react";
import { Brain as BrainIcon } from "lucide-react";
import { Badge as _Component9, EmptyState, KeyValues, PageHeader as Je, ProvBadge as _Component3, Tabs as _Component35 } from "../../components/ui.jsx";
import { Qa } from "../../data/seed.js";

const Ame = ["All", "Working", "Long-term", "Customer", "Employee", "Agent", "Project", "Decision", "SOP"];

const R6 = {
  Working: {
    store: "agent_sessions (TTL)",
    life: "Hours"
  },
  "Long-term": {
    store: "memory_facts + pgvector",
    life: "Until superseded"
  },
  Customer: {
    store: "Graph + memory_facts (entity-scoped)",
    life: "Permanent, PII-controlled"
  },
  Employee: {
    store: "team_members + memory",
    life: "Employment"
  },
  Agent: {
    store: "agent_memory (versioned)",
    life: "Versioned"
  },
  Project: {
    store: "projects + memory",
    life: "Project + archive"
  },
  Decision: {
    store: "decisions",
    life: "Permanent"
  },
  SOP: {
    store: "playbook_rules (versioned)",
    life: "Versioned"
  }
};

function MemorySettingsPage() {
  const [e, t] = React.useState("All");
  const [n, r] = React.useState({});
  const a = Qa.filter(s => e === "All" || s.type === e);
  return <React.Fragment><Je title="Business Memory" sub="Where the Brain keeps what it knows — with source, confidence, freshness and who can read it. Verify, edit, supersede or forget any memory (audited)." /><_Component35 tabs={Ame.map(s => ({
      id: s,
      label: s,
      count: s === "All" ? Qa.length : Qa.filter(o => o.type === s).length
    }))} value={e} onChange={t} />{e !== "All" && <div className="text-xs text-sub mb-4 rounded-[10px] bg-muted px-3 py-2 inline-block">Stored in <b className="text-ink">{R6[e].store}</b> · lifetime <b className="text-ink">{R6[e].life}</b></div>}{!a.length && <div className="card"><EmptyState icon={BrainIcon} title={`No ${e.toLowerCase()} memories yet`} /></div>}<div className="grid gap-4 md:grid-cols-2 items-start">{a.map(s => <div className="card p-5 flex flex-col" key={s.id}><div className="flex flex-wrap gap-1.5 items-center"><_Component9 tone="brand">{s.type}</_Component9><_Component3 prov={s.prov} />{s.sensitive && <_Component9 tone="warn">Restricted · Exec</_Component9>}{s.text.startsWith("CONFLICT") && <_Component9 tone="bad">Contradiction detected</_Component9>}{n[s.id] && <_Component9 tone="good">Verified by you</_Component9>}</div><p className="text-sm mt-2">{s.text}</p><KeyValues className="mt-3 pt-3 border-t border-line" items={[["Source", s.source], ["Confidence", `${Math.round(s.confidence * 100)}%`], ["Updated", s.updated], ["Readers", s.readers.join(", ")]]} /><div className="flex flex-wrap gap-1.5 mt-4"><button className="btn !py-1 !text-xs" onClick={() => r(o => ({
            ...o,
            [s.id]: true
          }))}>Verify</button><button className="btn !py-1 !text-xs">Edit</button><button className="btn !py-1 !text-xs">Supersede</button><button className="btn !py-1 !text-xs">Forget</button></div></div>)}</div></React.Fragment>;
}

export { MemorySettingsPage };
export default MemorySettingsPage;
