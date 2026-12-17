/*
  Agent Setup: the one place to understand and configure an agent.
  Pick an agent on the left; on the right, four sections:
    Overview          role, tasks, what it returns, run limits
    Behavior          one text box with the agent's full instructions (edit, save, reset); saved on the backend
    Tool Permissions  every tool it can use, grouped by access level, with the rule that guards it
    Skills            the SKILL.md playbooks assigned to it (click to read); upload more, remove uploaded ones
  Source of truth for agents, tools and skills is backend/agents/registry.py (GET /api/agents).
  Behavior edits are saved by the backend (agents/behavior/<key>.md) and used on the agent's next run.
*/
import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { Bot as BotIcon, Check as CheckIcon, Copy as CopyIcon, Cpu as CpuIcon, Crown as CrownIcon, FileText as FileTextIcon, LayoutGrid as LayoutGridIcon, ListChecks as ListChecksIcon, LoaderCircle as LoaderIcon, MessageSquareText as BehaviorIcon, Puzzle as PuzzleIcon, RotateCcw as RotateCcwIcon, Trash2 as TrashIcon, Upload as UploadIcon, TriangleAlert as AlertIcon, Save as SaveIcon, ShieldCheck as ShieldIcon, Sparkles as SparklesIcon, Wrench as WrenchIcon } from "lucide-react";
import { Badge, ConfirmDialog, Drawer, KeyValues, PageHeader } from "../../components/ui.jsx";
import { BASE } from "../../lib/brain.js";
import { ACCESS, KIND_LABEL, listModels, listProviders, refreshAgents, removeSkill, resetAgentModel, resetBehavior, saveBehavior, setAgentModel, uploadSkill, useAgentSetup } from "../../lib/agentSetup.js";
const GROUPS = [["head", "Head"], ["specialist", "Specialists"], ["assistant", "Assistants"]];
const KIND_ICON = { head: CrownIcon, specialist: BotIcon, assistant: SparklesIcon };
const ACCESS_ORDER = ["read", "write", "send", "delegate", "human", "report"];
const SECTIONS = [
  { id: "overview", label: "Overview", icon: LayoutGridIcon },
  { id: "behavior", label: "Behavior", icon: BehaviorIcon },
  { id: "tools", label: "Tool Permissions", icon: WrenchIcon },
  { id: "skills", label: "Skills", icon: PuzzleIcon },
];
const usd = (n) => `$${Number(n).toFixed(2)}`;


/* ------------------------------------------------------------------ */

function AgentList({ agents, current, onPick }) {
  return (
    <aside className="card p-2 h-fit lg:sticky lg:top-2" aria-label="Agents">
      {GROUPS.map(([kind, label]) => {
        const list = agents.filter((a) => a.kind === kind);
        if (!list.length) return null;
        return (
          <div className="mb-2 last:mb-0" key={kind}>
            <div className="px-2.5 pt-2 pb-1 text-xs font-medium text-sub">{label}</div>
            {list.map((a) => {
              const Icon = KIND_ICON[a.kind] ?? BotIcon;
              const on = a.key === current;
              return (
                <button
                  type="button"
                  key={a.key}
                  onClick={() => onPick(a.key)}
                  aria-current={on ? "true" : undefined}
                  className={clsx("w-full text-left px-2.5 py-2 rounded-[10px] flex items-center gap-2.5 transition-colors", on ? "bg-accent/10" : "hover:bg-muted")}
                >
                  <span className={clsx("h-8 w-8 shrink-0 rounded-[9px] inline-flex items-center justify-center", on ? "bg-accent text-white" : "bg-muted text-sub")}>
                    <Icon size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx("block text-sm truncate", on ? "text-accent font-semibold" : "font-medium")}>{a.name}</span>
                    <span className="block text-xs text-sub truncate">{a.tools.length} tools · {a.skills.length} skills</span>
                  </span>
                  <span className={clsx("h-2 w-2 rounded-full shrink-0", a.status === "live" ? "bg-success" : "bg-line")} title={a.status === "live" ? "Live" : "Planned"} />
                </button>
              );
            })}
          </div>
        );
      })}
    </aside>
  );
}

