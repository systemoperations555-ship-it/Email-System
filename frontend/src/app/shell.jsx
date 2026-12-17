import React from "react";
import { Mail as MailIcon } from "lucide-react";
import { Wallpaper, useCardLight } from "../components/fx.jsx";
import { HashRouter, Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { SideNav } from "./SideNav.jsx";
import { BrainDock, BrainDockProvider, BrainDockToggle } from "../components/brain/BrainDock.jsx";
import { AlarmClock as AlarmClockIcon, Bell as BellIcon, ChevronRight as ChevronRightIcon, CircleCheck as CircleCheckIcon, CornerDownLeft as CornerDownLeftIcon, ExternalLink as ExternalLinkIcon, Menu as MenuIcon, MessageSquare as MessageSquareIcon, Moon as MoonIcon, Search as SearchIcon, Sun as SunIcon, X as XIcon } from "lucide-react";
import { _Component3, _Component9 } from "../components/shared.jsx";
import { He, Qa, _v, pP } from "../data/seed.js";

const EMAIL_CAMPAIGNS_SEARCH = _v.filter(c => ["Instantly", "Team email"].includes(c.channel));
import { Hj, Iv, NP, Ov, Pg, Vj, Xi, Yj, fP, jP, js, qc, yr, zj, Tn } from "../lib/core.js";

function NB({
  children: e
}) {
  const [t, n] = React.useState(null);
  return <fP.Provider value={{
    current: t,
    open: n,
    close: () => n(null)
  }}>{e}</fP.Provider>;
}

const SP = "fnf-notif-read";

const sz = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SP) ?? "[]"));
  } catch {
    return new Set();
  }
};

const Sy = e => {
  try {
    localStorage.setItem(SP, JSON.stringify([...e].slice(-300)));
  } catch {}
};

/* Notification bell: email follow-ups that are due, overdue or need attention. */
function _Component12() {
  const {
    items: e
  } = Pg();
  const t = useNavigate();
  const [n, r] = React.useState(false);
  const [a, s] = React.useState(sz);
  const [o, l] = React.useState(false);
  const c = React.useRef(false);
  const u = Date.now();
  const [d] = jP();
  const f = React.useMemo(() => d.followups ? e.filter(O => O.status !== "completed" && (new Date(O.nextAt).getTime() <= u + d.dueWindowHours * 3600000 || O.status === "needs_attention")).sort((O, L) => O.nextAt.localeCompare(L.nextAt)) : [], [e]);
  const p = (O, L) => `${O}@${L}`;
  const S = f.filter(O => !a.has(p(O.id, O.nextAt)));
  const _ = S[0];
  const j = _ ? `${_.lead} (${_.campaign}): ${_.action}` : "";
  React.useEffect(() => {
    if (c.current || !S.length || !d.toast) {
      return;
    }
    c.current = true;
    try {
      if (sessionStorage.getItem("fnf-toast")) {
        return;
      }
      sessionStorage.setItem("fnf-toast", "1");
    } catch {}
    l(true);
    const O = setTimeout(() => l(false), 9000);
    return () => clearTimeout(O);
  }, [S.length]);
  const T = () => {
    const O = new Set(a);
    f.forEach(L => O.add(p(L.id, L.nextAt)));
    s(O);
    Sy(O);
  };
  const A = O => {
    const L = new Set(a);
    const K = f.find(I => I.id === O);
    if (K) {
      L.add(p(K.id, K.nextAt));
    }
    s(L);
    Sy(L);
    r(false);
    t(`/outreach/follow-ups?open=${O}`);
  };
  return <div className="relative"><button className="btn !px-2 relative" onClick={() => r(O => !O)} aria-label={`Notifications (${S.length} new)`} aria-expanded={n}><BellIcon size={16} />{S.length > 0 && <span className="absolute -top-1 -right-1 num text-[10px] min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white flex items-center justify-center">{S.length}</span>}</button>{n && <React.Fragment><div className="fixed inset-0 z-40" onClick={() => r(false)} /><div className="absolute right-0 top-10 z-50 w-[380px] max-w-[calc(100vw-24px)] card shadow-2xl overflow-hidden" role="dialog" aria-label="Notifications"><div className="flex items-center justify-between px-4 py-3 border-b border-line"><b className="text-sm">Follow-ups that need you</b>{f.length > 0 && <button className="text-xs text-brand" onClick={T}>Mark all read</button>}</div><ul className="max-h-[60vh] overflow-y-auto scroll-thin divide-y divide-line">{f.map(O => {
            const L = qc(O, u);
            const K = !a.has(p(O.id, O.nextAt));
            return <li className={clsx("px-4 py-3", K && "bg-brand/5")} key={O.id}><div className="flex items-start gap-2"><span className={clsx("mt-1.5 h-2 w-2 rounded-full shrink-0", L === "Overdue" ? "bg-rose-500" : L === "Needs attention" ? "bg-orange-500" : "bg-sky-500")} /><div className="min-w-0 flex-1"><div className="text-sm"><b>{O.lead}</b> <span className="text-sub">· {O.company}</span></div><div className="text-xs text-sub">{O.campaign} · {L === "Overdue" ? "overdue" : "due"} {Iv(O.nextAt, u)}</div><div className="text-sm mt-1">{O.action}</div><div className="flex gap-1.5 mt-2"><button className="btn-primary !py-0.5 !px-2 !text-xs" onClick={() => A(O.id)}><MessageSquareIcon size={12} />Open conversation</button><button className="btn !py-0.5 !px-2 !text-xs" onClick={() => Vj(O)}><CircleCheckIcon size={12} />Done</button><button className="btn !py-0.5 !px-2 !text-xs" onClick={() => Hj(O)}><AlarmClockIcon size={12} />Snooze</button></div></div></div></li>;
          })}{!f.length && <li className="px-4 py-8 text-center text-sm text-sub">You're all caught up.</li>}</ul><button className="w-full text-center text-sm text-brand py-2.5 border-t border-line hover:bg-muted" onClick={() => {
          r(false);
          t("/outreach/follow-ups");
        }}>Open all follow-ups</button></div></React.Fragment>}{o && S.length > 0 && <div className="fixed bottom-4 right-4 z-[60] card shadow-2xl p-3 w-[320px] max-w-[calc(100vw-32px)] flex gap-3" role="status"><BellIcon size={18} className="text-brand shrink-0 mt-0.5" /><div className="flex-1 text-sm"><b>{S.length} follow-up{S.length > 1 ? "s" : ""} need{S.length === 1 ? "s" : ""} you</b><div className="text-sub text-xs mt-0.5">{j}</div><button className="btn-primary !py-0.5 !px-2 !text-xs mt-2" onClick={() => {
          l(false);
          r(true);
        }}>View</button></div><button onClick={() => l(false)} aria-label="Dismiss" className="text-sub h-5"><XIcon size={15} /></button></div>}</div>;
}

