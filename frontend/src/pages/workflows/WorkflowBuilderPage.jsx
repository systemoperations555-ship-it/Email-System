/*
  Visual workflow builder (/workflows/:id).

  Top bar: back, name, status, Builder/Settings switch, issues, undo/redo, test run, publish.
  Canvas: triggers on top (any one starts the workflow), then the steps as a vertical flow.
          "+" between steps opens the action picker; If/Else splits into side-by-side branches.
          Drag the background to pan; Ctrl/⌘ + wheel or the corner buttons to zoom.
  Side panel: action picker, trigger picker, a node's settings, or the test run.
  Changes save automatically (debounced) to the "workflows" store.
*/
import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowLeft as ArrowLeftIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, FlaskConical as FlaskIcon, LoaderCircle as LoaderIcon,
  Maximize as FitIcon, Plus as PlusIcon, Redo2 as RedoIcon, Search as SearchIcon, Trash2 as TrashIcon, TriangleAlert as AlertIcon, Undo2 as UndoIcon,
  Workflow as WorkflowIcon, X as XIcon, Zap as ZapIcon, ZoomIn as ZoomInIcon, ZoomOut as ZoomOutIcon,
} from "lucide-react";
import { Badge, EmptyState, Switch } from "../../components/ui.jsx";
import {
  ACTIONS, CATEGORIES, SAMPLE, TERMINAL, TRIGGERS, duplicateStep, findStep, insertStep, newStep, newTrigger, removeStep, saveWorkflow,
  isAtEnd, simulate, stepIssues, stepTitle, updateStep, useWorkflows, workflowIssues,
} from "../../lib/workflows.js";
import { BranchEditor, Field, FieldLabel, OutputsList } from "./workflowForms.jsx";

const NODE_W = 288;

/* ------------------------------------------------------------------ */
/* State: the workflow with undo/redo and autosave                     */
/* ------------------------------------------------------------------ */

function useEditable(initial) {
  const [state, setState] = React.useState({ past: [], present: initial, future: [] });
  const set = React.useCallback((next) => setState((s) => {
    const value = typeof next === "function" ? next(s.present) : next;
    if (value === s.present) return s;
    return { past: [...s.past, s.present].slice(-60), present: value, future: [] };
  }), []);
  const undo = React.useCallback(() => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s)), []);
  const redo = React.useCallback(() => setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s)), []);
  return { wf: state.present, set, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}

function useAutosave(wf) {
  const [status, setStatus] = React.useState("saved");
  const first = React.useRef(true);
  const pending = React.useRef(null); // the edit waiting for its debounced save
  const alive = React.useRef(true);
  React.useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    pending.current = wf;
    setStatus("saving");
    const t = setTimeout(() => {
      pending.current = null;
      saveWorkflow(wf).then(() => alive.current && setStatus("saved")).catch(() => alive.current && setStatus("error"));
    }, 700);
    return () => clearTimeout(t);
  }, [wf]);
  // Leaving the builder must not drop the last edit: save it right away instead of waiting.
  React.useEffect(() => {
    alive.current = true;
    const flush = () => {
      if (pending.current) { const w = pending.current; pending.current = null; saveWorkflow(w).catch(() => {}); }
    };
    window.addEventListener("pagehide", flush);
    return () => { alive.current = false; window.removeEventListener("pagehide", flush); flush(); };
  }, []);
  return status;
}

/* ------------------------------------------------------------------ */
/* Canvas pieces                                                       */
/* ------------------------------------------------------------------ */

function Line({ h = 28 }) {
  return <span className="block w-px bg-line" style={{ height: h }} aria-hidden="true" />;
}

function AddButton({ onClick, label = "Add a step" }) {
  return (
    <div className="flex flex-col items-center">
      <Line h={16} />
      <button type="button" onClick={onClick} className="wf-add" aria-label={label} title={label} data-nopan>
        <PlusIcon size={14} />
      </button>
      <Line h={16} />
    </div>
  );
}

function EndPill() {
  return <span className="rounded-full bg-muted px-3 py-1 text-[11px] font-medium text-sub">End</span>;
}

