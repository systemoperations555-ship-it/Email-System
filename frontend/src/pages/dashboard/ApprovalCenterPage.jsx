/*
  Approval Center (email only): everything waiting on a human decision before an email goes out.
    - Reply drafts: AI-drafted answers to lead replies
    - Campaign drafts: campaigns built here that are not yet live in Instantly
    - Email agent actions: what the email agents did or want to do
*/
import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowRight as ArrowRightIcon, Bot as BotIcon, Check as CheckIcon, CircleCheck as CircleCheckIcon,
  MessageSquareReply as ReplyIcon, Pencil as PencilIcon, Send as SendIcon, Sparkles as SparklesIcon, X as XIcon,
} from "lucide-react";
import { AgentAvatar } from "../../components/agents/AgentAvatar.jsx";
import { Badge, EmptyState, PageHeader, Panel, ProvBadge, ScoreBadge, Segmented, StatStrip } from "../../components/ui.jsx";
import { wa as agentActions, xn as agents } from "../../data/seed.js";
import { Jx, fn, yr } from "../../lib/core.js";
import { CONVERSATIONS } from "../outreach/OutreachInboxPage.jsx";
import { EMAIL_AGENTS, awaitingApproval } from "../home/HomePage.jsx";

const RISK_TONE = { high: "bad", medium: "warn", low: "neutral" };
const SENTIMENT_TONE = { Positive: "good", Negative: "bad", Neutral: "neutral" };

/** Section heading with an icon tile so the queues are told apart at a glance. */
function QueueHead({ icon: Icon, title, sub, count, to, linkLabel }) {
  return (
    <div className="section-head">
      <div className="flex items-center gap-3 min-w-0">
        <span className="h-10 w-10 rounded-[12px] flex items-center justify-center shrink-0 bg-accent/10 text-accent"><Icon size={19} /></span>
        <div className="min-w-0">
          <h2 className="section-title flex items-center gap-2">{title}<Badge tone={count ? "brand" : "good"}>{count} waiting</Badge></h2>
          <p className="section-sub">{sub}</p>
        </div>
      </div>
      {to && <Link to={to} className="text-[13px] text-accent font-medium inline-flex items-center gap-1">{linkLabel} <ArrowRightIcon size={14} /></Link>}
    </div>
  );
}

