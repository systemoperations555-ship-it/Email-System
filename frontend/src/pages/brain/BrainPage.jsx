import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2 as CheckIcon, CornerDownRight as CornerDownRightIcon, History as HistoryIcon, RotateCcw as RotateCcwIcon, Sparkles as SparklesIcon, Wrench as WrenchIcon } from "lucide-react";
import { _Component14 as RefChip } from "../../components/shared.jsx";
import { PageHeader, ProvBadge } from "../../components/ui.jsx";
import { AskField, BrainOrb, NeedChips, greeting } from "../../components/fx.jsx";
import { Pg, _D } from "../../lib/core.js";
import { aiStatusHint, askBrain, useAiStatus } from "../../lib/ai.js";
import { ACTION_LABELS, TOOL_LABELS, ago, useBackend } from "../../lib/brain.js";
import { CONVERSATIONS } from "../outreach/OutreachInboxPage.jsx";
import { awaitingApproval } from "../home/HomePage.jsx";

/* The Brain answers through Claude on the backend. It looks up live Instantly, Luma and Google Sheets data,
   every agent's setup and activity, and its own memory; actions it proposes wait in the Approval Center. */
const SUGGESTIONS = [
  "How is cold email doing?",
  "Which campaign is performing best?",
  "Any deliverability problems?",
  "Who replied and is interested?",
  "What follow-ups are due?",
  "What needs my approval?",
];

/* Same rule the Overview uses for "follow-ups due": not completed, and due within 24 h or flagged. */
const isFollowUpDue = (item, now = Date.now()) =>
  item.status !== "completed" && (new Date(item.nextAt).getTime() <= now + 86400000 || item.status === "needs_attention");

/* Claude answers in plain text: lines starting with "-" or "•" become a list, the rest paragraphs. */
function claudeAnswer({ text, model, tools = [], actions = [] }) {
  const blocks = [];
  for (const line of text.split(/\n+/).map((l) => l.trim()).filter(Boolean)) {
    const item = line.match(/^[-•*]\s+(.*)/);
    const last = blocks[blocks.length - 1];
    if (item) {
      if (last?.type === "list") last.items.push({ text: item[1] });
      else blocks.push({ type: "list", items: [{ text: item[1] }] });
    } else blocks.push({ type: "p", text: line });
  }
  const used = [...new Set(tools.map((t) => TOOL_LABELS[t] ?? t))];
  return { title: `Claude · ${model}`, blocks, refs: [], used, queued: actions, followups: SUGGESTIONS.slice(0, 3) };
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
      {answer.queued?.length > 0 && (
        <div className="rounded-[12px] border border-amber-500/30 bg-amber-500/10 px-3.5 py-3">
          <div className="text-[13px] font-semibold text-ink flex items-center gap-1.5">
            <CheckIcon size={14} className="text-amber-600" aria-hidden="true" />
            {answer.queued.length === 1 ? "1 action is waiting for your approval" : `${answer.queued.length} actions are waiting for your approval`}
          </div>
          <ul className="mt-1.5 space-y-1 text-[13px] text-sub">
            {answer.queued.map((a) => <li key={a.id}><span className="font-medium text-ink">{ACTION_LABELS[a.kind] ?? a.label}</span> · {a.reason}</li>)}
          </ul>
          <Link to="/dashboard/approvals?view=agents" className="btn !py-1 !text-xs mt-2.5 text-accent">Review in the Approval Center</Link>
        </div>
      )}
      {answer.used?.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-sub">
          <WrenchIcon size={12} aria-hidden="true" />
          <span>Looked at</span>
          {answer.used.map((u) => <span key={u} className="rounded-full bg-muted px-2 py-0.5 text-ink/80">{u}</span>)}
        </div>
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
  const recent = useBackend("/api/brain/chats?limit=4", []);
  const ask = async (text) => {
    if (!text.trim()) return;
    const followUp = messages.length > 0;
    setMessages((m) => [...m, { role: "user", text }]);
    setThinking(true);
    setDraft("");
    const local = () => _D(text);
    let answer;
    if (ai.state === "ready") {
      try {
        answer = claudeAnswer(await askBrain(text, followUp));
      } catch (e) {
        const fallback = local();
        answer = { ...fallback, title: "Claude could not answer", blocks: [{ type: "p", text: e.message }] };
      }
    } else {
      await new Promise((r) => setTimeout(r, 450));
      answer = local();
    }
    setMessages((m) => [...m, { role: "brain", answer }]);
    setThinking(false);
    recent.reload();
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
                Ask about campaigns, replies, events, your agents or anything you told it before. It looks up live data and remembers what matters.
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
              {recent.data.length > 0 && (
                <div className="mt-6 w-full max-w-2xl text-left">
                  <h3 className="text-[13px] font-semibold text-sub mb-2 flex items-center gap-1.5"><HistoryIcon size={13} aria-hidden="true" />Recent questions</h3>
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {recent.data.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className="w-full text-left rounded-[12px] border border-line/70 bg-panel/60 px-3 py-2.5 hover:bg-muted/70 transition-colors"
                          onClick={() => setMessages([{ role: "user", text: c.question }, { role: "brain", answer: claudeAnswer({ text: c.answer, model: "earlier answer", tools: c.tools }) }])}
                        >
                          <span className="block text-[13.5px] font-medium text-ink truncate">{c.question}</span>
                          <span className="block text-[12px] text-sub truncate">{ago(c.created)} · {c.answer}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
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
                    Looking things up: campaigns, replies, agents and memory…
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
