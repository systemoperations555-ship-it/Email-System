import React from "react";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Link, useParams, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowLeft as ArrowLeftIcon, Bot as BotIcon, Check as CheckIcon, ChevronRight as ChevronRightIcon, CircleCheck as CircleCheckIcon, Clock as ClockIcon, Crown as CrownIcon, Database as DatabaseIcon, FileText as FileTextIcon, Globe as GlobeIcon, ListTodo as ListTodoIcon, Lock as LockIcon, MessageSquare as MessageSquareIcon, Settings2 as Settings2Icon, Terminal as TerminalIcon, TriangleAlert as TriangleAlertIcon, X as XIcon, Zap as ZapIcon } from "lucide-react";
import { Hp, RL, _Component14 } from "../../components/shared.jsx";
import { Badge as _Component9, Drawer, EmptyState, KeyValues, PageHeader, Panel as _Component19, ProvBadge as _Component3, Select, Tabs as _Component35 } from "../../components/ui.jsx";
import { Qa, Tg, Tv, wa, yn } from "../../data/seed.js";
import { B1, Tn, _g, fn } from "../../lib/core.js";

function XSe(e) {
  const t = [];
  for (const a of e.knowledge) {
    const s = _g[a];
    if (s) {
      t.push({
        name: s.title,
        where: s.system,
        use: "Knowledge source",
        docId: a
      });
    }
  }
  const n = e.systemPrompt;
  for (const a of n.matchAll(/claude\/[\w./-]+/g)) {
    t.push({
      name: a[0],
      where: "Claude project",
      use: "Reads and writes during runs"
    });
  }
  const r = [[/do-not-contact/i, "F&F Do-Not-Contact: Approved Guests", "Google Sheets"], [/VCRP_Utah_Masterlist/, "VCRP_Utah_Masterlist", "Google Sheets"], [/UT_Ecom_Master_List|UT eCom/i, "UT_Ecom_Master_List", "Google Sheets"], [/F&F Outbound HQ|Events table/i, "F&F Outbound HQ · Events", "Notion"], [/master/i, "City VCRP master sheets", "Google Sheets"], [/Airtable|Sponsor Lead Gen/i, "Sponsor Lead Gen Dashboard", "Airtable"], [/dashboard/i, "Event dashboards (artifacts)", "Claude artifacts"]];
  for (const [a, s, o] of r) {
    if (a.test(n) && !t.some(l => l.name === s)) {
      t.push({
        name: s,
        where: o,
        use: e.kind === "job" ? "Used by this job" : "Referenced in instructions"
      });
    }
  }
  return t;
}

function ZSe(e, t, n) {
  var a;
  const r = [];
  for (const s of wa.filter(o => o.agent === e.id)) {
    r.push({
      at: `2026-11-26 ${s.at}`,
      kind: "action",
      text: s.action,
      detail: `${s.state} · ${s.level} · ${s.rationale} `,
      prov: "sample"
    });
  }
  for (const s of yn.filter(o => o.assignee === e.id)) {
    for (const o of s.history) {
      r.push({
        at: o.at,
        kind: "task",
        text: `${s.title}: ${o.what} `,
        detail: o.who,
        prov: s.prov
      });
    }
  }
  e.job ?? e.children.map(s => {
    var o;
    if ((o = Tn[s]) == null) {
      return undefined;
    } else {
      return o.job;
    }
  }).find(Boolean);
  for (const s of [e, ...e.children.map(o => Tn[o])]) {
    if ((a = s == null ? undefined : s.job) != null && a.lastRun) {
      r.push({
        at: s.job.lastRun.at.replace("T", " ").slice(0, 16),
        kind: s.job.lastRun.status === "failed" ? "error" : "run",
        text: `${s.job.name} ran (${s.job.lastRun.status})`,
        detail: `Tools available: ${s.job.connectors.slice(0, 5).join(", ")}${s.job.connectors.length > 5 ? "…" : ""} `,
        prov: "live"
      });
    }
  }
  for (const s of (t == null ? undefined : t.turns) ?? []) {
    r.push({
      at: s.at.replace("T", " ").slice(0, 16),
      kind: "message",
      text: s.role === "user" ? "You asked" : `${e.name} replied`,
      detail: s.content.slice(0, 160),
      prov: "live"
    });
  }
  for (const s of n) {
    r.push({
      at: s.at.replace("T", " ").slice(0, 16),
      kind: "config",
      text: "Configuration changed",
      detail: s.summary,
      prov: "live"
    });
  }
  if (e.kind === "specialist") {
    r.push({
      at: "2026-11-26 07:30",
      kind: "message",
      text: `Reported to ${Tn.orchestrator.name} `,
      detail: "Run summary posted to the coordinator and the activity log.",
      prov: "sample"
    });
  }
  return r.sort((s, o) => o.at.localeCompare(s.at));
}