function _Component117({
  children: e
}) {
  const [t, n] = React.useState(() => {
    var a;
    try {
      const s = localStorage.getItem("fnf-theme");
      if (s === "light" || s === "dark") {
        return s;
      }
    } catch {}
    const r = document.documentElement.dataset.theme;
    if (r === "light" || r === "dark") {
      return r;
    } else if ((a = window.matchMedia) != null && a.call(window, "(prefers-color-scheme: dark)").matches) {
      return "dark";
    } else {
      return "light";
    }
  });
  React.useEffect(() => {
    document.documentElement.dataset.theme = t;
    document.documentElement.classList.toggle("dark", t === "dark");
    try {
      localStorage.setItem("fnf-theme", t);
    } catch {}
  }, [t]);
  return <NP.Provider value={{
    theme: t,
    toggle: () => n(r => r === "dark" ? "light" : "dark")
  }}>{e}</NP.Provider>;
}

/* Cross-fades page content on route change; the chrome around it stays put. */
function PageTransition({ children }) {
  const { pathname } = useLocation();
  return <div key={pathname} className="page-enter max-w-[1400px] mx-auto px-4 sm:px-6 py-6">{children}</div>;
}

function Sz({
  onClose: e
}) {
  const [t, n] = React.useState("");
  const [r, a] = React.useState(0);
  const s = useNavigate();
  const {
    open: o
  } = Xi();
  const l = React.useRef(null);
  React.useEffect(() => {
    var d;
    if ((d = l.current) != null) {
      d.focus();
    }
  }, []);
  const c = React.useMemo(() => {
    const d = t.toLowerCase().trim();
    const f = Ov.filter(v => !d || `${v.label} ${v.desc} ${v.parent ?? ""}`.toLowerCase().includes(d)).slice(0, d ? 6 : 8).map(v => ({
      kind: "Page",
      label: v.label,
      sub: v.parent ? `${v.parent} · ${v.desc}` : v.desc,
      icon: v.icon,
      run: () => s(v.to)
    }));
    const p = d ? EMAIL_CAMPAIGNS_SEARCH.filter(v => v.name.toLowerCase().includes(d)).slice(0, 6).map(v => ({
      kind: "Campaign",
      label: v.name,
      sub: `${v.channel} · ${v.status} · ${(v.sent ?? 0).toLocaleString()} sent`,
      icon: MailIcon,
      run: () => s(`/outreach/campaigns/${v.id}`)
    })) : [];
    return [...p, ...f];
  }, [t]);
  React.useEffect(() => a(0), [t]);
  const u = d => {
    var f;
    if ((f = c[d]) != null) {
      f.run();
    }
    e();
  };
  return <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[12vh] px-4" role="dialog" aria-modal="true" aria-label="Command palette"><div className="absolute inset-0 bg-black/40" onClick={e} /><div className="relative w-full max-w-xl card shadow-2xl overflow-hidden"><div className="flex items-center gap-2 px-3 border-b border-line"><SearchIcon size={16} className="text-sub" /><input ref={l} id="palette-input" value={t} onChange={d => n(d.target.value)} placeholder="Jump to a page, find a campaign, or ask a question…" onKeyDown={d => {
          if (d.key === "ArrowDown") {
            d.preventDefault();
            a(f => Math.min(f + 1, c.length - 1));
          }
          if (d.key === "ArrowUp") {
            d.preventDefault();
            a(f => Math.max(f - 1, 0));
          }
          if (d.key === "Enter") {
            u(r);
          }
          if (d.key === "Escape") {
            e();
          }
        }} className="flex-1 bg-transparent py-3 text-sm outline-none focus-visible:outline-none" /><kbd className="text-[10px] text-sub border border-line rounded px-1.5 py-0.5">Esc</kbd></div><ul className="max-h-[50vh] overflow-y-auto scroll-thin py-1.5">{c.map((d, f) => <li key={f}><button onMouseEnter={() => a(f)} onClick={() => u(f)} className={clsx("w-full flex items-center gap-3 px-3 py-2 text-left", r === f && "bg-muted")}><span className={clsx("h-7 w-7 rounded-md flex items-center justify-center shrink-0", d.kind === "Ask" ? "bg-brand/15 text-brand" : "bg-muted text-sub")}><d.icon size={15} /></span><span className="flex-1 min-w-0"><span className="block text-sm truncate">{d.label}</span><span className="block text-xs text-sub truncate">{d.sub}</span></span><span className="text-[10px] text-sub">{d.kind}</span>{r === f && <CornerDownLeftIcon size={13} className="text-sub" />}</button></li>)}{c.length === 0 && <li className="px-3 py-6 text-sm text-sub text-center">No matches. Press Enter to ask the Brain.</li>}</ul></div></div>;
}

