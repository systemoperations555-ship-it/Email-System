import React from "react";
import clsx from "clsx";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertTriangle as AlertIcon,
  Archive as ArchiveIcon,
  Bot as BotIcon,
  ArchiveRestore as UnarchiveIcon,
  Check as CheckIcon,
  CheckCircle2 as DoneIcon,
  ChevronDown as ChevronDownIcon,
  CornerUpLeft as RepliedIcon,
  Inbox as InboxIcon,
  Mail as MailIcon,
  MailOpen as MailOpenIcon,
  RefreshCw as RefreshIcon,
  RotateCcw as ResetIcon,
  Search as SearchIcon,
  Send as SendIcon,
  Sparkles as SparklesIcon,
} from "lucide-react";
import { Badge, EmptyState, PageHeader } from "../../components/ui.jsx";
import { applyEventLink, useEventMap } from "../../lib/eventMap.js";
import { ago } from "../../lib/brain.js";
import {
  CATEGORIES,
  CATEGORY,
  HANDOFF,
  agentSettings,
  prewriteDrafts,
  cachedThread,
  loadThread,
  markThreadRead,
  markThreadUnread,
  needsReply,
  runAgents,
  runNewAgents,
  sendReply,
  setAgentAutoRun,
  setThreadState,
  useInbox,
} from "../../lib/outreachLive.js";

// Kept for pages that still import it (Overview, Brain, Approval Center). Live replies come from useInbox().
export const CONVERSATIONS = [];

const FILTERS = [
  { key: "all", label: "All replies", test: (t) => !t.archived },
  { key: "needs_reply", label: "Needs reply", test: needsReply },
  { key: "unread", label: "Unread", test: (t) => !t.archived && t.unread },
  { key: "read", label: "Read", test: (t) => !t.archived && !t.unread },
  ...CATEGORIES.map((c) => ({ key: c.key, label: c.label, cat: c, test: (t) => !t.archived && t.category === c.key })),
  { key: "answered", label: "Replied", test: (t) => !t.archived && (t.answered || t.done) },
  { key: "archived", label: "Archived", test: (t) => t.archived },
];

const initials = (s = "") =>
  (s.includes("@") ? s.split("@")[0].replace(/[._-]+/g, " ") : s)
    .split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase() || "?";
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "");

function Dot({ cat }) {
  return <span className={clsx("h-2 w-2 shrink-0 rounded-full", cat.dot)} aria-hidden="true" />;
}

function CategoryBadge({ category }) {
  const cat = CATEGORY[category] ?? CATEGORY.other;
  return <Badge tone={cat.tone}><Dot cat={cat} />{cat.label}</Badge>;
}

