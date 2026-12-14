/*
  Form controls for the workflow builder's side panel: one renderer per field type in the catalog
  (lib/workflows.js), plus the variable picker, field mapping rows, If/Else branch editor and
  follow-up sequence editor.
*/
import React from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { Braces as BracesIcon, Check as CheckIcon, Copy as CopyIcon, Plus as PlusIcon, Trash2 as TrashIcon, X as XIcon } from "lucide-react";
import { Switch } from "../../components/ui.jsx";
import { ACTIONS, allSteps, stepTitle, TERMINAL, uid, varsFor } from "../../lib/workflows.js";

const OPS = [
  { value: "is", label: "is" }, { value: "is_not", label: "is not" }, { value: "contains", label: "contains" }, { value: "not_contains", label: "does not contain" },
  { value: "empty", label: "is empty" }, { value: "not_empty", label: "is not empty" }, { value: "gt", label: "is greater than" }, { value: "lt", label: "is less than" },
];
const TRANSFORMS = [{ value: "", label: "As is" }, { value: "lowercase", label: "lowercase" }, { value: "uppercase", label: "UPPERCASE" }, { value: "trim", label: "Trim spaces" }, { value: "first_word", label: "First word" }, { value: "number", label: "Number" }, { value: "date", label: "Date (YYYY-MM-DD)" }];
const UNITS = ["minutes", "hours", "days", "weeks"];

