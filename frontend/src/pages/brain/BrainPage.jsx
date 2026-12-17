import React from "react";
import { useSearchParams } from "react-router-dom";
import { History as HistoryIcon, RotateCcw as RotateCcwIcon, Sparkles as SparklesIcon } from "lucide-react";
import { BrainAnswer, SUGGESTIONS, claudeAnswer } from "../../components/brain/BrainAnswer.jsx";
import { PageHeader } from "../../components/ui.jsx";
import { AskField, BrainOrb, NeedChips, greeting } from "../../components/fx.jsx";
import { Pg, _D } from "../../lib/core.js";
import { aiStatusHint, askBrain, useAiStatus } from "../../lib/ai.js";
import { ago, useShared } from "../../lib/brain.js";
import { CONVERSATIONS } from "../outreach/OutreachInboxPage.jsx";
import { awaitingApproval } from "../home/HomePage.jsx";

/* The Brain answers through Claude on the backend. It looks up live Instantly, Luma and Google Sheets data,
   every agent's setup and activity, and its own memory; actions it proposes wait in the Approval Center. */

/* Same rule the Overview uses for "follow-ups due": not completed, and due within 24 h or flagged. */
const isFollowUpDue = (item, now = Date.now()) =>
  item.status !== "completed" && (new Date(item.nextAt).getTime() <= now + 86400000 || item.status === "needs_attention");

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
  const recent = useShared("chats", 4);
  const ask = async (text) => {
    if (!text.trim()) return;
    const followUp = messages.length > 0;
    const history = messages
      .filter((m) => m.role === "user" || (m.role === "brain" && m.answer?.raw))
      .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.role === "user" ? m.text : m.answer.raw }));
    setMessages((m) => [...m, { role: "user", text }]);
    setThinking(true);
    setDraft("");
    const local = () => _D(text);
    let answer;
    if (ai.state === "ready") {
      try {
        answer = claudeAnswer(await askBrain(text, followUp, null, history));
      } catch (e) {
        const fallback = local();
        answer = { ...fallback, title: `${ai.providerName ?? "The Brain"} could not answer`, blocks: [{ type: "p", text: e.message }] };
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
