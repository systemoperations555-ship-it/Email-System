import React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import {
  AlertTriangle as AlertIcon,
  ChevronDown as ChevronDownIcon,
  FlaskConical as FlaskConicalIcon,
  ListOrdered as ListOrderedIcon,
  RefreshCw as RefreshIcon,
  Sparkles,
  Trophy as TrophyIcon,
} from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { Ds } from "../../lib/core.js";
import { useInstantly } from "../../lib/instantlyLive.js";
import { rate, useSequences } from "../../lib/outreachLive.js";
import { CopyAnalysisDrawer } from "./CopyAnalysisDrawer.jsx";
import { DeliverabilityPage } from "./DeliverabilityPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";

/** Fewer sends than this and a reply rate says little; such rows are marked "small sample". */
const MIN_SAMPLE = 100;

/** Edge-to-edge table for a flush Panel. cols: [label, align, title] */
function FlushTable({ cols, children }) {
  return (
    <div className="overflow-x-auto scroll-thin border-t border-line/60">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-sub">
            {cols.map(([label, align, title], i) => (
              <th key={i} title={title} className={clsx("h-10 whitespace-nowrap px-4 font-medium", align === "right" && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

const td = "px-4 py-3 align-top";
const tdNum = "px-4 py-3 text-right num whitespace-nowrap align-top";
const pct = (v) => (v == null ? "—" : `${v}%`);
const num = (v) => (v ? v.toLocaleString() : "0");

/** Normal CDF (Abramowitz–Stegun), for the two-proportion test. */
function phi(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/** Confidence (0–100) that two reply rates really differ. */
export function confidence(r1, n1, r2, n2) {
  if (!n1 || !n2) return 0;
  const p = (r1 + r2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return 0;
  const z = Math.abs(r1 / n1 - r2 / n2) / se;
  return Math.max(0, Math.min(99.9, Math.round((2 * phi(z) - 1) * 1000) / 10));
}

const TABS = [{ id: "sequences", label: "Sequences & A/B" }, { id: "deliverability", label: "Deliverability" }];

/** Sequences & A/B, with Deliverability as a second tab (?tab=deliverability). */
function SequencesPage() {
  const [tab, setTab] = useTabParam(["sequences", "deliverability"], "sequences");
  const toolbar = (actions) => <SectionTabs tabs={TABS} value={tab} onChange={setTab} actions={actions} />;
  if (tab === "deliverability") {
    return (
      <React.Fragment>
        <PageHeader title="Deliverability" />
        <DeliverabilityPage embedded toolbar={toolbar} />
      </React.Fragment>
    );
  }
  return <SequencesBody toolbar={toolbar} />;
}

function SmallSample({ sent }) {
  return sent < MIN_SAMPLE ? <span className="ml-1 text-[11px] text-sub" title={`Under ${MIN_SAMPLE} sends: too few to judge`}>small sample</span> : null;
}

/** Every campaign with all its numbers, best reply rate first. */
function Leaderboard({ campaigns }) {
  const [sort, setSort] = React.useState("replyRate");
  const rows = campaigns
    .filter((c) => c.sent > 0)
    .map((c) => ({
      ...c,
      replyRate: rate(c.replies, c.contacted || c.sent),
      interestRate: rate(c.positive, c.contacted || c.sent),
      bounceRate: rate(c.bounces, c.sent),
      openRate: c.opened ? rate(c.opened, c.contacted || c.sent) : null,
    }))
    .sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || b.sent - a.sent);
  const best = rows.find((r) => (r.contacted || r.sent) >= MIN_SAMPLE);
  const SORTS = [["replyRate", "Reply rate"], ["interestRate", "Interested rate"], ["sent", "Emails sent"], ["bounceRate", "Bounce rate"]];
  return (
    <Panel
      flush
      title="Which campaign performed best"
      sub={best ? `${best.name} leads with ${best.replyRate}% replies from ${num(best.contacted || best.sent)} people.` : "Every campaign that has sent, with all its numbers."}
      action={
        <select className="ctl !py-1 text-xs" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort campaigns by">
          {SORTS.map(([k, l]) => <option key={k} value={k}>Sort: {l}</option>)}
        </select>
      }
    >
      <FlushTable cols={[
        ["Campaign"], ["Status"], ["Leads", "right"], ["Contacted", "right"], ["Sent", "right"],
        ["Opened", "right", "Only counted when open tracking is on"], ["Replies", "right", "People who answered (not automatic replies)"],
        ["Reply %", "right", "Replies per person contacted"], ["Auto-replies", "right"], ["Interested", "right", "Marked interested (opportunities) in Instantly"],
        ["Interested %", "right"], ["Bounces", "right"], ["Bounce %", "right"], ["Unsubscribed", "right"],
      ]}>
        {rows.map((c, i) => (
          <tr key={c.id} className={clsx(c.id === best?.id && "bg-success/5")}>
            <td className={clsx(td, "min-w-[200px] font-medium text-ink")}>
              {c.id === best?.id && <TrophyIcon size={13} className="mr-1.5 inline text-success" aria-label="Best" />}
              {i + 1}. {c.name}
            </td>
            <td className={td}><Badge tone={c.status === "Active" ? "good" : "neutral"}>{c.status}</Badge></td>
            <td className={tdNum}>{num(c.leads)}</td>
            <td className={tdNum}>{num(c.contacted)}</td>
            <td className={tdNum}>{num(c.sent)}</td>
            <td className={tdNum}>{c.opened ? `${num(c.opened)} (${pct(c.openRate)})` : <span className="text-sub">off</span>}</td>
            <td className={tdNum}>{num(c.replies)}</td>
            <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(c.replyRate)}<SmallSample sent={c.contacted || c.sent} /></td>
            <td className={tdNum}>{num(c.autoReplies)}</td>
            <td className={tdNum}>{num(c.positive)}</td>
            <td className={tdNum}>{pct(c.interestRate)}</td>
            <td className={tdNum}>{num(c.bounces)}</td>
            <td className={clsx(tdNum, c.bounceRate > 2 && "text-danger")}>{pct(c.bounceRate)}</td>
            <td className={tdNum}>{num(c.unsubscribed)}</td>
          </tr>
        ))}
      </FlushTable>
    </Panel>
  );
}

/** One row that opens to show the full email. */
function CopyRow({ r, rank, best }) {
  const [open, setOpen] = React.useState(false);
  return (
    <React.Fragment>
      <tr className={clsx(best && "bg-success/5")}>
        <td className={clsx(td, "num text-sub")}>{rank}</td>
        <td className={clsx(td, "min-w-[150px] text-sub")}>{r.campaign}{r.variantCount > 1 ? ` · ${r.variant}` : ""}</td>
        <td className={clsx(td, "min-w-[180px] font-medium text-ink")}>{r.subject || <span className="text-sub">(same thread)</span>}</td>
        <td className={clsx(td, "min-w-[260px] text-ink")}>{r.hook}</td>
        <td className={tdNum}>{num(r.sent)}</td>
        <td className={tdNum}>{num(r.replies)}</td>
        <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(r.rate)}<SmallSample sent={r.sent} /></td>
        <td className={tdNum}>{num(r.auto_replies)}</td>
        <td className={clsx(td, "text-right")}>
          <button type="button" className="btn !px-2 !py-1 !text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide" : "Body"}<ChevronDownIcon size={12} className={clsx("transition-transform motion-reduce:transition-none", open && "rotate-180")} />
          </button>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={9} className="bg-muted/40 px-4 py-3">
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{r.body || "(empty)"}</p>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}

/** Subjects, opening lines and bodies of one step number, across every campaign, best reply rate first. */
function CopyComparison({ rows, step }) {
  const shown = rows.filter((r) => r.step === step && r.sent > 0).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0) || b.sent - a.sent);
  const bestKey = shown.find((r) => r.sent >= MIN_SAMPLE)?.key;
  if (!shown.length) return <Panel><EmptyState icon={ListOrderedIcon} title="Nothing sent at this step yet">Once a campaign sends this step, its copy and numbers appear here.</EmptyState></Panel>;
  return (
    <Panel flush title={step === 1 ? "First emails: subjects and opening lines" : `Step ${step} emails`}
      sub={`Every campaign's step ${step} copy ranked by reply rate. The opening line is the first sentence after the greeting.`}>
      <FlushTable cols={[["#"], ["Campaign"], ["Subject"], ["Opening line (hook)"], ["Sent", "right"], ["Replies", "right"], ["Reply %", "right"], ["Auto", "right"], [""]]}>
        {shown.map((r, i) => <CopyRow key={r.key} r={r} rank={i + 1} best={r.key === bestKey} />)}
      </FlushTable>
    </Panel>
  );
}

/** Reply rate by step number, all campaigns together: how much the follow-ups add. */
function StepFunnel({ rows }) {
  const chart = Ds();
  const steps = {};
  for (const r of rows) {
    const s = (steps[r.step] ||= { step: r.step, sent: 0, replies: 0, auto: 0, campaigns: new Set() });
    s.sent += r.sent;
    s.replies += r.replies;
    s.auto += r.auto_replies;
    if (r.sent) s.campaigns.add(r.campaign);
  }
  const data = Object.values(steps).filter((s) => s.sent).sort((a, b) => a.step - b.step).map((s) => ({ ...s, rate: rate(s.replies, s.sent) ?? 0 }));
  const allReplies = data.reduce((t, s) => t + s.replies, 0);
  if (!data.length) return null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.2fr_1fr]">
      <Panel flush title="Follow-up steps" sub="Every campaign together. Share = how many of all replies came from that step.">
        <FlushTable cols={[["Step"], ["Campaigns", "right"], ["Sent", "right"], ["Replies", "right"], ["Reply %", "right"], ["Share of replies", "right"], ["Auto-replies", "right"]]}>
          {data.map((s) => (
            <tr key={s.step}>
              <td className={clsx(td, "font-medium text-ink")}>{s.step === 1 ? "1 · first email" : `${s.step} · follow-up ${s.step - 1}`}</td>
              <td className={tdNum}>{s.campaigns.size}</td>
              <td className={tdNum}>{num(s.sent)}</td>
              <td className={tdNum}>{num(s.replies)}</td>
              <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(s.rate)}</td>
              <td className={tdNum}>{pct(rate(s.replies, allReplies))}</td>
              <td className={tdNum}>{num(s.auto)}</td>
            </tr>
          ))}
        </FlushTable>
      </Panel>
      <Panel title="Reply rate by step" sub="Replies per email sent at each step">
        <div className="h-60">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ left: -18, top: 8 }}>
              <CartesianGrid stroke={chart.grid} vertical={false} />
              <XAxis dataKey="step" {...chart.axis} tickFormatter={(t) => `Step ${t}`} />
              <YAxis {...chart.axis} unit="%" allowDecimals />
              <Tooltip {...chart.tooltip} formatter={(v, _n, p) => [`${v}% (${p.payload.replies} of ${p.payload.sent.toLocaleString()})`, "Reply rate"]} labelFormatter={(l) => `Step ${l}`} />
              <Bar isAnimationActive={false} name="Reply %" dataKey="rate" fill={chart.s1} radius={[4, 4, 0, 0]} maxBarSize={48} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
}

