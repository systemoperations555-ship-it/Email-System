import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CornerDownRight as CornerDownRightIcon, RotateCcw as RotateCcwIcon, Sparkles as SparklesIcon } from "lucide-react";
import { _Component14 as RefChip } from "../../components/shared.jsx";
import { PageHeader, ProvBadge } from "../../components/ui.jsx";
import { AskField, BrainOrb, NeedChips, greeting } from "../../components/fx.jsx";
import { He, _v, cP, wa } from "../../data/seed.js";
import { Pg, _D } from "../../lib/core.js";
import { aiStatusHint, askBrain, useAiStatus } from "../../lib/ai.js";
import { CONVERSATIONS } from "../outreach/OutreachInboxPage.jsx";
import { EMAIL_AGENTS, awaitingApproval } from "../home/HomePage.jsx";

/* Email-only Brain: questions about cold email are answered from email data; anything else falls back to the general Brain. */
const EMAIL_CAMPAIGNS = _v.filter((c) => ["Instantly", "Team email"].includes(c.channel));
const pct = (n, d) => (d ? `${(n / d * 100).toFixed(1)}%` : "—");
const SUGGESTIONS = [
  "How is cold email doing?",
  "Which campaign is performing best?",
  "Any deliverability problems?",
  "Who replied and is interested?",
  "What follow-ups are due?",
  "What needs my approval?",
];

function emailAnswer(text, followUps) {
  const t = text.toLowerCase();
  const base = { refs: [], followups: SUGGESTIONS.filter((x) => x.toLowerCase() !== t).slice(0, 3) };
  const sorted = [...EMAIL_CAMPAIGNS].filter((c) => c.sent).sort((a, b) => b.positive / b.sent - a.positive / a.sent);
  if (/best|worst|campaign|perform/.test(t)) {
    return { ...base, title: "Campaigns ranked by positive reply rate", actions: [{ to: "/", label: "Open campaigns" }], blocks: [
      { type: "p", text: `${sorted[0]?.name} leads with ${pct(sorted[0]?.positive, sorted[0]?.sent)} positive replies. ${sorted.at(-1)?.name} is last at ${pct(sorted.at(-1)?.positive, sorted.at(-1)?.sent)}.` },
      { type: "list", items: sorted.map((c) => ({ text: `${c.name}: ${c.sent.toLocaleString()} sent, ${pct(c.replies, c.sent)} replies, ${c.positive} positive, ${c.registrations ?? 0} registrations (${c.status})`, prov: c.prov })) },
    ] };
  }
  if (/bounce|deliverab|spam|inbox health|domain/.test(t)) {
    const risky = EMAIL_CAMPAIGNS.filter((c) => c.sent && c.bounces / c.sent > 0.02);
    return { ...base, title: risky.length ? `${risky.length} campaigns are over 2% bounce` : "Deliverability is healthy", actions: [{ to: "/outreach/sequences?tab=deliverability", label: "Open deliverability" }], blocks: [
      { type: "metrics", items: [{ label: "Overall bounce rate", value: pct(He.bounces, He.sent), prov: "live" }, { label: "Bounced", value: He.bounces.toLocaleString(), prov: "live" }, { label: "Campaigns over 2%", value: String(risky.length), prov: "sample" }] },
      { type: "list", items: risky.length ? risky.map((c) => ({ text: `${c.name}: ${pct(c.bounces, c.sent)} bounce. Verify the remaining leads before the next step.`, prov: c.prov })) : [{ text: "Every campaign is under the 2% bounce limit." }] },
    ] };
  }
  if (/repl|interest|inbox|lead/.test(t)) {
    const open = CONVERSATIONS.filter((c) => !c.archived && !c.noReply);
    const hot = open.filter((c) => c.sentiment === "Positive");
    return { ...base, title: `${hot.length} positive replies in the inbox`, actions: [{ to: "/outreach/inbox", label: "Open inbox" }], blocks: [
      { type: "metrics", items: [{ label: "Human replies", value: String(He.replies), prov: "live" }, { label: "Interested", value: String(He.interested), prov: "live" }, { label: "Meetings", value: String(He.meetings), prov: "live" }] },
      { type: "list", items: hot.slice(0, 6).map((c) => ({ text: `${c.intent} (${c.received}): “${c.snippet}”`, prov: "sample" })) },
    ] };
  }
  if (/follow/.test(t)) {
    const due = followUps.filter((f) => isFollowUpDue(f));
    return { ...base, title: `${due.length} follow-ups are due`, actions: [{ to: "/outreach/follow-ups", label: "Open follow-ups" }], blocks: [
      { type: "list", items: due.slice(0, 8).map((f) => ({ text: `${f.lead} (${f.campaign}): ${f.action}` })) },
    ] };
  }
  if (/approv|attention|decision|need/.test(t)) {
    const drafts = CONVERSATIONS.filter(awaitingApproval);
    return { ...base, title: `${drafts.length} reply drafts need your approval`, actions: [{ to: "/dashboard/approvals", label: "Open Approval Center" }], blocks: [
      { type: "list", items: drafts.slice(0, 6).map((c) => ({ text: `${c.intent}: “${c.draft}”` })) },
    ] };
  }
  if (/agent/.test(t)) {
    const acts = wa.filter((a) => EMAIL_AGENTS.has(a.agent));
    return { ...base, title: "What the email agents did today", actions: [{ to: "/agents/activity", label: "Open agent activity" }], blocks: [
      { type: "list", items: acts.map((a) => ({ text: `${a.at} · ${a.action} (${a.state})` })) },
    ] };
  }
  if (/overview|how is|doing|summary|email|status/.test(t)) {
    return { ...base, title: `Cold email at a glance (${He.window})`, actions: [{ to: "/analytics", label: "Open analytics" }], blocks: [
      { type: "metrics", items: [
        { label: "Emails sent", value: He.sent.toLocaleString(), prov: "live" },
        { label: "Reply rate", value: pct(He.replies, He.contacted), prov: "live" },
        { label: "Interested", value: String(He.interested), prov: "live" },
        { label: "Meetings", value: String(He.meetings), prov: "live" },
        { label: "Bounce rate", value: pct(He.bounces, He.sent), prov: "live" },
        { label: "Active campaigns", value: String(EMAIL_CAMPAIGNS.filter((c) => c.status === "Active").length), prov: "sample" },
      ] },
      { type: "p", text: `Best campaign: ${sorted[0]?.name} (${pct(sorted[0]?.positive, sorted[0]?.sent)} positive). Deliverability is ${He.bounces / He.sent < 0.02 ? "under" : "over"} the 2% bounce limit overall.` },
    ] };
  }
  return null;
}

