import React from "react";
import { createPortal } from "react-dom";
import { Ticker } from "./fx.jsx";
import clsx from "clsx";
import { ArrowDown as ArrowDownIcon, ArrowUp as ArrowUpIcon, ArrowUpDown as ArrowUpDownIcon, FileText as FileTextIcon, Inbox as InboxIcon, LoaderCircle as LoaderCircleIcon, Search as SearchIcon, Sparkle as SparkleIcon, TriangleAlert as TriangleAlertIcon } from "lucide-react";
import { Qx, TB } from "../data/seed.js";
import { Xi } from "../lib/core.js";

/* Data-source chip. Only estimates are marked; real data needs no label. */
function _Component3({
  prov: e,
  compact: t
}) {
  if (e !== "estimate") return null;
  return <span title="Estimated, not measured. The method is shown where relevant." className="chip whitespace-nowrap border-transparent bg-warning-soft text-warning"><SparkleIcon size={11} />{!t && "Estimate"}</span>;
}

function _Component15({
  value: e,
  max: t,
  tone: n
}) {
  const r = t ? Math.min(100, Math.round(e / t * 100)) : 0;
  const a = n === "brand" ? "bg-accent" : r >= 80 ? "bg-[var(--success)]" : r >= 50 ? "bg-[var(--warning)]" : "bg-[var(--danger)]";
  return <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden"><div className={clsx("h-full rounded-full", a)} style={{
      width: `${r}%`
    }} /></div>;
}

function _Component9({
  children: e,
  tone: t = "neutral"
}) {
  const n = {
    neutral: "bg-muted text-sub border-transparent",
    good: "bg-success-soft text-success border-transparent",
    bad: "bg-danger-soft text-danger border-transparent",
    warn: "bg-warning-soft text-warning border-transparent",
    brand: "bg-accent/10 text-accent border-transparent"
  }[t];
  return <span className={clsx("chip", n)}>{e}</span>;
}

function _Component14({
  r: e
}) {
  const {
    open: t
  } = Xi();
  return <button onClick={() => t(e)} className="chip border-line bg-panel hover:bg-muted text-ink max-w-full" title={`Open ${e.kind}: ${e.label}`}>{(() => {
      const _Component4 = TB[e.kind] ?? FileTextIcon;
      return <_Component4 size={12} className="text-sub shrink-0" aria-hidden={true} />;
    })()}<span className="truncate max-w-[220px]">{e.label}</span></button>;
}

/*
  Page header. Section titles, icons and subtitles are no longer shown (the top bar breadcrumb
  names the page); only the page actions render, as a compact right-aligned toolbar.
  title/sub are still accepted so pages can keep passing them (used for the document title).
*/
function Je({
  title: e,
  actions: n
}) {
  React.useEffect(() => {
    if (typeof e === "string") document.title = `${e} · F&F Cold Email System`;
  }, [e]);
  return n ? <div className="page-actions">{n}</div> : null;
}

function _Component35({
  tabs: e,
  value: t,
  onChange: n
}) {
  return <div className="mb-4 overflow-x-auto scroll-thin"><div className="seg seg-lg flex-nowrap" role="tablist">{e.map(r => <button type="button" role="tab" aria-selected={t === r.id} aria-pressed={t === r.id} onClick={() => n(r.id)} className="seg-item whitespace-nowrap" key={r.id}>{r.label}{r.count !== undefined && <span className="ml-1.5 text-[11px] text-sub num">{r.count}</span>}</button>)}</div></div>;
}

function Ss({
  head: e,
  children: t
}) {
  return <div className="overflow-x-auto scroll-thin -mx-4 px-4"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-sub border-b border-line">{e.map((n, r) => <th className="py-2 pr-3 font-medium whitespace-nowrap" key={r}>{n}</th>)}</tr></thead><tbody className="divide-y divide-line">{t}</tbody></table></div>;
}

function Ft({
  items: e,
  prov: t,
  className: n
}) {
  return <div className={clsx("card overflow-x-auto scroll-thin mb-4", n)}><div className="flex min-w-max divide-x divide-line">{e.map((r, a) => {
        const s = <React.Fragment><div className="flex items-center gap-1.5 text-xs text-sub whitespace-nowrap">{r.label}{a === 0 && t && <_Component3 prov={t} compact={true} />}</div><div className={clsx("mt-1 text-[22px] leading-7 font-semibold num", r.tone === "good" && "text-success", r.tone === "warn" && "text-warning", r.tone === "bad" && "text-danger")}><Ticker value={r.value} /></div>{r.hint && <div className="text-[11px] text-sub mt-0.5 whitespace-nowrap">{r.hint}</div>}</React.Fragment>;
        if (r.onClick) {
          return <button onClick={r.onClick} className={clsx("flex-auto min-w-[140px] px-4 py-3 text-left hover:bg-muted transition", r.active && "bg-muted")} key={r.label}>{s}</button>;
        } else {
          return <div className="flex-auto min-w-[140px] px-4 py-3" key={r.label}>{s}</div>;
        }
      })}</div></div>;
}