function Avatar({ name, size = 36 }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-accent/10 font-semibold text-accent"
      style={{ height: size, width: size, fontSize: size < 36 ? 11 : 12 }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

function CategoryMenu({ value, auto, overridden, onPick, onReset }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  const cat = CATEGORY[value] ?? CATEGORY.other;

  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pick = (fn) => { fn(); setOpen(false); };
  const item = "flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] text-ink transition-colors duration-150 hover:bg-muted motion-reduce:transition-none";

  return (
    <div ref={ref} className="relative">
      <button type="button" className="btn !gap-1.5 !px-2.5 !py-1 !text-xs" aria-haspopup="menu" aria-expanded={open}
        title="Move to another category (shared with your team)" onClick={() => setOpen((o) => !o)}>
        <Dot cat={cat} />{cat.label}<ChevronDownIcon size={13} className="text-sub" />
      </button>
      {open && (
        <div role="menu" aria-label="Move to" className="absolute left-0 top-full z-20 mt-1 w-60 rounded-[12px] border border-line bg-panel p-1 shadow-lg">
          <div className="px-2.5 pb-1 pt-1.5 text-xs text-sub">Move to…</div>
          {CATEGORIES.map((c) => (
            <button key={c.key} type="button" role="menuitemradio" aria-checked={c.key === value} onClick={() => pick(() => onPick(c.key))} className={item}>
              <Dot cat={c} />
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              {c.key === auto && c.key !== value && <span className="text-xs text-sub">Auto</span>}
              {c.key === value && <CheckIcon size={14} className="shrink-0 text-accent" />}
            </button>
          ))}
          {overridden && (
            <React.Fragment>
              <div className="my-1 border-t border-line" />
              <button type="button" role="menuitem" onClick={() => pick(onReset)} className={item}>
                <ResetIcon size={14} className="shrink-0 text-sub" />
                <span className="min-w-0 flex-1 truncate">Reset to auto</span>
                <span className="text-xs text-sub">{CATEGORY[auto]?.label}</span>
              </button>
            </React.Fragment>
          )}
        </div>
      )}
    </div>
  );
}

const LABEL = { in: null, out: "Campaign email", reply: "Your reply" };

function Message({ m, leadName }) {
  const ours = m.direction !== "in";
  // Our campaign emails are long and the same for every lead: fold them so the lead's words stand out.
  const foldable = m.direction === "out" && (m.text || "").length > 280;
  const [open, setOpen] = React.useState(false);
  const step = m.step ? Number(String(m.step).split("_")[1] ?? NaN) : NaN;
  return (
    <article data-dir={m.direction} className={clsx("rounded-[12px] border p-4", ours ? "border-accent/15 bg-accent/5" : "border-line/70 bg-muted/50")}>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="min-w-0 truncate font-semibold text-ink">
          {m.direction === "in" ? leadName : m.account || m.from_email || "You"}
          {LABEL[m.direction] && (
            <span className="ml-2 font-normal text-sub">
              {LABEL[m.direction]}{m.direction === "out" && Number.isFinite(step) ? ` · step ${step + 1}` : ""}
            </span>
          )}
        </span>
        <span className="shrink-0 text-xs text-sub" title={when(m.at)}>{when(m.at)}</span>
      </div>
      {m.subject && <div className="mt-1 truncate text-xs text-sub">{m.subject}</div>}
      <p className={clsx("mt-2.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed", ours ? "text-ink/80" : "text-ink", foldable && !open && "line-clamp-3")}>
        {m.text || <span className="text-sub">(No text: the email may only contain an image or an attachment.)</span>}
      </p>
      {foldable && (
        <button type="button" className="mt-1.5 text-xs font-medium text-accent" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
          {open ? "Show less" : "Show the whole email"}
        </button>
      )}
    </article>
  );
}

const INTENT = {
  interested_send_link: "Wants to come", question_about_event: "Question about the event", cant_make_date: "Can't make the date",
  different_city: "Wants another city", already_registered: "Already registered", not_raising_not_fit: "Not raising / not a fit",
  referral: "Points to someone else", investor_or_sponsor: "Investor, sponsor or press", pricing_or_commercial: "Pricing or commercial",
  unsubscribe: "Unsubscribe", hostile: "Hostile", out_of_office: "Out of office", other: "Other",
};

/** What the Inbox Manager read in this reply and what the Reply Agent did with it. */
function AgentNote({ t, busy, error, hasDraft, onWrite }) {
  const tr = t.triage;
  const d = t.draft;
  const route = !tr ? null
    : tr.route === "reply_agent" ? (t.answered || t.done ? "Already answered, so no draft."
      : d?.action === "draft" ? "The Reply Agent drafted an answer below. Read it, edit it, then send."
      : d?.action === "escalate" ? `The Reply Agent left this one for a person${d.reason ? `: ${d.reason}` : "."}`
      : d?.action === "no_action" ? `The Reply Agent says no answer is needed${d.reason ? `: ${d.reason}` : "."}`
      : "Goes to the Reply Agent.")
    : tr.route === "human" ? `Needs ${HANDOFF[tr.handoff_to] ?? "a person"}.`
    : "No answer needed.";
  return (
    <div className="mb-3 rounded-[10px] border border-line bg-muted/40 px-3 py-2 text-[12.5px] text-ink">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex min-w-0 flex-1 items-center gap-1.5">
          <BotIcon size={14} className="shrink-0 text-accent" /><span className="font-semibold">Agents</span>
          {!tr && <span className="truncate text-sub">· not read yet{" "}</span>}
        </span>
        <button type="button" className="btn-primary !h-8 !px-3 text-[13px]" onClick={onWrite} disabled={busy}
          title="The Reply Agent writes an answer to this conversation in a few seconds and puts it in the reply box (uses the AI model)">
          <SparklesIcon size={14} className={clsx(busy && "animate-pulse motion-reduce:animate-none")} />
          {busy ? "Writing…" : hasDraft ? "Rewrite with AI" : "Write with AI"}
        </button>
      </div>
      {tr ? (
        <div className="mt-1.5 space-y-1">
          <div>
            <span className="font-medium">{INTENT[tr.intent] ?? tr.intent}</span>
            <span className="text-sub"> · {tr.sentiment} · {Math.round((tr.confidence ?? 0) * 100)}% sure</span>
            {tr.summary && <span className="text-sub"> · {tr.summary}</span>}
          </div>
          {tr.questions_asked?.length > 0 && <div className="text-sub">Asked: {tr.questions_asked.join(" · ")}</div>}
          {tr.ooo_until && <div className="text-sub">Back on {tr.ooo_until}</div>}
          <div>{route}</div>
        </div>
      ) : null}
      {d?.action === "draft" && d.write && d.reason && (
        <p className="mt-1.5 text-warning"><span className="font-medium">Check before sending:</span> {d.reason}</p>
      )}
      {error && <p role="alert" className="mt-1.5 text-danger">{error}</p>}
    </div>
  );
}

function OutreachInboxPage() {
  const inbox = useInbox();
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = FILTERS.some((f) => f.key === searchParams.get("filter")) ? searchParams.get("filter") : "needs_reply";
  const setFilter = (key) => setSearchParams(key === "needs_reply" ? {} : { filter: key }, { replace: true });
  const [query, setQuery] = React.useState("");
  const [campaign, setCampaign] = React.useState(() => searchParams.get("campaign") || ""); // a campaign analysis links here with ?campaign=
  const [selectedId, setSelectedId] = React.useState(null);
  const [local, setLocal] = React.useState({}); // changes made here, shown before the next reload
  const [thread, setThread] = React.useState({ id: null, messages: null, error: null });
  const [drafts, setDrafts] = React.useState({});
  const [sending, setSending] = React.useState(null);
  const [result, setResult] = React.useState({});
  const [actionError, setActionError] = React.useState(null);
  const { map: eventMap } = useEventMap();
  const rowRefs = React.useRef({});
  const readRef = React.useRef(null); // the conversation and reply box, which scroll together
  const [agentBusy, setAgentBusy] = React.useState(null); // a thread id, or "new"
  const [agentError, setAgentError] = React.useState({});
  const [batchNote, setBatchNote] = React.useState(null);
  const [auto, setAuto] = React.useState(null); // { auto_run, model_ready }
  React.useEffect(() => { agentSettings().then(setAuto).catch(() => {}); }, []);

  const all = React.useMemo(
    () => (inbox.data?.threads ?? []).map((t) => ({ ...t, ...(local[t.id] ?? {}) })),
    [inbox.data, local]
  );
  const campaigns = React.useMemo(
    () => [...new Set(all.map((t) => t.campaign).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [all]
  );

  const activeFilter = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const q = query.trim().toLowerCase();
  const scoped = all.filter((t) => (!campaign || t.campaign === campaign)
    && (!q || [t.name, t.lead, t.company, t.subject, t.preview, t.campaign].some((v) => v && v.toLowerCase().includes(q))));
  const countFor = (f) => scoped.filter(f.test).length;
  const rows = scoped.filter(activeFilter.test);
  const msg = rows.find((t) => t.id === selectedId) ?? (selectedId ? all.find((t) => t.id === selectedId) : null) ?? rows[0] ?? null;

  // Load the whole conversation when one is opened; mark it read in Instantly.
  React.useEffect(() => {
    if (!msg?.id) return undefined;
    let alive = true;
    setThread({ id: msg.id, messages: cachedThread(msg.id), error: null }); // the copy from earlier, if any
    loadThread(msg.id)
      .then((messages) => alive && setThread({ id: msg.id, messages, error: null }))
      .catch((e) => alive && setThread({ id: msg.id, messages: null, error: e.message }));
    if (msg.unread) {
      markThreadRead(msg.id).then(() => alive && setLocal((l) => ({ ...l, [msg.id]: { ...l[msg.id], unread: false } }))).catch(() => {});
    }
    return () => { alive = false; };
    // Only when another conversation is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msg?.id]);

  // Open a conversation at the lead's newest message, not at the top of our first campaign email.
  const shownCount = thread.id === msg?.id && thread.messages ? thread.messages.length : 0;
  React.useLayoutEffect(() => {
    const box = readRef.current;
    if (!box) return;
    if (!shownCount) { box.scrollTop = 0; return; } // a new conversation starts at its newest reply
    const fromLead = box.querySelectorAll('article[data-dir="in"]');
    const last = fromLead[fromLead.length - 1];
    box.scrollTop = last ? Math.max(0, last.offsetTop - 12) : 0;
  }, [thread.id, shownCount]);

  const select = (id, focus) => {
    setSelectedId(id);
    setActionError(null);
    if (focus) rowRefs.current[id]?.focus();
  };

  const onListKey = (e) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !rows.length) return;
    e.preventDefault();
    const i = msg ? rows.findIndex((t) => t.id === msg.id) : -1;
    const next = e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
    select(rows[next].id, true);
  };

  // Save a team-shared change (category, archived, done); show it at once, undo it if saving fails.
  const change = async (t, patch, shown) => {
    setActionError(null);
    setLocal((l) => ({ ...l, [t.id]: { ...l[t.id], ...shown } }));
    try {
      await setThreadState(t.id, patch);
    } catch (e) {
      setLocal((l) => ({ ...l, [t.id]: Object.fromEntries(Object.keys(shown).map((k) => [k, t[k]])) }));
      setActionError(`Couldn't save: ${e.message}`);
    }
  };
  const setCategory = (t, key) => change(t, { category: key }, { category: key, category_set: key !== t.auto_category });
  const resetCategory = (t) => change(t, { category: "" }, { category: t.auto_category, category_set: false });
  const toggleArchive = (t) => change(t, { archived: !t.archived }, { archived: !t.archived });
  const toggleDone = (t) => change(t, { done: !t.done }, { done: !t.done });
  /* Read and unread, here and in Instantly's Unibox. */
  const toggleRead = async (t) => {
    const unread = !t.unread;
    setActionError(null);
    setLocal((l) => ({ ...l, [t.id]: { ...l[t.id], unread } }));
    try {
      await (unread ? markThreadUnread(t.id) : markThreadRead(t.id));
    } catch (e) {
      setLocal((l) => ({ ...l, [t.id]: { ...l[t.id], unread: t.unread } }));
      setActionError(`Couldn't mark it ${unread ? "unread" : "read"}: ${e.message}`);
    }
  };

  // The Reply Agent's draft fills the box until someone types; clearing it keeps it cleared.
  const withLink = (body, t) => (body ? applyEventLink(body, t.campaign_id, eventMap).text : ""); // [EVENT LINK] -> the link
  const agentDraft = (t) => (t.draft?.action === "draft" && !t.answered ? withLink(t.draft.body, t) : "");
  const draft = msg ? drafts[msg.id] ?? agentDraft(msg) : "";
  const linkCheck = msg && draft.trim() ? applyEventLink(draft, msg.campaign_id, eventMap) : null;
  const sent = msg ? result[msg.id] : null;

  const send = async (t) => {
    const check = applyEventLink(drafts[t.id] ?? agentDraft(t), t.campaign_id, eventMap);
    if (check.blocked || !check.text.trim()) return;
    setSending(t.id);
    setActionError(null);
    try {
      const r = await sendReply(t.email_id, check.text);
      setResult((x) => ({ ...x, [t.id]: r }));
      if (r.status === "done") {
        setDrafts((d) => ({ ...d, [t.id]: "" }));
        setLocal((l) => ({ ...l, [t.id]: { ...l[t.id], answered: true } }));
        // The sent reply shows in the conversation at once (Instantly lists it a little later).
        const mine = { id: `sent-${Date.now()}`, direction: "reply", at: new Date().toISOString(), account: t.account, text: check.text };
        setThread((th) => (th.id === t.id ? { ...th, messages: [...(th.messages ?? []), mine] } : th));
      }
    } catch (e) {
      setActionError(e.message);
    } finally {
      setSending(null);
    }
  };

  /** "Write with AI": a draft for this conversation now, put straight into the reply box. */
  const writeWithAI = async (t) => {
    setAgentBusy(t.id);
    setAgentError((x) => ({ ...x, [t.id]: null }));
    try {
      const r = await runAgents(t.id, { write: true });
      setLocal((l) => ({ ...l, [t.id]: { ...l[t.id], triage: r.triage ?? t.triage, draft: r.draft } }));
      if (r.draft?.action === "draft" && r.draft.body) setDrafts((d) => ({ ...d, [t.id]: withLink(r.draft.body, t) }));
      else setAgentError((x) => ({ ...x, [t.id]: `The Reply Agent didn't write one${r.draft?.reason ? `: ${r.draft.reason}` : "."}` }));
    } catch (e) {
      setAgentError((x) => ({ ...x, [t.id]: e.message }));
    } finally {
      setAgentBusy(null);
    }
  };
  /* Every conversation waiting for an answer opens with its draft already in the reply box: while this page is
     open, the server writes the missing ones in batches (fast model) and each lands in its box as it arrives.
     Needs only a model key: Auto-sort switches the sorting, not the drafts. */
  const autoOn = !!auto?.model_ready;
  const fetchedAt = inbox.data?.fetched_at;
  const writing = React.useRef(false);
  const mounted = React.useRef(true);
  React.useEffect(() => () => { mounted.current = false; }, []);
  /* Runs when the page opens and again each time the list refreshes (every 2 minutes, or Refresh), so a reply
     that arrives while the Inbox is open gets its draft too. One run at a time. */
  React.useEffect(() => {
    if (!autoOn || writing.current) return;
    writing.current = true;
    (async () => {
      try {
        for (let round = 0; mounted.current && round < 25; round++) {
          let r;
          try { r = await prewriteDrafts(8); } catch { return; } // tried again on the next refresh
          if (!mounted.current) return;
          const got = Object.entries(r.drafts ?? {});
          if (got.length) setLocal((l) => ({ ...l, ...Object.fromEntries(got.map(([id, d]) => [id, { ...l[id], draft: d }])) }));
          if (r.off || !r.left || !r.written) return;
        }
      } finally {
        writing.current = false;
      }
    })();
  }, [autoOn, fetchedAt]);

  /* Opening one that has no draft yet writes it now, without waiting for its turn in the batches. */
  const autoAsked = React.useRef(new Set());
  React.useEffect(() => {
    if (!autoOn || !msg || !needsReply(msg) || agentBusy) return;
    // Only a written reply, or a refusal under the current write rule (2), counts: the batches do the same.
    const tried = msg.draft && (msg.draft.action === "draft" || msg.draft.rule >= 2);
    if (tried || (drafts[msg.id] ?? "").trim() || autoAsked.current.has(msg.id)) return;
    autoAsked.current.add(msg.id);
    writeWithAI(msg);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOn, msg?.id, msg?.draft]);

  const sortNew = async () => {
    setAgentBusy("new");
    setBatchNote(null);
    try {
      const r = await runNewAgents(5, 3);
      const parts = [`Sorted ${r.ran} new ${r.ran === 1 ? "reply" : "replies"}`, `${r.drafted} ${r.drafted === 1 ? "draft" : "drafts"} written`];
      if (r.left) parts.push(`${r.left} more waiting, press again`);
      if (r.failed) parts.push(`${r.failed} failed: ${r.errors[0]}`);
      setBatchNote(r.ran || r.failed ? `${parts.join(" · ")}.` : "Every reply from the last 3 days is already sorted.");
      setLocal({});
      inbox.reload();
    } catch (e) {
      setBatchNote(`Couldn't sort: ${e.message}`);
    } finally {
      setAgentBusy(null);
    }
  };
  const toggleAuto = async () => {
    try {
      setAuto(await setAgentAutoRun(!auto.auto_run));
    } catch (e) {
      setBatchNote(`Couldn't change automatic sorting: ${e.message}`);
    }
  };

  const leadName = msg ? msg.name || msg.lead : "";

  return (
    <React.Fragment>
      <PageHeader
        title="Inbox"

        actions={
          <React.Fragment>
          {inbox.data && (
            <span className="text-xs text-sub" title="Every reply Instantly received, out-of-office and automatic replies included. Updates by itself.">
              {inbox.data.received} replies read · updated {ago(new Date(inbox.data.fetched_at * 1000).toISOString())}
            </span>
          )}
          {auto && (
            <button type="button" className="btn" onClick={toggleAuto} aria-pressed={auto.auto_run}
              title={auto.model_ready ? "When on, the Inbox Manager sorts each new reply as it arrives. Drafts are written for every waiting reply either way; nothing is sent until you press Send." : "Add an AI model key on the Integrations page first."}>
              <BotIcon size={14} className={clsx(auto.auto_run && auto.model_ready ? "text-success" : "text-sub")} />
              Auto-sort {auto.auto_run ? (auto.model_ready ? "on" : "on (no AI key)") : "off"}
            </button>
          )}
          <button type="button" className="btn" onClick={sortNew} disabled={agentBusy === "new"} title="Have the agents read the newest replies they haven't read yet (up to 5, from the last 3 days)">
            <SparklesIcon size={14} className={clsx(agentBusy === "new" && "animate-pulse motion-reduce:animate-none")} />
            {agentBusy === "new" ? "Sorting…" : "Sort new replies"}
          </button>
          <button type="button" className="btn" onClick={() => inbox.reload(true)} disabled={inbox.busy} title="Read Instantly again now">
            <RefreshIcon size={14} className={clsx(inbox.busy && "animate-spin motion-reduce:animate-none")} />
            {inbox.busy ? "Refreshing…" : "Refresh"}
          </button>
          </React.Fragment>
        }
      />
      {/* The counts per category are on the tabs below, so the conversation gets the height. */}

      {batchNote && (
        <div role="status" className="mb-3 flex items-start gap-2 rounded-[10px] border border-line bg-muted/40 px-3 py-2 text-[13px] text-ink">
          <BotIcon size={15} className="mt-0.5 shrink-0 text-accent" />
          <span className="flex-1">{batchNote}</span>
          <button type="button" className="text-xs text-sub underline" onClick={() => setBatchNote(null)}>Dismiss</button>
        </div>
      )}

      {inbox.error && (
        <div role="alert" className="mb-3 flex items-start gap-2 rounded-[10px] border border-warning/30 bg-warning/5 px-3 py-2 text-[13px] text-ink">
          <AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />
          <span>
            {inbox.data ? "Couldn't refresh, showing the last copy: " : "Couldn't load the inbox: "}{inbox.error}
            {/isn't connected/i.test(inbox.error) && <React.Fragment> <Link to="/settings/integrations" className="font-medium underline">Open Integrations</Link></React.Fragment>}
          </span>
        </div>
      )}

      <div className="card flex flex-col overflow-hidden lg:h-[calc(100vh-150px)] lg:min-h-[520px]">
        <div role="tablist" aria-label="Inbox filters" className="inbox-tabs scroll-thin shrink-0 border-b border-line">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button key={f.key} type="button" role="tab" aria-selected={active} onClick={() => setFilter(f.key)} className={clsx("inbox-tab", active && "is-active")}>
                {f.cat && <span className="flex w-[15px] shrink-0 justify-center"><Dot cat={f.cat} /></span>}
                <span>{f.label}</span>
                <span className="inbox-tab-count num">{countFor(f)}</span>
              </button>
            );
          })}
        </div>
        <div className="grid min-h-0 flex-1 lg:grid-cols-[380px_1fr]">
          <div className="flex min-h-0 flex-col border-b border-line lg:border-b-0 lg:border-r">
            <div className="shrink-0 space-y-2 border-b border-line p-3">
              <div className="relative">
                <SearchIcon size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, company or message"
                  aria-label="Search conversations" className="ctl w-full pl-8" />
              </div>
              <select className="ctl w-full" value={campaign} onChange={(e) => setCampaign(e.target.value)} aria-label="Campaign">
                <option value="">All campaigns ({campaigns.length})</option>
                {campaigns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <div className="flex items-center justify-between text-xs text-sub">
                <span className="truncate font-medium text-ink">{activeFilter.label}</span>
                <span className="num shrink-0">{rows.length}</span>
              </div>
            </div>

            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto max-lg:max-h-[420px]" onKeyDown={onListKey}>
              {inbox.state === "loading" ? (
                <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading replies">
                  {[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-14 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" />)}
                </div>
              ) : rows.length === 0 ? (
                <EmptyState icon={InboxIcon} title="No conversations here">
                  {q || campaign ? "Nothing matches your search or campaign in this filter." : `Nothing in ${activeFilter.label.toLowerCase()} right now.`}
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line" aria-label="Conversations">
                  {rows.slice(0, 400).map((t) => {
                    const active = msg?.id === t.id;
                    return (
                      <li key={t.id}>
                        <button type="button" ref={(el) => { rowRefs.current[t.id] = el; }} onClick={() => select(t.id)} aria-current={active ? "true" : undefined}
                          className={clsx("block w-full px-4 py-3 text-left outline-none transition-colors duration-150 focus-visible:bg-accent/5 motion-reduce:transition-none",
                            active ? "bg-accent/5" : "hover:bg-muted/60")}>
                          <div className="flex items-start gap-3">
                            <Avatar name={t.name || t.lead} size={32} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className={clsx("flex min-w-0 items-center gap-1.5 text-[13.5px] text-ink", t.unread || needsReply(t) ? "font-semibold" : "font-normal")}>
                                  {t.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" role="img" aria-label="Unread" title="Unread" />}
                                  <span className="truncate">{t.name || t.lead}</span>
                                </span>
                                <span className="shrink-0 text-[11.5px] text-sub" title={when(t.received_at)}>{ago(t.received_at)}</span>
                              </div>
                              <div className="truncate text-xs text-sub">{t.campaign || t.company}</div>
                              <div className={clsx("mt-0.5 line-clamp-2 text-[13px]", needsReply(t) ? "text-ink" : "text-sub")}>{t.preview || t.subject}</div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                <CategoryBadge category={t.category} />
                                {t.answered && <span title={t.our_reply_at ? `Replied ${when(t.our_reply_at)}` : undefined}><Badge tone="good"><RepliedIcon size={11} />Replied</Badge></span>}
                                {t.done && !t.answered && <Badge>Done</Badge>}
                                {t.unread && <Badge tone="brand">Unread</Badge>}
                                {t.draft?.action === "draft" && !t.answered && <Badge tone="brand"><BotIcon size={11} />Draft ready</Badge>}
                                {t.replies > 1 && <span className="text-[11px] text-sub">{t.replies} replies</span>}
                              </div>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                  {rows.length > 400 && <li className="px-4 py-3 text-xs text-sub">Showing the newest 400. Search or pick a campaign to narrow the list.</li>}
                </ul>
              )}
            </div>
          </div>

          <section aria-label="Conversation" className="flex min-h-0 min-w-0 flex-col">
            {!msg ? (
              <div className="flex flex-1 items-center justify-center p-8">
                <EmptyState icon={MailIcon} title={inbox.state === "loading" ? "Reading every reply from Instantly…" : "Select a conversation"}>
                  {inbox.state === "loading"
                    ? "This can take up to half a minute when there are new replies. The list fills in by itself."
                    : "Pick a conversation to read the whole thread and answer it."}
                </EmptyState>
              </div>
            ) : (
              <React.Fragment>
                <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-4">
                  <Avatar name={leadName} />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[16px] font-semibold leading-snug text-ink">{leadName}</h2>
                    <div className="truncate text-[13px] text-sub">
                      {msg.lead}{msg.campaign ? ` · ${msg.campaign}` : ""}{msg.account ? ` · to ${msg.account}` : ""}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <CategoryMenu value={msg.category} auto={msg.auto_category} overridden={msg.category_set}
                        onPick={(key) => setCategory(msg, key)} onReset={() => resetCategory(msg)} />
                      <span className="inline-flex items-center gap-1 text-xs text-sub">
                        {msg.category_set ? "Set by your team" : <React.Fragment><SparklesIcon size={12} className="text-accent" />{msg.triage ? "Sorted by the Inbox Manager" : "Auto"}</React.Fragment>}
                      </span>
                      {msg.answered && <span title={when(msg.our_reply_at)}><Badge tone="good"><RepliedIcon size={11} />Replied {ago(msg.our_reply_at)}</Badge></span>}
                      {msg.unread ? <Badge tone="brand">Unread</Badge> : <Badge>Read</Badge>}
                      {msg.archived && <Badge>Archived</Badge>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button type="button" className="icon-btn" aria-label={msg.unread ? "Mark read" : "Mark unread"} title={msg.unread ? "Mark read (here and in Instantly)" : "Mark unread (here and in Instantly)"} onClick={() => toggleRead(msg)}>
                      {msg.unread ? <MailOpenIcon size={16} /> : <MailIcon size={16} className="text-accent" />}
                    </button>
                    <button type="button" className="icon-btn" aria-label={msg.done ? "Mark not done" : "Mark done"} title={msg.done ? "Mark not done" : "Mark done (no reply needed)"} onClick={() => toggleDone(msg)}>
                      <DoneIcon size={16} className={clsx(msg.done && "text-success")} />
                    </button>
                    <button type="button" className="icon-btn" aria-label={msg.archived ? "Unarchive" : "Archive"} title={msg.archived ? "Unarchive" : "Archive"} onClick={() => toggleArchive(msg)}>
                      {msg.archived ? <UnarchiveIcon size={16} /> : <ArchiveIcon size={16} />}
                    </button>
                  </div>
                </header>

                {actionError && <div role="alert" className="shrink-0 border-b border-line bg-danger/5 px-5 py-2 text-xs text-danger">{actionError}</div>}

                <div ref={readRef} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-3 px-5 py-5">
                  {thread.id === msg.id && thread.messages
                    ? thread.messages.map((m) => <Message key={m.id || m.at} m={m} leadName={leadName} />)
                    : thread.id === msg.id && thread.error
                      ? (
                        <React.Fragment>
                          <Message m={{ direction: "in", at: msg.received_at, subject: msg.subject, text: msg.text || msg.preview }} leadName={leadName} />
                          <p className="text-xs text-sub">Couldn't load the rest of the conversation: {thread.error}</p>
                        </React.Fragment>
                      )
                      : (
                        /* The list already holds the newest reply: show it at once, the earlier emails follow. */
                        <React.Fragment>
                          <p className="flex items-center gap-1.5 text-xs text-sub" aria-live="polite">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sub/60 motion-reduce:animate-none" aria-hidden="true" />
                            Loading the earlier emails…
                          </p>
                          <Message m={{ direction: "in", at: msg.received_at, subject: msg.subject, text: msg.text || msg.preview }} leadName={leadName} />
                        </React.Fragment>
                      )}
                </div>

                <div className="border-t border-line px-5 pb-20 pt-4">{/* pb-20: room under Send for the floating Brain button */}
                  <AgentNote t={msg} busy={agentBusy === msg.id} error={agentError[msg.id]} hasDraft={!!draft.trim()} onWrite={() => writeWithAI(msg)} />
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <div className="text-[13px] font-semibold text-ink">Reply to {leadName}</div>
                    <div className="text-xs text-sub">Sends from {msg.account || "the same account"} as soon as you press Send</div>
                  </div>
                  <textarea key={msg.id} value={draft} onChange={(e) => setDrafts((d) => ({ ...d, [msg.id]: e.target.value }))}
                    rows={Math.min(16, Math.max(5, draft.split("\n").length + 1))}
                    placeholder="Write your reply, or press Write with AI…" aria-label="Your reply" className="input w-full resize-y p-3 text-[13.5px] leading-relaxed" />
                  {linkCheck?.blocked && (
                    <p className="mt-2 text-xs text-danger" role="alert">
                      Can't send: {linkCheck.reason} <Link to="/outreach/event-map" className="font-medium underline">Open Event Map</Link>
                    </p>
                  )}
                  {sent && (
                    <p role="status" className={clsx("mt-2 text-xs", sent.status === "done" ? "text-success" : sent.status === "failed" ? "text-danger" : "text-ink")}>
                      {sent.status === "done" ? "Sent." : `Not sent: ${sent.result}`}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    <button type="button" className="btn-primary" disabled={!draft.trim() || linkCheck?.blocked || sending === msg.id} onClick={() => send(msg)}>
                      <SendIcon size={14} />{sending === msg.id ? "Sending…" : "Send reply"}
                    </button>
                  </div>
                </div>
                </div>
              </React.Fragment>
            )}
          </section>
        </div>
      </div>
    </React.Fragment>
  );
}

export { OutreachInboxPage };
export default OutreachInboxPage;