/* Same rule the Overview uses for "follow-ups due": not completed, and due within 24 h or flagged. */
const isFollowUpDue = (item, now = Date.now()) =>
  item.status !== "completed" && (new Date(item.nextAt).getTime() <= now + 86400000 || item.status === "needs_attention");

/** One Brain answer: title, paragraphs / metrics / bullet blocks, sources, actions and follow-ups. */
/* What Claude may use to answer: the same email data this page shows. */
function brainContext(followUps) {
  const campaigns = EMAIL_CAMPAIGNS.map((c) => `- ${c.name} (${c.channel}, ${c.status}): ${c.leads ?? 0} leads, ${c.sent ?? 0} sent, ${c.replies ?? 0} replies, ${c.positive ?? 0} positive, ${c.bounces ?? 0} bounces, ${c.registrations ?? 0} registrations`);
  const replies = CONVERSATIONS.filter((c) => !c.archived && !c.noReply).map((c) => `- ${c.intent} (${c.received}): "${c.snippet}"${c.weReplied ? " [we replied]" : " [awaiting reply]"}`);
  const due = followUps.filter((f) => f.status !== "completed").slice(0, 15).map((f) => `- ${f.lead} (${f.campaign}): ${f.action} by ${f.nextAt}`);
  return [
    `Snapshot ${cP}. Instantly totals ${He.window}: ${He.sent} sent, ${He.contacted} contacted, ${He.replies} human replies, ${He.interested} interested, ${He.bounces} bounces, ${He.meetings} meetings.`,
    "Campaigns:", ...campaigns, "Inbox replies:", ...replies, "Open follow-ups:", ...due,
  ].join("\n");
}