/** Steps that send two or more variants: the A/B tests, with the leader and how sure the result is. */
function Experiments({ campaigns, onAnalyse }) {
  const tests = [];
  for (const c of campaigns) {
    for (const s of c.steps) {
      const live = s.variants.filter((v) => !v.disabled || v.sent);
      if (live.length < 2) continue;
      const ranked = [...live].sort((a, b) => (b.sent ? b.replies / b.sent : 0) - (a.sent ? a.replies / a.sent : 0));
      const [lead, next] = ranked;
      const conf = confidence(lead.replies, lead.sent, next.replies, next.sent);
      const enough = live.every((v) => v.sent >= MIN_SAMPLE);
      tests.push({ key: `${c.id}:${s.step}`, campaign: c.name, step: s.step, variants: live, lead, next, conf, enough });
    }
  }
  if (!tests.length) {
    return <Panel><EmptyState icon={FlaskConicalIcon} title="No A/B tests running">When a step sends two or more variants in Instantly, the variants are compared here.</EmptyState></Panel>;
  }
  return (
    <div className="space-y-4">
      {tests.map((t) => {
        const verdict = !t.lead.sent ? "Not sent yet"
          : !t.enough ? `Too early: each variant needs ${MIN_SAMPLE}+ sends`
            : t.conf >= 95 ? `Variant ${t.lead.variant} wins (${t.conf}% confidence)`
              : `Variant ${t.lead.variant} leads, not yet certain (${t.conf}% confidence)`;
        const analyse = () => onAnalyse({
          name: `${t.campaign} · step ${t.step}: ${t.lead.variant} vs ${t.next.variant}`,
          status: t.conf >= 95 && t.enough ? "Concluded" : "Running",
          n: t.lead.sent + t.next.sent,
          variants: { A: { subject: t.lead.subject, body: t.lead.body }, B: { subject: t.next.subject, body: t.next.body } },
          metrics: { A: { rate: rate(t.lead.replies, t.lead.sent) }, B: { rate: rate(t.next.replies, t.next.sent) }, confidence: t.conf, label: "reply rate" },
        });
        return (
          <Panel key={t.key} flush title={`${t.campaign} · step ${t.step}`} sub={verdict}
            action={<button type="button" className="btn whitespace-nowrap !py-1 !text-xs" onClick={analyse}><Sparkles size={13} />Copy analysis</button>}>
            <FlushTable cols={[["Variant"], ["Subject"], ["Opening line"], ["Sent", "right"], ["Replies", "right"], ["Reply %", "right"], ["Auto", "right"]]}>
              {t.variants.map((v) => (
                <tr key={v.variant} className={clsx(v === t.lead && t.lead.sent && "bg-success/5")}>
                  <td className={clsx(td, "font-semibold text-ink")}>{v.variant}{v.disabled && <span className="ml-1 text-xs font-normal text-sub">(off)</span>}</td>
                  <td className={clsx(td, "min-w-[180px] text-ink")}>{v.subject || <span className="text-sub">(same thread)</span>}</td>
                  <td className={clsx(td, "min-w-[240px] text-sub")}>{v.hook}</td>
                  <td className={tdNum}>{num(v.sent)}</td>
                  <td className={tdNum}>{num(v.replies)}</td>
                  <td className={clsx(tdNum, "font-semibold text-ink")}>{pct(rate(v.replies, v.sent))}</td>
                  <td className={tdNum}>{num(v.auto_replies)}</td>
                </tr>
              ))}
            </FlushTable>
          </Panel>
        );
      })}
    </div>
  );
}

