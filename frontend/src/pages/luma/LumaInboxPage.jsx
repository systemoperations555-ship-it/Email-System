import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { Archive as ArchiveIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, ExternalLink as ExternalLinkIcon, Inbox as InboxIcon, Info as InfoIcon, LoaderCircle as LoaderCircleIcon, Lock as LockIcon, Send as SendIcon, Sparkles as SparklesIcon, UserPlus as UserPlusIcon, Users as UsersIcon } from "lucide-react";
import { Cd } from "../../components/shared.jsx";
import { Badge, EmptyState, Field, FilterBar, PageHeader, Panel, ProvBadge, ScoreBadge, SearchInput, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { Ca, Dg, Dh, Ig, On, Yr, _d, cc, dn, ir, kn, mt, ot, pl, pt, yP, yt, zL } from "../../lib/core.js";

const JB = {
  new: "Needs reply",
  waiting_approval: "Reply in approval",
  ready: "Approved, ready to send",
  answered: "Answered",
  archived: "Archived"
};

const xC = {
  "Pending status": "Explain the review process and when they will hear back.",
  "Which VCs": "Share the presenting VCs (scripted answer) and the event link.",
  "Late registration": "Event is full: decline kindly and invite to the next one in their city.",
  "Sponsor interest": "Route to Patty or Marian; do not quote prices.",
  "Not available": "Thank them and offer the next event in the same city.",
  Interested: "Send the event link and ask them to apply.",
  Unsubscribe: "Confirm removal and add to do-not-contact. No reply needed beyond confirming.",
  Other: "Answer personally."
};

const NNe = ["Pending status", "Which VCs", "Late registration", "Sponsor interest", "Not available", "Interested", "Unsubscribe", "Other"];

function ANe({
  t: e,
  pipeline: t,
  messages: n
}) {
  var _;
  const r = kn();
  const {
    settings: a
  } = yP();
  const s = yt[e.eventId];
  const o = t.find(j => j.id === e.pipelineId) ?? t.find(j => j.email === e.email);
  const l = n.find(j => j.inboxId === e.id && j.status === "pending_approval");
  const c = n.filter(j => j.inboxId === e.id && j.status === "approved_ready").slice(-1)[0];
  const [u, d] = React.useState(null);
  const [f, p] = React.useState("");
  const [h, v] = React.useState("");
  const [m, y] = React.useState(false);
  const x = React.useMemo(() => {
    const j = s ? Ig.list(s.id)[0] : undefined;
    return (j == null ? undefined : j.history) ?? [];
  }, [s]);
  const b = () => new Date().toISOString();
  const g = async () => {
    var T;
    p("ai");
    v("");
    const j = await zL({
      name: e.name,
      eventName: s ? ot(s.name) : "our event",
      intent: e.intent,
      hint: xC[e.intent],
      message: ((T = e.thread.filter(E => E.from === "guest").slice(-1)[0]) == null ? undefined : T.text) ?? "",
      url: s == null ? undefined : s.url,
      city: s == null ? undefined : s.city
    });
    d({
      subject: j.subject,
      body: j.body
    });
    v(j.note ?? "Drafted by Claude. Edit it, then send it for approval.");
    p("");
  };
  const w = async () => {
    var O;
    if (!u) {
      return;
    }
    p("submit");
    const {
      score: j,
      note: T
    } = await Dh({
      kind: "Follow-up",
      subject: u.subject,
      body: u.body,
      eventName: s ? ot(s.name) : undefined,
      audience: "1:1 reply",
      recipient: `${e.name}, ${e.title} at ${e.company}. They wrote: ${(O = e.thread.slice(-1)[0]) == null ? undefined : O.text}`
    });
    const E = Ca("fm_");
    const A = {
      id: E,
      contactId: (o == null ? undefined : o.id) ?? "",
      contactName: e.name,
      company: e.company,
      eventId: e.eventId,
      subject: u.subject,
      body: u.body,
      status: "pending_approval",
      createdBy: r,
      submittedAt: b(),
      score: j,
      kind: "reply",
      inboxId: e.id,
      log: [{
        at: b(),
        by: r,
        action: "submitted",
        note: `AI score ${j.overall}/10${T ? ` · ${T}` : ""}`
      }]
    };
    await mt("followMessages", E, A);
    await pt("lumaInbox", e.id, {
      status: "waiting_approval"
    });
    d(null);
    p("");
    v("Sent to Approval. Nothing goes out until someone approves it.");
  };
  const k = async () => {
    if (c) {
      await pt("lumaInbox", e.id, {
        status: "answered",
        thread: [...e.thread, {
          from: "us",
          at: b(),
          by: r,
          text: c.body.replace(/\{\{\s*sendingAccountFirstName\s*\}\}/g, r.split(" ")[0])
        }]
      });
      await pt("followMessages", c.id, {
        status: "sent",
        log: [...c.log, {
          at: b(),
          by: r,
          action: "sent"
        }]
      });
      if (o) {
        await Yr(o, {
          by: r,
          type: "email",
          text: `Replied to their message: "${c.subject}"`
        });
      }
    }
  };
  const N = async () => {
    if (!s) {
      return;
    }
    p("add");
    const j = Ca("fb_");
    const T = {
      id: j,
      name: e.name,
      company: e.company,
      title: e.title,
      email: e.email,
      eventId: e.eventId,
      city: s.city,
      segment: "manual",
      firstInteraction: e.receivedAt,
      lastInteraction: e.receivedAt,
      dueAt: cc(b(), a.intervals.manual, a.workingDays),
      stage: "replied",
      owner: e.owner,
      notes: [],
      sample: e.sample,
      history: [{
        at: b(),
        by: r,
        type: "added",
        text: `Added from the Luma inbox (${e.intent}). They wrote first, so follow-ups are locked until you answer.`
      }]
    };
    await mt("lumaPipeline", j, T);
    await pt("lumaInbox", e.id, {
      pipelineId: j
    });
    p("");
  };
  const S = async () => {
    try {
      await navigator.clipboard.writeText(`${c == null ? undefined : c.subject}

${c == null ? undefined : c.body}`);
      y(true);
      setTimeout(() => y(false), 1500);
    } catch {}
  };
  const owner = ir[e.owner];
  return <section className="card flex flex-col min-h-[560px] overflow-hidden" data-thread={e.id}>
      <header className="px-6 pt-5 pb-4 border-b border-line/60 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-semibold leading-snug text-ink">{e.subject}</h2>
          <div className="text-[13px] text-sub mt-1 truncate" title={`${e.name} · ${e.title}, ${e.company} · ${e.email}`}>
            <span className="text-ink font-medium">{e.name}</span> · {e.title}, {e.company} · {e.email}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            <StatusPill status={e.status} />
            <Badge tone="brand">{e.intent}</Badge>
            <Badge>{e.channel}</Badge>
            {e.sample && <ProvBadge prov="sample" />}
          </div>
        </div>
        <div className="flex gap-2">
          {e.status !== "archived" && <button className="btn" onClick={() => pt("lumaInbox", e.id, { status: "archived" })}><ArchiveIcon size={14} />Archive</button>}
          {e.status !== "answered" && <button className="btn" onClick={() => pt("lumaInbox", e.id, { status: "answered" })}><CircleCheckIcon size={14} />Mark answered</button>}
        </div>
      </header>
      <div className="grid md:grid-cols-[1fr_272px] flex-1">
        <div className="p-6 space-y-3 border-b md:border-b-0 md:border-r border-line/60 min-w-0">
          {e.thread.map((j, T) => <div className={clsx("max-w-[86%] rounded-[18px] px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed", j.from === "guest" ? "bg-muted rounded-bl-[6px]" : "ml-auto bg-accent/10 rounded-br-[6px]")} key={T}>{j.text}<div className="text-[11px] text-sub mt-1.5">{j.from === "guest" ? e.name : j.by} · {dn(j.at)}</div></div>)}
          <div className="rounded-[14px] bg-muted/60 p-4 mt-5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-[15px] font-semibold text-ink flex items-center gap-1.5"><SparklesIcon size={15} className="text-accent" />Reply</span>
              {e.status === "new" && !u && <button className="btn-primary" onClick={g} disabled={!!f} id="inbox-ai">{f === "ai" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SparklesIcon size={14} />}Draft with AI</button>}
            </div>
            <p className="text-[12.5px] text-sub mb-3">Suggested approach: {xC[e.intent]}</p>
            {u ? <div className="space-y-2">
                <input className="input" value={u.subject} onChange={j => d({ ...u, subject: j.target.value })} aria-label="Subject" />
                <textarea className="input min-h-[160px] text-[13.5px] leading-relaxed" value={u.body} onChange={j => d({ ...u, body: j.target.value })} aria-label="Reply" />
                <div className="flex justify-end gap-2 pt-1">
                  <button className="btn" onClick={() => d(null)}>Discard</button>
                  <button className="btn-primary" onClick={w} disabled={!!f} id="inbox-send-approval">{f === "submit" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SendIcon size={14} />}{f === "submit" ? "Scoring…" : "Send for approval"}</button>
                </div>
              </div> : e.status === "waiting_approval" ? <p className="text-sm">The reply is waiting in <Link to="/luma/approval" className="text-accent font-medium">Approval</Link>{l?.score && <React.Fragment> with an AI score of <ScoreBadge score={l.score.overall} /></React.Fragment>}.</p> : e.status === "ready" && c ? <div className="space-y-2">
                <div className="rounded-[10px] bg-panel/80 p-3 text-sm whitespace-pre-wrap leading-relaxed">{c.body}</div>
                <p className="text-[12px] text-sub">Approved. Send it from your inbox, then mark it sent so the thread and follow-back stay in sync.</p>
                <div className="flex justify-end gap-2">
                  <button className="btn" onClick={S}><CopyIcon size={14} />{m ? "Copied" : "Copy reply"}</button>
                  <button className="btn-primary" onClick={k} id="inbox-mark-sent"><CircleCheckIcon size={14} />Mark sent</button>
                </div>
              </div> : e.status === "answered" ? <p className="text-sm text-success inline-flex items-center gap-1.5"><CircleCheckIcon size={14} />Answered.</p> : null}
            {h && <p className="text-[12px] text-sub mt-2 flex gap-1"><InfoIcon size={12} className="shrink-0 mt-0.5" />{h}</p>}
          </div>
        </div>
        <aside className="p-5 space-y-5 text-sm">
          <div>
            <div className="label mb-1">Event</div>
            {s ? <Link to={`/luma/events/${s.id}`} className="font-medium text-ink hover:text-accent inline-flex items-center gap-1">{ot(s.name)}<ExternalLinkIcon size={12} /></Link> : e.eventId}
            <div className="text-[12px] text-sub">{s?.city} · {s?.start.slice(0, 10)}</div>
          </div>
          <div>
            <div className="label mb-1">Owner</div>
            <span className="inline-flex items-center gap-2"><Cd id={e.owner} size={22} />{owner?.name ?? e.owner}</span>
          </div>
          <div>
            <div className="label mb-1">Follow-back</div>
            {o ? <React.Fragment>
                <Link to={`/luma/follow-back?open=${o.id}`} className="inline-flex items-center gap-1.5 font-medium text-ink hover:text-accent"><UsersIcon size={13} />In pipeline · {On(o) === "replied" ? "Replied" : On(o)}</Link>
                {o.stage === "replied" && <div className="text-[12px] text-sub mt-1 flex gap-1"><LockIcon size={11} className="mt-0.5" />Automated follow-ups are locked.</div>}
              </React.Fragment> : <button className="btn !h-8 !text-[13px]" onClick={N} disabled={f === "add"}><UserPlusIcon size={13} />Add to follow-back</button>}
          </div>
          {x.length > 0 && <div>
              <div className="label mb-1">Earlier F&F events</div>
              <ul className="text-[12px] text-sub space-y-0.5">{x.slice(0, 3).map((j, T) => <li key={T}>{j.eventName} · {j.date}</li>)}</ul>
            </div>}
          <div>
            <div className="label mb-1">Received</div>
            {dn(e.receivedAt)}
          </div>
        </aside>
      </div>
    </section>;
}

const STATUS_TONE = {
  new: "bg-warning-soft text-warning",
  waiting_approval: "bg-muted text-ink",
  ready: "bg-accent/10 text-accent",
  answered: "bg-success-soft text-success",
  archived: "bg-muted text-sub"
};

function StatusPill({ status }) {
  return <span className={clsx("inline-flex items-center gap-1.5 h-[22px] px-2 rounded-full text-[12px] font-semibold whitespace-nowrap", STATUS_TONE[status])}><span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />{JB[status]}</span>;
}

function LumaInboxPage() {
  const {
    items: e,
    loading: t
  } = Dg();
  const n = _d();
  const r = pl();
  const a = kn();
  const [s] = useSearchParams();
  const [o, l] = React.useState("open");
  const [c, u] = React.useState("all");
  const [d, f] = React.useState("all");
  const [p, h] = React.useState("");
  const [v, m] = React.useState(s.get("open"));
  React.useEffect(() => {
    if (!n.loading) {
      e.filter(k => k.pipelineId && k.channel === "Follow-back reply").forEach(k => {
        var S;
        const N = n.items.find(_ => _.id === k.pipelineId);
        if (N && !["replied", "completed", "not_interested"].includes(N.stage)) {
          Yr(N, {
            by: "system",
            type: "replied",
            text: `Replied in the Luma inbox: "${(S = k.thread[0]) == null ? undefined : S.text.slice(0, 80)}"`
          }, {
            stage: "replied"
          });
        }
      });
    }
  }, [e.length, n.loading]);
  const y = k => k === "new" || k === "waiting_approval" || k === "ready";
  const x = e.filter(k => (o === "all" || (o === "open" ? y(k.status) : k.status === o)) && (c === "all" || k.intent === c) && (d === "all" || k.eventId === d) && (!p || `${k.name} ${k.company} ${k.subject} ${k.thread.map(N => N.text).join(" ")}`.toLowerCase().includes(p.toLowerCase())));
  const b = e.find(k => k.id === v) ?? x[0];
  const g = k => e.filter(N => N.status === k).length;
  const w = Array.from(new Set(e.map(k => k.eventId))).map(k => yt[k]).filter(Boolean);
  return <React.Fragment>
      <PageHeader title="Inbox" sub="Replies to blasts, guest questions and follow-back replies in one place. AI drafts a reply, a person approves it, and the follow-back pipeline stays in sync." />
      <StatStrip items={[{
        label: "Needs reply",
        value: g("new"),
        tone: g("new") ? "warn" : "good",
        onClick: () => l("new"),
        active: o === "new"
      }, {
        label: "Reply in approval",
        value: g("waiting_approval"),
        onClick: () => l("waiting_approval"),
        active: o === "waiting_approval"
      }, {
        label: "Ready to send",
        value: g("ready"),
        onClick: () => l("ready"),
        active: o === "ready"
      }, {
        label: "Answered",
        value: g("answered"),
        tone: "good",
        onClick: () => l("answered"),
        active: o === "answered"
      }, {
        label: "All conversations",
        value: e.length,
        onClick: () => l("all"),
        active: o === "all"
      }]} />
      <FilterBar onClear={() => {
        u("all");
        f("all");
        h("");
      }} active={c !== "all" || d !== "all" || !!p}>
        <Field label="Show"><Segmented label="Show" value={o === "open" || o === "all" ? o : "open"} onChange={k => l(k)} options={[{
            value: "open",
            label: "Open",
            count: e.filter(k => y(k.status)).length
          }, {
            value: "all",
            label: "All",
            count: e.length
          }]} /></Field>
        <Field label="Intent"><Select label="Intent" value={c} onChange={u} options={[{
            value: "all",
            label: "All intents"
          }, ...NNe]} /></Field>
        <Field label="Event"><Select label="Event" value={d} onChange={f} options={[{
            value: "all",
            label: "All events"
          }, ...w.map(k => ({
            value: k.id,
            label: ot(k.name)
          }))]} /></Field>
        <Field label="Search"><SearchInput value={p} onChange={h} placeholder="Name, company or text" /></Field>
      </FilterBar>
      {!t && !e.length ? <div className="card"><EmptyState icon={InboxIcon} title="No messages yet">Replies to Luma blasts and guest questions will appear here.</EmptyState></div> : <div className="grid gap-4 lg:grid-cols-[360px_1fr] items-start">
          <Panel flush title="Conversations" sub={`${x.length} shown${o !== "all" && o !== "open" ? ` · ${JB[o]}` : ""}`} className="lg:sticky lg:top-4">
            <ul className="divide-y divide-line max-h-[calc(100vh-220px)] overflow-y-auto scroll-thin border-t border-line/60" id="inbox-list">
              {x.map(k => {
                const selected = b?.id === k.id;
                const ev = yt[k.eventId];
                return <li key={k.id}><button onClick={() => m(k.id)} aria-current={selected ? "true" : undefined} className={clsx("w-full text-left px-5 py-3.5 transition-colors duration-150", selected ? "bg-accent/10" : "hover:bg-muted/60")}>
                    <div className="flex items-center gap-2">
                      <span className={clsx("h-2 w-2 rounded-full shrink-0", k.status === "ready" ? "bg-accent" : "bg-transparent")} style={k.status === "new" ? { background: "var(--warning)" } : undefined} aria-label={k.status === "new" ? "Needs reply" : k.status === "ready" ? "Ready to send" : undefined} />
                      <span className={clsx("flex-1 truncate text-sm text-ink", k.status === "new" ? "font-semibold" : "font-medium")}>{k.name}</span>
                      <span className="text-[11px] text-sub shrink-0">{dn(k.receivedAt)}</span>
                    </div>
                    <div className="text-[13px] text-ink truncate mt-0.5 pl-4">{k.subject}</div>
                    <div className="text-[12px] text-sub truncate pl-4">{k.thread.slice(-1)[0]?.text}</div>
                    <div className="flex items-center gap-1.5 mt-2 pl-4 min-w-0">
                      <Badge tone="brand">{k.intent}</Badge>
                      <span className="text-[11px] text-sub truncate" title={ot(ev?.name ?? "")}>{ot(ev?.name ?? "")}</span>
                    </div>
                  </button></li>;
              })}
              {!x.length && <li><EmptyState icon={InboxIcon} title="Nothing matches these filters">Try another intent or event, or clear the search.</EmptyState></li>}
            </ul>
          </Panel>
          {b ? <ANe t={b} pipeline={n.items} messages={r.items} key={b.id} /> : <div className="card"><EmptyState icon={InboxIcon} title="Select a conversation" /></div>}
        </div>}
    </React.Fragment>;
}

export { LumaInboxPage };
export default LumaInboxPage;