function NodeCard({ def, cat, title, summary, selected, issues, onClick, onDuplicate, onDelete, kind = "step" }) {
  const Icon = def?.icon ?? ZapIcon;
  return (
    <div
      role="button" tabIndex={0} data-nopan onClick={onClick}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }}
      className={clsx("wf-node group", selected && "is-selected")}
      style={{ width: kind === "trigger" ? 248 : NODE_W }}
      aria-label={`${title}${issues ? `, ${issues} issue${issues > 1 ? "s" : ""}` : ""}`}
    >
      <span className={clsx("h-9 w-9 shrink-0 rounded-[10px] inline-flex items-center justify-center", CATEGORIES[cat]?.tile)}><Icon size={17} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] font-semibold truncate" title={title}>{title}</span>
        <span className="block text-xs text-sub truncate" title={summary}>{summary || def?.desc}</span>
      </span>
      {issues > 0 && <span className="text-warning shrink-0" title={`${issues} thing${issues > 1 ? "s" : ""} to finish`}><AlertIcon size={15} /></span>}
      {(onDuplicate || onDelete) && (
        <span className="wf-node-tools">
          {onDuplicate && <button type="button" className="icon-btn !h-7 !w-7" aria-label={`Duplicate ${title}`} onClick={(e) => { e.stopPropagation(); onDuplicate(); }}><CopyIcon size={13} /></button>}
          {onDelete && <button type="button" className="icon-btn !h-7 !w-7" aria-label={`Delete ${title}`} onClick={(e) => { e.stopPropagation(); onDelete(); }}><TrashIcon size={13} /></button>}
        </span>
      )}
    </div>
  );
}

function StepList({ steps, branchId, ctx }) {
  const last = steps[steps.length - 1];
  const open = !last || !TERMINAL(last.type);
  return (
    <div className="flex flex-col items-center">
      {steps.map((s, i) => {
        const def = ACTIONS[s.type];
        return (
          <React.Fragment key={s.id}>
            <NodeCard
              def={def} cat={def?.cat} title={stepTitle(s)} summary={def?.summary?.(s.config ?? {}, s, ctx.wf)}
              selected={ctx.selected === s.id} issues={stepIssues(s).length}
              onClick={() => ctx.select(s.id)}
              onDuplicate={TERMINAL(s.type) ? null : () => ctx.duplicate(s.id)}
              onDelete={() => ctx.remove(s.id)}
            />
            {s.branches ? (
              <Branches step={s} ctx={ctx} />
            ) : TERMINAL(s.type) ? (
              <><Line h={20} /><EndPill /></>
            ) : (
              <AddButton onClick={() => ctx.pick(branchId, i + 1)} />
            )}
          </React.Fragment>
        );
      })}
      {!steps.length && <AddButton onClick={() => ctx.pick(branchId, 0)} label="Add the first step" />}
      {open && <EndPill />}
    </div>
  );
}

function Branches({ step, ctx }) {
  const n = step.branches.length;
  return (
    <div className="flex flex-col items-center">
      <Line h={22} />
      <div className="flex items-start">
        {step.branches.map((b, i) => (
          <div className="relative px-5 flex flex-col items-center" key={b.id}>
            <span className="absolute top-0 h-px bg-line" style={{ left: i === 0 ? "50%" : 0, right: i === n - 1 ? "50%" : 0 }} aria-hidden="true" />
            <Line h={18} />
            <button
              type="button" data-nopan onClick={() => ctx.select(step.id)}
              className={clsx("rounded-full px-3 py-1 text-xs font-medium border transition-colors", b.else ? "bg-muted text-sub border-line" : "bg-warning-soft text-warning border-transparent hover:brightness-95")}
              title={b.else ? "Runs when no branch matches" : "Edit conditions"}
            >
              {b.name}
            </button>
            <AddButton onClick={() => ctx.pick(b.id, 0)} />
            {b.steps.length > 0 && <StepList steps={b.steps} branchId={b.id} ctx={ctx} />}
            {b.steps.length === 0 && <EndPill />}
          </div>
        ))}
      </div>
    </div>
  );
}

