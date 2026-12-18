// One campaign, fully analysed: every Instantly number, how it compares with the other campaigns,
// day by day activity, what the replies say (from the Inbox), each step and variant, its A/B tests,
// its settings and the full emails. Opened from Sequences & A/B with ?campaign=<id>.
import React from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import {
  AlertTriangle as AlertIcon,
  ArrowLeft as ArrowLeftIcon,
  ArrowRight as ArrowRightIcon,
  Ban as BanIcon,
  Bot as BotIcon,
  Eye as EyeIcon,
  Mail as MailIcon,
  MailX as MailXIcon,
  MessageSquare as MessageIcon,
  Send as SendIcon,
  ThumbsUp as ThumbsUpIcon,
  Trophy as TrophyIcon,
  Users as UsersIcon,
} from "lucide-react";
import { Badge, EmptyState, KeyValues, MetricCard, MetricGrid, Panel, Section } from "../../components/ui.jsx";
import { ago } from "../../lib/brain.js";
import { Ds } from "../../lib/core.js";
import { CATEGORIES, CATEGORY, rate, useCampaignDaily } from "../../lib/outreachLive.js";
import { Experiments, FlushTable, MIN_SAMPLE, SequenceSteps, SmallSample, num, pct, td, tdNum } from "./sequenceParts.jsx";

const base = (c) => c.contacted || c.sent;

/** The rates one campaign is judged on. */
function ratesOf(c) {
  const b = base(c);
  return {
    reply: rate(c.replies, b),
    interested: rate(c.positive, b),
    interestedOfReplies: rate(c.positive, c.replies),
    auto: rate(c.autoReplies, b),
    bounce: rate(c.bounces, c.sent),
    unsub: rate(c.unsubscribed, b),
    open: c.opened ? rate(c.opened, b) : null,
    reached: rate(c.contacted, c.leads),
    perPerson: c.contacted ? Math.round((c.sent / c.contacted) * 10) / 10 : null,
  };
}

/** Every campaign added together, so one campaign can be compared with the whole account. */
function totalOf(campaigns) {
  const t = { contacted: 0, sent: 0, replies: 0, positive: 0, autoReplies: 0, bounces: 0, unsubscribed: 0, opened: 0, leads: 0 };
  for (const c of campaigns) for (const k of Object.keys(t)) t[k] += c[k] || 0;
  return t;
}

function diff(a, b, lowerIsBetter = false) {
  if (a == null || b == null) return { text: "—", tone: "" };
  const d = Math.round((a - b) * 100) / 100;
  if (d === 0) return { text: "same", tone: "" };
  const better = lowerIsBetter ? d < 0 : d > 0;
  return { text: `${d > 0 ? "+" : ""}${d} pts`, tone: better ? "text-success" : "text-danger" };
}

/** One series per chart: a bar per day. */
function DayChart({ data, dataKey, title, sub, color }) {
  const chart = Ds();
  return (
    <Panel title={title} sub={sub}>
      <div className="h-52">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ left: -18, top: 8 }}>
            <CartesianGrid stroke={chart.grid} vertical={false} />
            <XAxis dataKey="day" {...chart.axis} tickFormatter={(d) => d.slice(5)} minTickGap={24} />
            <YAxis {...chart.axis} allowDecimals={false} />
            <Tooltip {...chart.tooltip} labelFormatter={(d) => d} formatter={(v) => [Number(v).toLocaleString(), title]} />
            <Bar isAnimationActive={false} dataKey={dataKey} fill={color || chart.s1} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function Activity({ id }) {
  const daily = useCampaignDaily(id);
  const chart = Ds();
  const all = daily.data?.days ?? [];
  const first = all.findIndex((d) => d.sent || d.replies);
  const days = first < 0 ? [] : all.slice(first);
  if (daily.state === "loading") return <Panel><div className="h-52 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading the daily numbers" /></Panel>;
  if (!days.length) return <Panel><EmptyState icon={SendIcon} title="Nothing sent in the last 120 days">{daily.error || "Daily numbers appear once the campaign sends."}</EmptyState></Panel>;
  const sum = (list, k) => list.reduce((t, d) => t + (d[k] || 0), 0);
  const last = (n) => days.slice(-n);
  const windows = [["Last 7 days", last(7)], ["Last 30 days", last(30)], [`Since ${days[0].day}`, days]];
  const busiest = days.reduce((m, d) => (d.replies > (m?.replies ?? 0) ? d : m), null);
  return (
    <div className="space-y-4">
      <Panel flush title="Recent activity" sub={busiest ? `Most replies in one day: ${busiest.replies} on ${busiest.day}.` : "Sends and replies over time."}>
        <FlushTable cols={[["Period"], ["Emails sent", "right"], ["New people", "right"], ["Replies", "right"], ["Reply %", "right", "Replies per new person contacted in the period (— when nobody new was contacted)"], ["Interested", "right"], ["Auto-replies", "right"]]}>
          {windows.map(([label, list]) => (
            <tr key={label}>
              <td className={clsx(td, "font-medium text-ink")}>{label}</td>
              <td className={tdNum}>{num(sum(list, "sent"))}</td>
              <td className={tdNum}>{num(sum(list, "new_contacted"))}</td>
              <td className={tdNum}>{num(sum(list, "replies"))}</td>
              <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(rate(sum(list, "replies"), sum(list, "new_contacted")))}</td>
              <td className={tdNum}>{num(sum(list, "opportunities"))}</td>
              <td className={tdNum}>{num(sum(list, "auto_replies"))}</td>
            </tr>
          ))}
        </FlushTable>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <DayChart data={days} dataKey="sent" title="Emails sent per day" sub="Every step together" />
        <DayChart data={days} dataKey="replies" title="Replies per day" sub="People who answered, not automatic replies" color={chart.s2} />
      </div>
    </div>
  );
}

