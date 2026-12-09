import React from "react";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { Bot as BotIcon, CloudUpload as CloudUploadIcon, Crown as CrownIcon, History as HistoryIcon, LoaderCircle as LoaderCircleIcon, Lock as LockIcon, Pause as PauseIcon, Play as PlayIcon, RotateCcw as RotateCcwIcon, Save as SaveIcon, Search as SearchIcon, Zap as ZapIcon } from "lucide-react";
import { Hp } from "../../components/shared.jsx";
import { Badge as _Component9, ConfirmDialog as Br, PageHeader as Je } from "../../components/ui.jsx";
import { Bj, Tg, Tv } from "../../data/seed.js";
import { B1, Eg, Ev, Tn, Xl, Yl, el, mt, q0, va } from "../../lib/core.js";

const om = "Claude Code Remote";

async function qSe(e, t, n) {
  const r = await el("agentConfigs", e);
  const a = [...((r == null ? undefined : r.versions) ?? []), {
    at: new Date().toISOString(),
    summary: n,
    config: t
  }].slice(-20);
  await mt("agentConfigs", e, {
    agentId: e,
    config: t,
    versions: a
  });
}

const eNe = ["General", "Instructions", "Behavior", "Approvals", "Tools & permissions", "Skills", "Memory & knowledge", "Hierarchy & comms", "Execution", "Error handling"];

const tNe = ["Working", "Long-term", "Customer", "Employee", "Agent", "Project", "Decision", "SOP"];

const nNe = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"];

function Bn({
  label: e,
  hint: t,
  children: n
}) {
  return <label className="block mb-4"><span className="block text-sm font-medium">{e}</span>{t && <span className="block text-xs text-sub mt-0.5">{t}</span>}<div className="mt-1.5">{n}</div></label>;
}

const zn = "input w-full";