function Triggers({ wf, ctx }) {
  return (
    <div className="wf-triggers" data-nopan>
      <div className="text-xs text-sub text-center mb-2.5">{wf.triggers.length > 1 ? "Any of these starts the workflow" : "What starts the workflow"}</div>
      <div className="flex flex-wrap justify-center gap-2.5">
        {wf.triggers.map((t) => {
          const def = TRIGGERS[t.type];
          return (
            <NodeCard
              key={t.id} kind="trigger" def={def} cat="trigger" title={def.label} summary={def.summary(t.config ?? {})}
              selected={ctx.selected === t.id} issues={stepIssues(t).length} onClick={() => ctx.select(t.id)} onDelete={() => ctx.removeTrigger(t.id)}
            />
          );
        })}
        <button type="button" onClick={ctx.pickTrigger} className="wf-add-trigger" style={{ width: 248 }}>
          <PlusIcon size={16} />{wf.triggers.length ? "Add another trigger" : "Add a trigger"}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pan & zoom                                                          */
/* ------------------------------------------------------------------ */

function useCanvas() {
  const ref = React.useRef(null);
  const [view, setView] = React.useState({ x: 0, y: 0, z: 1 });
  const drag = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) setView((v) => ({ ...v, z: Math.min(1.6, Math.max(0.4, v.z * (e.deltaY > 0 ? 0.92 : 1.08))) }));
      else setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest("[data-nopan],button,input,select,textarea")) return;
    drag.current = { sx: e.clientX, sy: e.clientY, x: view.x, y: view.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (d) setView((v) => ({ ...v, x: d.x + e.clientX - d.sx, y: d.y + e.clientY - d.sy }));
  };
  const onPointerUp = () => { drag.current = null; };
  const zoom = (f) => setView((v) => ({ ...v, z: Math.min(1.6, Math.max(0.4, v.z * f)) }));
  const reset = () => setView({ x: 0, y: 0, z: 1 });
  return { ref, view, zoom, reset, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

/* ------------------------------------------------------------------ */
/* Side panels                                                         */
/* ------------------------------------------------------------------ */

function Picker({ title, items, onPick, onClose }) {
  const [q, setQ] = React.useState("");
  const groups = Object.entries(CATEGORIES)
    .map(([cat, c]) => ({ cat, label: c.label, items: items.filter((it) => it.cat === cat && `${it.label} ${it.desc}`.toLowerCase().includes(q.toLowerCase())) }))
    .filter((g) => g.items.length);
  return (
    <>
      <PanelHead title={title} onClose={onClose} />
      <div className="px-4 pb-3">
        <label className="relative block">
          <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" className="ctl w-full !pl-8" />
        </label>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin px-2 pb-4">
        {!groups.length && <p className="text-center text-sm text-sub py-8">Nothing matches.</p>}
        {groups.map((g) => (
          <div className="mb-3" key={g.cat}>
            <div className="px-2 py-1 text-xs font-medium text-sub">{g.label}</div>
            {g.items.map((it) => (
              <button type="button" key={it.type} onClick={() => onPick(it.type)} className="w-full text-left rounded-[10px] px-2 py-2 flex items-center gap-2.5 hover:bg-muted transition-colors">
                <span className={clsx("h-8 w-8 shrink-0 rounded-[9px] inline-flex items-center justify-center", CATEGORIES[it.cat].tile)}><it.icon size={15} /></span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{it.label}</span>
                  <span className="block text-xs text-sub truncate">{it.desc}</span>
                </span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function PanelHead({ title, sub, icon: Icon, tile, onClose }) {
  return (
    <div className="px-4 pt-4 pb-3 flex items-start gap-2.5">
      {Icon && <span className={clsx("h-9 w-9 shrink-0 rounded-[10px] inline-flex items-center justify-center", tile)}><Icon size={17} /></span>}
      <div className="flex-1 min-w-0">
        <h2 className="text-[15px] font-semibold leading-snug truncate">{title}</h2>
        {sub && <p className="text-xs text-sub mt-0.5">{sub}</p>}
      </div>
      <button type="button" className="icon-btn" aria-label="Close panel" onClick={onClose}><XIcon size={16} /></button>
    </div>
  );
}

function StepPanel({ wf, step, isTrigger, onChange, onDelete, onClose }) {
  const def = isTrigger ? TRIGGERS[step.type] : ACTIONS[step.type];
  const cat = isTrigger ? "trigger" : def.cat;
  const c = step.config ?? {};
  const issues = stepIssues(step);
  return (
    <>
      <PanelHead title={isTrigger ? def.label : stepTitle(step)} sub={def.desc} icon={def.icon} tile={CATEGORIES[cat].tile} onClose={onClose} />
      <div className="flex-1 overflow-y-auto scroll-thin px-4 pb-4 space-y-4">
        {!isTrigger && (
          <div>
            <FieldLabel htmlFor={`name-${step.id}`}>Step name</FieldLabel>
            <input id={`name-${step.id}`} className="input w-full" placeholder={def.label} value={c.title ?? ""} onChange={(e) => onChange({ config: { ...c, title: e.target.value } })} />
          </div>
        )}
        {def.fields.filter((f) => !f.show || f.show(c)).map((f) => (
          <Field key={f.key} field={f} config={c} wf={wf} stepId={step.id} onChange={(config) => onChange({ config })} />
        ))}
        {step.type === "if_else" && <BranchEditor step={step} wf={wf} onChange={(branches) => onChange({ branches })} />}
        {(def.note || def.approval) && (
          <p className="text-xs rounded-[10px] bg-success-soft px-3 py-2 flex gap-2"><CircleCheckIcon size={14} className="text-success shrink-0 mt-px" />{def.note}</p>
        )}
        {isTrigger ? (
          <TriggerVars trigger={step} />
        ) : (
          <OutputsList step={step} />
        )}
        {issues.length > 0 && (
          <ul className="rounded-[10px] bg-warning-soft px-3 py-2 text-xs space-y-0.5">
            {issues.map((i) => <li className="flex gap-1.5" key={i}><AlertIcon size={13} className="text-warning shrink-0 mt-px" />{i}</li>)}
          </ul>
        )}
      </div>
      <div className="px-4 py-3 border-t border-line flex justify-between gap-2">
        <button type="button" className="btn text-danger" onClick={onDelete}><TrashIcon size={14} />Delete</button>
        <button type="button" className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </>
  );
}

function TriggerVars({ trigger }) {
  const v = TRIGGERS[trigger.type].vars;
  const vars = typeof v === "function" ? v(trigger.config ?? {}) : v;
  if (!vars.length) return null;
  return (
    <div>
      <FieldLabel help="Every step can use this through the Data button.">Data this trigger provides</FieldLabel>
      <div className="flex flex-wrap gap-1">{vars.map(([k, l]) => <span className="chip bg-muted !text-xs" title={`{{${k}}}`} key={k}>{l}</span>)}</div>
    </div>
  );
}

function TestPanel({ wf, onClose, onSelect }) {
  const log = React.useMemo(() => simulate(wf), [wf]);
  const tone = { trigger: "text-success", branch: "text-warning", approval: "text-accent", end: "text-sub", error: "text-danger", step: "text-ink" };
  return (
    <>
      <PanelHead title="Test run" sub="A dry run with sample data. Nothing is sent or changed." icon={FlaskIcon} tile="bg-muted text-ink" onClose={onClose} />
      <div className="flex-1 overflow-y-auto scroll-thin px-4 pb-4 space-y-4">
        <div>
          <FieldLabel>Sample contact</FieldLabel>
          <div className="rounded-[10px] bg-muted px-3 py-2 text-xs space-y-0.5">
            {["contact.first_name", "contact.email", "contact.company", "reply.text", "ai.intent"].map((k) => <div className="flex gap-2" key={k}><code className="text-sub w-28 shrink-0 truncate">{k}</code><span className="truncate">{SAMPLE[k]}</span></div>)}
          </div>
        </div>
        <div>
          <FieldLabel>Path it takes</FieldLabel>
          <ol className="relative border-l border-line ml-2 space-y-2.5">
            {log.map((l, i) => (
              <li className="pl-4 relative" key={i}>
                <span className="absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full bg-current" style={{ color: "rgb(var(--line))" }} />
                {l.id ? (
                  <button type="button" onClick={() => onSelect(l.id)} className={clsx("text-left text-sm hover:underline", tone[l.kind])}>{l.text}</button>
                ) : <span className={clsx("text-sm", tone[l.kind])}>{l.text}</span>}
                {l.kind === "approval" && <div className="text-xs text-sub">Waits for a person to approve</div>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}

function IssuesPanel({ issues, onSelect, onClose }) {
  return (
    <>
      <PanelHead title={issues.length ? `${issues.length} thing${issues.length > 1 ? "s" : ""} to finish` : "Ready to publish"} sub="Fix these before publishing." icon={AlertIcon} tile="bg-warning-soft text-warning" onClose={onClose} />
      <ul className="flex-1 overflow-y-auto scroll-thin px-2 pb-4">
        {!issues.length && <li className="px-2 py-6 text-center text-sm text-sub">Everything is set up.</li>}
        {issues.map((i, n) => (
          <li key={n}>
            <button type="button" disabled={!i.id} onClick={() => onSelect(i.id)} className="w-full text-left rounded-[10px] px-2 py-2 text-sm hover:bg-muted flex gap-2 disabled:hover:bg-transparent">
              <AlertIcon size={14} className="text-warning shrink-0 mt-0.5" />{i.text}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Settings tab                                                        */
/* ------------------------------------------------------------------ */

function SettingsTab({ wf, set }) {
  const s = wf.settings ?? {};
  const setS = (patch) => set((w) => ({ ...w, settings: { ...w.settings, ...patch } }));
  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <div className="max-w-2xl mx-auto py-8 px-5 space-y-4">
        <div className="card p-5 space-y-4">
          <h2 className="panel-title">About</h2>
          <div><FieldLabel htmlFor="wf-name">Name</FieldLabel><input id="wf-name" className="input w-full" value={wf.name} onChange={(e) => set((w) => ({ ...w, name: e.target.value }))} /></div>
          <div><FieldLabel htmlFor="wf-desc" help="So the team knows what it is for.">Description</FieldLabel><textarea id="wf-desc" rows={3} className="input w-full" value={wf.description ?? ""} onChange={(e) => set((w) => ({ ...w, description: e.target.value }))} /></div>
        </div>
        <div className="card p-5 space-y-3">
          <h2 className="panel-title">Contacts</h2>
          <Row label="Allow re-entry" hint="A contact can go through this workflow more than once."><Switch label="Allow re-entry" on={!!s.reentry} onChange={(v) => setS({ reentry: v })} /></Row>
          <Row label="Stop when the contact replies" hint="Leaves the workflow as soon as they reply to any email."><Switch label="Stop on reply" on={!!s.stopOnReply} onChange={(v) => setS({ stopOnReply: v })} /></Row>
        </div>
        <div className="card p-5 space-y-3">
          <h2 className="panel-title">Timing</h2>
          <Row label="Sending window" hint="Emails and messages wait for this window.">
            <select className="input !w-auto" value={s.window ?? "business"} onChange={(e) => setS({ window: e.target.value })} aria-label="Sending window">
              <option value="any">Any time</option><option value="business">Weekdays 8am–6pm</option><option value="mornings">Weekday mornings</option>
            </select>
          </Row>
          <Row label="Time zone">
            <select className="input !w-auto" value={s.timezone ?? "America/Denver"} onChange={(e) => setS({ timezone: e.target.value })} aria-label="Time zone">
              {["America/Denver", "America/New_York", "America/Chicago", "America/Los_Angeles"].map((t) => <option key={t}>{t}</option>)}
            </select>
          </Row>
        </div>
      </div>
    </div>
  );
}

function Row({ label, hint, children }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div><div className="text-sm font-medium">{label}</div>{hint && <div className="text-xs text-sub">{hint}</div>}</div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

function Builder({ initial }) {
  const { wf, set, undo, redo, canUndo, canRedo } = useEditable(initial);
  const save = useAutosave(wf);
  const canvas = useCanvas();
  const [panel, setPanel] = React.useState(null);
  const [tab, setTab] = React.useState("builder");
  const issues = workflowIssues(wf);
  const [notice, setNotice] = React.useState(null);
  // A published workflow must stay valid. If an edit breaks it, move it back to draft so the broken
  // version is never saved as published.
  React.useEffect(() => {
    if (wf.status === "published" && issues.length > 0) {
      set((w) => ({ ...w, status: "draft" }));
      setNotice(`Moved back to draft: ${issues.length} thing${issues.length > 1 ? "s" : ""} to finish before it can run again.`);
    }
  }, [wf.status, issues.length, set]);
  const selected = panel?.kind === "step" || panel?.kind === "trigger" ? panel.id : null;

  const ctx = {
    wf, selected,
    select: (id) => setPanel(wf.triggers.some((t) => t.id === id) ? { kind: "trigger", id } : { kind: "step", id }),
    pick: (branchId, index) => setPanel({ kind: "picker", branchId, index }),
    pickTrigger: () => setPanel({ kind: "triggerPicker" }),
    duplicate: (id) => set((w) => duplicateStep(w, id)),
    remove: (id) => { set((w) => removeStep(w, id)); setPanel((p) => (p?.id === id ? null : p)); },
    removeTrigger: (id) => { set((w) => ({ ...w, triggers: w.triggers.filter((t) => t.id !== id) })); setPanel((p) => (p?.id === id ? null : p)); },
  };

  // Keyboard: undo/redo, delete the selected node, close the panel.
  React.useEffect(() => {
    const onKey = (e) => {
      const typing = e.target.closest?.("input,textarea,select,[contenteditable]");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !typing) { e.preventDefault(); redo(); }
      else if ((e.key === "Delete" || e.key === "Backspace") && !typing && selected) { e.preventDefault(); (panel.kind === "trigger" ? ctx.removeTrigger : ctx.remove)(selected); }
      else if (e.key === "Escape" && panel && !typing) setPanel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const publish = () => { setNotice(null); set((w) => ({ ...w, status: w.status === "published" ? "draft" : "published" })); };
  const actionItems = Object.entries(ACTIONS).filter(([, d]) => (panel?.kind === "picker" && !isAtEnd(wf, panel.branchId, panel.index) ? !d.terminal : true)).map(([type, d]) => ({ type, ...d }));
  const triggerItems = Object.entries(TRIGGERS).map(([type, d]) => ({ type, cat: "trigger", ...d }));

  let side = null;
  if (panel?.kind === "picker") {
    side = <Picker title="Add a step" items={actionItems} onClose={() => setPanel(null)} onPick={(type) => { const s = newStep(type); set((w) => insertStep(w, panel.branchId, panel.index, s)); setPanel({ kind: "step", id: s.id }); }} />;
  } else if (panel?.kind === "triggerPicker") {
    side = <Picker title="Add a trigger" items={triggerItems} onClose={() => setPanel(null)} onPick={(type) => { const t = newTrigger(type); set((w) => ({ ...w, triggers: [...w.triggers, t] })); setPanel({ kind: "trigger", id: t.id }); }} />;
  } else if (panel?.kind === "step") {
    const step = findStep(wf, panel.id);
    if (step) side = <StepPanel wf={wf} step={step} onClose={() => setPanel(null)} onDelete={() => ctx.remove(step.id)} onChange={(patch) => set((w) => updateStep(w, step.id, patch))} />;
  } else if (panel?.kind === "trigger") {
    const t = wf.triggers.find((x) => x.id === panel.id);
    if (t) side = <StepPanel wf={wf} step={t} isTrigger onClose={() => setPanel(null)} onDelete={() => ctx.removeTrigger(t.id)} onChange={(patch) => set((w) => ({ ...w, triggers: w.triggers.map((x) => (x.id === t.id ? { ...x, ...patch } : x)) }))} />;
  } else if (panel?.kind === "test") {
    side = <TestPanel wf={wf} onClose={() => setPanel(null)} onSelect={ctx.select} />;
  } else if (panel?.kind === "issues") {
    side = <IssuesPanel issues={issues} onClose={() => setPanel(null)} onSelect={ctx.select} />;
  }

  const published = wf.status === "published";
  return (
    <div className="wf-builder card">
      {/* Top bar */}
      <div className="wf-topbar">
        <Link to="/workflows" className="icon-btn" aria-label="Back to workflows"><ArrowLeftIcon size={17} /></Link>
        <input className="wf-name" value={wf.name} onChange={(e) => set((w) => ({ ...w, name: e.target.value }))} aria-label="Workflow name" />
        <Badge tone={published ? "good" : "neutral"}>{published ? "Published" : "Draft"}</Badge>
        <span className="text-xs text-sub hidden md:inline-flex items-center gap-1" role="status">
          {save === "saving" ? <><LoaderIcon size={12} className="animate-spin" />Saving…</> : save === "error" ? <span className="text-danger">Not saved</span> : <><CircleCheckIcon size={12} />Saved</>}
        </span>
        <div className="seg mx-auto" role="tablist" aria-label="View">
          {[["builder", "Builder"], ["settings", "Settings"]].map(([id, l]) => <button type="button" role="tab" aria-selected={tab === id} aria-pressed={tab === id} key={id} onClick={() => setTab(id)} className="seg-item">{l}</button>)}
        </div>
        <div className="flex items-center gap-1.5">
          <button type="button" className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><UndoIcon size={16} /></button>
          <button type="button" className="icon-btn" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><RedoIcon size={16} /></button>
          <button type="button" className={clsx("btn", issues.length ? "text-warning" : "text-success")} onClick={() => setPanel({ kind: "issues" })} title="Things to finish before publishing">
            {issues.length ? <><AlertIcon size={14} />{issues.length}</> : <CircleCheckIcon size={14} />}
          </button>
          <button type="button" className="btn" onClick={() => { setTab("builder"); setPanel({ kind: "test" }); }}><FlaskIcon size={14} />Test</button>
          <button
            type="button" className={published ? "btn" : "btn-primary"} onClick={publish} disabled={!published && issues.length > 0}
            title={!published && issues.length ? "Finish the highlighted steps first" : undefined}
          >
            {published ? "Unpublish" : "Publish"}
          </button>
        </div>
      </div>
      {notice && (
        <div className="flex items-center gap-2 border-b border-line bg-warning-soft px-4 py-2 text-xs text-warning" role="status">
          <AlertIcon size={13} className="shrink-0" />
          <span className="flex-1">{notice}</span>
          <button type="button" className="font-medium underline" onClick={() => setPanel({ kind: "issues" })}>Show what to fix</button>
          <button type="button" className="icon-btn !h-6 !w-6" aria-label="Dismiss" onClick={() => setNotice(null)}><XIcon size={12} /></button>
        </div>
      )}

      {tab === "settings" ? (
        <SettingsTab wf={wf} set={set} />
      ) : (
        <div className="wf-stage">
          <div
            ref={canvas.ref} className="wf-canvas" {...canvas.handlers}
            style={{ backgroundSize: `${20 * canvas.view.z}px ${20 * canvas.view.z}px`, backgroundPosition: `${canvas.view.x}px ${canvas.view.y}px` }}
          >
            <div className="wf-content" style={{ transform: `translate(calc(-50% + ${canvas.view.x}px), ${canvas.view.y}px) scale(${canvas.view.z})` }}>
              <Triggers wf={wf} ctx={ctx} />
              <Line h={24} />
              <StepList steps={wf.steps} branchId={null} ctx={ctx} />
            </div>
          </div>
          <div className="wf-zoom" data-nopan>
            <button type="button" className="icon-btn" aria-label="Zoom out" onClick={() => canvas.zoom(0.85)}><ZoomOutIcon size={16} /></button>
            <span className="text-xs num w-10 text-center">{Math.round(canvas.view.z * 100)}%</span>
            <button type="button" className="icon-btn" aria-label="Zoom in" onClick={() => canvas.zoom(1.15)}><ZoomInIcon size={16} /></button>
            <button type="button" className="icon-btn" aria-label="Reset view" title="Reset view" onClick={canvas.reset}><FitIcon size={15} /></button>
          </div>
          <aside className={clsx("wf-side", side && "is-open")} aria-hidden={!side}>{side}</aside>
        </div>
      )}
    </div>
  );
}

function WorkflowBuilderPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { workflows, loading } = useWorkflows();
  const [initial, setInitial] = React.useState(null);
  React.useEffect(() => {
    if (!initial) {
      const found = workflows.find((w) => w.id === id);
      if (found) setInitial(found);
    }
  }, [workflows, id, initial]);

  if (initial) return <Builder initial={initial} key={initial.id} />;
  if (loading) return <div className="card p-10 text-center text-sm text-sub"><LoaderIcon size={16} className="animate-spin inline mr-2" />Opening workflow…</div>;
  return (
    <div className="card">
      <EmptyState icon={WorkflowIcon} title="Workflow not found" action={<button type="button" className="btn-primary" onClick={() => navigate("/workflows")}>Back to workflows</button>}>
        It may have been deleted.
      </EmptyState>
    </div>
  );
}

export { WorkflowBuilderPage };
export default WorkflowBuilderPage;
