import React from "react";
import clsx from "clsx";
import { Link, useSearchParams } from "react-router-dom";
import {
  Archive as ArchiveIcon,
  ArchiveRestore as UnarchiveIcon,
  Check as CheckIcon,
  ChevronDown as ChevronDownIcon,
  Clock as ClockIcon,
  CornerUpLeft as RepliedIcon,
  Inbox as InboxIcon,
  Mail as MailIcon,
  RotateCcw as ResetIcon,
  Search as SearchIcon,
  Send as SendIcon,
  Sparkles as SparklesIcon,
  UserPlus as UserPlusIcon,
} from "lucide-react";
import { Badge, EmptyState, KeyValues, PageHeader, ProvBadge, StatStrip } from "../../components/ui.jsx";
import { aiStatusHint, draftReply, useAiStatus } from "../../lib/ai.js";
import { EMAIL_CAMPAIGNS, applyEventLink, useEventMap } from "../../lib/eventMap.js";
import { xn } from "../../data/seed.js";
import { Xi, ir, js, zb } from "../../lib/core.js";

// Sample data (original classifier output).
const _y = [{
  id: "ib1",
  lead: "l3",
  channel: "Instantly",
  mailbox: "jeff@foundersandfundersnetwork.com",
  received: "9 min ago",
  snippet: "This sounds great. Which VCs are presenting in Boston? We’re raising a $3M seed in Q1.",
  intent: "Interested · asks about investors",
  sentiment: "Positive",
  entities: "Raising $3M seed · Q1",
  draft: "Great to hear! The Boston lineup is being finalised — recent presenters include Underscore, Glasswing and F-Prime. Apply here so we can hold you a spot: luma.com/bosvcrp1210",
  slaMins: 9,
  owner: "reply",
  confidence: 0.95
}, {
  id: "ib2",
  lead: "l8",
  channel: "Instantly",
  mailbox: "ian@joinfoundersandfunders.com",
  received: "22 min ago",
  snippet: "Can’t make Dec 3 unfortunately, traveling. Keep me in mind for the next one!",
  intent: "Not available · recycle",
  sentiment: "Neutral",
  entities: "Next SLC event",
  draft: "Totally understand — I’ll make sure you get the first invite for Ski With a VC (Jan 22) and our next SLC Reverse Pitch.",
  slaMins: 22,
  owner: "followup",
  confidence: 0.97
}, {
  id: "ib3",
  lead: "l12",
  channel: "Gmail",
  mailbox: "patty@foundersnfunders.co",
  received: "41 min ago",
  snippet: "Not me — but my co-founder Sam handles fundraising, cc’ing him here.",
  intent: "Referral",
  sentiment: "Positive",
  entities: "Referral: Sam (co-founder)",
  draft: "Thanks so much! Hi Sam — we’d love to have you at our NYC Reverse Pitch on Dec 7…",
  slaMins: 41,
  owner: "reply",
  confidence: 0.91
}, {
  id: "ib4",
  lead: "l19",
  channel: "LinkedIn",
  mailbox: "Row · Ulinc acct 3",
  received: "1 h ago",
  snippet: "Registered! Still says pending though — is that normal?",
  intent: "Registered · pending question",
  sentiment: "Positive",
  entities: "Luma status: pending",
  draft: "Thanks for applying! Approvals go out within 24 hours — you’ll get an email from Luma as soon as you’re confirmed.",
  slaMins: 60,
  owner: "support",
  confidence: 0.93
}, {
  id: "ib5",
  lead: "l25",
  channel: "Instantly",
  mailbox: "adam@foundersandfundershq.com",
  received: "1 h ago",
  snippet: "Please remove me from your list.",
  intent: "Unsubscribe",
  sentiment: "Negative",
  entities: "—",
  draft: "(No reply. Added to global DNC; removed from all campaigns.)",
  slaMins: 0,
  owner: "guardian",
  confidence: 0.99
}, {
  id: "ib6",
  lead: "l31",
  channel: "Instantly",
  mailbox: "jeff@getfoundersandfunders.com",
  received: "2 h ago",
  snippet: "We’d actually love to sponsor one of these — who should I talk to?",
  intent: "Sponsor inquiry",
  sentiment: "Positive",
  entities: "Company: Rally Ops",
  draft: "Wonderful — looping in Patty, our Head of Partnerships, who’ll share options for January.",
  slaMins: 120,
  owner: "patty",
  confidence: 0.9
}, {
  id: "ib7",
  lead: "l40",
  channel: "Gmail",
  mailbox: "patty@founderfunders.co",
  received: "3 h ago",
  snippet: "Reconnect with me in January — heads down closing our round.",
  intent: "Reconnect later",
  sentiment: "Neutral",
  entities: "Date: January 2027",
  draft: "Good luck with the close! I’ll reach out the week of Jan 4 with our January events.",
  slaMins: 180,
  owner: "followup",
  confidence: 0.96
}, {
  id: "ib8",
  lead: "l45",
  channel: "Instantly",
  mailbox: "ian@foundersandfundersteam.com",
  received: "4 h ago",
  snippet: "Why do I keep getting these? Third email this week.",
  intent: "Complaint · over-contact",
  sentiment: "Negative",
  entities: "3 touches / 5 days",
  draft: "Sorry about that — you won’t hear from us again unless you ask. (Suppressed; incident logged for QA.)",
  slaMins: 240,
  owner: "support",
  confidence: 0.94
}];

