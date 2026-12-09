import React from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { Ban as BanIcon, CalendarClock as CalendarClockIcon, CircleCheck as CircleCheckIcon, Columns3 as Columns3Icon, Info as InfoIcon, Linkedin as LinkedinIcon, LoaderCircle as LoaderCircleIcon, Lock as LockIcon, Mail as MailIcon, MessageSquareReply as MessageSquareReplyIcon, Plus as PlusIcon, Rows3 as Rows3Icon, Send as SendIcon, Settings2 as Settings2Icon, Sparkles as SparklesIcon, StickyNote as StickyNoteIcon, TriangleAlert as TriangleAlertIcon, UserPlus as UserPlusIcon } from "lucide-react";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Cd, Mv } from "../../components/shared.jsx";
import { Badge, DataTable, Drawer, EmptyState, Field, FilterBar, FormField, KeyValues, PageHeader, ProvBadge, ScoreBadge, SearchInput, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { Ad, Go, gi } from "../../data/seed.js";
import { BL, Bt, Ca, Dh, Ig, On, Yr, _d, an, cc, dn, ir, kn, mt, ot, pl, yP, yt, zt } from "../../lib/core.js";

const _f = [{
  id: "new",
  label: "New contacts",
  hint: "Added, not reviewed yet"
}, {
  id: "scheduled",
  label: "Follow-up scheduled",
  hint: "Due on a later day"
}, {
  id: "due_today",
  label: "Due today",
  hint: "Follow up before end of day"
}, {
  id: "overdue",
  label: "Overdue",
  hint: "Past the due date"
}, {
  id: "replied",
  label: "Replied",
  hint: "They answered. No more automated follow-ups"
}, {
  id: "completed",
  label: "Follow-up completed",
  hint: "Done"
}, {
  id: "not_interested",
  label: "Not interested",
  hint: "Closed"
}];

const Fg = Object.fromEntries(_f.map(e => [e.id, e.label]));

function qj(e, t = Date.now()) {
  const n = On(e, t);
  if (n === "overdue") {
    return "bad";
  } else if (n === "due_today") {
    return "warn";
  } else if (n === "new" || n === "scheduled") {
    if (new Date(e.dueAt).getTime() - t < gi * 2) {
      return "warn";
    } else {
      return "good";
    }
  } else {
    return "neutral";
  }
}

const YB = e => mt("lumaSettings", "followBack", e);

const Dv = (e, t) => [(e == null ? undefined : e.trim().toLowerCase()) || "", (t ?? "").toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "").split("?")[0]];

const Gp = Ad.filter(e => ["ian", "racquel", "row", "minette", "wilmer", "john", "jason", "patty", "marian", "kiran"].includes(e.id));

const Pu = e => {
  var t;
  return ((t = ir[e]) == null ? undefined : t.name) ?? e;
};

const VN = {
  good: "text-success bg-success-soft border-transparent",
  warn: "text-warning bg-warning-soft border-transparent",
  bad: "text-danger bg-danger-soft border-transparent",
  neutral: "text-sub bg-muted border-transparent"
};

