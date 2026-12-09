import React from "react";
import { createPortal } from "react-dom";
import { Ticker } from "./fx.jsx";
import { Link, useLocation } from "react-router-dom";
import clsx from "clsx";
import { ArrowDown as ArrowDownIcon, ArrowUp as ArrowUpIcon, ArrowUpDown as ArrowUpDownIcon, Bot as BotIcon, CalendarPlus as CalendarPlusIcon, Circle as CircleIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, ExternalLink as ExternalLinkIcon, FileText as FileTextIcon, FlaskConical as FlaskConicalIcon, Inbox as InboxIcon, Info as InfoIcon, LoaderCircle as LoaderCircleIcon, Search as SearchIcon, Send as SendIcon, Sparkle as SparkleIcon, Square as SquareIcon, TriangleAlert as TriangleAlertIcon, X as XIcon } from "lucide-react";
import { EP, Gs, Pme, Qx, TB, TP, c0, mz, pu, vs } from "../data/seed.js";
import { B1, Ca, Gu, Hd, Ho, Ip, Xi, Zr, _B, an, el, ir, kn, mt, nme, ot, rme, yr, yt } from "../lib/core.js";

function _Component3({
  prov: e,
  compact: t
}) {
  const n = {
    live: {
      cls: "border-transparent bg-success-soft text-success",
      icon: <CircleCheckIcon size={11} />,
      label: "Live 26 Nov",
      tip: "From F&F systems (snapshot 26 Nov 2026)"
    },
    sample: {
      cls: "border-line bg-muted text-sub",
      icon: <FlaskConicalIcon size={11} />,
      label: "Sample",
      tip: "Illustrative prototype data"
    },
    estimate: {
      cls: "border-transparent bg-warning-soft text-warning",
      icon: <SparkleIcon size={11} />,
      label: "AI estimate",
      tip: "Estimated by the Brain — method shown where relevant"
    }
  }[e];
  return <span title={n.tip} className={clsx("chip whitespace-nowrap", n.cls)}>{n.icon}{!t && n.label}</span>;
}

function _Component19({
  title: e,
  action: t,
  children: n,
  className: r,
  sub: a
}) {
  return <section className={clsx("card panel", r)}>{e && <header className="panel-head"><div className="min-w-0"><h3 className="panel-title">{e}</h3>{a && <p className="panel-sub">{a}</p>}</div>{t}</header>}<div className={clsx(e ? "panel-body" : "p-5")}>{n}</div></section>;
}