function Cr({
  icon: _Component0 = InboxIcon,
  title: t,
  children: n,
  action: r
}) {
  return <div className="text-center py-10 px-4"><span className="mx-auto mb-3 h-10 w-10 rounded-full bg-muted flex items-center justify-center text-sub"><_Component0 size={18} /></span><div className="font-medium">{t}</div>{n && <p className="text-sm text-sub mt-1 max-w-md mx-auto">{n}</p>}{r && <div className="mt-4 flex justify-center gap-2">{r}</div>}</div>;
}

function Td({
  score: e,
  size: t = "sm"
}) {
  if (e == null) {
    return <span className="chip border-line bg-muted text-sub">Not scored</span>;
  }
  const n = e >= 8 ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : e >= 6 ? "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300" : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300";
  return <span className={clsx("chip num", n, t === "lg" && "!text-base !px-2.5 !py-1 font-semibold")}>{e.toFixed(1)}<span className="opacity-70">/10</span></span>;
}

const _Component43 = ({
  label: e,
  children: t,
  hint: n
}) => <label className="block"><span className="block text-xs font-medium text-sub mb-1">{e}</span>{t}{n && <span className="block text-[11px] text-sub mt-1">{n}</span>}</label>;

function _Component48({
  rows: e,
  cols: t,
  search: n,
  toolbar: r,
  onRow: a,
  selectable: s,
  bulk: o,
  empty: l,
  loading: c,
  error: u,
  initialSort: d,
  pageSize: f = 50,
  rowClass: p,
  searchPlaceholder: h = "Search…",
  id: v
}) {
  const [m, y] = React.useState("");
  const [x, b] = React.useState(d ?? null);
  const [g, w] = React.useState(new Set());
  const [k, N] = React.useState(f);
  const S = React.useMemo(() => {
    const E = m.trim().toLowerCase();
    let A = E && n ? e.filter(L => n(L).toLowerCase().includes(E)) : e;
    const O = x && t.find(L => L.key === x.key);
    if (O != null && O.sort) {
      const L = O.sort;
      A = [...A].sort((K, I) => {
        const X = L(K);
        const J = L(I);
        const z = typeof X == "number" && typeof J == "number" ? X - J : String(X).localeCompare(String(J));
        if (x.dir === "asc") {
          return z;
        } else {
          return -z;
        }
      });
    }
    return A;
  }, [e, m, x, t, n]);
  React.useEffect(() => {
    w(E => new Set([...E].filter(A => e.some(O => O.id === A))));
  }, [e]);
  const _ = S.length > 0 && S.every(E => g.has(E.id));
  const j = () => w(_ ? new Set() : new Set(S.map(E => E.id)));
  const T = () => w(new Set());
  return <div className="card" id={v}>{(n || r) && <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-line">{n && <div className="relative flex-1 min-w-[180px] max-w-xs"><SearchIcon size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sub" /><input value={m} onChange={E => y(E.target.value)} placeholder={h} aria-label="Search table" className="input !pl-8" /></div>}{r}<span className="ml-auto text-xs text-sub num">{S.length.toLocaleString()} {S.length === 1 ? "row" : "rows"}</span></div>}{s && g.size > 0 && o && <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-line bg-muted text-sm"><b className="num">{g.size}</b> selected {o([...g], T)}<button className="ml-auto text-xs text-sub hover:text-ink" onClick={T}>Clear</button></div>}{u ? <Cr icon={TriangleAlertIcon} title="Could not load">{u}</Cr> : c ? <div className="py-10 flex justify-center text-sub text-sm gap-2"><LoaderCircleIcon size={16} className="animate-spin" />Loading…</div> : S.length ? <div className="overflow-x-auto scroll-thin"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-sub border-b border-line bg-muted/60">{s && <th className="pl-4 w-8"><input type="checkbox" checked={_} onChange={j} aria-label="Select all" /></th>}{t.map(E => {
              const A = (x == null ? undefined : x.key) === E.key;
              return <th className={clsx("h-10 px-4 font-medium whitespace-nowrap", E.align === "right" && "text-right", E.className)} key={E.key}>{E.sort ? <button className="th-sort" onClick={() => b(O => (O == null ? undefined : O.key) === E.key ? {
                  key: E.key,
                  dir: O.dir === "asc" ? "desc" : "asc"
                } : {
                  key: E.key,
                  dir: "desc"
                })} aria-label={`Sort by ${typeof E.label == "string" ? E.label : E.key}`}>{E.label}{A ? x.dir === "asc" ? <ArrowUpIcon size={12} /> : <ArrowDownIcon size={12} /> : <ArrowUpDownIcon size={11} className="opacity-40" />}</button> : E.label}</th>;
            })}</tr></thead><tbody className="divide-y divide-line">{S.slice(0, k).map(E => <tr onClick={a ? () => a(E) : undefined} className={clsx(a && "cursor-pointer hover:bg-muted/70", g.has(E.id) && "bg-muted/60", p == null ? undefined : p(E))} key={E.id}>{s && <td className="pl-4 py-3" onClick={A => A.stopPropagation()}><input type="checkbox" checked={g.has(E.id)} onChange={() => w(A => {
                const O = new Set(A);
                if (O.has(E.id)) {
                  O.delete(E.id);
                } else {
                  O.add(E.id);
                }
                return O;
              })} aria-label="Select row" /></td>}{t.map(A => <td className={clsx("py-3 px-4 align-middle", A.align === "right" && "text-right num", A.className)} key={A.key}>{A.render(E)}</td>)}</tr>)}</tbody></table>{S.length > k && <div className="border-t border-line p-2 text-center"><button className="btn" onClick={() => N(E => E + f * 2)}>Show more ({(S.length - k).toLocaleString()} left)</button></div>}</div> : l ?? <Cr title={m ? "No matches" : "Nothing here yet"}>{m ? "Try a different search or clear the filters." : undefined}</Cr>}</div>;
}

