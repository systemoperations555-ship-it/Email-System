import React from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle as AlertIcon,
  ChartColumn as ChartIcon,
  ChevronDown as ChevronDownIcon,
  ListOrdered as ListOrderedIcon,
  RefreshCw as RefreshIcon,
  Trophy as TrophyIcon,
} from "lucide-react";
import { Badge, EmptyState, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { Ds } from "../../lib/core.js";
import { useInstantly } from "../../lib/instantlyLive.js";
import { rate, useInbox, useSequences } from "../../lib/outreachLive.js";
import { CampaignAnalysis } from "./CampaignAnalysis.jsx";
import { CopyAnalysisDrawer } from "./CopyAnalysisDrawer.jsx";
import { DeliverabilityPage } from "./DeliverabilityPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";
import { Experiments, FlushTable, MIN_SAMPLE, SequenceSteps, SmallSample, num, pct, td, tdNum } from "./sequenceParts.jsx";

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

/** Every campaign with all its numbers, best reply rate first. */
function Leaderboard({ campaigns, onOpen }) {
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
      sub={`${best ? `${best.name} leads with ${best.replyRate}% replies from ${num(best.contacted || best.sent)} people. ` : ""}Click a campaign for its full analysis.`}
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
          <tr key={c.id} onClick={() => onOpen(c.id)} className={clsx("cursor-pointer transition-colors hover:bg-muted/60", c.id === best?.id && "bg-success/5")}>
            <td className={clsx(td, "min-w-[200px] font-medium text-ink")}>
              {c.id === best?.id && <TrophyIcon size={13} className="mr-1.5 inline text-success" aria-label="Best" />}
              <button type="button" className="text-left hover:text-accent hover:underline" onClick={(e) => { e.stopPropagation(); onOpen(c.id); }}>
                {i + 1}. {c.name}
              </button>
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
function CopyRow({ r, rank, best, onOpen }) {
  const [open, setOpen] = React.useState(false);
  return (
    <React.Fragment>
      <tr className={clsx(best && "bg-success/5")}>
        <td className={clsx(td, "num text-sub")}>{rank}</td>
        <td className={clsx(td, "min-w-[150px] text-sub")}>
          <button type="button" className="text-left hover:text-accent hover:underline" onClick={() => onOpen(r.campaignId)}>{r.campaign}</button>
          {r.variantCount > 1 ? ` · ${r.variant}` : ""}
        </td>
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
function CopyComparison({ rows, step, onOpen }) {
  const shown = rows.filter((r) => r.step === step && r.sent > 0).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0) || b.sent - a.sent);
  const bestKey = shown.find((r) => r.sent >= MIN_SAMPLE)?.key;
  if (!shown.length) return <Panel><EmptyState icon={ListOrderedIcon} title="Nothing sent at this step yet">Once a campaign sends this step, its copy and numbers appear here.</EmptyState></Panel>;
  return (
    <Panel flush title={step === 1 ? "First emails: subjects and opening lines" : `Step ${step} emails`}
      sub={`Every campaign's step ${step} copy ranked by reply rate. The opening line is the first sentence after the greeting.`}>
      <FlushTable cols={[["#"], ["Campaign"], ["Subject"], ["Opening line (hook)"], ["Sent", "right"], ["Replies", "right"], ["Reply %", "right"], ["Auto", "right"], [""]]}>
        {shown.map((r, i) => <CopyRow key={r.key} r={r} rank={i + 1} best={r.key === bestKey} onOpen={onOpen} />)}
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

/** One campaign's full sequence: every step, its wait, and each variant's complete email. */
function SequenceDetail({ campaigns, onOpen }) {
  const [id, setId] = React.useState("");
  const c = campaigns.find((x) => x.id === id) ?? campaigns[0];
  if (!c) return null;
  return (
    <Panel title="Read a sequence" sub="Every step of one campaign, with the full email and its numbers."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <select className="ctl !py-1 text-xs" value={c.id} onChange={(e) => setId(e.target.value)} aria-label="Campaign">
            {campaigns.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <button type="button" className="btn !py-1 !text-xs" onClick={() => onOpen(c.id)}><ChartIcon size={13} />Full analysis</button>
        </div>
      }>
      <SequenceSteps campaign={c} />
    </Panel>
  );
}

function SequencesBody({ toolbar }) {
  const seq = useSequences();
  const live = useInstantly();
  const inbox = useInbox();
  const [params, setParams] = useSearchParams();
  const openId = params.get("campaign") || "";
  const openCampaign = React.useCallback((id) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set("campaign", id);
      else next.delete("campaign");
      return next;
    });
    window.scrollTo({ top: 0 });
  }, [setParams]);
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
    campaignId: c.id,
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

  const analysis = <CopyAnalysisDrawer test={analysisTest} open={analysisOpen} onClose={() => setAnalysisOpen(false)} />;

  if (openId) {
    const name = live.campaigns.find((c) => c.id === openId)?.name || campaigns.find((c) => c.id === openId)?.name;
    const stillLoading = !name && (live.state === "loading" || seq.state === "loading");
    return (
      <React.Fragment>
        <PageHeader title={name ? `${name} · Campaign analysis` : "Campaign analysis"} />
        {stillLoading ? (
          <React.Fragment>
            {toolbar(refresh)}
            <Panel><div className="h-40 animate-pulse rounded-[10px] bg-muted motion-reduce:animate-none" aria-label="Reading the campaign" /></Panel>
          </React.Fragment>
        ) : (
          <CampaignAnalysis id={openId} campaigns={live.campaigns} sequences={campaigns} seqState={seq.state} inbox={inbox}
            onBack={() => openCampaign("")} onAnalyse={openAnalysis} toolbar={toolbar(refresh)} />
        )}
        {analysis}
      </React.Fragment>
    );
  }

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
            ? <Leaderboard campaigns={live.campaigns} onOpen={openCampaign} />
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
            <CopyComparison rows={rows} step={step} onOpen={openCampaign} />
          </Section>

          <Section title="Follow-ups" sub="Do the later steps earn their place? Reply rate and share of all replies per step.">
            <StepFunnel rows={rows} />
          </Section>

          <Section title="A/B tests" sub={`Steps that send more than one variant. A winner needs ${MIN_SAMPLE}+ sends per variant and 95% confidence.`}>
            <Experiments campaigns={campaigns} onAnalyse={openAnalysis} onOpenCampaign={openCampaign} />
          </Section>

          <Section title="Sequences">
            {campaigns.length ? <SequenceDetail campaigns={campaigns} onOpen={openCampaign} /> : <Panel><EmptyState icon={ListOrderedIcon} title="No sequences found">{seq.error || "Campaigns with steps appear here."}</EmptyState></Panel>}
          </Section>
        </React.Fragment>
      )}

      {analysis}
    </React.Fragment>
  );
}

export { SequencesPage };
export default SequencesPage;