function Nz() {
  var a;
  var s;
  const {
    pathname: e
  } = useLocation();
  const t = Ov.find(o => o.to === e);
  const r = [];
  if (e.startsWith("/outreach/campaigns/")) {
    r.push({
      label: "Overview",
      to: "/"
    }, {
      label: "Campaign"
    });
  } else if (e.startsWith("/workflows/")) {
    r.push({
      label: "Workflows",
      to: "/workflows"
    }, {
      label: "Builder"
    });
  } else if (/^\/agents\/(?!approvals|activity|setup)/.test(e)) {
    r.push({
      label: "AI Agents",
      to: "/agents"
    }, {
      label: "Agent details"
    });
  } else if ((t == null ? undefined : t.parent) === "Settings" && t.to !== "/settings") {
    r.push({
      label: "Settings",
      to: "/settings"
    }, {
      label: t.label
    });
  } else if ((t == null ? undefined : t.parent) === "Settings") {
    r.push({
      label: "Settings"
    }, {
      label: "General"
    });
  } else if (t != null && t.parent) {
    r.push({
      label: t.parent,
      to: (s = (a = zj.find(o => o.label === t.parent)) == null ? undefined : a.children) == null ? undefined : s[0].to
    }, {
      label: t.label
    });
  } else if (t) {
    r.push({
      label: t.label
    });
  }
  return <ol className="hidden md:flex items-center gap-1.5 text-sm text-sub min-w-0">{r.map((o, l) => <li className="flex items-center gap-1.5 min-w-0" key={l}>{l > 0 && <ChevronRightIcon size={13} />}{o.to && l < r.length - 1 ? <Link to={o.to} className="hover:text-ink truncate">{o.label}</Link> : <span className="text-ink font-medium truncate">{o.label}</span>}</li>)}</ol>;
}