const Zt = ({
  value: e,
  onChange: t,
  options: n,
  label: r,
  className: a
}) => <select aria-label={r} value={e} onChange={s => t(s.target.value)} className={clsx("ctl pr-8", a)}>{n.map(s => typeof s == "string" ? <option value={s} key={s}>{s}</option> : <option value={s.value} key={s.value}>{s.label}</option>)}</select>;

function Tr({
  children: e,
  right: t,
  onClear: n,
  active: r
}) {
  return <div className="card px-4 py-3 mb-5 flex flex-wrap items-end gap-3" data-filterbar={true}>{e}{n && r && <button className="h-9 text-sm text-accent hover:underline" onClick={n}>Clear filters</button>}{t && <div className="ml-auto flex items-end gap-2">{t}</div>}</div>;
}

function Ve({
  label: e,
  children: t
}) {
  return <label className="flex flex-col gap-1"><span className="text-xs font-medium text-sub">{e}</span>{t}</label>;
}

function _a({
  value: e,
  onChange: t,
  options: n,
  label: r
}) {
  return <div className="seg seg-lg flex-nowrap" role="radiogroup" aria-label={r}>{n.map(a => <button type="button" role="radio" aria-checked={e === a.value} aria-pressed={e === a.value} onClick={() => t(a.value)} className="seg-item inline-flex items-center gap-1.5 whitespace-nowrap" key={a.value}>{a.label}{a.count !== undefined && <span className="text-xs num opacity-70">{a.count}</span>}</button>)}</div>;
}

const Mv = ({
  value: e,
  onChange: t,
  label: n
}) => <input type="date" aria-label={n} value={e} onChange={r => t(r.target.value)} className="ctl w-[150px]" />;

const _Component45 = ({
  label: e,
  hint: t,
  children: n
}) => <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-b border-line last:border-0"><div className="min-w-0"><div className="text-sm font-medium">{e}</div>{t && <div className="text-xs text-sub">{t}</div>}</div><div className="shrink-0">{n}</div></div>;

const _Component47 = ({
  on: e,
  onChange: t,
  label: n
}) => <button role="switch" aria-checked={e} aria-label={n} onClick={() => t(!e)} className={clsx("relative h-6 w-11 rounded-full transition", e ? "bg-accent" : "bg-line")}><span className={clsx("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition", e ? "left-[22px]" : "left-0.5")} /></button>;

function Br({
  title: e,
  body: t,
  confirm: n,
  onConfirm: r,
  onCancel: a,
  danger: s
}) {
  return createPortal(<div className="fixed inset-0 z-[70] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={e}><div className="absolute inset-0 bg-black/40" onClick={a} /><div className="relative card p-5 w-full max-w-md shadow-2xl"><h2 className="font-display font-semibold text-lg">{e}</h2><div className="text-sm text-sub mt-2 space-y-2">{t}</div><div className="flex justify-end gap-2 mt-5"><button className="btn" onClick={a}>Cancel</button><button className={clsx("btn-primary", s && "!bg-rose-600 !text-white")} onClick={r}>{n}</button></div></div></div>, document.body);
}

function Hp({
  s: e
}) {
  return <_Component9 tone={Qx[e].tone}><span className={clsx("h-1.5 w-1.5 rounded-full", Qx[e].dot)} />{e}</_Component9>;
}

export { Br, Cr, Ft, Hp, Je, Mv, Ss, Td, Tr, Ve, Zt, _Component14, _Component15, _Component3, _Component35, _Component43, _Component45, _Component47, _Component48, _Component9, _a };