function ReplyDrafts({ items, decided, decide }) {
  if (!items.length) {
    return <Panel><EmptyState icon={CircleCheckIcon} title="No reply drafts waiting">AI-drafted answers to lead replies appear here.</EmptyState></Panel>;
  }
  return (
    <Panel flush>
      <ul className="divide-y divide-line">
        {items.map((c) => {
          const state = decided[c.id];
          return (
            <li className={clsx("px-5 py-4 transition-opacity", state && "opacity-60")} key={c.id}>
              <div className="flex flex-col md:flex-row md:items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-sub">
                    <span className="font-medium text-ink">{c.intent}</span>
                    <Badge tone={SENTIMENT_TONE[c.sentiment] ?? "neutral"}>{c.sentiment}</Badge>
                    <span>{c.received}</span>
                    {state && <Badge tone={state === "Approved" ? "good" : "bad"}>{state}</Badge>}
                  </div>
                  <p className="text-[13px] text-sub mt-1.5 leading-relaxed line-clamp-2" title={c.snippet}>“{c.snippet}”</p>
                  <div className="mt-2 rounded-[10px] bg-muted px-3 py-2 text-[13.5px] text-ink leading-relaxed">{c.draft}</div>
                </div>
                <div className="flex md:flex-col items-end gap-2 shrink-0">
                  {c.confidence != null && <ScoreBadge score={Math.round(c.confidence * 100) / 10} />}
                  {!state && (
                    <div className="flex gap-2">
                      <button className="btn" onClick={() => decide(c.id, "Rejected")}><XIcon size={14} />Reject</button>
                      <Link to="/outreach/inbox" className="btn"><PencilIcon size={14} />Edit</Link>
                      <button className="btn-primary" onClick={() => decide(c.id, "Approved")}><CheckIcon size={14} />Approve</button>
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function CampaignDrafts({ drafts }) {
  if (drafts.loading) return <Panel><p className="text-sm text-sub">Loading drafts…</p></Panel>;
  if (!drafts.docs.length) {
    return (
      <Panel>
        <EmptyState icon={SendIcon} title="No campaign drafts" action={<Link to="/" className="btn"><SendIcon size={15} />Go to campaigns</Link>}>
          Campaigns you build here wait in this queue until they are pushed to Instantly.
        </EmptyState>
      </Panel>
    );
  }
  return (
    <Panel flush>
      <ul className="divide-y divide-line">
        {drafts.docs.map((d) => (
          <li key={d.id}>
            <Link to={`/outreach/campaigns/${d.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/60">
              <span className="h-8 w-8 rounded-[9px] bg-accent/10 text-accent flex items-center justify-center shrink-0"><SendIcon size={15} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-ink truncate" title={d.name}>{d.name}</span>
                <span className="block text-[12px] text-sub truncate">{(d.contactCount ?? 0).toLocaleString()} contacts · {d.steps?.length ?? 0} emails{d.schedule?.startDate ? ` · starts ${d.schedule.startDate}` : ""}</span>
              </span>
              <Badge tone={yr(Jx(d).includes("attention") ? "blocked" : "pending")}>{Jx(d)}</Badge>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AgentActions({ items }) {
  if (!items.length) return <Panel><EmptyState icon={BotIcon} title="No agent actions">Email agent actions appear here.</EmptyState></Panel>;
  return (
    <Panel flush>
      <ul className="divide-y divide-line">
        {items.map((a) => {
          const agent = agents.find((x) => x.id === a.agent);
          return (
            <li className="px-5 py-4" key={a.id}>
              <div className="flex items-start gap-3">
                {agent && <AgentAvatar agent={agent} size="sm" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-sub">
                    <span className="font-medium text-ink">{agent?.name}</span>
                    <Badge>{a.level}</Badge>
                    <Badge tone={RISK_TONE[a.risk]}>{a.risk} risk</Badge>
                    <span className="num">{a.at}</span>
                  </div>
                  <div className="text-[14.5px] font-semibold text-ink mt-1.5">{a.action}</div>
                  <p className="text-[13px] text-sub mt-1 leading-relaxed">{a.rationale}</p>
                </div>
                <Badge tone={yr(a.state)}>{a.state}</Badge>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function ApprovalCenterPage() {
  const [params, setParams] = useSearchParams();
  const view = ["replies", "campaigns", "agents"].includes(params.get("view")) ? params.get("view") : "all";
  const setView = (v) => setParams(v === "all" ? {} : { view: v }, { replace: true });
  const [decided, setDecided] = React.useState({});
  const drafts = fn("campaigns");

  const replyDrafts = CONVERSATIONS.filter(awaitingApproval);
  const repliesWaiting = replyDrafts.filter((c) => !decided[c.id]).length;
  const emailActions = agentActions.filter((a) => EMAIL_AGENTS.has(a.agent));
  const agentWaiting = emailActions.filter((a) => a.state === "Needs approval").length;
  const negative = replyDrafts.filter((c) => c.sentiment === "Negative" && !decided[c.id]).length;

  return (
    <React.Fragment>
      <PageHeader
        title="Approval Center"
        sub="Every email waiting for your decision: reply drafts, campaign drafts and email agent actions."
        actions={<Segmented value={view} onChange={setView} options={[
          { value: "all", label: "All" },
          { value: "replies", label: "Reply drafts" },
          { value: "campaigns", label: "Campaigns" },
          { value: "agents", label: "Agents" },
        ]} />}
      />
      <StatStrip
        items={[
          { label: "Reply drafts", value: repliesWaiting, tone: repliesWaiting ? "warn" : "good" },
          { label: "Negative replies", value: negative, tone: negative ? "bad" : undefined },
          { label: "Campaign drafts", value: drafts.docs.length },
          { label: "Agent approvals", value: agentWaiting, tone: agentWaiting ? "warn" : "good" },
          { label: "Decided this session", value: Object.keys(decided).length, tone: "good" },
        ]}
      />

      {(view === "all" || view === "replies") && (
        <section className="section" id="reply-drafts">
          <QueueHead icon={ReplyIcon} title="Reply drafts" sub="AI-drafted answers to lead replies. Approve to send, edit in the inbox, or reject." count={repliesWaiting} to="/outreach/inbox" linkLabel="Open inbox" />
          <ReplyDrafts items={replyDrafts} decided={decided} decide={(id, state) => setDecided((d) => ({ ...d, [id]: state }))} />
          <p className="text-[12px] text-sub mt-2 flex items-center gap-1.5">Decisions are kept for this session <ProvBadge prov="sample" compact /></p>
        </section>
      )}

      {(view === "all" || view === "campaigns") && (
        <section className="section" id="campaign-drafts">
          <QueueHead icon={SendIcon} title="Campaign drafts" sub="Campaigns built here that are not live in Instantly yet." count={drafts.docs.length} to="/outreach" linkLabel="All campaigns" />
          <CampaignDrafts drafts={drafts} />
        </section>
      )}

      {(view === "all" || view === "agents") && (
        <section className="section" id="agent-actions">
          <QueueHead icon={BotIcon} title="Email agent actions" sub="What the reply, deliverability and compliance agents did or want to do." count={agentWaiting} />
          <AgentActions items={emailActions} />
        </section>
      )}
    </React.Fragment>
  );
}

export { ApprovalCenterPage };
export default ApprovalCenterPage;
