/*
  Copy analysis drawer for one A/B experiment on the Sequences page.
  All scoring lives in copyAnalysis.js; this file only lays the result out.
*/
import React from "react";
import clsx from "clsx";
import { AlertTriangle, Check, Copy, Mail, Trophy } from "lucide-react";
import { Badge, Drawer, ProvBadge, ScoreRing } from "../../components/ui.jsx";
import { compareVariants } from "./copyAnalysis.js";

const VARIANTS = ["A", "B"];

const CONFIDENCE_TONE = { High: "good", "Medium-high": "brand", Medium: "brand", Low: "warn", "Toss-up": "warn" };

/** Text with {{mergeTags}} shown as small chips. */
function MergeText({ text }) {
  const parts = String(text ?? "").split(/(\{\{\s*\w+\s*\}\})/g);
  return parts.map((part, i) => {
    const tag = part.match(/^\{\{\s*(\w+)\s*\}\}$/);
    if (!tag) return <React.Fragment key={i}>{part}</React.Fragment>;
    return (
      <span key={i} className="chip mx-px inline-flex items-center bg-accent/10 px-1.5 py-px align-baseline font-mono text-[11.5px] text-accent">
        {tag[1]}
      </span>
    );
  });
}

/** Copies text to the clipboard and confirms for a moment. */
function CopyButton({ text, label = "Copy" }) {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <button type="button" className="btn shrink-0 !py-1 !text-xs" onClick={copy} aria-live="polite">
      {copied ? <Check size={13} className="text-success" /> : <Copy size={13} />}
      {copied ? "Copied" : label}
    </button>
  );
}

function Heading({ children, aside }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h3 className="text-[15px] font-semibold text-ink">{children}</h3>
      {aside}
    </div>
  );
}