/*
  Sample data (continued). Added so every inbox filter has at least one
  realistic conversation. Same shape as _y, plus:
    noReply   – we emailed and they never answered; snippet is our last sent line
    weReplied – we already answered; ourReply holds what we sent
    archived  – starts out archived
  channel / mailbox stay in the data but are never rendered on this page.
*/
const SAMPLE_EXTRA = [{
  id: "ib9",
  lead: "l4",
  channel: "Instantly",
  mailbox: "ian@joinfoundersandfunders.com",
  received: "35 min ago",
  snippet: "Before I apply, can we hop on a 15-min call Thursday? I want to understand how the NYC Dec 7 format works for a pre-seed team.",
  intent: "Meeting request · call before applying",
  sentiment: "Positive",
  entities: "Thursday · 15 min · NYC Dec 7",
  draft: "Happy to, Leo. Here are three Thursday slots: 10:00, 12:30 or 3:00 ET. Pick one and I'll send an invite. Short version: 8 VCs pitch to founders, then open 1:1s. Pre-seed teams do well.",
  slaMins: 35,
  owner: "reply",
  confidence: 0.94
}, {
  id: "ib10",
  lead: "l16",
  channel: "Instantly",
  mailbox: "jeff@foundersandfundersnetwork.com",
  received: "1 h ago",
  snippet: "Just applied on Luma for Dec 7 and already got the approval email. See you there!",
  intent: "Applied · approved",
  sentiment: "Positive",
  entities: "Luma status: approved · NYC Dec 7",
  draft: "Amazing, Mateo. You're all set for Dec 7. Doors open at 5:30 pm; bring a one-line description of what you're building for the 1:1s.",
  slaMins: 60,
  owner: "reply",
  confidence: 0.98
}, {
  id: "ib14",
  lead: "l22",
  channel: "Instantly",
  mailbox: "adam@foundersandfundershq.com",
  received: "2 h ago",
  snippet: "Is there a fee to attend the SLC Reverse Pitch on Dec 3? Would love to come if it's free for founders.",
  intent: "Interested · asks about cost",
  sentiment: "Positive",
  entities: "SLC Dec 3 · pricing question",
  draft: "No fee for founders, Theo. Apply here and we'll review within 24 hours: luma.com/slcvcrp1203",
  ourReply: "No fee for founders, Theo. Apply here and we'll review within 24 hours: luma.com/slcvcrp1203",
  weReplied: true,
  slaMins: 120,
  owner: "reply",
  confidence: 0.96
}, {
  id: "ib15",
  lead: "l17",
  channel: "Instantly",
  mailbox: "jeff@getfoundersandfunders.com",
  received: "1 d ago",
  snippet: "I'm out of office until Dec 15 with limited email access. I'll respond when I'm back.",
  intent: "Out of office",
  sentiment: "Neutral",
  entities: "Back: Dec 15",
  draft: "(No reply needed. Sequence paused until Dec 15.)",
  archived: true,
  slaMins: 0,
  owner: "followup",
  confidence: 0.99
}, {
  id: "ib12",
  lead: "l14",
  channel: "Instantly",
  mailbox: "ian@foundersandfundersteam.com",
  received: "4 d ago",
  snippet: "Quick nudge, Owen: 14 founder seats left for our NYC VC Reverse Pitch on Dec 7. Want me to hold one for you?",
  intent: "No reply after 3 emails",
  sentiment: "Neutral",
  entities: "3 touches · last opened 2 d ago",
  draft: "Last note from me, Owen. If Dec 7 doesn't work, just reply \"later\" and I'll send you the January dates instead.",
  noReply: true,
  slaMins: 0,
  owner: "followup",
  confidence: 0.9
}, {
  id: "ib13",
  lead: "l24",
  channel: "Instantly",
  mailbox: "patty@foundersnfunders.co",
  received: "6 d ago",
  snippet: "Following up, Felix: 9 VCs are pitching to founders in Boston on Dec 10, including Underscore and Glasswing. Free for founders.",
  intent: "No reply after 2 emails",
  sentiment: "Neutral",
  entities: "2 touches · no opens",
  draft: "Hi Felix, trying a different angle: is someone else at Kitebase leading the raise? Happy to send the Boston Dec 10 invite their way.",
  noReply: true,
  slaMins: 0,
  owner: "followup",
  confidence: 0.88
}];