const HN = e => {
  const t = On(e);
  if (["replied", "completed", "not_interested"].includes(t)) {
    return Fg[t];
  }
  const n = Math.round((new Date(e.dueAt).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (n < 0) {
    return `${-n} d overdue`;
  } else if (n === 0) {
    return "Due today";
  } else if (n === 1) {
    return "Due tomorrow";
  } else {
    return `Due in ${n} d`;
  }
};

const w0 = an.filter(e => e.registered > 0 && new Date(e.start).getTime() < Date.now() + 1209600000).sort((e, t) => t.start.localeCompare(e.start));

async function Iu(e, t, n, r) {
  const a = On(e);
  if (t === a) {
    return null;
  }
  if (t === "overdue") {
    return "Overdue is set by the due date. Reschedule the follow-up instead.";
  }
  if (a === "replied" && ["new", "scheduled", "due_today"].includes(t)) {
    return `${e.name} already replied, so new follow-ups are locked. Mark it completed, or answer the reply directly.`;
  }
  const s = {};
  if (t === "due_today") {
    const o = new Date();
    o.setHours(17, 0, 0, 0);
    s.stage = "scheduled";
    s.dueAt = o.toISOString();
  } else if (t === "scheduled") {
    s.stage = "scheduled";
    if (new Date(e.dueAt).getTime() < Date.now() + 86400000) {
      s.dueAt = cc(new Date().toISOString(), r.intervals[e.segment] ?? 3, r.workingDays);
    }
  } else {
    s.stage = t;
  }
  await Yr(e, {
    by: n,
    type: t === "replied" ? "replied" : "stage",
    text: `Moved to ${Fg[t]}${s.dueAt ? ` (due ${zt(s.dueAt)})` : ""}`
  }, s);
  return null;
}

function _Component83({
  c: e,
  onOpen: t
}) {
  var c;
  const {
    attributes: n,
    listeners: r,
    setNodeRef: a,
    transform: s,
    isDragging: o
  } = useDraggable({
    id: e.id
  });
  const l = qj(e);
  return <div ref={a} {...r} {...n} onClick={t} data-card={e.id} style={s ? {
    transform: `translate(${s.x}px, ${s.y}px)`
  } : undefined} className={clsx("card p-3.5 cursor-grab active:cursor-grabbing text-left select-none transition-shadow duration-200", o ? "shadow-xl opacity-95 z-10 relative" : "hover:shadow-md")}><div className="flex items-start gap-2.5"><div className="min-w-0 flex-1"><div className="text-[13.5px] font-semibold text-ink truncate" title={e.name}>{e.name}</div><div className="text-[12px] text-sub truncate" title={`${e.title} · ${e.company}`}>{e.title} · {e.company}</div></div><Cd id={e.owner} size={22} /></div><div className="text-[11.5px] text-sub mt-2 truncate">{ot(((c = yt[e.eventId]) == null ? undefined : c.name) ?? e.eventId)}</div><div className="flex items-center gap-1.5 mt-2.5"><span className={clsx("chip font-medium", VN[l])}>{HN(e)}</span><span className="ml-auto flex items-center gap-1.5">{e.stage === "replied" && <LockIcon size={12} className="text-sub" aria-label="Follow-ups locked" />}{e.linkedin && <LinkedinIcon size={12} className="text-sub" aria-label="Has LinkedIn" />}{e.email && <MailIcon size={12} className="text-sub" aria-label="Has email" />}</span></div></div>;
}

function _Component85({
  stage: e,
  items: t,
  onOpen: n
}) {
  const {
    setNodeRef: r,
    isOver: a
  } = useDroppable({
    id: e.id
  });
  const s = {
    overdue: "var(--danger)",
    due_today: "var(--warning)",
    replied: "rgb(var(--accent))",
    completed: "var(--success)",
    not_interested: "rgb(var(--sub) / 0.5)",
    new: "rgb(var(--ink))",
    scheduled: "rgb(var(--sub))"
  }[e.id];
  return <div ref={r} data-col={e.id} className={clsx("w-[272px] shrink-0 rounded-[16px] bg-muted/45 flex flex-col max-h-[calc(100vh-330px)] min-h-[260px] transition-[background-color,box-shadow] duration-200", a && "bg-accent/10 ring-2 ring-accent/40")}><div className="px-3.5 pt-3 pb-2.5" title={e.hint}><div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink"><span className="h-2 w-2 rounded-full" style={{ background: s }} aria-hidden="true" />{e.label}<span className="ml-auto min-w-[22px] h-[20px] px-1.5 rounded-full bg-panel/80 text-[11.5px] text-sub num font-medium inline-flex items-center justify-center">{t.length}</span></div><div className="text-[11.5px] text-sub mt-0.5 pl-4 truncate">{e.hint}</div></div><div className="px-2 pb-2 space-y-2 overflow-y-auto scroll-thin flex-1">{t.map(o => <_Component83 c={o} onOpen={() => n(o)} key={o.id} />)}{!t.length && <div className="text-[12px] text-sub text-center py-6 mx-1 rounded-[12px] border border-dashed border-line">Drop here</div>}</div></div>;
}

function _Component86({
  c: e,
  open: open,
  onClose: t,
  settings: n,
  messages: r
}) {
  var _;
  const a = kn();
  const s = yt[e.eventId];
  const o = On(e);
  const l = e.stage === "replied";
  const [c, u] = React.useState("");
  const [d, f] = React.useState(e.dueAt.slice(0, 10));
  const [p, h] = React.useState(null);
  const [v, m] = React.useState("");
  const [y, x] = React.useState("");
  const b = r.filter(j => j.contactId === e.id).sort((j, T) => T.submittedAt.localeCompare(j.submittedAt));
  const g = b.find(j => j.status === "pending_approval");
  const w = n.intervals[e.segment] ?? 3;
  const k = j => j.catch(() => x("Could not save. Try again."));
  const N = async () => {
    m("ai");
    x("");
    const j = await BL("followup", {
      eventName: s ? ot(s.name) : "our event",
      person: {
        name: e.name,
        company: e.company,
        title: e.title,
        history: e.history.slice(-4).map(T => T.text).join("; ")
      }
    });
    h({
      subject: j.subject,
      body: j.body
    });
    x(j.note ?? "Suggested by Claude. Edit it, then send it for approval.");
    m("");
  };
  const S = async () => {
    if (!p) {
      return;
    }
    m("submit");
    const {
      score: j,
      note: T
    } = await Dh({
      kind: "Follow-up",
      subject: p.subject,
      body: p.body,
      eventName: s ? ot(s.name) : undefined,
      audience: "1:1 follow-up",
      recipient: `${e.name}, ${e.title} at ${e.company}. ${Go[e.segment]}.`
    });
    const E = Ca("fm_");
    const A = new Date().toISOString();
    const O = {
      id: E,
      contactId: e.id,
      contactName: e.name,
      company: e.company,
      eventId: e.eventId,
      subject: p.subject,
      body: p.body,
      status: "pending_approval",
      createdBy: a,
      submittedAt: A,
      score: j,
      log: [{
        at: A,
        by: a,
        action: "submitted",
        note: `AI score ${j.overall}/10${T ? ` · ${T}` : ""}`
      }]
    };
    await mt("followMessages", E, O);
    await Yr(e, {
      by: a,
      type: "message",
      text: `Follow-up "${p.subject}" sent to Approval (AI score ${j.overall}/10)`
    });
    h(null);
    m("");
    x("Sent to Approval. It will not go out until someone approves it.");
  };
  return <Drawer open={open} width={560} onClose={t} title={e.name} sub={<React.Fragment>{e.title} · {e.company}</React.Fragment>} footer={<React.Fragment>{o !== "completed" && <button className="btn" onClick={() => k(Iu(e, "completed", a, n))}><CircleCheckIcon size={14} />Complete</button>}{o !== "replied" && <button className="btn" onClick={() => k(Iu(e, "replied", a, n))} id="mark-replied"><MessageSquareReplyIcon size={14} />Mark replied</button>}{o !== "not_interested" && <button className="btn" onClick={() => k(Iu(e, "not_interested", a, n))}><BanIcon size={14} />Not interested</button>}</React.Fragment>}><div className="flex flex-wrap items-center gap-2 mb-5"><span className={clsx("chip font-medium", VN[qj(e)])}>{Fg[o]} · {HN(e)}</span><Badge>{Go[e.segment]}</Badge>{e.sample && <ProvBadge prov="sample" />}</div><div className="grid grid-cols-2 gap-x-5 gap-y-3 text-sm">{[["Event", s ? ot(s.name) : e.eventId], ["Location", e.city], ["Email", e.email ?? "—"], ["LinkedIn", e.linkedin ?? "—"], ["First interaction", zt(e.firstInteraction)], ["Last interaction", zt(e.lastInteraction)], ["Follow-up due", dn(e.dueAt)]].map(([j, T]) => <div className="min-w-0" key={j}><div className="text-[12px] text-sub">{j}</div><div className="truncate text-ink" title={typeof T === "string" ? T : undefined}>{T}</div></div>)}<div><div className="text-[12px] text-sub">Owner</div><select className="input !py-1 mt-0.5" value={e.owner} onChange={j => k(Yr(e, {
          by: a,
          type: "owner",
          text: `Owner changed to ${Pu(j.target.value)}`
        }, {
          owner: j.target.value
        }))} aria-label="Owner">{Gp.map(j => <option value={j.id} key={j.id}>{j.name}</option>)}</select></div></div><div className="rounded-[14px] bg-muted/60 p-4 mt-6"><div className="panel-title mb-3 flex items-center gap-2"><CalendarClockIcon size={15} className="text-accent" />Reschedule</div>{l ? <p className="text-sm text-sub flex gap-1.5"><LockIcon size={14} className="shrink-0 mt-0.5" />Replied, so no more follow-ups are scheduled. Answer them directly.</p> : <div className="flex flex-wrap gap-2"><input type="date" className="input !w-auto" value={d} onChange={j => f(j.target.value)} aria-label="Follow-up date" /><button className="btn" onClick={() => k(Yr(e, {
          by: a,
          type: "scheduled",
          text: `Rescheduled to ${zt(d)}`
        }, {
          dueAt: new Date(d + "T15:00:00").toISOString(),
          stage: e.stage === "new" || e.stage === "completed" ? "scheduled" : e.stage
        }))}>Set date</button><button className="btn" onClick={() => {
          const j = cc(new Date().toISOString(), w, n.workingDays);
          k(Yr(e, {
            by: a,
            type: "scheduled",
            text: `Rescheduled +${w} days to ${zt(j)}`
          }, {
            dueAt: j,
            stage: "scheduled"
          }));
        }}>+{w} days</button>{o === "completed" && <button className="btn" onClick={() => {
          const j = cc(new Date().toISOString(), n.secondTouchDays, n.workingDays);
          k(Yr(e, {
            by: a,
            type: "scheduled",
            text: `Another follow-up scheduled for ${zt(j)}`
          }, {
            dueAt: j,
            stage: "scheduled"
          }));
        }}><PlusIcon size={14} />Schedule another follow-up</button>}</div>}</div><div className="rounded-[14px] bg-muted/60 p-4 mt-3"><div className="flex items-center justify-between gap-2 mb-3"><span className="panel-title flex items-center gap-2"><SparklesIcon size={15} className="text-accent" />AI follow-up suggestion</span>{!l && !p && <button className="btn !py-1 !text-xs" onClick={N} disabled={!!v || !!g} id="ai-suggest">{v === "ai" ? <LoaderCircleIcon size={13} className="animate-spin" /> : <SparklesIcon size={13} />}Suggest a message</button>}</div>{l ? <p className="text-sm text-warning flex gap-1.5"><TriangleAlertIcon size={14} className="shrink-0 mt-0.5" />{e.name.split(" ")[0]} already replied. Automated follow-ups are blocked so nobody gets a second nudge.</p> : g ? <p className="text-sm text-sub">A follow-up is already waiting in Approval (AI score {((_ = g.score) == null ? undefined : _.overall) ?? "–"}/10).</p> : p ? <div className="space-y-2"><input className="input" value={p.subject} onChange={j => h({
          ...p,
          subject: j.target.value
        })} aria-label="Subject" /><textarea className="input min-h-[150px] text-[13px]" value={p.body} onChange={j => h({
          ...p,
          body: j.target.value
        })} aria-label="Message" /><div className="flex justify-end gap-2"><button className="btn" onClick={() => h(null)}>Discard</button><button className="btn-primary" onClick={S} disabled={!!v} id="send-approval">{v === "submit" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SendIcon size={14} />}{v === "submit" ? "Scoring…" : "Send for approval"}</button></div></div> : <p className="text-xs text-sub">Claude drafts a personal note from the event and history. It goes to Approval with an AI score before anyone sends it.</p>}{y && <p className="text-xs text-sub mt-2 flex gap-1"><InfoIcon size={12} className="shrink-0 mt-0.5" />{y}</p>}{b.length > 0 && <ul className="mt-3 space-y-1">{b.map(j => {
          var T;
          return <li className="text-xs flex items-center gap-2" key={j.id}><ScoreBadge score={(T = j.score) == null ? undefined : T.overall} /><span className="truncate flex-1">{j.subject}</span><Badge tone={j.status === "rejected" ? "bad" : j.status === "pending_approval" ? "warn" : "good"}>{j.status === "pending_approval" ? "In approval" : j.status === "approved_ready" ? "Approved" : j.status}</Badge></li>;
        })}</ul>}</div><div className="mt-6"><div className="panel-title mb-2.5 flex items-center gap-2"><StickyNoteIcon size={15} className="text-accent" />Notes</div><div className="flex gap-2"><input className="input" value={c} onChange={j => u(j.target.value)} placeholder="Add a note for the team" onKeyDown={j => {
          if (j.key === "Enter" && c.trim()) {
            k(Yr(e, {
              by: a,
              type: "note",
              text: c
            }, {
              notes: [...(e.notes ?? []), {
                at: new Date().toISOString(),
                by: a,
                text: c
              }]
            }));
            u("");
          }
        }} /><button className="btn" disabled={!c.trim()} onClick={() => {
          k(Yr(e, {
            by: a,
            type: "note",
            text: c
          }, {
            notes: [...(e.notes ?? []), {
              at: new Date().toISOString(),
              by: a,
              text: c
            }]
          }));
          u("");
        }}>Add</button></div>{(e.notes ?? []).length > 0 && <ul className="mt-2 space-y-1.5">{[...e.notes].reverse().map((j, T) => <li className="rounded-[10px] bg-muted/70 px-3 py-2 text-sm" key={T}>{j.text}<div className="text-[11px] text-sub mt-0.5">{j.by} · {dn(j.at)}</div></li>)}</ul>}</div><div className="panel-title mt-6 mb-3">Activity</div><ol className="relative space-y-3 pl-5 before:absolute before:left-[4px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-line">{[...(e.history ?? [])].reverse().map((j, T) => <li className="relative text-sm" key={T}><span className="absolute -left-5 top-1.5 h-[9px] w-[9px] rounded-full bg-panel border-2 border-line" aria-hidden="true" />{j.text}<div className="text-xs text-sub">{j.by === "system" ? "System" : Pu(j.by)} · {dn(j.at)}</div></li>)}</ol></Drawer>;
}

const defaultFollowEvent = () => w0.find(N => N.bucket === "Completed")?.id ?? w0[0]?.id ?? "";

function _Component87({
  open: open,
  onClose: e,
  settings: t,
  existing: n
}) {
  const r = kn();
  const [a, s] = React.useState(defaultFollowEvent);
  const [o, l] = React.useState("checked_in");
  const [c, u] = React.useState(25);
  const [d, f] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      s(defaultFollowEvent());
      l("checked_in");
      u(25);
      f(false);
    }
  }, [open]);
  const p = yt[a];
  const h = React.useMemo(() => new Set(n.flatMap(N => Dv(N.email, N.linkedin)).filter(Boolean)), [n]);
  const v = React.useMemo(() => {
    const N = p ? Ig.list(p.id) : [];
    return (o === "checked_in" ? N.filter(_ => _.checkedIn) : o === "no_show" ? N.filter(_ => _.status === "approved" && !_.checkedIn) : o === "blast_engaged" ? N.filter(_ => _.channel === "Luma blast" || _.sourceCode === "lm") : N.filter(_ => _.channel === "LinkedIn")).map(_ => ({
      r: _,
      dup: Dv(_.email, _.linkedin).some(j => j && h.has(j))
    }));
  }, [p, o, h]);
  const m = v.filter(N => !N.dup).slice(0, c);
  const y = t.intervals[o] ?? 3;
  const x = p ? cc(p.start, y, t.workingDays) : new Date().toISOString();
  const b = new Date(x).getTime() < Date.now() ? new Date(new Date().setHours(15, 0, 0, 0)).toISOString() : x;
  const g = async () => {
    if (!p) {
      return;
    }
    f(true);
    const N = t.defaultOwner[p.city] ?? "ian";
    for (const {
      r: S
    } of m) {
      const _ = `fb-${p.id}-${S.id.split("-").pop()}`;
      const j = {
        id: _,
        name: S.name,
        company: S.company,
        title: S.title,
        linkedin: S.linkedin,
        email: S.email,
        eventId: p.id,
        city: p.city,
        segment: o,
        firstInteraction: p.start,
        lastInteraction: p.start,
        dueAt: b,
        stage: "new",
        owner: N,
        notes: [],
        sample: true,
        history: [{
          at: new Date().toISOString(),
          by: r,
          type: "added",
          text: `Added from ${ot(p.name)} (${Go[o]}). Follow-up auto-scheduled ${y} ${t.workingDays ? "working " : ""}days after the event.`
        }]
      };
      await mt("lumaPipeline", _, j);
    }
    f(false);
    e();
  };
  return <Drawer open={open} onClose={e} width={500} title="Add contacts from an event" sub="Follow-ups are scheduled automatically from the event date, using the interval in Settings." footer={<React.Fragment><button className="btn" onClick={e}>Cancel</button><button className="btn-primary" onClick={g} disabled={d || !m.length} id="add-contacts">{d && <LoaderCircleIcon size={14} className="animate-spin" />}Add {m.length} contact{m.length === 1 ? "" : "s"}</button></React.Fragment>}><div className="space-y-3"><FormField label="Event"><select id="fb-event" className="input" value={a} onChange={N => s(N.target.value)}>{w0.map(N => <option value={N.id} key={N.id}>{ot(N.name)} · {N.start.slice(0, 10)}</option>)}</select></FormField><FormField label="Who to follow back"><select id="fb-segment" className="input" value={o} onChange={N => l(N.target.value)}>{["checked_in", "no_show", "blast_engaged", "linkedin_attending"].map(N => <option value={N} key={N}>{Go[N]} (+{t.intervals[N]} d)</option>)}</select></FormField><FormField label="How many"><input type="number" min={1} max={500} className="input" value={c} onChange={N => u(Math.max(1, Number(N.target.value)))} /></FormField></div><div className="rounded-[14px] bg-muted/60 p-4 mt-5 text-sm space-y-2"><div className="flex justify-between"><span className="text-sub">Matching people</span><b className="num">{v.length}</b></div><div className="flex justify-between"><span className="text-sub">Already in the pipeline (skipped)</span><b className="num">{v.filter(N => N.dup).length}</b></div><div className="flex justify-between"><span className="text-sub">Will be added</span><b className="num">{m.length}</b></div><div className="flex justify-between"><span className="text-sub">First follow-up due</span><b>{zt(b)}</b></div><div className="flex justify-between"><span className="text-sub">Owner</span><b>{p ? Pu(t.defaultOwner[p.city] ?? "ian") : "—"}</b></div></div><p className="text-xs text-sub mt-3 flex gap-1.5"><InfoIcon size={13} className="shrink-0 mt-0.5" />People come from the registrant provider. Until the Luma connector is live they are sample people whose counts match the real event.</p>{o === "linkedin_attending" && <p className="text-xs text-sub mt-2">From the LinkedIn Event Blast play: people marked "attending" on LinkedIn get a nudge to register on Luma the next day.</p>}</Drawer>;
}