const JSe = {
  action: CircleCheckIcon,
  run: ZapIcon,
  message: MessageSquareIcon,
  config: Settings2Icon,
  task: ListTodoIcon,
  error: TriangleAlertIcon
};

function AgentDetailPage() {
  var E;
  var A;
  var O;
  var L;
  var K;
  const {
    id: e
  } = useParams();
  const [t] = useSearchParams();
  const n = Tn[decodeURIComponent(e ?? "")];
  const [r, a] = React.useState(t.get("tab") ?? "overview");
  const [s, o] = React.useState(false);
  const [l, c] = React.useState(null);
  const [u, d] = React.useState(null);
  const f = B1((n == null ? undefined : n.id) ?? "");
  const p = fn("agentChats");
  const [h, v] = React.useState("All");
  const lastFile = React.useRef(null);
  if (u) lastFile.current = u;
  const shownFile = lastFile.current;
  const m = React.useMemo(() => n ? ZSe(n, p.docs.find(I => I.id === n.id), f.versions) : [], [n, p.docs, f.versions]);
  if (!n) {
    return <React.Fragment><PageHeader title="Agent" /><div className="card"><EmptyState icon={BotIcon} title="Agent not found" action={<Link to="/agents" className="btn">Back to the team</Link>} /></div></React.Fragment>;
  }
  const y = n.parentId ? Tn[n.parentId] : undefined;
  const x = f.merged.systemPrompt ?? n.systemPrompt;
  const b = {
    ...n.behavior,
    ...(f.merged.behavior ?? {})
  };
  const g = new Set(f.merged.tools ?? n.tools);
  const w = Tv.filter(I => n.skills.includes(I.name));
  const k = XSe(n);
  const N = Qa.filter(I => I.readers.some(X => X === "All agents" || n.name.toLowerCase().includes(X.toLowerCase().split(" ")[0])));
  const S = wa.filter(I => I.agent === n.id);
  const _ = yn.filter(I => I.assignee === n.id);
  const j = n.kind === "coordinator" ? <CrownIcon size={20} /> : n.kind === "job" ? <ZapIcon size={20} /> : <BotIcon size={20} />;
  const T = I => /browser|chrome/i.test(I) ? GlobeIcon : /bash|python/i.test(I) ? TerminalIcon : /sheets|airtable|notion|drive|docs/i.test(I) ? DatabaseIcon : FileTextIcon;
  return <React.Fragment><PageHeader title={<span className="inline-flex items-center gap-3 min-w-0"><AgentAvatar agent={n} size="md" /><span className="truncate">{f.merged.name ?? n.name}</span></span>} sub={<span className="flex flex-wrap items-center gap-1.5"><Hp s={n.status} />{n.kind === "job" && <_Component9 tone="good"><ZapIcon size={11} />Live scheduled job</_Component9>}{f.customized && <_Component9 tone="brand">Customized</_Component9>}<span>{f.merged.role ?? n.role}{y && <React.Fragment> · reports to <Link to={`/agents/${y.id}`} className="text-accent hover:underline">{y.name}</Link></React.Fragment>} · {n.statusReason}</span></span>} actions={<React.Fragment><Link to="/agents" className="btn"><ArrowLeftIcon size={14} />AI Team</Link><button className="btn" onClick={() => o(true)}><MessageSquareIcon size={14} />Open chat</button><Link to={`/settings/agents?agent=${encodeURIComponent(n.id)}`} className="btn-primary"><Settings2Icon size={14} />Configure</Link></React.Fragment>} /><_Component35 tabs={[{
      id: "overview",
      label: "Overview"
    }, {
      id: "instructions",
      label: "Instructions & behavior"
    }, {
      id: "tools",
      label: "Tools & integrations",
      count: g.size
    }, {
      id: "skills",
      label: "Skills",
      count: w.length
    }, {
      id: "files",
      label: "Files & knowledge",
      count: k.length + N.length
    }, {
      id: "work",
      label: "Current work"
    }, {
      id: "activity",
      label: "Activity & logs",
      count: m.length
    }]} value={r} onChange={a} />{r === "overview" && <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]"><div className="space-y-4"><_Component19 title="What this agent does"><p className="text-sm">{f.merged.description ?? n.description}</p><h4 className="text-sm font-semibold mt-5 mb-1.5">Primary responsibilities</h4><ul className="text-sm list-disc pl-5 space-y-1">{n.responsibilities.map(I => <li key={I}>{I}</li>)}</ul>{n.objectives.length > 0 && <React.Fragment><h4 className="text-sm font-semibold mt-5 mb-1.5">Objectives</h4><ul className="text-sm space-y-1">{n.objectives.map(I => <li className="flex gap-2" key={I}><CircleCheckIcon size={14} className="text-accent shrink-0 mt-0.5" />{I}</li>)}</ul></React.Fragment>}</_Component19>{n.children.length > 0 && <_Component19 title="Delegates to" sub={`${n.children.length} agent${n.children.length === 1 ? "" : "s"}`} flush><div className="divide-y divide-line">{n.children.map(I => {
              const X = Tn[I];
              return <Link to={`/agents/${encodeURIComponent(I)}`} className="px-5 py-3 hover:bg-muted/70 transition-colors flex items-center gap-2" key={I}><span className="flex-1 min-w-0"><span className="text-sm font-medium flex items-center gap-1">{X.kind === "job" && <ZapIcon size={12} className="text-success" />}{X.name}</span><span className="block text-xs text-sub truncate">{X.statusReason}</span></span><ChevronRightIcon size={14} className="text-sub" /></Link>;
            })}</div></_Component19>}</div><div className="space-y-4"><_Component19 title="At a glance"><KeyValues items={[["Status", <Hp s={n.status} />], ["Model", <span className="font-mono text-xs">{f.merged.model ?? n.model}</span>], ["Pod", n.pod], ["Coordinator", y ? <Link to={`/agents/${y.id}`} className="text-accent hover:underline">{y.name}</Link> : "Is the coordinator"], ["Completed", <span className="num">{n.completed}</span>], ["Active", <span className="num">{n.active}</span>], ["Last active", n.lastActive], n.job && ["Schedule", n.job.scheduleHuman], n.job && ["Next run", `${((E = n.job.nextRun) == null ? undefined : E.replace("T", " ").slice(0, 16)) ?? "—"} UTC`], n.job && ["Last run", n.job.lastRun ? `${n.job.lastRun.status}, ${n.job.lastRun.at.replace("T", " ").slice(0, 16)} UTC` : "Not run yet"]]} /><p className="text-[11px] text-sub mt-3">{n.job ? <React.Fragment><_Component3 prov="live" compact={true} /> From the scheduled task, 26 Nov.</React.Fragment> : <React.Fragment><_Component3 prov="sample" compact={true} /> Task counts are sample until the agent is deployed.</React.Fragment>}</p></_Component19>{n.autonomy.length > 0 && <_Component19 title="Can act alone vs needs approval" flush><ul className="text-sm divide-y divide-line">{n.autonomy.map(I => <li className="flex justify-between items-center gap-2 px-5 py-2.5" key={I.action}><span>{I.action}</span><_Component9 tone={I.level === "L1" || I.level === "L0" ? "warn" : "good"}>{I.level === "L1" ? "Needs approval" : I.level === "L0" ? "Alerts only" : I.level === "L2" ? "Acts, notifies" : "Acts alone"}</_Component9></li>)}</ul></_Component19>}</div></div>}{r === "instructions" && <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]"><_Component19 title="System prompt" sub={(A = n.job) != null && A.redacted ? "Credentials and embedded scripts are redacted here; they stay in the scheduled task." : f.merged.systemPrompt ? "Customized in Agent Settings" : "Default instructions"} action={<Link to={`/settings/agents?agent=${encodeURIComponent(n.id)}`} className="btn !py-1 !text-xs">Edit</Link>}><pre className="text-xs whitespace-pre-wrap font-mono bg-muted rounded-[10px] p-3 max-h-[560px] overflow-y-auto scroll-thin">{x}</pre></_Component19><div className="space-y-4"><_Component19 title="How it responds"><dl className="divide-y divide-line -my-2">{[["Interprets instructions", b.interpret], ["Processes requests", b.process], ["Makes decisions", b.decide], ["Structures responses", b.respond], ["Communication style", b.style], ["When it doesn’t know", b.unknowns], ["Works with other agents", b.collaborate], ["Asks for help", b.escalation], ["Reports to the coordinator", b.reporting]].map(([I, X]) => <div className="py-2.5" key={I}><dt className="text-xs text-sub">{I}</dt><dd className="text-sm mt-0.5">{X ?? "—"}</dd></div>)}</dl></_Component19>{b.restrictions.length > 0 && <_Component19 title="Rules and restrictions"><ul className="text-sm space-y-1">{b.restrictions.map(I => <li className="flex gap-2" key={I}><LockIcon size={13} className="text-danger shrink-0 mt-0.5" />{I}</li>)}</ul></_Component19>}{b.situations.length > 0 && <_Component19 title="Handling situations"><ul className="text-sm space-y-2">{b.situations.map(I => <li key={I.when}><b className="font-medium">{I.when}:</b> {I.then}</li>)}</ul></_Component19>}</div></div>}{r === "tools" && <_Component19 title="Tools and integrations" sub="What this agent can and cannot use"><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">{[...Tg].sort((I, X) => Number(g.has(X)) - Number(g.has(I))).map(I => {
          const X = T(I);
          const J = g.has(I);
          return <div className={clsx("rounded-[10px] border px-3 py-2.5 flex items-center gap-2 text-sm min-w-0", J ? "border-transparent bg-success-soft" : "border-line text-sub")} key={I}><X size={15} className={J ? "text-success shrink-0" : "text-sub shrink-0"} /><span className="flex-1 min-w-0 truncate" title={I}>{I}</span>{J ? <_Component9 tone="good"><CheckIcon size={11} />Access</_Component9> : <_Component9><XIcon size={11} />No access</_Component9>}</div>;
        })}</div><p className="text-xs text-sub mt-3">Change access in <Link to={`/settings/agents?agent=${encodeURIComponent(n.id)}`} className="text-accent hover:underline">Agent settings</Link>. Live jobs use the connectors attached to their scheduled task.</p></_Component19>}{r === "skills" && <div className="grid gap-4 md:grid-cols-2 items-start">{w.length ? w.map(I => {
        var J;
        const X = ((J = f.merged.skillsEnabled) == null ? undefined : J[I.name]) ?? true;
        return <div className="card p-5 min-w-0" key={I.name}><div className="flex justify-between gap-2"><code className="text-sm font-semibold truncate" title={I.name}>{I.name}</code><_Component9 tone={X ? "good" : "neutral"}>{X ? "Enabled" : "Disabled"}</_Component9></div><p className="text-sm mt-1.5">{I.desc}</p><p className="text-sm text-sub mt-1"><b className="text-ink font-medium">Enables:</b> {I.enables}</p><button className="btn !py-1 !text-xs mt-3" aria-expanded={l === I.name} onClick={() => c(l === I.name ? null : I.name)}>{l === I.name ? "Hide configuration" : "Inspect configuration"}</button>{l === I.name && <div className="mt-3 rounded-[10px] bg-muted p-3 text-sm space-y-1"><div className="text-xs text-sub">Trigger: {I.trigger} · Mode: {I.mode} · Last run: {I.last}</div><ul className="list-disc pl-5 space-y-0.5">{I.rules.map(z => <li key={z}>{z}</li>)}</ul></div>}</div>;
      }) : <div className="card md:col-span-2"><EmptyState title="No skills assigned yet" action={<Link to={`/settings/agents?agent=${encodeURIComponent(n.id)}`} className="btn">Open Agent settings</Link>}>Assign skills to this agent in Agent settings.</EmptyState></div>}</div>}{r === "files" && <div className="grid gap-4 lg:grid-cols-2"><_Component19 title="Files it works with" flush>{k.length ? <ul className="divide-y divide-line">{k.map(I => <li key={I.name}><button className="w-full text-left px-5 py-2.5 flex items-center gap-2 hover:bg-muted/70 transition-colors" onClick={() => d(I)}><FileTextIcon size={15} className="text-sub" /><span className="flex-1 min-w-0"><span className="block text-sm truncate">{I.name}</span><span className="block text-xs text-sub">{I.where} · {I.use}</span></span><ChevronRightIcon size={14} className="text-sub" /></button></li>)}</ul> : <p className="px-5 pb-4 text-sm text-sub">No files referenced.</p>}</_Component19><_Component19 title="Knowledge it can read">{!N.length && !n.knowledge.length && <p className="text-sm text-sub">No shared knowledge yet.</p>}<div className="flex flex-wrap gap-1.5">{N.map(I => <_Component14 r={{
            kind: "memory",
            id: I.id,
            label: `${I.type}: ${I.text.slice(0, 46)}…`
          }} key={I.id} />)}</div>{n.knowledge.length > 0 && <React.Fragment><h4 className="text-sm font-semibold mt-4 mb-1.5">Documents</h4><div className="flex flex-wrap gap-1.5">{n.knowledge.map(I => {
              var X;
              return <_Component14 r={{
                kind: "doc",
                id: I,
                label: ((X = _g[I]) == null ? undefined : X.title) ?? I
              }} key={I} />;
            })}</div></React.Fragment>}</_Component19></div>}{r === "work" && <div className="grid gap-4 lg:grid-cols-3 items-start"><_Component19 title="Active and pending"><ul className="space-y-2 text-sm">{((O = n.job) == null ? undefined : O.enabled) && <li className="flex gap-2"><ClockIcon size={14} className="text-accent shrink-0 mt-0.5" />Next scheduled run {(L = n.job.nextRun) == null ? undefined : L.replace("T", " ").slice(0, 16)} UTC</li>}{n.children.map(I => Tn[I]).filter(I => {
            var X;
            if ((X = I.job) == null) {
              return undefined;
            } else {
              return X.enabled;
            }
          }).map(I => {
            var X;
            var J;
            return <li className="flex gap-2" key={I.id}><ZapIcon size={14} className="text-success shrink-0 mt-0.5" /><Link to={`/agents/${I.id}`} className="hover:text-accent">{I.name}: next run {(J = (X = I.job) == null ? undefined : X.nextRun) == null ? undefined : J.replace("T", " ").slice(0, 16)} UTC</Link></li>;
          })}{S.filter(I => I.state === "Needs approval").map(I => <li className="flex gap-2" key={I.id}><TriangleAlertIcon size={14} className="text-warning shrink-0 mt-0.5" /><span>{I.action} <span className="text-sub">(waiting for your approval)</span></span></li>)}{_.filter(I => I.status !== "Done").map(I => <li key={I.id}><_Component14 r={{
              kind: "task",
              id: I.id,
              label: `${I.title} · ${I.status} `
            }} /></li>)}{!S.some(I => I.state === "Needs approval") && !_.some(I => I.status !== "Done") && ((K = n.job) == null || !K.enabled) && !n.children.some(I => {
            var X;
            if ((X = Tn[I].job) == null) {
              return undefined;
            } else {
              return X.enabled;
            }
          }) && <li className="text-sub">Nothing in progress.</li>}</ul></_Component19><_Component19 title="Completed and results"><ul className="space-y-2 text-sm">{[n, ...n.children.map(I => Tn[I])].filter(I => {
            var X;
            if ((X = I.job) == null) {
              return undefined;
            } else {
              return X.lastRun;
            }
          }).map(I => <li className="flex gap-2" key={I.id}><CircleCheckIcon size={14} className="text-success shrink-0 mt-0.5" /><span>{I.job.name}: {I.job.lastRun.status} at {I.job.lastRun.at.replace("T", " ").slice(0, 16)} UTC <_Component3 prov="live" compact={true} /></span></li>)}{S.filter(I => I.state !== "Needs approval").map(I => <li className="flex gap-2" key={I.id}><CircleCheckIcon size={14} className="text-success shrink-0 mt-0.5" /><span>{I.action} <_Component3 prov="sample" compact={true} /></span></li>)}{_.filter(I => I.status === "Done").map(I => <li key={I.id}><_Component14 r={{
              kind: "task",
              id: I.id,
              label: I.title
            }} /></li>)}</ul></_Component19><_Component19 title="Errors and failed runs">{[n, ...n.children.map(I => Tn[I])].some(I => {
          var X;
          var J;
          return ((J = (X = I.job) == null ? undefined : X.lastRun) == null ? undefined : J.status) === "failed";
        }) ? <ul className="text-sm">{[n, ...n.children.map(I => Tn[I])].filter(I => {
            var X;
            var J;
            return ((J = (X = I.job) == null ? undefined : X.lastRun) == null ? undefined : J.status) === "failed";
          }).map(I => <li className="text-danger" key={I.id}>{I.name} failed at {I.job.lastRun.at}</li>)}</ul> : <p className="text-sm text-sub flex gap-2"><CircleCheckIcon size={14} className="text-success shrink-0 mt-0.5" />No errors recorded on the latest runs.</p>}</_Component19></div>}{r === "activity" && <_Component19 title="Activity history" flush action={<Select label="Filter" value={h} onChange={v} options={["All", "action", "run", "message", "task", "config", "error"].map(I => ({ value: I, label: I === "All" ? "Everything" : I === "run" ? "Runs" : I === "message" ? "Messages" : I === "config" ? "Config changes" : I === "task" ? "Tasks" : I === "error" ? "Errors" : "Actions & decisions" }))} />}>{m.filter(I => h === "All" || I.kind === h).length ? <ol className="divide-y divide-line">{m.filter(I => h === "All" || I.kind === h).map((I, X) => {
          const J = JSe[I.kind];
          return <li className="flex gap-3 px-5 py-3" key={X}><span className={clsx("h-7 w-7 rounded-[8px] flex items-center justify-center shrink-0", I.kind === "error" ? "bg-danger-soft text-danger" : "bg-muted text-sub")}><J size={14} /></span><div className="min-w-0 flex-1"><div className="text-xs text-sub flex items-center gap-1.5 num">{I.at} <_Component3 prov={I.prov} compact={true} /></div><div className="text-sm font-medium mt-0.5">{I.text}</div>{I.detail && <div className="text-sm text-sub mt-0.5 break-words">{I.detail}</div>}</div></li>;
        })}</ol> : <EmptyState title="No activity yet">Chat with the agent or change its configuration and it shows up here.</EmptyState>}</_Component19>}{s && <RL n={n} onClose={() => o(false)} />}<Drawer open={!!u} onClose={() => d(null)} title={<span className="break-all">{shownFile?.name}</span>} sub="File" width={440}>{shownFile && <React.Fragment><KeyValues items={[["Location", shownFile.where], ["Used for", shownFile.use], ["Used by", n.name]]} /><p className="text-xs text-sub mt-4">File contents are not copied into the dashboard. Connect the source to preview it here.</p></React.Fragment>}</Drawer></React.Fragment>;
}

export { AgentDetailPage };
export default AgentDetailPage;