/* ---------------------------------------------------------------- */
/* Categories                                                        */
/* ---------------------------------------------------------------- */

const CATS = [
  { key: "interested", label: "Interested", short: "Interested", tone: "good", dot: "bg-current text-success" },
  { key: "follow_up", label: "Follow-up required", short: "Follow-up", tone: "warn", dot: "bg-current text-warning" },
  { key: "not_interested", label: "Not interested", short: "Not interested", tone: "bad", dot: "bg-current text-danger" },
  { key: "no_response", label: "No response", short: "No response", tone: "neutral", dot: "bg-sub/50" },
  { key: "meeting_requested", label: "Meeting requested", short: "Meeting", tone: "brand", dot: "bg-accent" },
  { key: "converted", label: "Converted", short: "Converted", tone: "neutral", dot: "bg-ink" },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.key, c]));

/*
  Auto-categorisation. Reads the classifier's intent plus the message text,
  first matching rule wins:
    1. We emailed and they never answered            -> No response
    2. Unsubscribe / remove me / complaint           -> Not interested
    3. Registered / applied / approved               -> Converted
    4. Meeting, call, demo, sponsor, "who should I talk to" -> Meeting requested
    5. "Interested"                                  -> Interested
    6. Not available, reconnect, referral, later, out of office -> Follow-up required
    7. Otherwise by sentiment: positive -> Interested, negative -> Not interested, else Follow-up
*/
function autoCategory(m) {
  if (m.noReply) return "no_response";
  const text = `${m.intent} ${m.snippet}`.toLowerCase();
  if (/unsubscribe|remove me|complaint|stop emailing|not interested/.test(text)) return "not_interested";
  if (/\b(registered|applied|approved)\b/.test(text)) return "converted";
  if (/\b(meeting|call|demo|sponsor\w*)\b|who should i talk to/.test(text)) return "meeting_requested";
  if (/\binterested\b/.test(text)) return "interested";
  if (/not available|reconnect|referral|later|out of office|next one/.test(text)) return "follow_up";
  if (m.sentiment === "Positive") return "interested";
  if (m.sentiment === "Negative") return "not_interested";
  return "follow_up";
}

/* ---------------------------------------------------------------- */
/* Data                                                              */
/* ---------------------------------------------------------------- */

const agoMins = (received = "") => {
  const m = received.match(/(\d+)\s*(min|h|d)/);
  if (!m) return 0;
  return Number(m[1]) * ({ min: 1, h: 60, d: 1440 })[m[2]];
};

// Email conversations only: LinkedIn replies live in LinkedIn → Replies.
export const CONVERSATIONS = [..._y.filter((m) => m.channel !== "LinkedIn"), ...SAMPLE_EXTRA]
  .map((m, i) => ({ m, i }))
  .sort((a, b) => agoMins(a.m.received) - agoMins(b.m.received) || a.i - b.i)
  .map(({ m }) => m);

const initials = (name = "") => name.split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase();
/* The campaign a reply came from decides which event link it may carry (Event Map).
   Sample data: taken from the conversation, else the campaign that invites to the lead's event. */
const campaignFor = (m, person) =>
  m.campaign ??
  (EMAIL_CAMPAIGNS.find((c) => c.channel === "Instantly" && person?.event && c.event === person.event) ??
    EMAIL_CAMPAIGNS.find((c) => person?.event && c.event === person.event))?.id ??
  null;
