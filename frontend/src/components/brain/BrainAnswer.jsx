/*
  How the Brain's answers look: shared by the Ask the Brain page and the Brain panel on the right (BrainDock).
*/
import React from "react";
import { Link } from "react-router-dom";
import { CheckCircle2 as CheckIcon, CornerDownRight as CornerDownRightIcon, Wrench as WrenchIcon } from "lucide-react";
import { _Component14 as RefChip } from "../shared.jsx";
import { ProvBadge } from "../ui.jsx";
import { ACTION_LABELS, TOOL_LABELS } from "../../lib/brain.js";
import { ChatText, ProposalList } from "./BrainDock.jsx";

export const SUGGESTIONS = [
  "How is cold email doing?",
  "Which campaign is performing best?",
  "Any deliverability problems?",
  "Who replied and is interested?",
  "What follow-ups are due?",
  "What needs my approval?",
];

/* The Brain answers in plain text (whichever model it runs on): lines starting with "-" or "•" become a list, the rest paragraphs. */
export function claudeAnswer({ text, model, tools = [], actions = [], proposals = [] }) {
  const raw = text;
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
  return { title: `Brain · ${model}`, blocks, refs: [], used, queued: actions, proposals, followups: SUGGESTIONS.slice(0, 3), raw };
}

export function BrainAnswer({ answer, onAsk, compact = false }) {
  return (
    <div className="space-y-3 min-w-0">
      <h3 className="text-[15px] font-semibold text-ink leading-snug">{answer.title}</h3>
      {/* A model's answer is markdown (bold, lists, headings, links): render it like the Brain panel does. */}
      {answer.raw ? <ChatText text={answer.raw} /> : answer.blocks.map((block, i) =>
        block.type === "p" ? (
          <p className="text-[14px] leading-relaxed text-ink" key={i}>{block.text}</p>
        ) : block.type === "metrics" ? (
          <div className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-2 md:grid-cols-3 gap-2"} key={i}>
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
      {answer.proposals?.length > 0 && <div><ProposalList proposals={answer.proposals} /></div>}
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