function Block({ icon: Icon, title, hint, children }) {
  return (
    <section className="py-5 first:pt-0 border-b border-line last:border-0">
      <div className="flex items-center gap-2 mb-1"><Icon size={15} className="text-sub" /><h3 className="text-sm font-semibold">{title}</h3></div>
      {hint && <p className="text-xs text-sub mb-3">{hint}</p>}
      <div className={hint ? "" : "mt-2"}>{children}</div>
    </section>
  );
}

const REPLY_MODES = [
  { id: "manual", label: "Manual approval", text: "Every reply the agent writes waits in the Approval Center until a person approves it." },
  { id: "auto", label: "Auto response", text: "Replies will be sent as soon as the agent writes them, without waiting for a person. The Reply Agent isn't built yet, so for now replies still wait." },
];

/* Reply Agent only: does a person approve each reply, or does it go out on its own? (PUT needs an admin.) */
function ReplyMode() {
  const [state, setState] = React.useState(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const url = `${BASE}/api/agents/reply_agent/settings`;
  React.useEffect(() => {
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error("Backend offline")))).then(setState, (e) => setError(e.message));
  }, [url]);
  const pick = async (mode) => {
    if (!state || mode === state.reply_mode) return;
    setBusy(true); setError("");
    try {
      const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reply_mode: mode }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body.detail || `Could not save (${r.status})`);
      setState(body);
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  return (
    <Block icon={ShieldIcon} title="How replies go out" hint="Applies to the Reply Agent's replies to leads, for the whole team. Only admins can change it.">
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How replies go out">
        {REPLY_MODES.map((m) => {
          const on = state?.reply_mode === m.id;
          return (
            <button
              type="button" role="radio" aria-checked={on} key={m.id} disabled={!state || busy} onClick={() => pick(m.id)}
              className={clsx("rounded-[11px] border px-3 py-2.5 text-left transition-colors disabled:opacity-60", on ? "border-accent bg-accent/5" : "border-line hover:border-sub")}
            >
              <div className="flex items-center gap-1.5 text-sm font-semibold">{on && <CheckIcon size={14} className="text-accent" />}{m.label}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-sub">{m.text}</div>
            </button>
          );
        })}
      </div>
      {state?.reply_mode === "auto" && !state.sending_enabled && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-sub"><AlertIcon size={13} className="mt-0.5 shrink-0 text-warning" />Sending is switched off on the server, so replies still wait for approval until it is turned on.</p>
      )}
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </Block>
  );
}