function Az({
  children: e
}) {
  useCardLight();
  const {
    theme: t,
    toggle: n
  } = Yj();
  // Sidebar collapsed to an icon rail (desktop), remembered between visits.
  const [r, a] = React.useState(() => { try { return localStorage.getItem("fnf.sidebar.collapsed") === "1"; } catch { return false; } });
  React.useEffect(() => { try { localStorage.setItem("fnf.sidebar.collapsed", r ? "1" : "0"); } catch { /* ignore */ } }, [r]);
  const [s, o] = React.useState(false);
  const [l, c] = React.useState(false);
  const u = useLocation();
  React.useEffect(() => {
    o(false);
  }, [u.pathname]);
  React.useEffect(() => {
    const d = f => {
      if ((f.metaKey || f.ctrlKey) && f.key.toLowerCase() === "b") {
        f.preventDefault();
        a(p => !p);
        return;
      }
      if ((f.metaKey || f.ctrlKey) && f.key.toLowerCase() === "k") {
        f.preventDefault();
        c(p => !p);
      }
    };
    window.addEventListener("keydown", d);
    return () => window.removeEventListener("keydown", d);
  }, []);
  return <BrainDockProvider><div className="h-full flex flex-col"><Wallpaper /><div className="flex-1 flex min-h-0"><aside className={clsx("sidebar-shell hidden lg:block shrink-0", r && "is-collapsed")}><SideNav collapsed={r} onToggle={() => a(x => !x)} /></aside><div className="flex-1 flex flex-col min-w-0"><main className="flex-1 overflow-y-auto scroll-thin relative"><header className="sticky top-3 z-30 h-14 mx-3 sm:mx-6 mt-3 rounded-[18px] glass-chrome material-bar flex items-center gap-3 px-3"><button className="btn !px-2 lg:hidden" onClick={() => o(true)} aria-label="Open navigation"><MenuIcon size={16} /></button><Link to="/" className="flex lg:hidden items-center gap-2 shrink-0" aria-label="F&F Cold Email System home"><span className="inline-flex h-7 w-7 items-center justify-center rounded-[9px] bg-accent text-[11px] shadow-sm font-bold font-display" style={{
              color: "rgb(var(--accent-ink))"
            }}>F&F</span><span className="hidden sm:inline font-display font-semibold">Cold Email System</span></Link><Nz /><div className="ml-auto flex items-center gap-1.5"><button onClick={() => c(true)} className="btn !text-sub !font-normal sm:w-64 justify-start" aria-label="Search or ask (Ctrl+K)"><SearchIcon size={15} /><span className="hidden sm:inline flex-1 text-left">Search or ask…</span><kbd className="hidden sm:inline text-[10px] border border-line rounded px-1">⌘K</kbd></button><BrainDockToggle /><_Component12 /><button className="btn !px-2" onClick={n} aria-label="Toggle theme">{t === "dark" ? <SunIcon size={16} /> : <MoonIcon size={16} />}</button></div></header><PageTransition>{e}</PageTransition></main></div><BrainDock />{s && <div className="lg:hidden fixed inset-0 z-40 flex justify-start"><div className="absolute inset-0 bg-black/40" onClick={() => o(false)} /><aside className="relative w-[280px] max-w-[85vw] h-full material-side border-r border-line/70 flex flex-col anim-slide-left"><div className="flex items-center justify-between px-3 h-14 border-b border-line"><span className="font-display font-semibold">Menu</span><button className="btn !px-2" onClick={() => o(false)} aria-label="Close"><XIcon size={16} /></button></div><SideNav onNavigate={() => o(false)} showToggle={false} /></aside></div>}</div>{l && <Sz onClose={() => c(false)} />}</div></BrainDockProvider>;
}

function Ie({
  k: e,
  v: t
}) {
  return <div className="flex justify-between gap-4 py-1.5 border-b border-line text-sm"><span className="text-sub shrink-0">{e}</span><span className="text-right min-w-0">{t}</span></div>;
}