const emptyContact = () => ({
  name: "",
  company: "",
  title: "",
  email: "",
  linkedin: "",
  eventId: w0[0]?.id ?? "",
  owner: "ian"
});

function _Component88({
  open: open,
  onClose: e,
  settings: t,
  existing: n
}) {
  const r = kn();
  const [a, s] = React.useState(emptyContact);
  React.useEffect(() => {
    if (open) {
      s(emptyContact());
    }
  }, [open]);
  const o = n.find(u => {
    const d = Dv(u.email, u.linkedin);
    const f = Dv(a.email, a.linkedin);
    return d[0] && d[0] === f[0] || d[1] && d[1] === f[1];
  });
  const l = async () => {
    const u = yt[a.eventId];
    if (!u || !a.name.trim()) {
      return;
    }
    const d = Ca("fb_");
    const f = new Date().toISOString();
    const p = {
      id: d,
      ...a,
      city: u.city,
      segment: "manual",
      firstInteraction: f,
      lastInteraction: f,
      dueAt: cc(f, t.intervals.manual, t.workingDays),
      stage: "new",
      notes: [],
      history: [{
        at: f,
        by: r,
        type: "added",
        text: "Added manually"
      }]
    };
    await mt("lumaPipeline", d, p);
    e();
  };
  return <Drawer open={open} onClose={e} width={520} title="Add a contact" footer={<React.Fragment><button className="btn" onClick={e}>Cancel</button><button className="btn-primary" onClick={l} disabled={!a.name.trim() || !!o}>Add contact</button></React.Fragment>}><div className="grid sm:grid-cols-2 gap-3">{["name", "company", "title", "email", "linkedin"].map(u => <FormField label={u === "linkedin" ? "LinkedIn URL" : u[0].toUpperCase() + u.slice(1)} key={u}><input className="input" value={a[u]} onChange={d => s({
          ...a,
          [u]: d.target.value
        })} /></FormField>)}<FormField label="Event"><select className="input" value={a.eventId} onChange={u => s({
          ...a,
          eventId: u.target.value
        })}>{w0.map(u => <option value={u.id} key={u.id}>{ot(u.name)} · {u.start.slice(5, 10)}</option>)}</select></FormField><FormField label="Owner"><select className="input" value={a.owner} onChange={u => s({
          ...a,
          owner: u.target.value
        })}>{Gp.map(u => <option value={u.id} key={u.id}>{u.name}</option>)}</select></FormField></div>{o && <p className="text-sm text-warning bg-warning-soft rounded-[10px] px-3 py-2 mt-4 flex gap-1.5"><TriangleAlertIcon size={14} className="mt-0.5" />{o.name} is already in the pipeline with this email or LinkedIn.</p>}</Drawer>;
}