/* Which AI model the agent runs on: any connected provider (Claude by default). PUT needs an admin. */
function ModelPicker({ a, online, onChanged }) {
  const current = a.model_choice ?? { provider: "anthropic", model: a.limits.model, custom: false };
  const [providers, setProviders] = React.useState(null);
  const [provider, setProvider] = React.useState(current.provider);
  const [models, setModels] = React.useState({ list: [], loading: false, error: "" });
  const [model, setModel] = React.useState(current.model);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => { setProvider(current.provider); setModel(current.model); setSaved(false); setError(""); }, [a.key, current.provider, current.model]);
  React.useEffect(() => {
    if (!online) return;
    let alive = true;
    listProviders().then((p) => alive && setProviders(p), (e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [online]);
  const connected = providers?.find((p) => p.key === provider)?.configured;
  React.useEffect(() => {
    if (!online || !connected) { setModels({ list: [], loading: false, error: "" }); return; }
    let alive = true;
    setModels({ list: [], loading: true, error: "" });
    listModels(provider).then(
      (list) => alive && setModels({ list, loading: false, error: "" }),
      (e) => alive && setModels({ list: [], loading: false, error: e.message }),
    );
    return () => { alive = false; };
  }, [online, provider, connected]);

  const pickProvider = (p) => {
    if (p.key === provider) return;
    setProvider(p.key); setSaved(false); setError("");
    setModel(p.key === current.provider ? current.model : "");
  };
  const dirty = provider !== current.provider || model.trim() !== current.model;
  const save = async () => {
    setBusy(true); setError("");
    try { await setAgentModel(a.key, provider, model.trim()); setSaved(true); onChanged?.(); refreshAgents(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const reset = async () => {
    setBusy(true); setError("");
    try { await resetAgentModel(a.key); setSaved(true); onChanged?.(); refreshAgents(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const integrationKey = (key) => (key === "anthropic" ? "claude" : key);
  const inList = models.list.some((m) => m.id === model);

  return (
    <Block icon={CpuIcon} title="Model" hint="The AI model this agent thinks with. Connect more providers on the Integrations page; the change applies from the agent's next run. Only admins can change it.">
      {!online ? (
        <p className="text-sm text-sub">Runs on <span className="font-mono text-xs">{current.model}</span>. Start the backend to change it.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="AI provider">
            {(providers ?? []).map((p) => {
              const on = p.key === provider;
              return (
                <button
                  type="button" role="radio" aria-checked={on} key={p.key} disabled={busy} onClick={() => pickProvider(p)}
                  title={p.configured ? `${p.name} is connected` : `${p.name} isn't connected yet`}
                  className={clsx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] transition-colors disabled:opacity-60", on ? "border-accent bg-accent/[0.07] text-accent font-medium" : "border-line hover:border-sub", !p.configured && !on && "text-sub")}
                >
                  <span className={clsx("h-1.5 w-1.5 rounded-full", p.configured ? "bg-emerald-500" : "bg-sub/40")} />{p.name}
                </button>
              );
            })}
            {!providers && !error && <span className="inline-flex items-center gap-1.5 text-xs text-sub"><LoaderIcon size={13} className="animate-spin" />Loading providers…</span>}
          </div>

          {providers && !connected ? (
            <div className="flex flex-wrap items-center gap-2 rounded-[11px] bg-muted/70 px-3 py-2.5 text-sm">
              <span className="text-sub">{providers.find((p) => p.key === provider)?.name} isn't connected yet.</span>
              <Link className="btn !h-8" to={`/settings/integrations?focus=${integrationKey(provider)}`}>Connect it</Link>
            </div>
          ) : providers && (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] items-start">
              <div className="min-w-0">
                <label className="text-xs text-sub" htmlFor="agent-model">Model id</label>
                <input
                  id="agent-model" className="input mt-1 font-mono text-[13px]" list="agent-model-list" value={model} disabled={busy}
                  placeholder={models.loading ? "Loading models…" : "Pick or type a model id"}
                  onChange={(e) => { setModel(e.target.value); setSaved(false); }}
                />
                <datalist id="agent-model-list">{models.list.map((m) => <option key={m.id} value={m.id}>{m.name !== m.id ? m.name : null}</option>)}</datalist>
                <p className="mt-1 text-xs text-sub">
                  {models.loading ? "Asking the provider which models this key can use…"
                    : models.error ? models.error
                    : models.list.length ? `${models.list.length} models available to this key${model && !inList ? " · this id isn't in the list, check it's spelled right" : ""}.`
                    : "Type the model id the provider gives you."}
                </p>
              </div>
              <div className="flex gap-2 sm:mt-5">
                <button type="button" className="btn btn-primary" disabled={busy || !dirty || !model.trim()} onClick={save}>
                  {busy ? <LoaderIcon size={14} className="animate-spin" /> : <SaveIcon size={14} />}Save
                </button>
                {current.custom && <button type="button" className="btn" disabled={busy} onClick={reset} title="Back to Claude"><RotateCcwIcon size={14} />Default</button>}
              </div>
            </div>
          )}
          {saved && !dirty && <p className="flex items-center gap-1.5 text-xs text-success"><CheckIcon size={13} />Saved. {a.name} uses {current.model} from its next run.</p>}
          {error && <p className="text-xs text-danger">{error}</p>}
        </div>
      )}
    </Block>
  );
}

function Overview({ a, online, onChanged }) {
  return (
    <div>
      {a.key === "reply_agent" && <ReplyMode />}
      <ModelPicker a={a} online={online} onChanged={onChanged} />
      <Block icon={BotIcon} title="Role"><p className="text-sm leading-relaxed">{a.role}</p></Block>
      <Block icon={ListChecksIcon} title="What it does" hint="The jobs this agent is responsible for.">
        <ul className="space-y-1.5">
          {a.tasks.map((t) => (
            <li className="flex gap-2 text-sm" key={t}>
              <CheckIcon size={15} className="text-success shrink-0 mt-0.5" />
              <span>{t.includes("_") && !t.includes(" ") ? <code className="text-[12px]">{t}</code> : t}</span>
            </li>
          ))}
        </ul>
      </Block>
      <Block icon={FileTextIcon} title="What it returns">
        <div className="flex flex-wrap gap-1.5">{a.output.map((o) => <code key={o} className="text-[12px] bg-muted rounded-[7px] px-2 py-1">{o}</code>)}</div>
      </Block>
      <Block icon={ShieldIcon} title="Run limits" hint="Hard limits enforced in code on every run.">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[
            ["Model", (a.model_choice?.model ?? a.limits.model).replace("claude-", "")],
            ["Max turns", a.limits.max_turns],
            ["Budget per run", usd(a.limits.max_budget_usd)],
            ["Time limit", `${Math.round(a.limits.wall_clock_s)} s`],
            ...(a.limits.max_delegations_per_task ? [["Delegations", a.limits.max_delegations_per_task]] : []),
          ].map(([k, v]) => (
            <div className="rounded-[10px] bg-muted px-3 py-2.5 min-w-0" key={k}>
              <div className="text-xs text-sub">{k}</div>
              <div className="text-sm font-semibold num truncate">{v}</div>
            </div>
          ))}
        </div>
      </Block>
    </div>
  );
}

function Behavior({ a, online, onChanged }) {
  const base = a.default_prompt ?? "";
  const current = a.prompt ?? base;
  const [text, setText] = React.useState(current);
  const [status, setStatus] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => { setText(current); }, [a.key, current]);
  React.useEffect(() => { setStatus(null); }, [a.key]);

  const dirty = text !== current;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const live = a.status === "live";

  const run = async (fn, done) => {
    setBusy(true);
    try { await fn(); setStatus({ tone: "good", text: done }); onChanged(); }
    catch (e) { setStatus({ tone: "bad", text: e.message }); }
    setBusy(false);
  };
  const save = () => run(() => saveBehavior(a.key, text), live ? "Saved. Used from the next message." : "Saved. Used once this agent is deployed.");
  const reset = () => run(() => resetBehavior(a.key), "Back to the default instructions.");

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <p className="text-sm text-sub flex-1 min-w-[220px]">
          Everything this agent should know and do, in plain language: how it reads requests, makes decisions, writes, and when it asks for help.
        </p>
        {a.prompt_edited ? <Badge tone="brand">Edited</Badge> : <Badge>Default</Badge>}
      </div>
      <textarea
        className="input w-full font-mono text-[13px] leading-relaxed min-h-[440px] resize-y"
        value={text}
        onChange={(e) => { setText(e.target.value); setStatus(null); }}
        readOnly={!online}
        aria-label={`${a.name} behavior and instructions`}
        spellCheck
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="text-xs text-sub num">{words} words · {text.length} characters</span>
        {status && <span className={clsx("text-xs", status.tone === "bad" ? "text-danger" : "text-sub")} role="status">· {status.text}</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          <button type="button" className="btn" onClick={async () => { await navigator.clipboard?.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
            {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}{copied ? "Copied" : "Copy"}
          </button>
          <button type="button" className="btn" disabled={!online || busy || (!a.prompt_edited && !dirty)} onClick={() => (a.prompt_edited ? reset() : setText(base))}>
            <RotateCcwIcon size={14} />Reset
          </button>
          <button type="button" className="btn-primary" disabled={!online || !dirty || busy || !text.trim()} onClick={save}>
            {busy ? <LoaderIcon size={14} className="animate-spin" /> : <SaveIcon size={14} />}{dirty ? "Save" : "Saved"}
          </button>
        </span>
      </div>
      <p className="text-xs text-sub mt-3">
        {online ? <>Saved edits are kept by the backend for the whole team and replace the default </> : <>The backend is offline, so this is read-only. The default comes from </>}
        {a.folder ? <code>backend/agents/{a.folder}/prompt.md</code> : <code>backend/app/ai/prompts.py</code>}. Skills are added automatically, so you don't need to paste them here.
      </p>
    </div>
  );
}

function ToolPermissions({ a }) {
  if (!a.tools.length) {
    return (
      <div className="rounded-[12px] bg-muted px-4 py-5 text-sm">
        <div className="font-medium mb-1">No tools</div>
        <p className="text-sub">This agent answers from the context it is given. It cannot read, change or send anything.</p>
      </div>
    );
  }
  const counts = ACCESS_ORDER.map((k) => [k, a.tools.filter((t) => t.access === k).length]).filter(([, n]) => n);
  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-5">
        {ACCESS_ORDER.map((k) => {
          const n = a.tools.filter((t) => t.access === k).length;
          return (
            <div className={clsx("rounded-[10px] px-3 py-2.5", n ? "bg-muted" : "bg-muted/40 opacity-60")} key={k} title={ACCESS[k].hint}>
              <div className="text-xs text-sub">{ACCESS[k].label}</div>
              <div className="text-lg font-semibold num">{n}</div>
            </div>
          );
        })}
      </div>
      {counts.map(([k]) => (
        <section className="mb-5 last:mb-0" key={k}>
          <div className="flex items-center gap-2 mb-2">
            <Badge tone={ACCESS[k].tone}>{ACCESS[k].label}</Badge>
            <span className="text-xs text-sub">{ACCESS[k].hint}</span>
          </div>
          <ul className="divide-y divide-line rounded-[12px] border border-line">
            {a.tools.filter((t) => t.access === k).map((t) => (
              <li className="px-3.5 py-3" key={t.name}>
                <code className="text-[13px] font-semibold">{t.name}</code>
                <div className="text-sm text-sub mt-0.5">{t.summary}</div>
                {t.guard && (
                  <div className="text-xs mt-1.5 flex gap-1.5 items-start rounded-[8px] bg-success-soft px-2 py-1.5">
                    <ShieldIcon size={13} className="text-success shrink-0 mt-px" />
                    <span>{t.guard}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const SKILL_TEMPLATE = `---
name: my-skill
description: What this skill is for and when the agent should use it.
---
# My skill

- Write each instruction as a short rule.
- Use placeholders such as {{FIRST_NAME}} and {{EVENT_LINK}}, never real links, dates or prices.
`;

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([SKILL_TEMPLATE], { type: "text/markdown" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "SKILL.md" });
  link.click();
  URL.revokeObjectURL(url);
}

function Skills({ a, onOpen, online, onChanged }) {
  const input = React.useRef(null);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [removing, setRemoving] = React.useState(null);
  React.useEffect(() => setNote(null), [a.key]);

  const upload = async (file) => {
    if (!file) return;
    setNote(null);
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      setNote({ tone: "bad", text: "Pick a Markdown file (SKILL.md)." });
      return;
    }
    if (file.size > 20000) {
      setNote({ tone: "bad", text: "The file is too large. Keep a skill under 20 KB." });
      return;
    }
    setBusy(true);
    try {
      const skill = await uploadSkill(a.key, await file.text());
      const had = a.skills.some((s) => s.name === skill.name);
      setNote({ tone: "good", text: `${skill.name} ${had ? "updated" : "added"}. ${a.name} uses it from the next message.` });
      onChanged();
    } catch (e) {
      setNote({ tone: "bad", text: e.message });
    }
    setBusy(false);
  };

  const remove = async () => {
    const name = removing;
    setRemoving(null);
    setBusy(true);
    try {
      await removeSkill(a.key, name);
      setNote({ tone: "good", text: `${name} removed from ${a.name}.` });
      onChanged();
    } catch (e) {
      setNote({ tone: "bad", text: e.message });
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <input ref={input} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" className="btn-primary" disabled={!online || busy} onClick={() => input.current?.click()} title={online ? "" : "Start the backend to upload skills"}>
          {busy ? <LoaderIcon size={14} className="animate-spin" /> : <UploadIcon size={14} />}Upload skill
        </button>
        <button type="button" className="btn" onClick={downloadTemplate}><FileTextIcon size={14} />Download template</button>
        <span className="text-xs text-sub">A <code>SKILL.md</code> file with a name and description at the top. Under 20 KB, no links, dates or prices.</span>
      </div>
      {!online && <p className="text-xs text-sub mb-3 flex items-center gap-1.5"><AlertIcon size={13} className="shrink-0" />The backend is offline, so skills can't be uploaded right now.</p>}
      {note && (
        <div className={clsx("mb-4 flex gap-2 rounded-xl px-4 py-2.5 text-sm", note.tone === "good" ? "bg-success-soft" : "bg-danger-soft")} role="status">
          {note.tone === "good" ? <CheckIcon size={15} className="mt-0.5 shrink-0 text-success" /> : <AlertIcon size={15} className="mt-0.5 shrink-0 text-danger" />}
          <span>{note.text}</span>
        </div>
      )}
      {!a.skills.length ? <p className="text-sm text-sub">No skills assigned.</p> : (
        <div className="grid gap-2 sm:grid-cols-2">
          {a.skills.map((s) => (
            <div className="relative rounded-[12px] border border-line hover:bg-muted transition-colors" key={s.name}>
              <button type="button" onClick={() => onOpen(s)} className="w-full text-left px-3.5 py-3 pr-10">
                <div className="flex items-center gap-2 min-w-0">
                  <PuzzleIcon size={14} className="text-accent shrink-0" />
                  <code className="text-[13px] font-semibold truncate">{s.name}</code>
                  {s.uploaded && <Badge tone="brand">Uploaded</Badge>}
                </div>
                <p className="text-xs text-sub mt-1 line-clamp-2">{s.description}</p>
              </button>
              {s.uploaded && (
                <button type="button" className="icon-btn !h-7 !w-7 absolute top-2 right-2" aria-label={`Remove ${s.name}`} title="Remove" disabled={!online || busy} onClick={() => setRemoving(s.name)}>
                  <TrashIcon size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-xs text-sub mt-4">Built-in skills live in <code>backend/agents/skills/</code>; uploaded ones in <code>backend/agents/uploaded_skills/</code>. To change any skill's text, open it on Settings → Skills and press Edit.</p>
      {removing && (
        <ConfirmDialog
          danger={true}
          title={`Remove ${removing}?`}
          body={<p>{a.name} stops using this skill from the next message. To get it back, upload the file again.</p>}
          confirm="Remove skill"
          onConfirm={remove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */

function AgentSetupPage() {
  const { agents, source, reload } = useAgentSetup();
  const [params, setParams] = useSearchParams();
  const [skill, setSkill] = React.useState(null);
  const ordered = GROUPS.flatMap(([k]) => agents.filter((a) => a.kind === k));
  const a = ordered.find((x) => x.key === params.get("agent")) ?? ordered[0];
  const section = SECTIONS.some((s) => s.id === params.get("section")) ? params.get("section") : "overview";
  const go = (patch) => setParams((p) => { const n = new URLSearchParams(p); Object.entries(patch).forEach(([k, v]) => n.set(k, v)); return n; }, { replace: true });

  if (!a) return <PageHeader title="Agent Setup" sub="Loading agents…" />;
  const Icon = KIND_ICON[a.kind] ?? BotIcon;

  return (
    <React.Fragment>
      <PageHeader
        title="Agent Setup"
        sub="Pick an agent to see what it does, edit how it behaves, and check exactly which tools it can use."
        actions={<Badge tone={source === "live" ? "good" : source === "loading" ? "neutral" : "warn"}>{source === "live" ? "Live from backend" : source === "loading" ? "Loading…" : "Backend offline · saved copy"}</Badge>}
      />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr] items-start">
        <AgentList agents={agents} current={a.key} onPick={(key) => go({ agent: key })} />

        <div className="card min-w-0">
          <header className="px-5 pt-5 pb-4 flex flex-wrap items-start gap-3">
            <span className="h-11 w-11 shrink-0 rounded-[12px] bg-accent/10 text-accent inline-flex items-center justify-center"><Icon size={20} /></span>
            <div className="flex-1 min-w-0">
              <h2 className="text-[19px] font-semibold leading-tight">{a.name}</h2>
              <div className="text-sm text-sub mt-0.5">
                {KIND_LABEL[a.kind]}{a.preview_of && <> · preview of {a.preview_of.replace("_", " ")}</>} · <span className="font-mono text-xs">{a.model_choice?.model ?? a.limits.model}</span>
              </div>
            </div>
            <Badge tone={a.status === "live" ? "good" : "neutral"}>{a.status === "live" ? "Live" : `Planned · ${a.milestone}`}</Badge>
          </header>
          <nav className="px-5 border-b border-line flex gap-1 overflow-x-auto scroll-thin" role="tablist" aria-label="Agent sections">
            {SECTIONS.map((s) => {
              const on = s.id === section;
              const n = s.id === "tools" ? a.tools.length : s.id === "skills" ? a.skills.length : null;
              return (
                <button
                  type="button" role="tab" aria-selected={on} key={s.id} onClick={() => go({ section: s.id })}
                  className={clsx("relative px-3 py-2.5 text-sm whitespace-nowrap inline-flex items-center gap-1.5 transition-colors", on ? "text-accent font-medium" : "text-sub hover:text-ink")}
                >
                  <s.icon size={15} />{s.label}{n != null && <span className="text-xs num opacity-70">{n}</span>}
                  {on && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
                </button>
              );
            })}
          </nav>
          <div className="p-5" role="tabpanel">
            {section === "overview" && <Overview a={a} online={source === "live"} onChanged={reload} />}
            {section === "behavior" && <Behavior a={a} key={a.key} online={source === "live"} onChanged={reload} />}
            {section === "tools" && <ToolPermissions a={a} />}
            {section === "skills" && <Skills a={a} onOpen={setSkill} online={source === "live"} onChanged={reload} />}
          </div>
        </div>
      </div>

      <Drawer open={!!skill} onClose={() => setSkill(null)} title={skill?.name} sub={skill?.description}>
        {skill && (
          <div>
            <KeyValues items={[["Source", skill.uploaded ? "Uploaded" : "Built-in"], ["File", <code key="f" className="text-[12px]">{skill.path}</code>]]} />
            <pre className="mt-4 whitespace-pre-wrap text-[13px] leading-relaxed font-sans">{skill.body}</pre>
          </div>
        )}
      </Drawer>
    </React.Fragment>
  );
}

export { AgentSetupPage };
export default AgentSetupPage;