function Iz({
  r: e
}) {
  var t;
  var n;
  var r;
  var a;
  var s;
  var o;
  switch (e.kind) {
    case "event":
      {
        const l = js[e.id];
        if (!l) {
          break;
        }
        return <React.Fragment><div className="flex gap-2 flex-wrap mb-2"><_Component9 tone={yr(l.status)}>{l.status}</_Component9>{l.type && <_Component9>{l.type}</_Component9>}</div><Ie k="Date" v={l.date} /><Ie k="City" v={l.city} />{l.venue && <Ie k="Venue" v={l.venue} />}{l.registered !== undefined && <Ie k="Registered" v={l.registered} />}{l.approved !== undefined && <Ie k="Approved" v={l.approved} />}</React.Fragment>;
      }
    case "agent":
      {
        const l = Tn[e.id];
        if (!l) {
          break;
        }
        return <React.Fragment><div className="flex gap-2 flex-wrap mb-2"><_Component9 tone={yr(l.status)}>{l.status}</_Component9><_Component9>{l.role}</_Component9>{l.model && <_Component9>{l.model}</_Component9>}</div><p className="text-sm">{l.description}</p><Ie k="Tools" v={l.tools.join(", ") || "None"} /><Ie k="Skills" v={l.skills.join(", ") || "None"} /><Link to={`/agents/setup?agent=${l.id}`} className="btn mt-4"><ExternalLinkIcon size={14} />Open in Agent Setup</Link></React.Fragment>;
      }
    case "memory":
      {
        const l = Qa.find(c => c.id === e.id);
        if (!l) {
          break;
        }
        return <React.Fragment><div className="flex gap-2 flex-wrap mb-2"><_Component9 tone="brand">{l.type} memory</_Component9><_Component3 prov={l.prov} />{l.sensitive && <_Component9 tone="warn">Restricted</_Component9>}</div><p className="text-sm">{l.text}</p><Ie k="Source" v={l.source} /><Ie k="Confidence" v={`${Math.round(l.confidence * 100)}%`} /><Ie k="Updated" v={l.updated} /><Ie k="Readable by" v={l.readers.join(", ")} /></React.Fragment>;
      }
    case "campaign":
      {
        const l = _v.find(c => c.id === e.id);
        if (!l) {
          break;
        }
        return <React.Fragment><div className="flex gap-2 flex-wrap mb-2"><_Component9 tone={yr(l.status)}>{l.status}</_Component9><_Component9>{l.channel}</_Component9><_Component3 prov={l.prov} /></div><Ie k="Leads" v={l.leads.toLocaleString()} /><Ie k="Sent" v={l.sent.toLocaleString()} /><Ie k="Replies" v={l.replies} /><Ie k="Positive" v={l.positive} /><Ie k="Registrations" v={l.registrations} />{l.dailyLimit && <Ie k="Daily limit" v={l.dailyLimit.toLocaleString()} />}{l.inboxes && <Ie k="Inboxes" v={l.inboxes} />}</React.Fragment>;
      }
    case "metric":
      return <React.Fragment><p className="text-sm">Instantly workspace analytics.</p><Ie k="Sent" v={He.sent.toLocaleString()} /><Ie k="Contacted" v={He.contacted.toLocaleString()} /><Ie k="Human replies" v={He.replies} /><Ie k="Bounces" v={He.bounces} /><Ie k="Interested" v={He.interested} /><div className="mt-2"><_Component3 prov="live" /></div></React.Fragment>;
  }
  return <p className="text-sm text-sub">No record found for {e.kind} “{e.label}”.</p>;
}

function Fz() {
  const {
    current: e,
    close: t
  } = Xi();
  if (e) {
    return <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true"><div className="absolute inset-0 bg-black/30" onClick={t} /><aside className="relative w-[440px] max-w-full h-full bg-panel border-l border-line shadow-2xl flex flex-col"><header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-line"><div className="min-w-0"><div className="label">{e.kind}</div><h2 className="font-semibold mt-0.5">{e.label}</h2></div><button className="btn !px-2" onClick={t} aria-label="Close"><XIcon size={16} /></button></header><div className="flex-1 overflow-y-auto scroll-thin px-5 py-4"><Iz r={e} /></div></aside></div>;
  } else {
    return null;
  }
}

function SettingsLayout({
  children: e
}) {
  const {
    pathname: t
  } = useLocation();
  return <div className="grid gap-6 lg:grid-cols-[232px_1fr] -mt-1"><aside className="lg:sticky lg:top-0 self-start" aria-label="Settings"><div className="card p-2"><div className="px-3 pt-2 pb-3 border-b border-line mb-2"><div className="text-[15px] font-semibold text-head">Settings</div><Link to="/" className="text-xs text-sub hover:text-accent">← Back to workspace</Link></div><nav className="flex lg:block gap-1 overflow-x-auto scroll-thin">{pP.map(n => <div className="lg:mb-2 flex lg:block gap-1 shrink-0" key={n.group}><div className="hidden lg:block px-3 pt-2 pb-1 text-[11px] font-semibold text-sub">{n.group}</div>{n.items.map(r => {
              const a = t === r.to;
              return <NavLink to={r.to} end={true} data-settings-nav={r.label} className={clsx("relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition", a ? "nav-active text-accent font-semibold" : "text-sub hover:text-ink hover:bg-white/40 dark:hover:bg-white/5")} key={r.to}><r.icon size={16} className="shrink-0" />{r.label}</NavLink>;
            })}</div>)}</nav></div></aside><div className="min-w-0">{e}</div></div>;
}

const Router = HashRouter;

export { Az, Fz, NB, Router, SettingsLayout, _Component117 };