function _Component89({
  open: open,
  s: e,
  onClose: t
}) {
  const [n, r] = React.useState(e);
  React.useEffect(() => {
    if (open) {
      r(e);
    }
  }, [open]);
  const a = Array.from(new Set(an.map(s => s.city).filter(Boolean))).sort();
  return <Drawer open={open} onClose={t} width={500} title="Follow-back settings" sub="Shared with the whole team." footer={<React.Fragment><button className="btn" onClick={t}>Cancel</button><button className="btn-primary" onClick={async () => {
      await YB(n);
      t();
    }}>Save settings</button></React.Fragment>}><div className="panel-title mb-3">Follow up after (days)</div><div className="space-y-2">{Object.keys(Go).map(s => <div className="flex items-center justify-between gap-3 text-sm" key={s}><span>{Go[s]}</span><input type="number" min={1} max={14} className="input !w-20" value={n.intervals[s]} onChange={o => r({
          ...n,
          intervals: {
            ...n.intervals,
            [s]: Math.min(14, Math.max(1, Number(o.target.value)))
          }
        })} aria-label={`Interval ${Go[s]}`} /></div>)}</div><div className="flex items-center justify-between gap-3 text-sm mt-3"><span>Second follow-up after completing (days)</span><input type="number" min={1} max={30} className="input !w-20" value={n.secondTouchDays} onChange={s => r({
        ...n,
        secondTouchDays: Number(s.target.value)
      })} /></div><label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" checked={n.workingDays} onChange={s => r({
        ...n,
        workingDays: s.target.checked
      })} />Count working days only (skip weekends)</label><div className="panel-title mt-6 mb-3">Default owner by city</div><div className="space-y-2">{a.map(s => <div className="flex items-center justify-between gap-3 text-sm" key={s}><span>{s}</span><select className="input !w-44" value={n.defaultOwner[s] ?? "ian"} onChange={o => r({
          ...n,
          defaultOwner: {
            ...n.defaultOwner,
            [s]: o.target.value
          }
        })}>{Gp.map(o => <option value={o.id} key={o.id}>{o.name}</option>)}</select></div>)}</div><p className="text-xs text-sub mt-4">Defaults follow the Luma Blast + Follow-Up play: blast on day 0, follow up openers and clickers on day 1–2, and a personal follow-back 3–4 days after the event. Never message the same list twice in one day.</p></Drawer>;
}