/* Claude answers in plain text: lines starting with "-" or "•" become a list, the rest paragraphs. */
function claudeAnswer(text, model) {
  const blocks = [];
  for (const line of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const item = line.match(/^[-•*]\s+(.*)/);
    const last = blocks[blocks.length - 1];
    if (item) {
      if (last?.type === "list") last.items.push({ text: item[1] });
      else blocks.push({ type: "list", items: [{ text: item[1] }] });
    } else blocks.push({ type: "p", text: line });
  }
  return { title: `Claude · ${model}`, blocks, refs: [], followups: SUGGESTIONS.slice(0, 3) };
}

function BrainAnswer({ answer, onAsk }) {
  return (
    <div className="space-y-3 min-w-0">
      <h3 className="text-[15px] font-semibold text-ink leading-snug">{answer.title}</h3>
      {answer.blocks.map((block, i) =>
        block.type === "p" ? (
          <p className="text-[14px] leading-relaxed text-ink" key={i}>{block.text}</p>
        ) : block.type === "metrics" ? (
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2" key={i}>
            {block.items.map((m, j) => (
              <div className="rounded-[10px] bg-muted/70 px-3 py-2.5 min-w-0" key={j}>
                <div className="flex items-start justify-between gap-2 text-[12px] text-sub">
                  <span className="truncate" title={m.label}>{m.label}</span>
                  <ProvBadge prov={m.prov} compact />
                </div>
                <div className="num text-[15px] font-semibold text-ink mt-0.5">{m.value}</div>
              </div>
            ))}
          </div>
        ) : (
          <ul className="space-y-1.5" key={i}>
            {block.items.map((item, j) => (
              <li className="text-[14px] flex gap-2 items-start" key={j}>
                <span className="mt-0.5 shrink-0">
                  {item.prov ? <ProvBadge prov={item.prov} compact /> : <span className="block h-1.5 w-1.5 mt-1.5 rounded-full bg-sub/60" aria-hidden="true" />}
                </span>
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        )
      )}
      {answer.refs.length > 0 && (
        <div className="pt-1">
          <div className="text-[12px] font-medium text-sub mb-1.5">Sources and references</div>
          <div className="flex flex-wrap gap-1.5">
            {answer.refs.map((r, i) => <RefChip r={r} key={i} />)}
          </div>
        </div>
      )}
      {(answer.actions?.length > 0 || answer.followups.length > 0) && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {answer.actions?.map((a) => (
            <Link to={a.to} className="btn !py-1 !text-xs text-accent" key={a.to}>{a.label}</Link>
          ))}
          {answer.followups.map((f) => (
            <button type="button" onClick={() => onAsk(f)} className="need-chip !min-h-0 !py-1 !text-[12.5px]" key={f}>
              <CornerDownRightIcon size={13} className="text-sub" aria-hidden="true" />
              {f}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BrainPage() {
  const [params, setParams] = useSearchParams();
  const [messages, setMessages] = React.useState([]);
  const [draft, setDraft] = React.useState("");
  const [thinking, setThinking] = React.useState(false);
  const endRef = React.useRef(null);
  const inputRef = React.useRef(null);
  const handledQ = React.useRef(null);

  const followUpItems = Pg().items;
  const ai = useAiStatus();
  const ask = async (text) => {
    if (!text.trim()) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setThinking(true);
    setDraft("");
    const local = () => emailAnswer(text, followUpItems) ?? _D(text);
    let answer;
    if (ai.state === "ready") {
      try {
        const r = await askBrain(text, brainContext(followUpItems));
        answer = claudeAnswer(r.text, r.model);
      } catch (e) {
        const fallback = local();
        answer = { ...fallback, blocks: [{ type: "p", text: `Claude could not answer (${e.message}). Showing the built-in answer.` }, ...fallback.blocks] };
      }
    } else {
      await new Promise((r) => setTimeout(r, 450));
      answer = local();
    }
    setMessages((m) => [...m, { role: "brain", answer }]);
    setThinking(false);
  };

  // Deep links: /brain?q=… asks the question once, then clears the URL.
  React.useEffect(() => {
    const q = params.get("q");
    if (!q) { handledQ.current = null; return; }
    if (handledQ.current === q) return;
    handledQ.current = q;
    ask(q);
    setParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, thinking]);

  const draftsWaiting = CONVERSATIONS.filter(awaitingApproval).length;
  const newReplies = CONVERSATIONS.filter((c) => !c.archived && !c.noReply && !c.weReplied).length;
  const followUpsDue = followUpItems.filter((i) => isFollowUpDue(i)).length;
  const needs = [
    { count: draftsWaiting, label: "reply drafts to approve", to: "/dashboard/approvals", tone: "warn" },
    { count: newReplies, label: "replies in the inbox", to: "/outreach/inbox", tone: "info" },
    { count: followUpsDue, label: "follow-ups due", to: "/outreach/follow-ups", tone: followUpsDue ? "bad" : "info" },
  ];

  const empty = messages.length === 0;
  const reset = () => {
    setMessages([]);
    setDraft("");
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  
  return (
    <React.Fragment>
      <PageHeader
        title="Ask the Brain"
        sub={`Ask anything about your cold email: campaigns, replies, deliverability, follow-ups and agents. ${aiStatusHint(ai)}.`}
        actions={!empty && (
          <button type="button" className="btn" onClick={reset}>
            <RotateCcwIcon size={14} />New conversation
          </button>
        )}
      />

      <div className="mx-auto w-full max-w-4xl">
        <section className="hero-glass flex flex-col min-h-[560px] !p-0 overflow-hidden" aria-label="Conversation with the Brain">
          {empty ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-5 py-10 sm:px-10">
              <BrainOrb size={76} />
              <h2 className="hero-title mt-6">{greeting()}.</h2>
              <p className="text-[15px] text-sub mt-2 max-w-xl">
                What do you want to know about your cold email? For example “Which campaign is performing best?” Snapshot {cP}.
              </p>
              <AskField
                className="mt-7 w-full max-w-2xl text-left"
                value={draft}
                onChange={setDraft}
                onSubmit={ask}
                inputRef={inputRef}
                placeholder="Ask about campaigns, replies, bounces, follow-ups…"
              />
              <div className="mt-6 w-full max-w-2xl">
                <h3 className="text-[13px] font-semibold text-sub mb-2">Try asking</h3>
                <ul className="flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => ask(s)} className="need-chip">
                        <SparklesIcon size={13} className="text-accent" aria-hidden="true" />
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <NeedChips needs={needs} className="mt-7 w-full max-w-2xl [&_ul]:justify-center" />
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto scroll-thin max-h-[64vh] px-4 py-6 sm:px-8 space-y-7" aria-live="polite">
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <div className="flex justify-end" key={i}>
                      <div className="rounded-[18px] rounded-br-md bg-accent text-white px-4 py-2.5 text-[14px] leading-relaxed max-w-[80%] shadow-sm">
                        {m.text}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-3" key={i}>
                      <span className="pt-0.5"><BrainOrb size={28} /></span>
                      <div className="flex-1 min-w-0"><BrainAnswer answer={m.answer} onAsk={ask} /></div>
                    </div>
                  )
                )}
                {thinking && (
                  <div className="flex gap-3 items-center text-[14px] text-sub" role="status">
                    <span className="animate-pulse"><BrainOrb size={28} /></span>
                    Searching campaigns, inbox, follow-ups and agent logs…
                  </div>
                )}
                <div ref={endRef} />
              </div>
              <div className="px-4 pb-4 pt-3 sm:px-8 sm:pb-6 border-t border-line/60">
                <AskField
                  value={draft}
                  onChange={setDraft}
                  onSubmit={ask}
                  inputRef={inputRef}
                  busy={thinking}
                  autoFocus
                  placeholder="Ask a follow-up…"
                />
              </div>
            </>
          )}
        </section>

      </div>
    </React.Fragment>
  );
}

export { BrainPage };
export default BrainPage;