const campaignName = (id) => EMAIL_CAMPAIGNS.find((c) => c.id === id)?.name ?? null;

const personOf = (m) => zb.find((l) => l.id === m.lead) ?? (m.name ? { name: m.name, company: m.company } : null);
const ownerName = (m) => ir[m.owner]?.name ?? xn.find((p) => p.id === m.owner)?.name ?? m.owner;

const catFilter = (key) => { const cat = CATS.find((c) => c.key === key); return { key, label: cat.label, cat, test: (c) => !c.archived && c.category === key }; };
const FILTERS = [
  { key: "all", label: "All emails", icon: InboxIcon, test: (c) => !c.archived },
  { key: "approval", label: "Reply approval waiting", icon: ClockIcon, test: (c) => c.awaitingApproval },
  catFilter("interested"),
  catFilter("follow_up"),
  catFilter("not_interested"),
  { key: "replied", label: "Replied", icon: RepliedIcon, test: (c) => !c.archived && c.replied },
  catFilter("no_response"),
  catFilter("meeting_requested"),
  catFilter("converted"),
  { key: "archived", label: "Archived", icon: ArchiveIcon, test: (c) => c.archived },
];

/* Manual overrides, persisted per browser. */
const STORE_KEY = "fnf.emailInbox.v1";
const EMPTY_STORE = { cat: {}, archived: {}, sent: {} };
function loadStore() {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (!v || typeof v !== "object") return EMPTY_STORE;
    return { cat: { ...v.cat }, archived: { ...v.archived }, sent: { ...v.sent } };
  } catch {
    return EMPTY_STORE;
  }
}
function saveStore(store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable: overrides last for this session only */
  }
}
const without = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};

/* ---------------------------------------------------------------- */
/* Pieces                                                            */
/* ---------------------------------------------------------------- */

function Dot({ cat }) {
  return <span className={clsx("h-2 w-2 shrink-0 rounded-full", cat.dot)} aria-hidden="true" />;
}

function CategoryBadge({ category }) {
  const cat = CAT[category];
  return (
    <Badge tone={cat.tone}>
      <Dot cat={cat} />
      {cat.short}
    </Badge>
  );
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

function FilterMark({ filter, active }) {
  if (filter.cat) return <span className="flex w-[15px] shrink-0 justify-center"><Dot cat={filter.cat} /></span>;
  const Icon = filter.icon;
  return <Icon size={15} className={clsx("shrink-0", active ? "text-accent" : "text-sub")} />;
}

function CategoryMenu({ value, auto, overridden, onPick, onReset }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  const cat = CAT[value];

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

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className="btn !gap-1.5 !px-2.5 !py-1 !text-xs"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Move to another category"
        onClick={() => setOpen((o) => !o)}
      >
        <Dot cat={cat} />
        {cat.label}
        <ChevronDownIcon size={13} className="text-sub" />
      </button>
      {open && (
        <div role="menu" aria-label="Move to" className="absolute left-0 top-full z-20 mt-1 w-60 rounded-[12px] border border-line bg-panel p-1 shadow-lg">
          <div className="px-2.5 pb-1 pt-1.5 text-xs text-sub">Move to…</div>
          {CATS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="menuitemradio"
              aria-checked={c.key === value}
              onClick={() => pick(() => onPick(c.key))}
              className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] text-ink transition-colors duration-150 hover:bg-muted motion-reduce:transition-none"
            >
              <Dot cat={c} />
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              {c.key === auto && c.key !== value && <span className="text-xs text-sub">Auto</span>}
              {c.key === value && <CheckIcon size={14} className="shrink-0 text-accent" />}
            </button>
          ))}
          {overridden && (
            <React.Fragment>
              <div className="my-1 border-t border-line" />
              <button
                type="button"
                role="menuitem"
                onClick={() => pick(onReset)}
                className="flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] text-ink transition-colors duration-150 hover:bg-muted motion-reduce:transition-none"
              >
                <ResetIcon size={14} className="shrink-0 text-sub" />
                <span className="min-w-0 flex-1 truncate">Reset to auto</span>
                <span className="text-xs text-sub">{CAT[auto].label}</span>
              </button>
            </React.Fragment>
          )}
        </div>
      )}
    </div>
  );
}