function LumaFollowBackPage() {
  const e = kn();
  const {
    items: t,
    loading: n,
    error: r
  } = _d();
  const {
    settings: a
  } = yP();
  const s = pl();
  const [o] = useSearchParams();
  const [l, c] = React.useState(() => {
    try {
      return localStorage.getItem("fnf-fb-view") ?? "kanban";
    } catch {
      return "kanban";
    }
  });
  const [u, d] = React.useState("all");
  const [f, p] = React.useState("all");
  const [h, v] = React.useState("all");
  const [m, y] = React.useState("all");
  const [x, b] = React.useState("");
  const [g, w] = React.useState("");
  const [k, N] = React.useState("");
  const [S, _] = React.useState(o.get("open"));
  const [j, T] = React.useState("");
  const [E, A] = React.useState("");
  const [O, L] = React.useState(3);
  const K = useSensors(useSensor(PointerSensor, {
    activationConstraint: {
      distance: 6
    }
  }));
  const I = q => {
    c(q);
    try {
      localStorage.setItem("fnf-fb-view", q);
    } catch {}
  };
  const X = React.useMemo(() => t.filter(q => (u === "all" || q.eventId === u) && (f === "all" || q.city === f) && (h === "all" || q.owner === h) && (m === "all" || On(q) === m) && (!x || q.dueAt.slice(0, 10) >= x) && (!g || q.dueAt.slice(0, 10) <= g) && (!k || `${q.name} ${q.company} ${q.title} ${q.email}`.toLowerCase().includes(k.toLowerCase()))), [t, u, f, h, m, x, g, k]);
  const J = q => X.filter(le => On(le) === q).sort((le, pe) => le.dueAt.localeCompare(pe.dueAt));
  const z = q => t.filter(le => On(le) === q).length;
  const H = t.filter(q => {
    var le;
    return ((le = q.history) == null ? undefined : le.some(pe => ["email", "message", "linkedin"].includes(pe.type))) || ["replied", "completed", "not_interested"].includes(q.stage);
  }).length;
  const re = Array.from(new Set(t.map(q => q.eventId))).map(q => yt[q]).filter(Boolean);
  const P = t.find(q => q.id === S);
  const lastContact = React.useRef(null);
  if (P) lastContact.current = P;
  const shownContact = P ?? lastContact.current;
  const Y = async q => {
    var te;
    const le = t.find(ke => ke.id === q.active.id);
    const pe = (te = q.over) == null ? undefined : te.id;
    if (!le || !pe) {
      return;
    }
    const ee = await Iu(le, pe, e, a);
    if (ee) {
      A(ee);
      setTimeout(() => A(""), 5000);
    }
  };
  const B = async (q, le, pe) => {
    for (const ee of q) {
      const te = t.find(ke => ke.id === ee);
      if (te) {
        await le(te);
      }
    }
    pe();
  };
  const Z = [{
    key: "name",
    label: "Name",
    sort: q => q.name,
    render: q => <div className="min-w-[160px]"><div className="font-medium">{q.name}</div><div className="text-xs text-sub">{q.title}</div></div>
  }, {
    key: "company",
    label: "Company",
    sort: q => q.company,
    render: q => <span className="whitespace-nowrap">{q.company}</span>
  }, {
    key: "li",
    label: "LinkedIn",
    render: q => q.linkedin ? <span className="text-xs text-sub whitespace-nowrap">{q.linkedin.replace(/^(https?:\/\/)?(www\.)?linkedin\.com\/in\//, "in/")}</span> : "—"
  }, {
    key: "email",
    label: "Email",
    render: q => <span className="text-xs text-sub whitespace-nowrap">{q.email ?? "—"}</span>
  }, {
    key: "event",
    label: "Event",
    sort: q => q.eventId,
    render: q => {
      var le;
      return <span className="whitespace-nowrap text-sub">{ot(((le = yt[q.eventId]) == null ? undefined : le.name) ?? q.eventId)}</span>;
    }
  }, {
    key: "first",
    label: "First interaction",
    sort: q => q.firstInteraction,
    render: q => <span className="whitespace-nowrap">{zt(q.firstInteraction)}</span>
  }, {
    key: "last",
    label: "Last interaction",
    sort: q => q.lastInteraction,
    render: q => <span className="whitespace-nowrap">{zt(q.lastInteraction)}</span>
  }, {
    key: "due",
    label: "Follow-up due",
    sort: q => q.dueAt,
    render: q => <span className={clsx("chip whitespace-nowrap", VN[qj(q)])}>{["replied", "completed", "not_interested"].includes(On(q)) ? "—" : `${zt(q.dueAt)} · ${HN(q)}`}</span>
  }, {
    key: "stage",
    label: "Status",
    sort: q => _f.findIndex(le => le.id === On(q)),
    render: q => <span className="whitespace-nowrap">{Fg[On(q)]}</span>
  }, {
    key: "owner",
    label: "Assigned",
    sort: q => Pu(q.owner),
    render: q => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Cd id={q.owner} size={20} />{Pu(q.owner).split(" ")[0]}</span>
  }];
  return <React.Fragment><PageHeader title="Replies & Follow-Back" sub="Everyone we met at an event, with a follow-up scheduled automatically and an owner. Replies stop further follow-ups." actions={<React.Fragment><button className="btn" onClick={() => T("settings")} aria-label="Settings"><Settings2Icon size={15} />Settings</button><button className="btn" onClick={() => T("manual")}><PlusIcon size={15} />Add contact</button><button className="btn-primary" onClick={() => T("event")} id="add-from-event"><UserPlusIcon size={15} />Add from event</button></React.Fragment>} /><StatStrip items={[{
      label: "In pipeline",
      value: t.length,
      onClick: () => y("all"),
      active: m === "all"
    }, {
      label: "Scheduled",
      value: z("scheduled") + z("new"),
      onClick: () => y("scheduled"),
      active: m === "scheduled"
    }, {
      label: "Due today",
      value: z("due_today"),
      tone: z("due_today") ? "warn" : undefined,
      onClick: () => y("due_today"),
      active: m === "due_today"
    }, {
      label: "Overdue",
      value: z("overdue"),
      tone: z("overdue") ? "bad" : "good",
      onClick: () => y("overdue"),
      active: m === "overdue"
    }, {
      label: "Replies",
      value: z("replied"),
      onClick: () => y("replied"),
      active: m === "replied"
    }, {
      label: "Completed",
      value: z("completed"),
      tone: "good",
      onClick: () => y("completed"),
      active: m === "completed"
    }, {
      label: "Response rate",
      value: `${Bt(z("replied") + z("not_interested"), H)}%`,
      hint: `replied ÷ ${H} contacted`
    }]} /><FilterBar onClear={() => {
      d("all");
      p("all");
      v("all");
      y("all");
      b("");
      w("");
      N("");
    }} active={u !== "all" || f !== "all" || h !== "all" || m !== "all" || !!x || !!g || !!k} right={<Segmented label="View" value={l} onChange={I} options={[{
      value: "kanban",
      label: <React.Fragment><Columns3Icon size={14} />Board</React.Fragment>
    }, {
      value: "table",
      label: <React.Fragment><Rows3Icon size={14} />Table</React.Fragment>
    }]} />}><Field label="Search"><SearchInput value={k} onChange={N} placeholder="Name or company" /></Field><Field label="Event"><Select label="Event" value={u} onChange={d} options={[{
          value: "all",
          label: "All events"
        }, ...re.map(q => ({
          value: q.id,
          label: ot(q.name)
        }))]} /></Field><Field label="Location"><Select label="Location" value={f} onChange={p} options={[{
          value: "all",
          label: "All locations"
        }, ...Array.from(new Set(t.map(q => q.city)))]} /></Field><Field label="Owner"><Select label="Owner" value={h} onChange={v} options={[{
          value: "all",
          label: "All owners"
        }, ...Gp.filter(q => t.some(le => le.owner === q.id)).map(q => ({
          value: q.id,
          label: q.name
        }))]} /></Field><Field label="Status"><Select label="Status" value={m} onChange={q => y(q)} options={[{
          value: "all",
          label: "All statuses"
        }, ..._f.map(q => ({
          value: q.id,
          label: q.label
        }))]} /></Field><Field label="Due from"><Mv label="Due from" value={x} onChange={b} /></Field><Field label="Due to"><Mv label="Due to" value={g} onChange={w} /></Field></FilterBar>{E && <div className="mb-4 rounded-[12px] bg-warning-soft text-warning px-4 py-2.5 text-sm font-medium flex gap-2" role="alert"><TriangleAlertIcon size={15} className="shrink-0 mt-0.5" />{E}</div>}{r ? <div className="card"><EmptyState icon={TriangleAlertIcon} title="Could not load the pipeline">{r}</EmptyState></div> : !n && !t.length ? <div className="card"><EmptyState icon={UserPlusIcon} title="No contacts in the pipeline yet" action={<button className="btn-primary" onClick={() => T("event")}><UserPlusIcon size={15} />Add from an event</button>}>Add the people you met at an event. Each gets an owner and a follow-up date automatically.</EmptyState></div> : l === "kanban" ? <DndContext sensors={K} onDragEnd={Y}><div className="flex gap-3 overflow-x-auto scroll-thin pb-3 -mx-1 px-1" id="fb-board">{_f.map(q => <_Component85 stage={q} items={J(q.id)} onOpen={le => _(le.id)} key={q.id} />)}</div></DndContext> : <DataTable id="fb-table" rows={X} cols={Z} loading={n} onRow={q => _(q.id)} selectable={true} initialSort={{
      key: "due",
      dir: "asc"
    }} bulk={(q, le) => <React.Fragment><select className="btn !py-1 !text-xs" defaultValue="" onChange={pe => {
        const ee = pe.target.value;
        if (ee) {
          B(q, te => Yr(te, {
            by: e,
            type: "owner",
            text: `Owner changed to ${Pu(ee)}`
          }, {
            owner: ee
          }), le);
        }
        pe.target.value = "";
      }} aria-label="Assign owner"><option value="">Assign to…</option>{Gp.map(pe => <option value={pe.id} key={pe.id}>{pe.name}</option>)}</select><select className="btn !py-1 !text-xs" defaultValue="" onChange={pe => {
        const ee = pe.target.value;
        if (ee) {
          B(q, te => Iu(te, ee, e, a), le);
        }
        pe.target.value = "";
      }} aria-label="Move to stage"><option value="">Move to…</option>{_f.filter(pe => pe.id !== "overdue").map(pe => <option value={pe.id} key={pe.id}>{pe.label}</option>)}</select><span className="inline-flex items-center gap-1"><button className="btn !py-1 !text-xs" onClick={() => B(q, pe => pe.stage === "replied" ? Promise.resolve() : Yr(pe, {
          by: e,
          type: "scheduled",
          text: `Rescheduled +${O} days`
        }, {
          dueAt: cc(new Date(Math.max(Date.now(), new Date(pe.dueAt).getTime())).toISOString(), O, a.workingDays),
          stage: "scheduled"
        }), le)}>Reschedule +</button><input type="number" min={1} max={30} className="input !w-14 !py-0.5 !text-xs" value={O} onChange={pe => L(Number(pe.target.value))} aria-label="Days" />d</span><button className="btn !py-1 !text-xs" onClick={() => B(q, pe => Iu(pe, "completed", e, a), le)}><CircleCheckIcon size={12} />Mark completed</button></React.Fragment>} />}<p className="text-[12px] text-sub mt-3 flex items-center gap-1.5"><ProvBadge prov="sample" /> Contacts are sample people on real events until the Luma connector supplies the real guests. Moves, owners, notes and schedules are saved for the team.</p>{shownContact && <_Component86 open={!!P} c={shownContact} onClose={() => _(null)} settings={a} messages={s.items} key={shownContact.id} />}<_Component87 open={j === "event"} onClose={() => T("")} settings={a} existing={t} /><_Component88 open={j === "manual"} onClose={() => T("")} settings={a} existing={t} /><_Component89 open={j === "settings"} s={a} onClose={() => T("")} /></React.Fragment>;
}

export { LumaFollowBackPage };
export default LumaFollowBackPage;