function _Component69({
  n: e
}) {
  var S;
  var _;
  var j;
  var T;
  var E;
  var A;
  var O;
  var L;
  var K;
  var I;
  var X;
  var J;
  var z;
  const t = B1(e.id);
  const n = React.useMemo(() => {
    var H;
    return {
      name: e.name,
      role: e.role,
      description: e.description,
      model: e.model,
      systemPrompt: e.systemPrompt,
      behavior: e.behavior,
      approvals: Object.fromEntries(e.autonomy.map(re => [re.action, re.level === "L1" || re.level === "L0" ? "Needs approval" : "Acts alone"])),
      tools: e.tools,
      skillsEnabled: Object.fromEntries(e.skills.map(re => [re, true])),
      memory: {
        read: ["Long-term", "SOP", "Decision", "Project"],
        write: e.kind === "specialist" ? ["Working", "Agent"] : ["Working"]
      },
      knowledge: e.knowledge,
      communication: {
        reportsTo: e.parentId ? Tn[e.parentId].name : "Ian Nelson",
        canAsk: e.kind === "coordinator" ? va.map(re => re.name) : ["Brain Orchestrator", "QA & Compliance Guardian"],
        channel: "Task board + activity log"
      },
      execution: {
        schedule: ((H = e.job) == null ? undefined : H.scheduleHuman) ?? "On events (see triggers)",
        maxRuntimeMin: 30,
        retries: 1,
        concurrency: 1
      },
      errors: {
        onToolError: "Retry once, then stop and log",
        onDataAnomaly: "Do not publish; flag to the Guardian",
        notify: "Ian (push) for failures only"
      }
    };
  }, [e]);
  const [r, a] = React.useState({
    ...n,
    ...t.merged,
    behavior: {
      ...n.behavior,
      ...(t.merged.behavior ?? {})
    }
  });
  const [s, o] = React.useState("General");
  const [l, c] = React.useState(false);
  const [u, d] = React.useState(null);
  const [f, p] = React.useState(null);
  const [h, v] = React.useState(null);
  const [m, y] = React.useState(false);
  React.useEffect(() => {
    a({
      ...n,
      ...t.merged,
      behavior: {
        ...n.behavior,
        ...(t.merged.behavior ?? {})
      }
    });
    c(false);
  }, [e.id, t.loading]);
  React.useEffect(() => {
    if (e.job) {
      Eg(om, "update_trigger").then(y);
    }
  }, [e.id]);
  const x = H => {
    a(re => ({
      ...re,
      ...H
    }));
    c(true);
  };
  const b = (H, re) => x({
    behavior: {
      ...r.behavior,
      [H]: re
    }
  });
  const g = Object.keys(r).filter(H => JSON.stringify(r[H]) !== JSON.stringify(n[H]));
  const w = async () => {
    d("Saving…");
    const H = Object.fromEntries(g.map(re => [re, r[re]]));
    try {
      await qSe(e.id, H, g.length ? `Changed ${g.join(", ")} ` : "Reset to defaults");
      c(false);
      p("Saved. Agents read this configuration on their next run.");
    } catch {
      p("Could not save. Try again.");
    }
    d(null);
  };
  const k = () => {
    a(n);
    c(true);
  };
  const N = async H => {
    v(null);
    if (e.job) {
      d(H === "run" ? "Starting a run…" : "Updating the scheduled task…");
      try {
        if (H === "run") {
          await Xl(om, "fire_trigger", {
            trigger_id: e.job.triggerId
          });
        } else if (H === "apply") {
          await Xl(om, "update_trigger", {
            trigger_id: e.job.triggerId,
            prompt: r.systemPrompt
          });
        } else {
          await Xl(om, "update_trigger", {
            trigger_id: e.job.triggerId,
            enabled: H === "resume"
          });
        }
        p(H === "run" ? "Run started. Results arrive where the job reports (Slack or push)." : H === "apply" ? "Instructions applied to the live scheduled task." : H === "pause" ? "Scheduled task paused." : "Scheduled task resumed.");
      } catch (re) {
        p(q0(re, "Claude Code Remote"));
      }
      d(null);
    }
  };
  return <div className="card min-w-0"><div className="px-5 py-4 border-b border-line flex flex-wrap items-center gap-3"><AgentAvatar agent={e} size="md" /><div className="flex-1 min-w-0"><div className="text-[15px] font-semibold truncate">{r.name}</div><div className="text-xs text-sub flex flex-wrap items-center gap-1.5 mt-0.5">{e.role} · <Hp s={e.status} /> {g.length > 0 && <_Component9 tone="brand">{g.length} change{g.length > 1 ? "s" : ""} from default</_Component9>}</div></div><Link to={`/agents/${encodeURIComponent(e.id)}`} className="btn">View details</Link><button className="btn" onClick={k}><RotateCcwIcon size={14} />Reset</button><button className="btn-primary" onClick={w} disabled={!l || !!u}>{u ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SaveIcon size={14} />}{l ? "Save" : "Saved"}</button></div>{f && <div className="px-5 py-2.5 text-sm bg-muted border-b border-line" role="status">{f}</div>}{e.job && <div className="px-5 py-3 border-b border-line bg-success-soft flex flex-wrap items-center gap-2 text-sm"><ZapIcon size={15} className="text-success" /><b>Live scheduled task</b><span className="text-sub">{e.job.scheduleHuman} · {e.job.enabled ? "enabled" : "turned off"}</span><span className="ml-auto flex flex-wrap gap-1.5"><button className="btn !py-1" disabled={!m || !!u} onClick={() => v("run")}><PlayIcon size={13} />Run now</button>{e.job.enabled ? <button className="btn !py-1" disabled={!m || !!u} onClick={() => v("pause")}><PauseIcon size={13} />Pause</button> : <button className="btn !py-1" disabled={!m || !!u} onClick={() => v("resume")}><PlayIcon size={13} />Resume</button>}<button className="btn !py-1" disabled={!m || !!u || e.job.redacted || r.systemPrompt === e.systemPrompt} onClick={() => v("apply")} title={e.job.redacted ? "This prompt contains a credential, so edit it in Claude" : ""}><CloudUploadIcon size={13} />Apply instructions to live task</button></span>{!m && <p className="w-full text-xs text-sub">Connect Claude Code Remote in claude.ai to control live tasks from here.</p>}{e.job.redacted && <p className="w-full text-xs text-sub flex gap-1.5"><LockIcon size={12} className="shrink-0 mt-0.5" />This prompt holds a credential, so its instructions can only be edited in Claude. Moving the key to an environment secret would allow editing here.</p>}</div>}<div className="grid md:grid-cols-[190px_1fr] min-h-[520px]"><nav className="border-b md:border-b-0 md:border-r border-line p-2 flex md:flex-col gap-0.5 overflow-x-auto scroll-thin" aria-label="Settings sections">{eNe.map(H => <button onClick={() => o(H)} className={clsx("text-left px-3 py-2 rounded-[10px] text-sm whitespace-nowrap transition-colors", s === H ? "bg-accent/10 text-accent font-medium" : "text-sub hover:text-ink hover:bg-muted")} key={H}>{H}</button>)}{t.versions.length > 0 && <div className="mt-3 px-2.5 text-xs text-sub hidden md:block"><div className="flex items-center gap-1 mb-1"><HistoryIcon size={12} />History</div>{t.versions.slice(-5).reverse().map(H => <div className="mb-1" key={H.at}><div>{H.at.slice(0, 16).replace("T", " ")}</div><div className="text-ink">{H.summary}</div></div>)}</div>}</nav><div className="p-5 min-w-0"><h3 className="panel-title mb-4">{s}</h3>{s === "General" && <React.Fragment><Bn label="Agent name"><input className={zn} value={r.name} onChange={H => x({
              name: H.target.value
            })} /></Bn><Bn label="Role"><input className={zn} value={r.role} onChange={H => x({
              role: H.target.value
            })} /></Bn><Bn label="Description" hint="Shown on the agent card"><textarea className={zn} rows={3} value={r.description} onChange={H => x({
              description: H.target.value
            })} /></Bn><Bn label="AI model" hint="Bigger models think more; smaller ones are faster and cheaper"><select className={zn} value={r.model} onChange={H => x({
              model: H.target.value
            })}>{Array.from(new Set([r.model ?? "", ...nNe])).filter(Boolean).map(H => <option key={H}>{H}</option>)}</select></Bn></React.Fragment>}{s === "Instructions" && <Bn label="System instructions" hint="The full prompt the agent works from. Plain language works best."><textarea className={clsx(zn, "font-mono text-xs")} rows={22} value={r.systemPrompt} onChange={H => x({
            systemPrompt: H.target.value
          })} disabled={(S = e.job) != null && !!S.redacted} /></Bn>}{s === "Behavior" && <div className="grid lg:grid-cols-2 gap-x-5">{[["interpret", "How it interprets instructions"], ["process", "How it processes a request"], ["decide", "How it makes decisions"], ["respond", "How it structures responses"], ["style", "Communication style"], ["collaborate", "How it talks to other agents"], ["unknowns", "What it does when it doesn’t know"], ["escalation", "When it asks for help"], ["reporting", "How it reports to the coordinator"]].map(([H, re]) => {
            var P;
            return <Bn label={re} key={H}><textarea className={zn} rows={2} value={String(((P = r.behavior) == null ? undefined : P[H]) ?? "")} onChange={Y => b(H, Y.target.value)} /></Bn>;
          })}<Bn label="Rules and restrictions" hint="One per line"><textarea className={zn} rows={4} value={(((_ = r.behavior) == null ? undefined : _.restrictions) ?? []).join(`
      `)} onChange={H => b("restrictions", H.target.value.split(`
      `).filter(Boolean))} /></Bn></div>}{s === "Approvals" && <React.Fragment><p className="text-sm text-sub mb-3">Choose what this agent may do on its own. Anything not listed always needs approval.</p>{Object.keys(r.approvals ?? {}).length ? <ul className="divide-y divide-line">{Object.entries(r.approvals ?? {}).map(([H, re]) => <li className="py-2.5 flex flex-wrap items-center gap-2" key={H}><span className="flex-1 text-sm min-w-[200px]">{H}</span><div className="seg flex-nowrap" role="radiogroup" aria-label={H}>{["Acts alone", "Needs approval", "Not allowed"].map(P => <button onClick={() => x({
                  approvals: {
                    ...r.approvals,
                    [H]: P
                  }
                })} type="button" role="radio" aria-checked={re === P} className={clsx("seg-item !text-xs", re === P && (P === "Acts alone" ? "!bg-success-soft !text-success" : P === "Needs approval" ? "!bg-warning-soft !text-warning" : "!bg-danger-soft !text-danger"))} key={P}>{P}</button>)}</div></li>)}</ul> : <p className="text-sm text-sub">This agent has no independent actions. Everything it does follows its instructions or its parent agent.</p>}</React.Fragment>}{s === "Tools & permissions" && <div className="grid sm:grid-cols-2 gap-2">{Tg.map(H => {
            const re = (r.tools ?? []).includes(H);
            return <label className={clsx("flex items-center gap-2 rounded-[10px] border px-3 py-2.5 text-sm cursor-pointer transition-colors", re ? "border-accent/40 bg-accent/10" : "border-line hover:bg-muted/70")} key={H}><input type="checkbox" checked={re} onChange={P => x({
                tools: P.target.checked ? [...(r.tools ?? []), H] : (r.tools ?? []).filter(Y => Y !== H)
              })} />{H}</label>;
          })}</div>}{s === "Skills" && <div className="space-y-2">{Tv.map(H => {
            var Y;
            const re = e.skills.includes(H.name);
            const P = ((Y = r.skillsEnabled) == null ? undefined : Y[H.name]) ?? false;
            return <label className={clsx("flex items-start gap-2 rounded-[10px] border px-3 py-2.5 text-sm cursor-pointer transition-colors", P ? "border-accent/40 bg-accent/10" : "border-line hover:bg-muted/70")} key={H.name}><input type="checkbox" className="mt-0.5" checked={P} onChange={B => x({
                skillsEnabled: {
                  ...r.skillsEnabled,
                  [H.name]: B.target.checked
                }
              })} /><span className="flex-1"><code className="font-semibold">{H.name}</code> {re && <_Component9>default</_Component9>}<span className="block text-xs text-sub">{H.desc}</span></span></label>;
          })}</div>}{s === "Memory & knowledge" && <div className="grid sm:grid-cols-2 gap-5">{["read", "write"].map(H => <div key={H}><div className="text-sm font-medium mb-1.5">{H === "read" ? "Memory it can read" : "Memory it can write"}</div>{tNe.map(re => {
              var P;
              return <label className="flex items-center gap-2 text-sm py-0.5" key={re}><input type="checkbox" checked={((P = r.memory) == null ? undefined : P[H].includes(re)) ?? false} onChange={Y => {
                  var B;
                  var Z;
                  return x({
                    memory: {
                      ...(r.memory ?? {
                        read: [],
                        write: []
                      }),
                      [H]: Y.target.checked ? [...(((B = r.memory) == null ? undefined : B[H]) ?? []), re] : (((Z = r.memory) == null ? undefined : Z[H]) ?? []).filter(q => q !== re)
                    }
                  });
                }} />{re}</label>;
            })}</div>)}<Bn label="Knowledge sources" hint="Document ids, one per line"><textarea className={zn} rows={4} value={(r.knowledge ?? []).join(`
      `)} onChange={H => x({
              knowledge: H.target.value.split(`
      `).filter(Boolean)
            })} /></Bn></div>}{s === "Hierarchy & comms" && <React.Fragment><Bn label="Reports to"><select className={zn} value={(j = r.communication) == null ? undefined : j.reportsTo} onChange={H => x({
              communication: {
                ...r.communication,
                reportsTo: H.target.value
              }
            })}>{["Ian Nelson", Yl.name, ...va.map(H => H.name)].map(H => <option key={H}>{H}</option>)}</select></Bn><Bn label="Can ask for help from" hint="One agent per line"><textarea className={zn} rows={3} value={(((T = r.communication) == null ? undefined : T.canAsk) ?? []).join(`
      `)} onChange={H => x({
              communication: {
                ...r.communication,
                canAsk: H.target.value.split(`
      `).filter(Boolean)
              }
            })} /></Bn><Bn label="How it communicates"><input className={zn} value={(E = r.communication) == null ? undefined : E.channel} onChange={H => x({
              communication: {
                ...r.communication,
                channel: H.target.value
              }
            })} /></Bn><div className="text-sm"><div className="font-medium mb-1">Sub-agents</div><div className="flex flex-wrap gap-1.5">{e.children.length ? e.children.map(H => <Link to={`/settings/agents?agent=${encodeURIComponent(H)}`} className="chip border-line bg-muted hover:text-accent" key={H}>{Tn[H].name}</Link>) : <span className="text-sub">None</span>}</div></div></React.Fragment>}{s === "Execution" && <div className="grid sm:grid-cols-2 gap-x-5"><Bn label="Schedule or trigger"><input className={zn} value={(A = r.execution) == null ? undefined : A.schedule} onChange={H => x({
              execution: {
                ...r.execution,
                schedule: H.target.value
              }
            })} disabled={!!e.job} /></Bn><Bn label="Max run time (minutes)"><input type="number" className={zn} value={(O = r.execution) == null ? undefined : O.maxRuntimeMin} onChange={H => x({
              execution: {
                ...r.execution,
                maxRuntimeMin: Number(H.target.value)
              }
            })} /></Bn><Bn label="Retries on failure"><input type="number" min={0} max={3} className={zn} value={(L = r.execution) == null ? undefined : L.retries} onChange={H => x({
              execution: {
                ...r.execution,
                retries: Number(H.target.value)
              }
            })} /></Bn><Bn label="Runs at once"><input type="number" min={1} max={5} className={zn} value={(K = r.execution) == null ? undefined : K.concurrency} onChange={H => x({
              execution: {
                ...r.execution,
                concurrency: Number(H.target.value)
              }
            })} /></Bn>{e.job && <p className="text-xs text-sub sm:col-span-2">The schedule of a live task is changed in Claude; it shows here for reference.</p>}</div>}{s === "Error handling" && <React.Fragment><Bn label="When a tool call fails"><input className={zn} value={(I = r.errors) == null ? undefined : I.onToolError} onChange={H => x({
              errors: {
                ...r.errors,
                onToolError: H.target.value
              }
            })} /></Bn><Bn label="When data looks wrong"><input className={zn} value={(X = r.errors) == null ? undefined : X.onDataAnomaly} onChange={H => x({
              errors: {
                ...r.errors,
                onDataAnomaly: H.target.value
              }
            })} /></Bn><Bn label="Who gets notified"><input className={zn} value={(J = r.errors) == null ? undefined : J.notify} onChange={H => x({
              errors: {
                ...r.errors,
                notify: H.target.value
              }
            })} /></Bn></React.Fragment>}</div></div>{h === "run" && <Br title={`Run “${e.name}” now?`} body={<p>This starts the real scheduled task immediately, outside its schedule. It does what its instructions say (for example posting to Slack).</p>} confirm="Run now" onConfirm={() => N("run")} onCancel={() => v(null)} />}{h === "pause" && <Br title="Pause this scheduled task?" body={<p>It stops running on its schedule until you resume it.</p>} confirm="Pause" onConfirm={() => N("pause")} onCancel={() => v(null)} />}{h === "resume" && <Br title="Resume this scheduled task?" body={<p>It runs again on its schedule: {(z = e.job) == null ? undefined : z.scheduleHuman}.</p>} confirm="Resume" onConfirm={() => N("resume")} onCancel={() => v(null)} />}{h === "apply" && <Br title="Replace the live task's instructions?" body={<p>The scheduled task's prompt is replaced with the instructions shown here, starting with its next run.</p>} confirm="Apply" onConfirm={() => N("apply")} onCancel={() => v(null)} />}</div>;
}

function AgentSettingsPage() {
  const [e, t] = useSearchParams();
  const [n, r] = React.useState("");
  const a = Tn[e.get("agent") ?? ""] ?? Yl;
  const s = [["Coordinator", [Yl]], ...Ev.map(l => [`${l} pod`, va.filter(c => c.pod === l)]), ["Live jobs", Bj.filter(l => l.kind === "job")]];
  const o = l => l.name.toLowerCase().includes(n.toLowerCase());
  return <React.Fragment><Je title="Agent Settings" sub="Configure how each agent behaves: instructions, decisions, approvals, tools, skills, memory and error handling. Changes are saved for your team and versioned." /><div className="grid gap-4 lg:grid-cols-[260px_1fr]"><aside className="card p-2 h-fit lg:sticky lg:top-2 max-h-[80vh] overflow-y-auto scroll-thin"><label className="relative block m-1 mb-2"><SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" /><input id="agent-filter" value={n} onChange={l => r(l.target.value)} placeholder="Find an agent" aria-label="Find an agent" className="ctl w-full !pl-8" /></label>{!s.some(([, c]) => c.filter(o).length) && <p className="px-2 py-6 text-center text-sm text-sub">No agents match.</p>}{s.map(([l, c]) => c.filter(o).length ? <div className="mb-2" key={l}><div className="label px-2 py-1">{l}</div>{c.filter(o).map(u => <button onClick={() => t({
            agent: u.id
          })} className={clsx("w-full text-left px-2.5 py-1.5 rounded-[10px] text-sm flex items-center gap-2 transition-colors", a.id === u.id ? "bg-accent/10 text-accent font-medium" : "hover:bg-muted")} key={u.id}><span className={clsx("h-1.5 w-1.5 rounded-full shrink-0", u.status === "Working" ? "bg-emerald-500" : u.status === "Idle" ? "bg-sky-500" : u.status === "Paused" ? "bg-orange-500" : "bg-zinc-400")} /><span className="truncate">{u.name}</span></button>)}</div> : null)}</aside><_Component69 n={a} key={a.id} /></div></React.Fragment>;
}

export { AgentSettingsPage };
export default AgentSettingsPage;