function Message({ from, time, children, ours }) {
  return (
    <article className={clsx("rounded-[12px] border p-4", ours ? "border-accent/15 bg-accent/5" : "border-line/70 bg-muted/50")}>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="min-w-0 truncate font-semibold text-ink">{from}</span>
        <span className="shrink-0 text-xs text-sub">{time}</span>
      </div>
      <p className="mt-2.5 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-ink">{children}</p>
    </article>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function OutreachInboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = FILTERS.some((f) => f.key === searchParams.get("filter")) ? searchParams.get("filter") : "all";
  const setFilter = (key) => setSearchParams(key === "all" ? {} : { filter: key }, { replace: true });
  const [query, setQuery] = React.useState("");
  const [selectedId, setSelectedId] = React.useState(CONVERSATIONS[0]?.id ?? null);
  const [store, setStore] = React.useState(loadStore);
  const [drafts, setDrafts] = React.useState({});
  const ai = useAiStatus();
  const { map: eventMap } = useEventMap();
  const [aiBusy, setAiBusy] = React.useState(null);
  const [aiNote, setAiNote] = React.useState({});
  // A conversation that a manual change moved out of the current filter stays
  // visible (with a note) until another conversation or filter is picked.
  const [pinned, setPinned] = React.useState(null);
  const { open: openRecord } = Xi();
  const rowRefs = React.useRef({});

  React.useEffect(() => { saveStore(store); }, [store]);

  const convos = React.useMemo(() => CONVERSATIONS.map((m) => {
    const auto = autoCategory(m);
    const manual = CAT[store.cat[m.id]] ? store.cat[m.id] : null;
    const archived = m.id in store.archived ? !!store.archived[m.id] : !!m.archived;
    const replied = !!store.sent[m.id] || !!m.weReplied;
    return {
      ...m,
      person: personOf(m),
      auto,
      category: manual ?? auto,
      overridden: !!manual,
      archived,
      replied,
      sentText: store.sent[m.id] ?? m.ourReply ?? null,
      campaignId: campaignFor(m, personOf(m)),
      needsReply: !archived && !replied && !m.noReply && m.slaMins > 0,
      // A drafted reply is ready and waits for a person to approve it before anything is sent.
      awaitingApproval: !archived && !replied && !m.noReply && !!m.draft && !m.draft.startsWith("("),
    };
  }), [store]);

  const activeFilter = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const countFor = (f) => convos.filter(f.test).length;

  const q = query.trim().toLowerCase();
  const matches = (c) => !q || [c.person?.name, c.person?.company, c.snippet, c.intent].some((v) => v && v.toLowerCase().includes(q));
  const rows = convos.filter((c) => (activeFilter.test(c) || pinned?.id === c.id) && matches(c));
  const inFilter = rows.filter(activeFilter.test).length;

  const msg = rows.find((c) => c.id === selectedId) ?? rows[0] ?? null;
  const lead = msg?.person ?? null;
  const pinNote = msg && pinned?.id === msg.id ? pinned.note : null;

  const chooseFilter = (key) => {
    setFilter(key);
    setPinned(null);
  };

  const select = (id, focus) => {
    setSelectedId(id);
    if (pinned && pinned.id !== id) setPinned(null);
    if (focus) rowRefs.current[id]?.focus();
  };

  const onListKey = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (!rows.length) return;
    e.preventDefault();
    const i = msg ? rows.findIndex((c) => c.id === msg.id) : -1;
    const next = e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
    select(rows[next].id, true);
  };

  // Keep the conversation on screen if a manual change moves it out of view.
  const keepInView = (c, next, note) => {
    setSelectedId(c.id);
    setPinned(activeFilter.test(next) ? null : { id: c.id, note });
  };

  const setCategory = (c, key) => {
    setStore((s) => ({ ...s, cat: key === c.auto ? without(s.cat, c.id) : { ...s.cat, [c.id]: key } }));
    keepInView(c, { ...c, category: key }, `Moved to ${CAT[key].label}`);
  };

  const resetCategory = (c) => {
    setStore((s) => ({ ...s, cat: without(s.cat, c.id) }));
    keepInView(c, { ...c, category: c.auto }, `Moved to ${CAT[c.auto].label}`);
  };

  const toggleArchive = (c) => {
    const next = !c.archived;
    const original = !!CONVERSATIONS.find((m) => m.id === c.id)?.archived;
    setStore((s) => ({ ...s, archived: next === original ? without(s.archived, c.id) : { ...s.archived, [c.id]: next } }));
    keepInView(c, { ...c, archived: next }, next ? "Archived" : `Moved back to ${CAT[c.category].label}`);
  };

  const send = (c) => {
    const check = applyEventLink(drafts[c.id] ?? c.draft, c.campaignId, eventMap);
    if (check.blocked) return; // the button is disabled too; this is the second check
    const text = check.text;
    setStore((s) => ({ ...s, sent: { ...s.sent, [c.id]: text } }));
    keepInView(c, { ...c, replied: true }, "Reply sent");
  };

  // Ask Claude (backend, Agent SDK) for a fresh draft. It only fills the text box: a person still approves.
  const redraft = async (c) => {
    setAiBusy(c.id);
    setAiNote((n) => ({ ...n, [c.id]: null }));
    try {
      const r = await draftReply({
        inbound_text: c.snippet,
        lead_name: c.person?.name,
        company: c.person?.company,
        intent: c.intent,
        campaign: campaignName(c.campaignId) ?? undefined,
        event: c.entities,
        current_draft: drafts[c.id] ?? c.draft,
      });
      // Claude writes [EVENT LINK]; the link itself comes only from the confirmed Event Map row.
      const filled = applyEventLink(r.text, c.campaignId, eventMap);
      setDrafts((d) => ({ ...d, [c.id]: filled.text }));
      setAiNote((n) => ({ ...n, [c.id]: { ok: true, text: `Drafted by Claude (${r.model}). Review before sending.` } }));
    } catch (e) {
      setAiNote((n) => ({ ...n, [c.id]: { ok: false, text: e.message } }));
    } finally {
      setAiBusy(null);
    }
  };

  const openLead = () => lead?.id && openRecord({ kind: "person", id: lead.id, label: lead.name });
  const leadContext = lead?.id && [
    ["Stage", lead.stage],
    ["Tier", lead.tier],
    ["Source", lead.source],
    ["Event", lead.event && js[lead.event]?.name],
  ];

  const linkCheck = msg && !msg.replied ? applyEventLink(drafts[msg.id] ?? msg.draft ?? "", msg.campaignId, eventMap) : null;

  const allCount = countFor(FILTERS[0]);
  const needsReplyCount = convos.filter((c) => c.needsReply).length;

  return (
    <React.Fragment>
      <PageHeader title="Inbox" sub="Every reply to your email outreach, sorted by intent, with a drafted response ready to review." />
      <StatStrip
        prov="sample"
        items={[
          { label: "All emails", value: allCount },
          { label: "Needs reply", value: needsReplyCount, tone: needsReplyCount ? "warn" : undefined },
          { label: "Reply approval waiting", value: countFor(FILTERS.find((f) => f.key === "approval")), tone: "warn" },
          { label: "Interested", value: countFor(FILTERS.find((f) => f.key === "interested")), tone: "good" },
          { label: "Meeting requested", value: countFor(FILTERS.find((f) => f.key === "meeting_requested")) },
          { label: "Converted", value: countFor(FILTERS.find((f) => f.key === "converted")), tone: "good" },
        ]}
      />

      <div className="card flex flex-col overflow-hidden lg:h-[calc(100vh-196px)] lg:min-h-[560px]">
        {/* Filters: one horizontal tab bar across the top */}
        <div role="tablist" aria-label="Inbox filters" className="inbox-tabs scroll-thin shrink-0 border-b border-line">
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => chooseFilter(f.key)}
                className={clsx("inbox-tab", active && "is-active")}
              >
                <FilterMark filter={f} active={active} />
                <span>{f.label}</span>
                <span className="inbox-tab-count num">{countFor(f)}</span>
              </button>
            );
          })}
        </div>
        <div className="grid min-h-0 flex-1 lg:grid-cols-[360px_1fr]">
        {/* Conversation list */}
        <div className="flex min-h-0 flex-col border-b border-line lg:border-b-0 lg:border-r">
          <div className="shrink-0 space-y-2.5 border-b border-line p-3">
            <div className="relative">
              <SearchIcon size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, company or message"
                aria-label="Search conversations"
                className="ctl w-full pl-8"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-sub">
              <span className="truncate font-medium text-ink" title={activeFilter.label}>{activeFilter.label}</span>
              <span className="num shrink-0">{inFilter} of {countFor(activeFilter)}</span>
            </div>
          </div>

          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto max-lg:max-h-[420px]" onKeyDown={onListKey}>
            {rows.length === 0 ? (
              <EmptyState icon={InboxIcon} title="No conversations here">
                {q ? "Nothing matches your search in this filter." : `Nothing in ${activeFilter.label.toLowerCase()} right now.`}
              </EmptyState>
            ) : (
              <ul className="divide-y divide-line" aria-label="Conversations">
                {rows.map((c) => {
                  const active = msg?.id === c.id;
                  const note = pinned?.id === c.id ? pinned.note : null;
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        ref={(el) => { rowRefs.current[c.id] = el; }}
                        onClick={() => select(c.id)}
                        aria-current={active ? "true" : undefined}
                        className={clsx(
                          "block w-full px-4 py-3 text-left outline-none transition-colors duration-150 focus-visible:bg-accent/5 motion-reduce:transition-none",
                          active ? "bg-accent/5" : "hover:bg-muted/60",
                          note && "opacity-80"
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <Avatar name={c.person?.name} size={32} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className={clsx("truncate text-[13.5px] text-ink", c.needsReply ? "font-semibold" : "font-normal")}>
                                {c.person?.name ?? "Unknown contact"}
                              </span>
                              <span className="shrink-0 text-[11.5px] text-sub">{c.received}</span>
                            </div>
                            <div className={clsx("mt-0.5 truncate text-[13px]", c.needsReply ? "text-ink" : "text-sub")}>
                              {c.noReply && <span className="text-sub">You: </span>}
                              {c.snippet}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <CategoryBadge category={c.category} />
                              {c.replied && <Badge>Replied</Badge>}
                              {c.archived && filter !== "archived" && <Badge>Archived</Badge>}
                            </div>
                            {note && <div className="mt-1.5 text-xs text-accent">{note}</div>}
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Reading pane */}
        <section aria-label="Conversation" className="flex min-h-0 min-w-0 flex-col">
          {!msg ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <EmptyState icon={MailIcon} title="Select a conversation">
                Pick a conversation from the list to read it and review the drafted response.
              </EmptyState>
            </div>
          ) : (
            <React.Fragment>
              <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-4">
                <Avatar name={lead?.name} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-[16px] font-semibold leading-snug text-ink">
                    <button type="button" className="transition-colors hover:text-accent" onClick={openLead} title="Open lead record">
                      {lead?.name ?? "Unknown contact"}{lead?.company ? ` · ${lead.company}` : ""}
                    </button>
                  </h2>
                  <div className="truncate text-[13px] text-sub">
                    {msg.noReply ? `Last emailed ${msg.received} · ${msg.intent}` : `Received ${msg.received}`}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <CategoryMenu
                      value={msg.category}
                      auto={msg.auto}
                      overridden={msg.overridden}
                      onPick={(key) => setCategory(msg, key)}
                      onReset={() => resetCategory(msg)}
                    />
                    <span className="inline-flex items-center gap-1 text-xs text-sub">
                      {msg.overridden ? "Set by you" : <React.Fragment><SparklesIcon size={12} className="text-accent" />Auto</React.Fragment>}
                    </span>
                    {msg.replied && <Badge tone="good">Replied</Badge>}
                    {msg.archived && <Badge>Archived</Badge>}
                    <ProvBadge prov="sample" />
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={msg.archived ? "Unarchive" : "Archive"}
                    title={msg.archived ? "Unarchive" : "Archive"}
                    onClick={() => toggleArchive(msg)}
                  >
                    {msg.archived ? <UnarchiveIcon size={16} /> : <ArchiveIcon size={16} />}
                  </button>
                  <button type="button" className="icon-btn" aria-label="Assign" title="Assign"><UserPlusIcon size={16} /></button>
                  <button type="button" className="icon-btn" aria-label="Snooze" title="Snooze"><ClockIcon size={16} /></button>
                </div>
              </header>

              {pinNote && (
                <div role="status" className="shrink-0 border-b border-line bg-accent/5 px-5 py-2 text-xs text-accent">
                  {pinNote}. It stays here until you open another conversation.
                </div>
              )}

              <div className="flex min-h-0 flex-1">
                <div className="scroll-thin min-h-0 min-w-0 flex-1 space-y-3 overflow-y-auto px-5 py-5">
                  {/* Thread */}
                  {msg.noReply ? (
                    <React.Fragment>
                      <Message from="You" time={msg.received} ours>{msg.snippet}</Message>
                      <p className="text-xs text-sub">{msg.intent}. Nothing back from {lead?.name?.split(" ")[0] ?? "them"} yet.</p>
                    </React.Fragment>
                  ) : (
                    <Message from={lead?.name ?? "Unknown contact"} time={msg.received}>{msg.snippet}</Message>
                  )}
                  {msg.sentText && <Message from="You" time={store.sent[msg.id] ? "Just now" : "Replied"} ours>{msg.sentText}</Message>}

                  {/* AI analysis */}
                  <div className="!mt-5">
                    <div className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      <SparklesIcon size={14} className="text-accent" />AI analysis
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
                      {[
                        ["Intent", msg.intent],
                        ["Sentiment", msg.sentiment],
                        ["Entities", msg.entities],
                        ["Confidence", `${Math.round(msg.confidence * 100)}%`],
                      ].map(([k, v]) => (
                        <div key={k} className="min-w-0">
                          <dt className="text-xs text-sub">{k}</dt>
                          <dd className={clsx("mt-0.5 text-[13px] text-ink", k === "Confidence" && "num")}>{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  {/* Lead context below 2xl */}
                  {leadContext && (
                    <div className="!mt-5 border-t border-line pt-4 2xl:hidden">
                      <div className="mb-2 text-[13px] font-semibold text-ink">Lead context</div>
                      <KeyValues items={leadContext} />
                    </div>
                  )}
                </div>

                {/* Lead context sidebar on 2xl */}
                {leadContext && (
                  <aside className="scroll-thin hidden w-[240px] shrink-0 overflow-y-auto border-l border-line px-4 py-5 2xl:block" aria-label="Lead context">
                    <div className="mb-3 text-[13px] font-semibold text-ink">Lead context</div>
                    <KeyValues items={leadContext} className="!grid-cols-1 !gap-1" />
                    <button type="button" className="btn mt-4 w-full justify-center" onClick={openLead}>Open record</button>
                  </aside>
                )}
              </div>

              {/* Reply composer */}
              <div className="shrink-0 border-t border-line px-5 py-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                    <SparklesIcon size={14} className="text-accent" />
                    {msg.replied ? "Your reply" : msg.noReply ? "Drafted nudge" : "Drafted reply"}
                  </div>
                  <div className="text-xs text-sub">
                    Owner: {ownerName(msg)} · Campaign: {campaignName(msg.campaignId) ?? "unknown"}
                  </div>
                </div>
                <textarea
                  key={msg.id}
                  value={msg.replied ? msg.sentText ?? "" : drafts[msg.id] ?? msg.draft}
                  onChange={(e) => setDrafts((d) => ({ ...d, [msg.id]: e.target.value }))}
                  readOnly={msg.replied}
                  aria-label={msg.noReply ? "Drafted nudge" : "Drafted reply"}
                  className={clsx("input min-h-[92px] w-full resize-y p-3 text-[13.5px] leading-relaxed", msg.replied && "text-sub")}
                />
                {linkCheck?.blocked && (
                  <p className="mt-2 text-xs text-danger" role="alert">
                    Can't approve: {linkCheck.reason}{" "}
                    <Link to="/outreach/event-map" className="font-medium underline">Open Event Map</Link>
                  </p>
                )}
                {aiNote[msg.id] && (
                  <p className={clsx("mt-2 text-xs", aiNote[msg.id].ok ? "text-sub" : "text-danger")} role="status">{aiNote[msg.id].text}</p>
                )}
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  {!msg.replied && (
                    <button
                      type="button"
                      className="btn mr-auto"
                      onClick={() => redraft(msg)}
                      disabled={ai.state !== "ready" || aiBusy === msg.id}
                      title={aiStatusHint(ai)}
                    >
                      <SparklesIcon size={14} />
                      {aiBusy === msg.id ? "Drafting…" : "Draft with Claude"}
                    </button>
                  )}
                  <button type="button" className="btn">Snooze</button>
                  <button type="button" className="btn">Assign</button>
                  <button type="button" className="btn-primary" disabled={msg.replied || linkCheck?.blocked} onClick={() => send(msg)}>
                    {msg.replied ? <CheckIcon size={14} /> : <SendIcon size={14} />}
                    {msg.replied ? "Sent" : "Approve & send"}
                  </button>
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