function _Component20({
  label: e,
  value: t,
  prov: n,
  hint: r,
  tone: a
}) {
  return <div className="card metric"><div className="metric-top"><span className="metric-label"><span className="line-clamp-2">{e}</span></span>{n && <_Component3 prov={n} compact={true} />}</div><div className={clsx("metric-value", a === "bad" && "text-danger", a === "good" && "text-success", a === "warn" && "text-warning")}><Ticker value={t} /></div>{r && <div className="metric-foot"><span className="line-clamp-2">{r}</span></div>}</div>;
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

function G0({
  p: e
}) {
  const t = {
    P0: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    P1: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
    P2: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    P3: "bg-muted text-sub border-line"
  }[e];
  return <span className={clsx("chip", t)}>{e}</span>;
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

function Cd({
  id: e,
  size: t = 24
}) {
  const n = ir[e];
  const r = n ? n.name.split(" ").map(s => s[0]).join("").slice(0, 2) : <BotIcon size={t * 0.55} />;
  const a = [...((n == null ? undefined : n.name) ?? e)].reduce((s, o) => s + o.charCodeAt(0), 0) % 360;
  return <span title={n ? `${n.name} — ${n.role}` : e} className="inline-flex items-center justify-center rounded-full text-[10px] font-semibold text-white shrink-0" style={{
    width: t,
    height: t,
    background: n ? `hsl(${a} 55% 48%)` : "rgb(var(--brand))"
  }}>{r}</span>;
}

function _Component17({
  id: e
}) {
  const t = ir[e];
  return <span className="inline-flex items-center gap-1.5 min-w-0"><Cd id={e} size={20} /><span className="truncate text-sm">{(t == null ? undefined : t.name) ?? e}</span></span>;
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

function Pv({
  value: e,
  size: t = 56
}) {
  const n = t / 2 - 5;
  const r = Math.PI * 2 * n;
  const a = e >= 75 ? "var(--success)" : e >= 55 ? "var(--warning)" : "var(--danger)";
  return <svg width={t} height={t} className="shrink-0" role="img" aria-label={`Health ${e}`}><circle cx={t / 2} cy={t / 2} r={n} stroke="rgb(var(--muted))" strokeWidth="6" fill="none" /><circle cx={t / 2} cy={t / 2} r={n} stroke={a} strokeWidth="6" fill="none" strokeDasharray={r} strokeDashoffset={r * (1 - e / 100)} strokeLinecap="round" transform={`rotate(-90 ${t / 2} ${t / 2})`} /><text x="50%" y="52%" dominantBaseline="middle" textAnchor="middle" className="fill-current text-ink" fontSize={t / 3.6} fontWeight={600}>{e}</text></svg>;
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

function Fs({
  title: e,
  sub: t,
  onClose: n,
  children: r,
  footer: a,
  width: s = 480,
  side: o = "right",
  modeless: l = false
}) {
  React.useEffect(() => {
    const c = u => u.key === "Escape" && n();
    window.addEventListener("keydown", c);
    return () => window.removeEventListener("keydown", c);
  }, [n]);
  return createPortal(<div className={clsx("fixed inset-0 z-50 flex", o === "left" ? "justify-start" : "justify-end", l && "pointer-events-none")} role="dialog" aria-modal={!l}>{!l && <div className="absolute inset-0 bg-black/25 anim-fade" onClick={n} />}<aside className={clsx("relative h-full max-w-full bg-panel shadow-2xl flex flex-col pointer-events-auto", o === "left" ? "border-r border-line anim-slide-left" : "border-l border-line anim-slide-right")} style={{
      width: s
    }}><header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-line"><div className="min-w-0"><h2 className="font-semibold text-base leading-snug text-head">{e}</h2>{t && <div className="text-sm text-sub mt-0.5">{t}</div>}</div><button className="btn !px-2" onClick={n} aria-label="Close"><XIcon size={16} /></button></header><div className="flex-1 overflow-y-auto scroll-thin px-5 py-4">{r}</div>{a && <footer className="border-t border-line px-5 py-3 flex flex-wrap gap-2 justify-end">{a}</footer>}</aside></div>, document.body);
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

function Cc({
  value: e,
  onChange: t,
  placeholder: n = "Search…"
}) {
  return <div className="relative"><SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" /><input value={e} onChange={r => t(r.target.value)} placeholder={n} aria-label={n} className="ctl pl-8 w-56" /></div>;
}

const Mv = ({
  value: e,
  onChange: t,
  label: n
}) => <input type="date" aria-label={n} value={e} onChange={r => t(r.target.value)} className="ctl w-[150px]" />;

const TD = ({
  name: e,
  size: t = 18
}) => {
  const _Component36 = Pme[e] ?? CircleIcon;
  return <_Component36 size={t} />;
};

function ED({
  r: e,
  compact: t
}) {
  var a;
  const [n, r] = React.useState(e.status);
  return <div className={clsx(!t && "card p-4", t && "py-3 border-b border-line last:border-0")}><div className="flex flex-wrap gap-1.5 items-center"><G0 p={e.priority} /><_Component9 tone={yr(n)}>{n}</_Component9><_Component9>{(a = Zr[e.department]) == null ? undefined : a.name}</_Component9><_Component9 tone="brand"><BotIcon size={13} className="shrink-0" />{e.agent}</_Component9></div><div className="font-semibold mt-2">{e.title}</div><p className="text-sm text-sub mt-1"><b className="text-ink font-medium">Problem:</b> {e.problem}</p><div className="mt-2"><div className="label mb-1">Supporting data</div><ul className="space-y-1">{e.evidence.map((s, o) => <li className="text-sm flex gap-2 items-start" key={o}><_Component3 prov={s.prov} compact={true} />{s.text}</li>)}</ul></div>{!t && <p className="text-sm mt-2"><b className="font-medium">Why it matters:</b> {e.why}</p>}<p className="text-sm mt-2"><b className="font-medium">Action:</b> {e.action}</p><p className="text-sm mt-1 flex gap-2 items-start"><b className="font-medium shrink-0">Expected impact:</b><_Component3 prov={e.impactProv} compact={true} /><span>{e.impact}</span></p><div className="flex gap-1.5 mt-3"><button className="btn-primary !py-1 !text-xs" onClick={() => r("Accepted")}>Accept → create task</button><button className="btn !py-1 !text-xs" onClick={() => r("Rejected")}>Reject</button></div></div>;
}

function JD({
  onClose: e,
  sourceId: t
}) {
  var x;
  const n = kn();
  const r = an.filter(b => b.registered > 0).sort((b, g) => g.start.localeCompare(b.start));
  const [a, s] = React.useState(t ?? ((x = r[0]) == null ? undefined : x.id) ?? "");
  const o = yt[a];
  const [l, c] = React.useState(o ? ot(o.name) : "");
  const [u, d] = React.useState((o == null ? undefined : o.city) ?? "");
  const [f, p] = React.useState("");
  const [h, v] = React.useState(false);
  const m = b => {
    s(b);
    const g = yt[b];
    if (g) {
      c(ot(g.name));
      d(g.city);
    }
  };
  const y = async () => {
    if (!o || !f || !l.trim()) {
      return;
    }
    const b = Ca("ed_");
    const g = {
      id: b,
      sourceId: o.id,
      name: l.trim(),
      city: u,
      date: f,
      type: o.type,
      regTarget: o.regTarget,
      approvedTarget: o.approvedTarget,
      sponsors: o.sponsors,
      checklist: [...pu],
      plays: c0,
      by: n,
      at: new Date().toISOString()
    };
    await mt("eventDrafts", b, g);
    v(true);
  };
  return <Fs onClose={e} title="Clone an event" sub="Copies targets, sponsors, the readiness checklist and the play mix into a draft plan. Nothing is created in Luma." footer={h ? <button className="btn-primary" onClick={e}>Done</button> : <React.Fragment><button className="btn" onClick={e}>Cancel</button><button className="btn-primary" onClick={y} disabled={!f || !l.trim()} id="save-clone"><CopyIcon size={14} />Create draft</button></React.Fragment>}>{h ? <div className="text-center py-8"><CalendarPlusIcon size={28} className="mx-auto text-accent" /><p className="mt-2 font-medium">Draft created</p><p className="text-sm text-sub">It is listed under Future events with a “Draft” badge. Create the event in Luma when you're ready.</p></div> : <div className="space-y-4"><_Component43 label="Copy from"><select id="clone-src" className="input" value={a} onChange={b => m(b.target.value)}>{r.map(b => <option value={b.id} key={b.id}>{ot(b.name)} · {b.start.slice(0, 10)}</option>)}</select></_Component43><_Component43 label="New event name"><input id="clone-name" className="input" value={l} onChange={b => c(b.target.value)} /></_Component43><div className="grid grid-cols-2 gap-3"><_Component43 label="City"><input className="input" value={u} onChange={b => d(b.target.value)} /></_Component43><_Component43 label="Date"><input id="clone-date" type="date" className="input" value={f} onChange={b => p(b.target.value)} /></_Component43></div>{o && <div className="rounded-xl border border-line p-3 text-sm space-y-1"><div className="flex justify-between"><span className="text-sub">Targets</span><b>{o.regTarget ?? "—"} registered · {o.approvedTarget ?? "—"} approved</b></div><div className="flex justify-between"><span className="text-sub">Sponsors</span><b className="text-right">{o.sponsors.map(b => b.name).join(", ") || "—"}</b></div><div className="flex justify-between"><span className="text-sub">Checklist items</span><b>{pu.length}</b></div><div className="flex justify-between"><span className="text-sub">Play mix</span><b>{c0.length} plays</b></div></div>}<p className="text-xs text-sub flex gap-1.5"><InfoIcon size={13} className="shrink-0 mt-0.5" />Luma events are created by a person in Luma. This draft keeps the plan ready for that.</p></div>}</Fs>;
}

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

function GSe({
  agent: e,
  prompt: t,
  onClose: n
}) {
  const [r, a] = React.useState([]);
  const [s, o] = React.useState("");
  const [l, c] = React.useState(false);
  const [u, d] = React.useState("");
  const [f, p] = React.useState(null);
  const [h, v] = React.useState(null);
  const m = React.useRef(null);
  const y = React.useRef(null);
  React.useEffect(() => {
    Ho().then(g => v(!!g));
    el("agentChats", e.id).then(g => a(((g == null ? undefined : g.turns) ?? []).slice(-40)));
  }, [e.id]);
  React.useEffect(() => {
    var g;
    if ((g = y.current) != null) {
      g.scrollIntoView({
        block: "nearest"
      });
    }
  }, [r, u]);
  const x = `${t}

You are now chatting with Ian Nelson(CMO, Exec access) inside the F&F Marketing System.Answer as this agent: explain what you do, how you would handle a situation, what you would need, and what you are allowed to do.You cannot run tools or take actions from this chat: when an action is needed, describe it precisely and say it goes to the approvals inbox.Keep answers short and concrete.No em dashes.`;
  const b = async () => {
    const g = s.trim();
    if (!g || l) {
      return;
    }
    const w = await Ho();
    if (!w) {
      p("Chat needs Claude, which is not available in this view. Open the dashboard on claude.ai to chat with agents.");
      return;
    }
    const k = {
      role: "user",
      content: g,
      at: new Date().toISOString()
    };
    const N = [...r, k];
    a(N);
    o("");
    c(true);
    d("");
    p(null);
    m.current = new AbortController();
    try {
      const {
        text: S
      } = await w([{
        role: "user",
        content: x
      }, ...N.slice(-12).map(j => ({
        role: j.role,
        content: j.content
      }))], {
        cache: false,
        signal: m.current.signal,
        onText: ({
          text: j
        }) => d(j),
        modelTier: "default"
      });
      const _ = [...N, {
        role: "assistant",
        content: S,
        at: new Date().toISOString()
      }];
      a(_);
      mt("agentChats", e.id, {
        agentId: e.id,
        turns: _.slice(-40)
      }).catch(() => {});
    } catch (S) {
      const _ = S;
      if (_.text) {
        a(T => [...T, {
          role: "assistant",
          content: _.text + " (interrupted)",
          at: new Date().toISOString()
        }]);
      }
      const j = Gu(_);
      if (j) {
        p(j);
      }
    }
    c(false);
    d("");
  };
  return <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Chat with ${e.name} `}><div className="absolute inset-0 bg-black/30" onClick={n} /><aside className="relative w-[460px] max-w-full h-full bg-panel border-l border-line shadow-2xl flex flex-col"><header className="p-4 border-b border-line flex items-start gap-3"><span className="h-9 w-9 rounded-lg bg-brand/10 text-brand flex items-center justify-center"><BotIcon size={18} /></span><div className="flex-1 min-w-0"><h2 className="font-semibold">{e.name}</h2><p className="text-xs text-sub">{e.role} · answers from its real instructions · cannot take actions from chat</p></div><button className="btn !px-2" onClick={n} aria-label="Close"><XIcon size={16} /></button></header><div className="flex-1 overflow-y-auto scroll-thin p-4 space-y-3">{!r.length && <div className="text-sm text-sub space-y-2"><p>Ask {e.name} about its work. For example:</p>{["What are you working on right now?", "How do you decide what needs my approval?", "What would you do if a sponsor disputes a count?"].map(g => <button className="btn !text-xs block" onClick={() => o(g)} key={g}>{g}</button>)}</div>}{r.map((g, w) => <div className={clsx("flex", g.role === "user" && "justify-end")} key={w}><div className={clsx("rounded-2xl px-3.5 py-2 text-sm max-w-[88%] whitespace-pre-wrap", g.role === "user" ? "bg-brand rounded-br-sm" : "bg-muted rounded-tl-sm")} style={g.role === "user" ? {
            color: "rgb(var(--brand-ink))"
          } : undefined}>{g.content}</div></div>)}{l && <div className="flex"><div className="rounded-2xl px-3.5 py-2 text-sm bg-muted max-w-[88%] whitespace-pre-wrap">{u || <span className="inline-flex items-center gap-2 text-sub"><LoaderCircleIcon size={14} className="animate-spin" />Thinking…</span>}</div></div>}{f && <p className="text-xs text-orange-700 dark:text-orange-300">{f}</p>}<div ref={y} /></div><form className="p-3 border-t border-line flex gap-2" onSubmit={g => {
        g.preventDefault();
        b();
      }}><input id="agent-chat-input" value={s} onChange={g => o(g.target.value)} placeholder={h === false ? "Chat is available on claude.ai" : `Message ${e.name}…`} className="flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand" />{l ? <button type="button" className="btn" onClick={() => {
          var g;
          if ((g = m.current) == null) {
            return undefined;
          } else {
            return g.abort();
          }
        }} aria-label="Stop"><SquareIcon size={14} /></button> : <button className="btn-primary" type="submit" aria-label="Send"><SendIcon size={15} /></button>}</form></aside></div>;
}

function Hp({
  s: e
}) {
  return <_Component9 tone={Qx[e].tone}><span className={clsx("h-1.5 w-1.5 rounded-full", Qx[e].dot)} />{e}</_Component9>;
}

function RL({
  n: e,
  onClose: t
}) {
  const n = B1(e.id);
  return <GSe agent={e} prompt={n.merged.systemPrompt ?? e.systemPrompt} onClose={t} />;
}

function _Component77({
  title: e,
  sub: t,
  actions: n
}) {
  return <Je title={e} sub={t} actions={n} />;
}

function Zd({
  title: e,
  sub: t,
  actions: n
}) {
  return <Je title={e} sub={t} actions={n} />;
}

const Mh = () => <p className="text-[11px] text-sub mt-3 flex items-center gap-1.5"><_Component3 prov="sample" />Discovery and contact data are sample data until a live source (Apify, Data Moon, Luma discovery) is connected. F&F's own past events use real Luma counts.</p>;

function UL({
  leads: e,
  onClose: t,
  defaults: n
}) {
  const r = kn();
  const a = Hd();
  const [s, o] = React.useState("new");
  const [l, c] = React.useState(n != null && n.event ? `${n.event} leads` : n != null && n.location ? `${n.location} ${n.industry ?? "founders"}` : "");
  const [u, d] = React.useState(n ?? {});
  const [f, p] = React.useState("");
  const [h, v] = React.useState(false);
  const [m, y] = React.useState(null);
  const [x, b] = React.useState("");
  const g = Ip(e.map(k => ({
    email: k.email ?? "",
    linkedin: k.linkedin ?? ""
  }))).dropped;
  const w = async () => {
    v(true);
    b("");
    try {
      if (s === "new") {
        if (!l.trim()) {
          b("Give the list a name.");
          v(false);
          return;
        }
        y(await nme(l.trim(), u, e, r));
      } else {
        if (!f) {
          b("Choose a list.");
          v(false);
          return;
        }
        y({
          id: f,
          ...(await rme(f, e, r))
        });
      }
    } catch {
      b("Could not save the list. Try again.");
    }
    v(false);
  };
  return <Fs onClose={() => t(m == null ? undefined : m.id)} title={m ? "Saved" : `Save ${e.length} contacts to a list`} footer={m ? <React.Fragment><button className="btn" onClick={() => t(m.id)}>Close</button><Link className="btn-primary" to={`/icp/lists/${m.id}`}>Open list</Link></React.Fragment> : <React.Fragment><button className="btn" onClick={() => t()}>Cancel</button><button className="btn-primary" onClick={w} disabled={h} id="save-list">{h && <LoaderCircleIcon size={14} className="animate-spin" />}Save</button></React.Fragment>}>{m ? <div className="text-center py-6"><CircleCheckIcon size={28} className="mx-auto text-emerald-600" /><p className="mt-2 font-medium">{m.added} contacts saved</p>{m.dropped > 0 && <p className="text-sm text-sub">{m.dropped} duplicates were skipped.</p>}</div> : <React.Fragment><div className="inline-flex rounded-lg border border-line p-0.5 mb-4">{["new", "existing"].map(k => <button onClick={() => o(k)} className={clsx("px-3 py-1 rounded-md text-sm", s === k ? "bg-muted text-ink font-medium" : "text-sub")} key={k}>{k === "new" ? "New list" : "Add to existing list"}</button>)}</div>{s === "new" ? <div className="space-y-3"><_Component43 label="List name"><input id="list-name" className="input" value={l} onChange={k => c(k.target.value)} placeholder="e.g. SLC fintech founders, Q1" /></_Component43><div className="grid grid-cols-2 gap-3"><_Component43 label="Event"><input className="input" value={u.event ?? ""} onChange={k => d({
              ...u,
              event: k.target.value || undefined
            })} /></_Component43><_Component43 label="Location"><select className="input" value={u.location ?? ""} onChange={k => d({
              ...u,
              location: k.target.value || undefined
            })}><option value="">—</option>{Gs.map(k => <option key={k}>{k}</option>)}</select></_Component43><_Component43 label="Industry"><select className="input" value={u.industry ?? ""} onChange={k => d({
              ...u,
              industry: k.target.value || undefined
            })}><option value="">—</option>{vs.map(k => <option key={k}>{k}</option>)}</select></_Component43><_Component43 label="Campaign"><input className="input" value={u.campaign ?? ""} onChange={k => d({
              ...u,
              campaign: k.target.value || undefined
            })} placeholder="optional" /></_Component43></div></div> : <_Component43 label="List">{a.items.length ? <select className="input" value={f} onChange={k => p(k.target.value)}><option value="">Choose a list…</option>{a.items.map(k => <option value={k.id} key={k.id}>{k.name} ({k.count})</option>)}</select> : <p className="text-sm text-sub">No saved lists yet. Create a new one.</p>}</_Component43>}<div className="rounded-xl border border-line p-3 mt-4 text-sm space-y-1"><div className="flex justify-between"><span className="text-sub">Selected</span><b className="num">{e.length}</b></div><div className="flex justify-between"><span className="text-sub">With email</span><b className="num">{e.filter(k => k.email).length}</b></div><div className="flex justify-between"><span className="text-sub">With LinkedIn</span><b className="num">{e.filter(k => k.linkedin).length}</b></div><div className="flex justify-between"><span className="text-sub">Duplicates in selection</span><b className="num">{g}</b></div></div><p className="text-xs text-sub mt-2">Duplicates (same email or LinkedIn) are skipped automatically{s === "existing" ? ", including people already on the list" : ""}.</p>{x && <p className="text-sm text-rose-600 mt-2">{x}</p>}</React.Fragment>}</Fs>;
}

const Lh = ({
  what: e = "Activity, replies, pipeline and leads"
}) => <p className="text-[11px] text-sub mt-4 flex items-center gap-1.5"><_Component3 prov="sample" />{e} are sample data until Ulinc or HeyReach is connected. LinkedIn registrations (Luma source codes) and account warnings are live.</p>;

const _Component93 = () => <a href={mz} target="_blank" rel="noreferrer" className="btn"><ExternalLinkIcon size={14} />Open Ads Manager</a>;

const U1 = () => <p className="text-[11px] text-sub mt-4 flex items-center gap-1.5"><_Component3 prov="live" />From the Meta Ads connector (read-only), account “{EP.name}”, snapshot {TP}. Changes to campaigns are made in Ads Manager.</p>;

export { Br, Cc, Cd, Cr, ED, Fs, Ft, G0, Hp, JD, Je, Lh, Mh, Mv, Pv, RL, Ss, TD, Td, Tr, U1, UL, Ve, Zd, Zt, _Component14, _Component15, _Component17, _Component19, _Component20, _Component3, _Component35, _Component43, _Component45, _Component47, _Component48, _Component77, _Component9, _Component93, _a };