/** What the people who replied to this campaign said, from the Inbox's sorting. */
function ReplyBreakdown({ id, name, inbox }) {
  const threads = (inbox.data?.threads ?? []).filter((t) => t.campaign_id === id);
  if (inbox.state === "loading" && !inbox.data) return <Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading the replies" /></Panel>;
  if (!threads.length) return <Panel><EmptyState icon={MessageIcon} title="No replies in the Inbox for this campaign">{inbox.error || "When leads answer, their replies are sorted here."}</EmptyState></Panel>;
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.key, 0]));
  for (const t of threads) counts[t.category] = (counts[t.category] || 0) + 1;
  const max = Math.max(...Object.values(counts), 1);
  const waiting = threads.filter((t) => !t.archived && !t.done && !t.answered && ["interested", "meeting_requested", "question", "other"].includes(t.category));
  const latest = [...threads].sort((a, b) => String(b.received_at).localeCompare(String(a.received_at))).slice(0, 6);
  const link = `/outreach/inbox?filter=all&campaign=${encodeURIComponent(name)}`;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="What the replies say" sub={`${threads.length} conversations · ${waiting.length} still waiting for an answer`}
        action={<Link to={link} className="inline-flex items-center gap-1 text-[12px] font-medium text-accent">Open in Inbox <ArrowRightIcon size={12} /></Link>}>
        <ul className="space-y-2.5">
          {CATEGORIES.map((c) => (
            <li key={c.key} className="grid grid-cols-[150px_1fr_64px] items-center gap-3 text-[13px]">
              <span className="flex items-center gap-2 text-ink"><span className={clsx("h-2 w-2 shrink-0 rounded-full", c.dot)} />{c.label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-muted">
                <span className="block h-full rounded-full bg-accent/70" style={{ width: `${(counts[c.key] / max) * 100}%` }} />
              </span>
              <span className="num text-right text-sub">{counts[c.key]} · {pct(rate(counts[c.key], threads.length))}</span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel flush title="Latest replies" sub="Newest first">
        <ul className="divide-y divide-line border-t border-line/60">
          {latest.map((t) => (
            <li key={t.id}>
              <Link to={link} className="block px-5 py-3 transition-colors hover:bg-muted/60">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[13px] font-medium text-ink">{t.name || t.lead}</span>
                  <span className="shrink-0 text-[11.5px] text-sub">{ago(t.received_at)}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] text-sub">{t.preview}</p>
                <div className="mt-1.5"><Badge tone={CATEGORY[t.category]?.tone || "neutral"}>{CATEGORY[t.category]?.label || "Reply"}</Badge></div>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

/** Each step and variant of this campaign with every number Instantly keeps for it. */
function StepTable({ seq }) {
  const rows = (seq?.steps ?? []).flatMap((s) => s.variants.map((v) => ({ ...v, step: s.step, many: s.variants.length > 1 })));
  const allReplies = rows.reduce((t, r) => t + r.replies, 0);
  if (!rows.length) return <Panel><EmptyState icon={MailIcon} title="No steps found">{seq ? "This campaign has no steps." : "The sequence could not be read."}</EmptyState></Panel>;
  const best = [...rows].filter((r) => r.sent >= MIN_SAMPLE).sort((a, b) => b.replies / b.sent - a.replies / a.sent)[0];
  return (
    <Panel flush title="Every step and variant" sub={best ? `Best: step ${best.step}${best.many ? ` variant ${best.variant}` : ""} at ${pct(rate(best.replies, best.sent))} replies.` : "Numbers per email in the sequence."}>
      <FlushTable cols={[["Step"], ["Subject"], ["Opening line"], ["Sent", "right"], ["Replies", "right"], ["Reply %", "right"], ["Share of replies", "right"], ["Auto", "right"], ["Opened", "right"], ["Clicks", "right"]]}>
        {rows.map((r) => (
          <tr key={`${r.step}:${r.variant}`} className={clsx(r === best && "bg-success/5")}>
            <td className={clsx(td, "whitespace-nowrap font-medium text-ink")}>
              {r === best && <TrophyIcon size={13} className="mr-1 inline text-success" aria-label="Best" />}
              {r.step}{r.many ? ` · ${r.variant}` : ""}{r.disabled ? <span className="ml-1 text-xs font-normal text-sub">(off)</span> : null}
            </td>
            <td className={clsx(td, "min-w-[160px] text-ink")}>{r.subject || <span className="text-sub">(same thread)</span>}</td>
            <td className={clsx(td, "min-w-[220px] text-sub")}>{r.hook}</td>
            <td className={tdNum}>{num(r.sent)}</td>
            <td className={tdNum}>{num(r.replies)}</td>
            <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(rate(r.replies, r.sent))}<SmallSample sent={r.sent} /></td>
            <td className={tdNum}>{pct(rate(r.replies, allReplies))}</td>
            <td className={tdNum}>{num(r.auto_replies)}</td>
            <td className={tdNum}>{r.opened ? num(r.opened) : <span className="text-sub">—</span>}</td>
            <td className={tdNum}>{r.clicks ? num(r.clicks) : <span className="text-sub">—</span>}</td>
          </tr>
        ))}
      </FlushTable>
    </Panel>
  );
}

const yesNo = (v) => (v == null ? null : v ? "On" : "Off");

export function CampaignAnalysis({ id, campaigns, sequences, seqState, inbox, onBack, onAnalyse, toolbar }) {
  const c = campaigns.find((x) => x.id === id);
  const seq = sequences.find((x) => x.id === id);
  const name = c?.name || seq?.name;

  if (!c && !seq) {
    return (
      <React.Fragment>
        {toolbar}
        <Panel><EmptyState icon={AlertIcon} title="Campaign not found">
          It may have been deleted in Instantly. <button type="button" className="text-accent underline" onClick={onBack}>Back to all campaigns</button>
        </EmptyState></Panel>
      </React.Fragment>
    );
  }

  const sent = campaigns.filter((x) => x.sent > 0);
  const r = c ? ratesOf(c) : null;
  const all = ratesOf(totalOf(sent));
  const ranked = [...sent].filter((x) => base(x) >= MIN_SAMPLE).sort((a, b) => rate(b.replies, base(b)) - rate(a.replies, base(a)));
  const rank = c ? ranked.findIndex((x) => x.id === c.id) + 1 : 0;
  const s = seq?.settings || {};
  const compare = r && [
    ["Reply rate", r.reply, all.reply, false, "Replies per person contacted"],
    ["Interested rate", r.interested, all.interested, false, "Interested per person contacted"],
    ["Interested share of replies", r.interestedOfReplies, all.interestedOfReplies, false, ""],
    ["Automatic replies", r.auto, all.auto, true, "Out-of-office and other automatic answers"],
    ["Bounce rate", r.bounce, all.bounce, true, "Per email sent; above 2% hurts deliverability"],
    ["Unsubscribe rate", r.unsub, all.unsub, true, ""],
    ["Open rate", r.open, all.open, false, "Only when open tracking is on"],
  ];

  return (
    <React.Fragment>
      {toolbar}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn" onClick={onBack}><ArrowLeftIcon size={14} />All campaigns</button>
        <h2 className="text-lg font-semibold text-ink">{name}</h2>
        {c && <Badge tone={c.status === "Active" ? "good" : "neutral"}>{c.status}</Badge>}
        {rank > 0 && <span className="text-[13px] text-sub"><TrophyIcon size={13} className="mr-1 inline text-success" />#{rank} of {ranked.length} by reply rate</span>}
      </div>

      {c ? (
        <Section title="Every number" sub="Straight from Instantly. Rates are per person contacted, except bounces (per email sent).">
          <MetricGrid cols={5}>
            <MetricCard icon={UsersIcon} label="Leads" value={num(c.leads)} hint={`${num(c.completed)} finished every step`} />
            <MetricCard icon={SendIcon} label="People contacted" value={num(c.contacted)} hint={`${pct(r.reached)} of leads · ${r.perPerson ?? "—"} emails each`} />
            <MetricCard icon={MessageIcon} label="Replies" value={num(c.replies)} hint={`${pct(r.reply)} reply rate · all ${pct(all.reply)}`} tone={r.reply >= all.reply ? "good" : undefined} />
            <MetricCard icon={ThumbsUpIcon} label="Interested" value={num(c.positive)} hint={`${pct(r.interested)} of contacted · ${pct(r.interestedOfReplies)} of replies`} tone={c.positive ? "good" : undefined} />
            <MetricCard icon={BotIcon} label="Automatic replies" value={num(c.autoReplies)} hint={`${pct(r.auto)} of contacted`} />
            <MetricCard icon={MailXIcon} label="Bounces" value={num(c.bounces)} hint={`${pct(r.bounce)} of emails sent`} tone={r.bounce > 2 ? "bad" : undefined} />
            <MetricCard icon={BanIcon} label="Unsubscribed" value={num(c.unsubscribed)} hint={`${pct(r.unsub)} of contacted`} />
            <MetricCard icon={EyeIcon} label="Opened" value={c.opened ? num(c.opened) : "off"} hint={c.opened ? `${pct(r.open)} open rate` : "Open tracking is off"} />
            <MetricCard icon={MailIcon} label="Emails sent" value={num(c.sent)} hint={`${seq?.steps?.length ?? "?"} steps in the sequence`} />
            <MetricCard icon={TrophyIcon} label="Rank" value={rank ? `#${rank}` : "—"} hint={rank ? `of ${ranked.length} campaigns by reply rate` : `needs ${MIN_SAMPLE}+ people contacted`} />
          </MetricGrid>
        </Section>
      ) : (
        <Panel><EmptyState icon={AlertIcon} title="No numbers for this campaign yet">Instantly has no analytics for it, or the dashboard numbers are still loading.</EmptyState></Panel>
      )}

      {compare && (
        <Section title="Compared with all campaigns" sub={`Every campaign that has sent (${sent.length}) added together. Points = percentage points.`}>
          <Panel flush>
            <FlushTable cols={[["Measure"], ["This campaign", "right"], ["All campaigns", "right"], ["Difference", "right"]]}>
              {compare.map(([label, mine, theirs, lower, title]) => {
                const d = diff(mine, theirs, lower);
                return (
                  <tr key={label}>
                    <td className={clsx(td, "text-ink")} title={title}>{label}</td>
                    <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(mine)}</td>
                    <td className={tdNum}>{pct(theirs)}</td>
                    <td className={clsx(tdNum, d.tone)}>{d.text}</td>
                  </tr>
                );
              })}
            </FlushTable>
          </Panel>
        </Section>
      )}

      <Section title="Day by day" sub="The last 120 days, from the first day this campaign sent.">
        <Activity id={id} />
      </Section>

      <Section title="Replies" sub="Sorted by the Inbox. Change a reply's group there and it changes here too.">
        <ReplyBreakdown id={id} name={name} inbox={inbox} />
      </Section>

      {seqState === "loading" ? (
        <Section title="Steps and variants"><Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading the sequence" /></Panel></Section>
      ) : (
        <React.Fragment>
          <Section title="Steps and variants" sub="Which email in the sequence brings the replies.">
            <StepTable seq={seq} />
          </Section>
          <Section title="A/B tests" sub={`A winner needs ${MIN_SAMPLE}+ sends per variant and 95% confidence.`}>
            <Experiments campaigns={seq ? [seq] : []} onAnalyse={onAnalyse} showCampaign={false} />
          </Section>
          <Section title="Settings" sub="As set in Instantly.">
            <Panel>
              <KeyValues items={[
                ["Created", s.created ? String(s.created).slice(0, 10) : null],
                ["Sending inboxes", s.inboxes],
                ["Daily limit", s.daily_limit != null ? `${s.daily_limit} emails a day` : null],
                ["Sending days", s.days ? s.days.join(", ") : null],
                ["Sending hours", s.hours ? `${s.hours}${s.timezone ? ` (${s.timezone})` : ""}` : null],
                ["Stop when a lead replies", yesNo(s.stop_on_reply)],
                ["Open tracking", yesNo(s.open_tracking)],
                ["Link tracking", yesNo(s.link_tracking)],
                ["Plain text only", yesNo(s.text_only)],
              ]} />
            </Panel>
          </Section>
          <Section title="The full sequence" sub="Every email exactly as written, with its numbers.">
            <Panel><SequenceSteps campaign={seq} /></Panel>
          </Section>
        </React.Fragment>
      )}
    </React.Fragment>
  );
}