function VerdictHeader({ result, test }) {
  const { winner, analyses, confidence, why, evidence } = result;
  return (
    <div className="rounded-2xl bg-muted/60 p-4">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-2">
            <Trophy size={16} className="text-accent" aria-hidden="true" />
            <span className="text-[17px] font-semibold text-ink">Variant {winner} is likely to perform better</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-sub">
            <Badge tone={CONFIDENCE_TONE[confidence] ?? "neutral"}>{confidence} confidence</Badge>
            <span>{test.status}</span>
            {test.metrics && <span>· {test.n} sends</span>}
          </div>
        </div>
        <div className="flex items-center gap-4">
          {VARIANTS.map((v) => (
            <div key={v} className="flex flex-col items-center gap-1">
              <ScoreRing score={analyses[v].overall} size={58} label={`Variant ${v} overall`} />
              <span className={clsx("text-xs", v === winner ? "font-semibold text-ink" : "text-sub")}>Variant {v}</span>
            </div>
          ))}
        </div>
      </div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-ink">{why}</p>
      {result.reasons.length > 0 && (
        <ul className="mt-2.5 space-y-1">
          {result.reasons.map((reason) => (
            <li key={reason} className="flex items-start gap-2 text-[12.5px] leading-snug text-sub">
              <Check size={13} className="mt-0.5 shrink-0 text-success" aria-hidden="true" />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-sub"><span className="font-medium text-ink">Evidence:</span> {evidence}</p>
    </div>
  );
}

function EmailPreview({ name, variant, isWinner }) {
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line/70 bg-muted/30">
      <div className="space-y-1 border-b border-line/60 px-3.5 py-2.5 text-[12.5px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-ink">Variant {name}</span>
          {isWinner && <Badge tone="good">Predicted winner</Badge>}
        </div>
        {variant.sender && <div className="truncate text-sub" title={variant.sender}>From {variant.sender}</div>}
        <div className="flex items-start gap-1.5 text-ink">
          <Mail size={13} className="mt-0.5 shrink-0 text-sub" aria-hidden="true" />
          <span className="font-medium"><MergeText text={variant.subject} /></span>
        </div>
      </div>
      <div className="whitespace-pre-line px-3.5 py-3 text-[13px] leading-relaxed text-ink">
        <MergeText text={variant.body} />
      </div>
    </div>
  );
}

function ScoreCell({ cell, better }) {
  return (
    <td className={clsx("px-3 py-2.5 align-top", better && "bg-success-soft")}>
      <div className="flex items-baseline gap-0.5">
        <span className={clsx("num text-[15px] font-semibold", better ? "text-success" : "text-ink")}>{cell.score}</span>
        <span className="text-xs text-sub">/10</span>
      </div>
      <div className="mt-0.5 text-xs leading-snug text-sub">{cell.note}</div>
    </td>
  );
}

function DimensionTable({ rows }) {
  return (
    <div className="overflow-x-auto scroll-thin rounded-xl border border-line/70">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-line bg-muted/45 text-left text-xs text-sub">
            <th className="h-9 w-[150px] px-3 font-semibold">Dimension</th>
            <th className="h-9 px-3 font-semibold">Variant A</th>
            <th className="h-9 px-3 font-semibold">Variant B</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" className="px-3 py-2.5 text-left align-top font-medium text-ink">{row.label}</th>
              <ScoreCell cell={row.A} better={row.better === "A"} />
              <ScoreCell cell={row.B} better={row.better === "B"} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PointList({ items, tone }) {
  if (!items.length) return <p className="text-[13px] text-sub">{tone === "good" ? "No clear strengths found." : "No notable weaknesses found."}</p>;
  const Icon = tone === "good" ? Check : AlertTriangle;
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2 text-[13px] leading-snug text-ink">
          <Icon size={14} className={clsx("mt-0.5 shrink-0", tone === "good" ? "text-success" : "text-warning")} aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function StrengthsWeaknesses({ analyses }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {VARIANTS.map((v) => (
        <div key={v} className="min-w-0 rounded-xl bg-muted/40 p-3.5">
          <div className="mb-2 text-[13px] font-semibold text-ink">Variant {v}</div>
          <div className="mb-1.5 text-xs font-medium text-sub">Strengths</div>
          <PointList items={analyses[v].strengths} tone="good" />
          <div className="mb-1.5 mt-3 text-xs font-medium text-sub">Weaknesses</div>
          <PointList items={analyses[v].weaknesses} tone="warn" />
        </div>
      ))}
    </div>
  );
}

function Recommendations({ items }) {
  return (
    <ol className="divide-y divide-line">
      {items.map((item, index) => (
        <li key={item.title} className="flex gap-3 py-3 first:pt-0 last:pb-0">
          <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent">{index + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold text-ink">{item.title}</div>
            <p className="mt-0.5 text-[13px] leading-snug text-sub">{item.detail}</p>
            {item.suggestion && (
              <div className="mt-2 flex items-start gap-2 rounded-lg bg-muted/60 px-3 py-2">
                <p className="min-w-0 flex-1 text-[13px] leading-relaxed text-ink"><MergeText text={item.suggestion} /></p>
                <CopyButton text={item.suggestion} />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

const formatSeconds = (seconds) => (seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`);

function ReadabilityStats({ analyses }) {
  const columns = [
    ["Words", (s) => s.words],
    ["Sentences", (s) => s.sentences],
    ["Avg sentence", (s) => `${s.avgSentence} words`],
    ["Reading ease", (s) => `${s.readingEase}/100`],
    ["Read time", (s) => formatSeconds(s.readSeconds)],
  ];
  return (
    <div className="overflow-x-auto scroll-thin rounded-xl border border-line/70">
      <table className="w-full min-w-[520px] text-sm">
        <thead>
          <tr className="border-b border-line bg-muted/45 text-xs text-sub">
            <th className="h-9 px-3 text-left font-semibold">Variant</th>
            {columns.map(([label]) => <th key={label} className="h-9 px-3 text-right font-semibold">{label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {VARIANTS.map((v) => (
            <tr key={v}>
              <th scope="row" className="px-3 py-2 text-left font-medium text-ink">{v}</th>
              {columns.map(([label, read]) => <td key={label} className="num whitespace-nowrap px-3 py-2 text-right text-ink">{read(analyses[v].stats)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line/60 px-3 py-2 text-xs text-sub">Body copy only, greeting and signature excluded. Reading ease is a Flesch estimate: 60+ reads easily on a phone.</p>
    </div>
  );
}

/**
 * Wide drawer with the full copy analysis of an experiment's A and B variants.
 * Render it always; `open` controls visibility so the close animation plays.
 */
export function CopyAnalysisDrawer({ test, open, onClose }) {
  const result = React.useMemo(() => (test?.variants ? compareVariants(test) : null), [test]);

  return (
    <Drawer
      open={open && !!result}
      onClose={onClose}
      width={760}
      title="Copy analysis"
      sub={test?.name}
      footer={(close) => (
        <>
          <span className="mr-auto flex items-center gap-1.5 text-xs text-sub">
            <ProvBadge prov="estimate" compact /> Heuristic read of the copy, not a send result.
          </span>
          <button type="button" className="btn" onClick={close}>Close</button>
        </>
      )}
    >
      {() => (
        <div className="space-y-7">
          <VerdictHeader result={result} test={test} />

          <section>
            <Heading>Variants</Heading>
            <div className="grid gap-3 sm:grid-cols-2">
              {VARIANTS.map((v) => <EmailPreview key={v} name={v} variant={test.variants[v]} isWinner={v === result.winner} />)}
            </div>
          </section>

          <section>
            <Heading aside={<ProvBadge prov="estimate" />}>Scores by dimension</Heading>
            <DimensionTable rows={result.rows} />
          </section>

          <section>
            <Heading>Strengths and weaknesses</Heading>
            <StrengthsWeaknesses analyses={result.analyses} />
          </section>

          <section>
            <Heading>Recommended changes</Heading>
            <Recommendations items={result.recommendations} />
          </section>

          <section>
            <Heading>Readability</Heading>
            <ReadabilityStats analyses={result.analyses} />
          </section>
        </div>
      )}
    </Drawer>
  );
}

export default CopyAnalysisDrawer;