/** One campaign's full sequence: every step, its wait, and each variant's complete email. */
function SequenceDetail({ campaigns }) {
  const [id, setId] = React.useState("");
  const c = campaigns.find((x) => x.id === id) ?? campaigns[0];
  if (!c) return null;
  return (
    <Panel title="Read a sequence" sub="Every step of one campaign, with the full email and its numbers."
      action={
        <select className="ctl !py-1 text-xs" value={c.id} onChange={(e) => setId(e.target.value)} aria-label="Campaign">
          {campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      }>
      <ol className="space-y-4">
        {c.steps.map((s) => (
          <li key={s.step} className="rounded-[12px] border border-line p-4">
            <div className="mb-2 flex flex-wrap items-baseline gap-x-3 text-[13px]">
              <span className="font-semibold text-ink">Step {s.step}</span>
              <span className="text-sub">{s.step === 1 ? "first email" : `sent ${s.delay ?? "?"} ${s.delay_unit} after the previous step`}</span>
            </div>
            <div className={clsx("grid gap-3", s.variants.length > 1 && "md:grid-cols-2")}>
              {s.variants.map((v) => (
                <div key={v.variant} className="rounded-[10px] bg-muted/50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sub">
                    <span>{s.variants.length > 1 ? `Variant ${v.variant}` : "Email"}{v.disabled ? " (off)" : ""}</span>
                    <span className="num">{num(v.sent)} sent · {num(v.replies)} replies · {pct(rate(v.replies, v.sent))}</span>
                  </div>
                  <div className="mt-1.5 text-[13px] font-medium text-ink">{v.subject || "(same thread)"}</div>
                  <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{v.body || "(empty)"}</p>
                </div>
              ))}
            </div>
          </li>
        ))}
        {!c.steps.length && <li className="text-sm text-sub">This campaign has no steps.</li>}
      </ol>
    </Panel>
  );
}

function SequencesBody({ toolbar }) {
  const seq = useSequences();
  const live = useInstantly();
  const [step, setStep] = React.useState(1);
  const [analysisTest, setAnalysisTest] = React.useState(null);
  const [analysisOpen, setAnalysisOpen] = React.useState(false);
  const openAnalysis = (test) => { setAnalysisTest(test); setAnalysisOpen(true); };

  const campaigns = seq.data?.campaigns ?? [];
  // One row per variant of every step of every campaign.
  const rows = React.useMemo(() => campaigns.flatMap((c) => c.steps.flatMap((s) => s.variants.map((v) => ({
    ...v,
    key: `${c.id}:${s.step}:${v.variant}`,
    campaign: c.name,
    step: s.step,
    variantCount: s.variants.length,
    rate: rate(v.replies, v.sent),
  })))), [campaigns]);
  const maxStep = rows.reduce((m, r) => (r.sent ? Math.max(m, r.step) : m), 1);

  const refresh = (
    <button type="button" className="btn" onClick={() => { seq.reload(true); live.reload(); }} disabled={seq.busy} title="Read Instantly again now">
      <RefreshIcon size={14} className={clsx(seq.busy && "animate-spin motion-reduce:animate-none")} />{seq.busy ? "Refreshing…" : "Refresh"}
    </button>
  );

  return (
    <React.Fragment>
      <PageHeader title="Sequences & A/B tests" />
      {toolbar(refresh)}

      {seq.error && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-[10px] border border-warning/30 bg-warning/5 px-3 py-2 text-[13px] text-ink">
          <AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />
          <span>{seq.data ? "Couldn't refresh, showing the last copy: " : "Couldn't read the sequences: "}{seq.error}</span>
        </div>
      )}

      <Section title="Campaigns compared" sub="Every statistic Instantly keeps, per campaign. Sorted by reply rate; small samples are marked.">
        {live.state === "loading" && !live.campaigns.length
          ? <Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" /></Panel>
          : live.campaigns.some((c) => c.sent)
            ? <Leaderboard campaigns={live.campaigns} />
            : <Panel><EmptyState icon={ListOrderedIcon} title="No campaign has sent yet">{live.error || "Numbers appear once a campaign starts sending."}</EmptyState></Panel>}
      </Section>

      {seq.state === "loading" ? (
        <Section title="Messaging compared"><Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading every campaign's sequence" /></Panel></Section>
      ) : (
        <React.Fragment>
          <Section title="Messaging compared" sub="Subjects, opening lines (hooks) and bodies from every campaign, ranked by the replies they got.">
            <div className="mb-3 flex flex-wrap gap-1.5" role="tablist" aria-label="Step">
              {Array.from({ length: maxStep }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" role="tab" aria-selected={step === n} onClick={() => setStep(n)}
                  className={clsx("btn !py-1 !text-xs", step === n && "!border-accent !text-accent")}>
                  {n === 1 ? "Step 1 · first email" : `Step ${n}`}
                </button>
              ))}
            </div>
            <CopyComparison rows={rows} step={step} />
          </Section>

          <Section title="Follow-ups" sub="Do the later steps earn their place? Reply rate and share of all replies per step.">
            <StepFunnel rows={rows} />
          </Section>

          <Section title="A/B tests" sub={`Steps that send more than one variant. A winner needs ${MIN_SAMPLE}+ sends per variant and 95% confidence.`}>
            <Experiments campaigns={campaigns} onAnalyse={openAnalysis} />
          </Section>

          <Section title="Sequences">
            {campaigns.length ? <SequenceDetail campaigns={campaigns} /> : <Panel><EmptyState icon={ListOrderedIcon} title="No sequences found">{seq.error || "Campaigns with steps appear here."}</EmptyState></Panel>}
          </Section>
        </React.Fragment>
      )}

      <CopyAnalysisDrawer test={analysisTest} open={analysisOpen} onClose={() => setAnalysisOpen(false)} />
    </React.Fragment>
  );
}

export { SequencesPage };
export default SequencesPage;