export function FieldLabel({ children, help, htmlFor, right }) {
  return (
    <div className="mb-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium">{children}</label>
        {right}
      </div>
      {help && <p className="text-xs text-sub mt-0.5">{help}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Variable picker                                                     */
/* ------------------------------------------------------------------ */

export function VarMenu({ groups, onPick, children }) {
  const [open, setOpen] = React.useState(false);
  const [pos, setPos] = React.useState(null);
  const [q, setQ] = React.useState("");
  const btn = React.useRef(null);
  const menu = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const toggle = () => {
    const r = btn.current.getBoundingClientRect();
    setPos({ top: Math.min(r.bottom + 6, window.innerHeight - 340), left: Math.max(8, r.right - 300) });
    setQ("");
    setOpen((o) => !o);
  };
  const shown = groups.map((g) => ({ ...g, vars: g.vars.filter(([k, l]) => `${k} ${l}`.toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.vars.length);
  return (
    <>
      <span ref={btn} className="inline-flex">{children(toggle, open)}</span>
      {open && pos && createPortal(
        <div ref={menu} className="wf-popover" style={{ top: pos.top, left: pos.left }} role="dialog" aria-label="Insert a variable">
          <div className="p-2 border-b border-line">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search data" aria-label="Search data" className="ctl w-full !h-8 !text-sm" />
          </div>
          <div className="max-h-[260px] overflow-y-auto scroll-thin p-1.5">
            {!shown.length && <p className="px-2 py-4 text-center text-xs text-sub">No data available yet. Add a trigger first.</p>}
            {shown.map((g) => (
              <div className="mb-1.5" key={g.label}>
                <div className="px-2 py-1 text-xs font-medium text-sub truncate">{g.label}</div>
                {g.vars.map(([k, l]) => (
                  <button type="button" key={k} onClick={() => { onPick(k); setOpen(false); }} className="w-full text-left rounded-[8px] px-2 py-1.5 hover:bg-muted flex items-center justify-between gap-2">
                    <span className="text-sm truncate">{l}</span>
                    <code className="text-[11px] text-sub truncate max-w-[45%]">{k}</code>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

function VarButton({ groups, onPick }) {
  return (
    <VarMenu groups={groups} onPick={onPick}>
      {(toggle, open) => (
        <button type="button" onClick={toggle} className={clsx("inline-flex items-center gap-1 rounded-[7px] px-1.5 py-0.5 text-xs transition-colors", open ? "bg-accent/15 text-accent" : "text-accent hover:bg-accent/10")} aria-label="Insert a variable">
          <BracesIcon size={12} />Data
        </button>
      )}
    </VarMenu>
  );
}

/** Inserts {{key}} at the cursor of an input or textarea. */
function useInsert(ref, value, onChange) {
  return (key) => {
    const token = `{{${key}}}`;
    const el = ref.current;
    const v = value ?? "";
    if (el && typeof el.selectionStart === "number") {
      const s = el.selectionStart, e = el.selectionEnd;
      onChange(v.slice(0, s) + token + v.slice(e));
      requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + token.length, s + token.length); });
    } else onChange(v + token);
  };
}

function TextWithVars({ id, value, onChange, groups, multiline, code, placeholder, rows }) {
  const ref = React.useRef(null);
  const insert = useInsert(ref, value, onChange);
  const Tag = multiline || code ? "textarea" : "input";
  return (
    <div className="relative">
      <Tag
        id={id} ref={ref} value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        rows={multiline || code ? rows ?? (code ? 6 : 4) : undefined}
        className={clsx("input w-full", code && "font-mono text-[12.5px]", (multiline || code) && "resize-y")}
        spellCheck={!code}
      />
      {groups && <div className="absolute right-1.5 top-1.5"><VarButton groups={groups} onPick={insert} /></div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Field renderer                                                      */
/* ------------------------------------------------------------------ */

export function Field({ field: f, config, onChange, wf, stepId }) {
  const id = `f-${stepId}-${f.key}`;
  const v = config[f.key];
  const set = (val) => onChange({ ...config, [f.key]: val });
  const groups = f.vars || ["mapping", "code"].includes(f.type) ? varsFor(wf, stepId) : null;

  let control;
  switch (f.type) {
    case "text": control = <TextWithVars id={id} value={v} onChange={set} groups={f.vars ? groups : null} placeholder={f.placeholder} />; break;
    case "textarea": control = <TextWithVars id={id} value={v} onChange={set} groups={f.vars ? groups : null} multiline placeholder={f.placeholder} />; break;
    case "code": control = <TextWithVars id={id} value={v} onChange={set} groups={groups} code placeholder={f.placeholder} />; break;
    case "number": control = <input id={id} type="number" min={f.min} className="input w-full" value={v ?? ""} placeholder={f.placeholder} onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))} />; break;
    case "time": control = <input id={id} type="time" className="input w-full" value={v ?? ""} onChange={(e) => set(e.target.value)} />; break;
    case "select":
      control = (
        <select id={id} className="input w-full" value={v ?? ""} onChange={(e) => set(e.target.value)}>
          {f.placeholder && !f.options.some((o) => o.value === "") && <option value="" disabled>{f.placeholder}</option>}
          {f.options.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}
        </select>
      );
      break;
    case "segmented":
      control = (
        <div className="seg flex-nowrap w-full" role="radiogroup" aria-label={f.label}>
          {f.options.map((o) => (
            <button type="button" role="radio" aria-checked={(v ?? f.options[0].value) === o.value} key={o.value} onClick={() => set(o.value)} className="seg-item flex-1 justify-center !text-xs">{o.label}</button>
          ))}
        </div>
      );
      break;
    case "multi":
      control = (
        <div className="flex flex-wrap gap-1.5">
          {f.options.map((o) => {
            const on = (v ?? []).includes(o.value);
            return (
              <button type="button" key={o.value} aria-pressed={on} onClick={() => set(on ? v.filter((x) => x !== o.value) : [...(v ?? []), o.value])}
                className={clsx("chip border transition-colors", on ? "border-accent/40 bg-accent/10 text-accent" : "border-line hover:bg-muted")}>
                {on && <CheckIcon size={12} />}{o.label}
              </button>
            );
          })}
        </div>
      );
      break;
    case "switch":
      return (
        <div className="flex items-start justify-between gap-3 py-1">
          <div><div className="text-sm font-medium">{f.label}</div>{f.help && <p className="text-xs text-sub mt-0.5">{f.help}</p>}</div>
          <Switch label={f.label} on={!!v} onChange={set} />
        </div>
      );
    case "list": control = <ListField value={v ?? [""]} onChange={set} placeholder={f.placeholder} />; break;
    case "mapping": control = <MappingField value={v ?? []} onChange={set} groups={groups} transform={f.transform} />; break;
    case "sequence": control = <SequenceField value={v ?? []} onChange={set} groups={varsFor(wf, stepId)} />; break;
    case "step": {
      const opts = allSteps(wf).filter((s) => s.id !== stepId && !TERMINAL(s.type));
      control = (
        <select id={id} className="input w-full" value={v ?? ""} onChange={(e) => set(e.target.value)}>
          <option value="" disabled>Pick a step</option>
          {opts.map((s, i) => <option value={s.id} key={s.id}>{i + 1}. {stepTitle(s)}</option>)}
        </select>
      );
      break;
    }
    case "webhook_url": {
      const url = `${location.origin}/api/hooks/workflows/${wf.id}`;
      control = <CopyBox text={url} />;
      break;
    }
    default: control = null;
  }
  return (
    <div>
      <FieldLabel htmlFor={id} help={f.help}>{f.label}{f.required && <span className="text-danger"> *</span>}</FieldLabel>
      {control}
    </div>
  );
}

function CopyBox({ text }) {
  const [done, setDone] = React.useState(false);
  return (
    <div className="flex items-center gap-1.5 rounded-[10px] bg-muted px-2.5 py-2">
      <code className="text-[12px] truncate flex-1" title={text}>{text}</code>
      <button type="button" className="icon-btn !h-7 !w-7" aria-label="Copy URL" onClick={async () => { await navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); }}>
        {done ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
      </button>
    </div>
  );
}

function ListField({ value, onChange, placeholder }) {
  const rows = value.length ? value : [""];
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div className="flex gap-1.5" key={i}>
          <input className="input flex-1 font-mono text-[12.5px]" value={r} placeholder={placeholder} aria-label={`Field ${i + 1}`} onChange={(e) => onChange(rows.map((x, j) => (j === i ? e.target.value.replace(/\s+/g, "_") : x)))} />
          <button type="button" className="icon-btn" aria-label="Remove field" onClick={() => onChange(rows.filter((_, j) => j !== i))}><XIcon size={14} /></button>
        </div>
      ))}
      <button type="button" className="btn !py-1 !text-xs" onClick={() => onChange([...rows, ""])}><PlusIcon size={13} />Add field</button>
    </div>
  );
}

function MappingRow({ row, onChange, onRemove, groups, transform }) {
  const ref = React.useRef(null);
  const insert = useInsert(ref, row.value, (value) => onChange({ ...row, value }));
  return (
    <div className="rounded-[10px] border border-line p-2 space-y-1.5">
      <div className="flex items-center gap-1.5">
        <input className="input flex-1 min-w-0 !text-sm" placeholder="Field" aria-label="Field name" value={row.key ?? ""} onChange={(e) => onChange({ ...row, key: e.target.value })} />
        <span className="text-sub text-xs shrink-0">←</span>
        <button type="button" className="icon-btn shrink-0" aria-label="Remove mapping" onClick={onRemove}><TrashIcon size={14} /></button>
      </div>
      <div className="relative">
        <input ref={ref} className="input w-full !text-sm font-mono !pr-16" placeholder="Value or {{data}}" aria-label="Value" value={row.value ?? ""} onChange={(e) => onChange({ ...row, value: e.target.value })} />
        {groups && <div className="absolute right-1.5 top-1/2 -translate-y-1/2"><VarButton groups={groups} onPick={insert} /></div>}
      </div>
      {transform && (
        <select className="input w-full !text-sm" aria-label="Transform" value={row.transform ?? ""} onChange={(e) => onChange({ ...row, transform: e.target.value })}>
          {TRANSFORMS.map((t) => <option value={t.value} key={t.value}>{t.label}</option>)}
        </select>
      )}
    </div>
  );
}

function MappingField({ value, onChange, groups, transform }) {
  return (
    <div className="space-y-1.5">
      {value.map((row, i) => (
        <MappingRow key={i} row={row} groups={groups} transform={transform} onChange={(r) => onChange(value.map((x, j) => (j === i ? r : x)))} onRemove={() => onChange(value.filter((_, j) => j !== i))} />
      ))}
      <button type="button" className="btn !py-1 !text-xs" onClick={() => onChange([...value, { key: "", value: "", transform: "" }])}><PlusIcon size={13} />Add mapping</button>
    </div>
  );
}

function SequenceField({ value, onChange, groups }) {
  const set = (i, patch) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-2">
      {value.map((e, i) => (
        <div className="rounded-[12px] border border-line p-3 space-y-2" key={i}>
          <div className="flex items-center gap-1.5 text-sm">
            <span className="font-medium mr-auto">Email {i + 1}</span>
            <span className="text-xs text-sub">after</span>
            <input type="number" min={0} className="input !w-16 !py-1 !text-sm" aria-label={`Email ${i + 1} delay`} value={e.delay ?? ""} onChange={(ev) => set(i, { delay: ev.target.value === "" ? "" : Number(ev.target.value) })} />
            <select className="input !w-auto !py-1 !text-sm" aria-label={`Email ${i + 1} delay unit`} value={e.unit ?? "days"} onChange={(ev) => set(i, { unit: ev.target.value })}>
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </select>
            <button type="button" className="icon-btn" aria-label={`Remove email ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))}><TrashIcon size={14} /></button>
          </div>
          <TextWithVars value={e.subject} onChange={(subject) => set(i, { subject })} groups={groups} placeholder="Subject (leave as Re: to stay in thread)" />
          <TextWithVars value={e.body} onChange={(body) => set(i, { body })} groups={groups} multiline rows={3} placeholder="Hi {{contact.first_name}}, …" />
        </div>
      ))}
      <button type="button" className="btn !py-1 !text-xs" onClick={() => onChange([...value, { delay: 3, unit: "days", subject: "", body: "" }])}><PlusIcon size={13} />Add email</button>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* If / Else branches                                                  */
/* ------------------------------------------------------------------ */

export function BranchEditor({ step, wf, onChange }) {
  const groups = varsFor(wf, step.id);
  const fields = groups.flatMap((g) => g.vars.map(([k, l]) => ({ value: k, label: `${g.label} · ${l}` })));
  const branches = step.branches;
  const real = branches.filter((b) => !b.else);
  const setBranch = (id, patch) => onChange(branches.map((b) => (b.id === id ? { ...b, ...patch } : b)));

  return (
    <div className="space-y-3">
      <p className="text-xs text-sub">Branches are checked top to bottom. The first one that matches runs; if none match, the contact goes down <b className="text-ink">None</b>.</p>
      {real.map((b) => (
        <div className="rounded-[12px] border border-line p-3 space-y-2" key={b.id}>
          <div className="flex items-center gap-1.5">
            <input className="input flex-1 !text-sm font-medium" aria-label="Branch name" value={b.name} onChange={(e) => setBranch(b.id, { name: e.target.value })} />
            {real.length > 1 && <button type="button" className="icon-btn" aria-label={`Remove ${b.name}`} title="Remove branch (its steps are deleted)" onClick={() => onChange(branches.filter((x) => x.id !== b.id))}><TrashIcon size={14} /></button>}
          </div>
          <div className="flex items-center gap-2 text-xs text-sub">
            Match
            <div className="seg" role="radiogroup" aria-label="Match">
              {[["all", "all"], ["any", "any"]].map(([val, l]) => <button type="button" role="radio" aria-checked={(b.match ?? "all") === val} key={val} onClick={() => setBranch(b.id, { match: val })} className="seg-item !text-xs !py-0.5">{l}</button>)}
            </div>
            of these
          </div>
          {b.conditions.map((c, ci) => {
            const setC = (patch) => setBranch(b.id, { conditions: b.conditions.map((x, j) => (j === ci ? { ...x, ...patch } : x)) });
            return (
              <div className="rounded-[10px] bg-muted p-2 space-y-1.5" key={ci}>
                <div className="flex gap-1.5">
                  <select className="input flex-1 min-w-0 !text-sm" aria-label="Field" value={c.field} onChange={(e) => setC({ field: e.target.value })}>
                    <option value="" disabled>Pick data</option>
                    {fields.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}
                  </select>
                  <button type="button" className="icon-btn" aria-label="Remove condition" onClick={() => setBranch(b.id, { conditions: b.conditions.filter((_, j) => j !== ci) })}><XIcon size={14} /></button>
                </div>
                <div className="flex gap-1.5">
                  <select className="input !w-auto !text-sm" aria-label="Operator" value={c.op} onChange={(e) => setC({ op: e.target.value })}>
                    {OPS.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}
                  </select>
                  {!["empty", "not_empty"].includes(c.op) && <input className="input flex-1 min-w-0 !text-sm" placeholder="Value" aria-label="Value" value={c.value} onChange={(e) => setC({ value: e.target.value })} />}
                </div>
              </div>
            );
          })}
          <button type="button" className="btn !py-1 !text-xs" onClick={() => setBranch(b.id, { conditions: [...b.conditions, { field: "", op: "is", value: "" }] })}><PlusIcon size={13} />Add condition</button>
        </div>
      ))}
      <button
        type="button" className="btn w-full justify-center"
        onClick={() => onChange([...real, { id: uid("b"), name: `Branch ${real.length + 1}`, match: "all", conditions: [{ field: "", op: "is", value: "" }], steps: [] }, ...branches.filter((b) => b.else)])}
      >
        <PlusIcon size={14} />Add branch
      </button>
    </div>
  );
}

export function OutputsList({ step }) {
  const out = ACTIONS[step.type]?.out?.(step.config ?? {}) ?? [];
  if (!out.length) return null;
  return (
    <div>
      <FieldLabel help="Later steps can use this through the Data button.">Data this step provides</FieldLabel>
      <ul className="rounded-[10px] bg-muted divide-y divide-line">
        {out.map(([k, l]) => <li className="px-2.5 py-1.5 flex justify-between gap-2 text-sm" key={k}><span>{l}</span><code className="text-[11px] text-sub truncate">{`{{${k}}}`}</code></li>)}
      </ul>
    </div>
  );
}
