// Pieces shared by the Sequences & A/B overview and one campaign's analysis:
// table helpers, the A/B significance test, the A/B test panels and a campaign's full sequence.
import React from "react";
import clsx from "clsx";
import { FlaskConical as FlaskConicalIcon, Sparkles } from "lucide-react";
import { EmptyState, Panel } from "../../components/ui.jsx";
import { rate } from "../../lib/outreachLive.js";

/** Fewer sends than this and a reply rate says little; such rows are marked "small sample". */
export const MIN_SAMPLE = 100;

export const td = "px-4 py-3 align-top";
export const tdNum = "px-4 py-3 text-right num whitespace-nowrap align-top";
export const pct = (v) => (v == null ? "—" : `${v}%`);
export const num = (v) => (v ? v.toLocaleString() : "0");

/** Edge-to-edge table for a flush Panel. cols: [label, align, title] */
export function FlushTable({ cols, children }) {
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

export function SmallSample({ sent }) {
  return sent < MIN_SAMPLE ? <span className="ml-1 text-[11px] text-sub" title={`Under ${MIN_SAMPLE} sends: too few to judge`}>small sample</span> : null;
}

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

/** Steps that send two or more variants: the A/B tests, with the leader and how sure the result is. */
export function Experiments({ campaigns, onAnalyse, onOpenCampaign, showCampaign = true }) {
  const tests = [];
  for (const c of campaigns) {
    for (const s of c.steps) {
      const live = s.variants.filter((v) => !v.disabled || v.sent);
      if (live.length < 2) continue;
      const ranked = [...live].sort((a, b) => (b.sent ? b.replies / b.sent : 0) - (a.sent ? a.replies / a.sent : 0));
      const [lead, next] = ranked;
      const conf = confidence(lead.replies, lead.sent, next.replies, next.sent);
      const enough = live.every((v) => v.sent >= MIN_SAMPLE);
      tests.push({ key: `${c.id}:${s.step}`, id: c.id, campaign: c.name, step: s.step, variants: live, lead, next, conf, enough });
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
        const title = showCampaign ? `${t.campaign} · step ${t.step}` : `Step ${t.step}`;
        return (
          <Panel key={t.key} flush
            title={onOpenCampaign && showCampaign
              ? <button type="button" className="text-left hover:text-accent hover:underline" onClick={() => onOpenCampaign(t.id)}>{title}</button>
              : title}
            sub={verdict}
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

/** How long after the previous step a step goes out. Instantly keeps the wait on the step before. */
export function waitBefore(steps, i) {
  if (i === 0) return "first email";
  const prev = steps[i - 1];
  if (prev?.delay == null) return "follow-up";
  const unit = String(prev.delay_unit || "days").replace(/s$/, "");
  return `${prev.delay} ${unit}${prev.delay === 1 ? "" : "s"} after step ${i}`;
}

/** One campaign's full sequence: every step, its wait, and each variant's complete email with its numbers. */
export function SequenceSteps({ campaign }) {
  const steps = campaign?.steps ?? [];
  if (!steps.length) return <p className="text-sm text-sub">This campaign has no steps.</p>;
  return (
    <ol className="space-y-4">
      {steps.map((s, i) => (
        <li key={s.step} className="rounded-[12px] border border-line p-4">
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3 text-[13px]">
            <span className="font-semibold text-ink">Step {s.step}</span>
            <span className="text-sub">{waitBefore(steps, i)}</span>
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
    </ol>
  );
}
