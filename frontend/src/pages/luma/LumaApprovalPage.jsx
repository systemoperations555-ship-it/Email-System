import React from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowRightLeft as ArrowRightLeftIcon,
  CalendarDays as CalendarDaysIcon,
  Check as CheckIcon,
  CircleCheck as CircleCheckIcon,
  CircleHelp as CircleHelpIcon,
  CircleX as CircleXIcon,
  Clock as ClockIcon,
  ExternalLink as ExternalLinkIcon,
  FileText as FileTextIcon,
  Image as ImageIcon,
  Info as InfoIcon,
  Lightbulb as LightbulbIcon,
  Link2 as LinkIcon,
  LoaderCircle as LoaderCircleIcon,
  Mail as MailIcon,
  Megaphone as MegaphoneIcon,
  MessageSquare as MessageSquareIcon,
  Minus as MinusIcon,
  Pencil as PencilIcon,
  RefreshCw as RefreshCwIcon,
  Send as SendIcon,
  ShieldCheck as ShieldCheckIcon,
  TriangleAlert as TriangleAlertIcon,
  UserCheck as UserCheckIcon,
  UserRound as UserRoundIcon,
  X as XIcon,
} from "lucide-react";
import {
  Badge,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  FilterBar,
  Field,
  FormField,
  KeyValues,
  PageHeader,
  ProvBadge,
  ScoreBadge,
  ScoreRing,
  Segmented,
  Select,
  StatStrip,
} from "../../components/ui.jsx";
import { $L, To } from "../../data/seed.js";
import { PreviousAttendance } from "./PreviousAttendance.jsx";
import { Dh, Lj, Mg, Yr, Zj, dn, el, kn, mt, ot, pl, pt, wP, yt, fl } from "../../lib/core.js";

const yz = {
  "Pre-revenue": [0, 0],
  "Under $100k": [1, 99999],
  "$100k–$1M": [100000, 999999],
  "$1M–$10M": [1000000, 10000000],
  "$10M+": [10000001, Infinity]
};

const bz = {
  None: [0, 0],
  "Under $250k": [1, 249999],
  "$250k–$1M": [250000, 999999],
  "$1M–$20M": [1000000, 20000000],
  "$20M+": [20000001, Infinity]
};

const vo = e => Object.fromEntries(e.sections.flatMap(t => t.fields.map(n => [n.label, n.value.trim()])));

const oo = e => e >= 1000000 ? `$${e / 1000000}M` : `$${Math.round(e / 1000)}k`;

function wz(e, t) {
  var j;
  const n = vo(e);
  const r = yt[e.eventId];
  const a = [];
  const s = [];
  const o = [];
  const l = [];
  const c = [];
  const u = n["Type of attendee"];
  const d = n["Company name"];
  const f = n.Email;
  const p = n["What does your company do?"];
  const h = f.split("@")[1] ?? "";
  const v = T => T.toLowerCase();
  const m = t.blacklist.find(T => v(d).includes(v(T)) || v(h) === v(T) || v(n["Company website"]).includes(v(T)));
  if (m) {
    s.push({
      text: `“${m}” is on the blacklist.`,
      field: m === d ? "Company name" : "Company website",
      criterion: "Q1 · Blacklist (Business Settings)"
    });
  }
  if (/\b(we )?(organi[sz]e|host|run)\b.*\b(events?|pitch nights?|networking)\b/i.test(p)) {
    s.push({
      text: `They describe running their own events: “${p}”`,
      field: "What does your company do?",
      criterion: "Q1 · Event organizers are not admitted"
    });
  }
  const y = t.competitorsOfPartners.find(T => v(d).includes(v(T)));
  if (y) {
    s.push({
      text: `${d} is a competitor of an annual partner (${y}).`,
      field: "Company name",
      criterion: "Competitor rule (25 Nov): competitors of partners are waitlisted or declined"
    });
  }
  if (u === "Investor") {
    c.push({
      text: "Registered as an investor, so they go to Marian for investor verification instead of the founder screen.",
      field: "Type of attendee",
      criterion: "Q5 · Investor flag"
    });
    if (p) {
      l.push({
        text: `Thesis given: “${p}”`,
        field: "What does your company do?",
        criterion: "Investor profile"
      });
    }
  }
  if (!d) {
    a.push({
      text: "Company name is blank.",
      field: "Company name",
      criterion: "Required field"
    });
  }
  if (t.requireWebsite && !n["Company website"]) {
    a.push({
      text: "No company website, so the product cannot be checked.",
      field: "Company website",
      criterion: "Website required (Business Settings)"
    });
  }
  if (t.requireLinkedIn && !n["LinkedIn profile"]) {
    a.push({
      text: "No LinkedIn profile, so their role cannot be verified.",
      field: "LinkedIn profile",
      criterion: "LinkedIn required (Business Settings)"
    });
  }
  if (u !== "Investor" && p.split(/\s+/).filter(Boolean).length < 4) {
    a.push({
      text: p ? `Description is too short to judge: “${p}”` : "No description of what the company does.",
      field: "What does your company do?",
      criterion: "Q2 needs a clear product description"
    });
  }
  if (u !== "Investor") {
    if (u === "Founder") {
      l.push({
        text: "Registered as a founder.",
        field: "Type of attendee",
        criterion: "Q2 · Founder"
      });
    } else {
      s.push({
        text: `Registered as “${u}”, not as a founder.`,
        field: "Type of attendee",
        criterion: "Q2 · The room is for founders (and verified investors)"
      });
    }
    const T = n["Product or service business?"];
    if (T === "Service" && !t.allowServiceBusinesses) {
      s.push({
        text: "Answered “Service” business.",
        field: "Product or service business?",
        criterion: "Q2 · Product companies only (service businesses not allowed in Business Settings)"
      });
    } else if (T === "Product" || T === "Both") {
      l.push({
        text: `Answered “${T}” business.`,
        field: "Product or service business?",
        criterion: "Q2 · Product company"
      });
    }
    const E = n["Job title"];
    if (u === "Founder" && E && !/(founder|ceo|cto|coo|owner)/i.test(E)) {
      o.push({
        text: `Job title “${E}” is not a founder title, although they registered as a founder.`,
        field: "Job title",
        criterion: "Q2 · Founder role should match title"
      });
    }
    const A = yz[n["Annual revenue"]];
    const O = bz[n["Total capital raised"]];
    if (!A && !O) {
      a.push({
        text: "Neither annual revenue nor capital raised was answered, so the tier cannot be set.",
        field: "Annual revenue / Total capital raised",
        criterion: "Q3 · Tier needs revenue or raised"
      });
    } else {
      const L = (z, H, re) => !!z && z[0] >= H && z[1] <= re;
      const K = L(A, t.bullseyeRevenueMin, t.bullseyeRevenueMax);
      const I = L(O, t.bullseyeRaisedMin, t.bullseyeRaisedMax);
      const X = A && A[0] > t.bullseyeRevenueMax || O && O[0] > t.bullseyeRaisedMax;
      const J = (!A || A[1] < t.minRevenue) && (!O || O[1] < t.minRaised);
      if (K || I) {
        l.push({
          text: `Bullseye tier: ${K ? `revenue ${n["Annual revenue"]}` : ""}${K && I ? " and " : ""}${I ? `raised ${n["Total capital raised"]}` : ""}.`,
          field: K ? "Annual revenue" : "Total capital raised",
          criterion: `Q3 · Bullseye = revenue ${oo(t.bullseyeRevenueMin)}–${oo(t.bullseyeRevenueMax)} or raised ${oo(t.bullseyeRaisedMin)}–${oo(t.bullseyeRaisedMax)}`
        });
      }
      if (X && !K && !I) {
        s.push({
          text: `Above the bullseye band (${[A && A[0] > t.bullseyeRevenueMax ? `revenue ${n["Annual revenue"]}` : "", O && O[0] > t.bullseyeRaisedMax ? `raised ${n["Total capital raised"]}` : ""].filter(Boolean).join(", ")}). Too large for this room; a possible sponsor prospect.`,
          field: "Annual revenue",
          criterion: `Q3 · Too Large: above ${oo(t.bullseyeRevenueMax)} revenue or ${oo(t.bullseyeRaisedMax)} raised`
        });
      } else if (J) {
        s.push({
          text: `Below the minimum: revenue ${n["Annual revenue"] || "not given"}, raised ${n["Total capital raised"] || "not given"}.`,
          field: "Annual revenue",
          criterion: `Q3 · Too Small: under ${oo(t.minRevenue)} revenue and under ${oo(t.minRaised)} raised`
        });
      } else if (!K && !I) {
        o.push({
          text: `On the board but below bullseye (revenue ${n["Annual revenue"] || "—"}, raised ${n["Total capital raised"] || "—"}).`,
          field: "Annual revenue",
          criterion: "Q3 · On the board: approve if the room has space"
        });
      }
    }
    if (n.Stage && /public/i.test(n.Stage)) {
      s.push({
        text: "Company stage is “Public”.",
        field: "Stage",
        criterion: "Q3 · Seed to Series B founders"
      });
    }
  }
  const x = /(meet founders who need|connect with founders about their|looking for clients|sell(ing)? to founders|need financial help|happy to sponsor)/i;
  const b = `${p} ${n["Anything else we should know?"]}`;
  if (x.test(b)) {
    o.push({
      text: `Their answers suggest they are coming to sell to founders: “${(((j = b.match(/[^.]*?(meet founders who need|connect with founders about their|looking for clients|sell(ing)? to founders|need financial help|happy to sponsor)[^.]*/i)) == null ? undefined : j[0]) ?? "").trim()}”`,
      field: "What does your company do? / Anything else",
      criterion: "Q4 · Would they hurt the room? Vendors go to the sponsor team"
    });
  }
  const g = n["Where are you based?"];
  if (r != null && r.city && g) {
    const E = {
      "Salt Lake City": /(UT|Utah)\b/i,
      "New York": /\b(NY|NJ|CT|New York|Brooklyn)\b/i,
      Boston: /\b(MA|Boston|Cambridge)\b/i,
      "San Francisco": /\b(CA|San Francisco|SF)\b/i
    }[r.city];
    if (E && !E.test(g)) {
      o.push({
        text: `Based in ${g}; the event is in ${r.city}.`,
        field: "Where are you based?",
        criterion: "Local founders are prioritised"
      });
    } else if (E) {
      l.push({
        text: `Based in ${g}, inside the ${r.city} area.`,
        field: "Where are you based?",
        criterion: "Local to the event"
      });
    }
  }
  const w = ["Interested in a demo of Forecastr (financial modeling)?", "Want to hear about Ramp (corporate cards)?"].filter(T => n[T] === "Yes");
  if (w.length) {
    c.push({
      text: `Said yes to sponsor question${w.length > 1 ? "s" : ""}: ${w.map(T => T.includes("Forecastr") ? "Forecastr" : "Ramp").join(", ")}. Add to the sponsor intro list.`,
      criterion: "Q6 · Sponsor interest"
    });
  }
  const k = m ? "Decline (blacklist)" : u === "Investor" ? "Investor flag" : s.length ? "Waitlist" : a.length || o.length ? "Patty to review" : "Approve";
  const N = n["Full name"].split(" ")[0];
  const S = k === "Approve" ? `${N} meets every criterion: a founder of a product company in the bullseye tier${l.some(T => T.criterion === "Local to the event") ? ", based locally" : ""}.` : k === "Investor flag" ? `${N} registered as an investor. The founder criteria don't apply; Marian verifies investors before approval.` : k === "Decline (blacklist)" ? `${N}'s company is on the blacklist, which is the only case where F&F declines.` : k === "Waitlist" ? `${N} does not meet ${s.length} written criteri${s.length === 1 ? "on" : "a"}${a.length ? ` and left ${a.length} required answer${a.length > 1 ? "s" : ""} blank` : ""}. F&F never declines for this, so the recommendation is the waitlist.` : `${N} meets the written criteria${a.length ? ` but left ${a.length} required answer${a.length > 1 ? "s" : ""} blank` : ""}${o.length ? `${a.length ? " and has" : " but has"} ${o.length} point${o.length > 1 ? "s" : ""} that need a person's judgment` : ""}. Patty makes the call.`;
  const _ = [...a.map(T => `Provide: ${T.field}`), ...s.filter(T => /Too Small/.test(T.criterion)).map(() => "Re-apply once revenue or funding reaches the minimum, or join an on-the-board event."), ...s.filter(T => /Too Large/.test(T.criterion)).map(() => "Better fit as a sponsor or speaker: route to the partnerships team."), ...o.filter(T => /Founder role/.test(T.criterion)).map(() => "Confirm they are a founder (LinkedIn) or invite the actual founder.")];
  return {
    decision: k,
    missing: a,
    failed: s,
    subjective: o,
    meets: l,
    routing: c,
    summary: S,
    improve: _
  };
}

const PP = {
  Approve: "good",
  Waitlist: "warn",
  "Patty to review": "brand",
  "Investor flag": "neutral",
  "Decline (blacklist)": "bad"
};

const kz = e => mt("guestDecisions", e.id, e);

const Pk = {
  approved: "Approved",
  waitlisted: "Waitlisted",
  sent_to_patty: "Sent to Patty",
  investor_flagged: "Sent to Marian",
  declined: "Declined"
};

function sNe() {
  const e = Mg();
  return Zj.filter(t => !e.byId[t.id]).length;
}

/* ================================================================ */
/* Shared presentation helpers (also used by the Blasts page)        */
/* ================================================================ */

/** Fill merge fields with a sample recipient so the preview reads like the real message. */
export const fillMerge = (text, sender) =>
  (text ?? "")
    .replace(/\{\s*\{\s*firstName\s*\}\s*\}/g, "Maya")
    .replace(/\{\s*\{\s*sendingAccountFirstName\s*\}\s*\}/g, (sender ?? "").split(" ")[0] || "F&F");

const URL_RE = /(https?:\/\/[^\s)]+|(?<![\w./])(?:luma\.com|lu\.ma)\/[^\s)]+)/gi;

/** Plain text with links rendered the way an email client shows them. */
function Linkified({ text }) {
  const parts = (text ?? "").split(URL_RE);
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part.startsWith("http") ? part : `https://${part}`} target="_blank" rel="noreferrer" className="text-accent underline decoration-accent/30 underline-offset-2 break-all">
        {part}
      </a>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );
}

/** Short verdict for a 0–10 approval score. Same thresholds as the scorer. */
export function scoreVerdict(score) {
  if (score == null) return { text: "Not scored yet", tone: "text-sub" };
  if (score >= 8) return { text: "Ready to approve", tone: "text-success" };
  if (score >= 6) return { text: "Good, with fixes worth making", tone: "text-warning" };
  return { text: "Needs work before it goes out", tone: "text-danger" };
}

const barColor = (s) => (s >= 8 ? "var(--success)" : s >= 6 ? "var(--warning)" : "var(--danger)");

/**
 * The approval score block: ring out of 10, verdict, summary, the five
 * criteria with their reasons, and suggested edits.
 */
export function ScoreSummary({ score, action, note }) {
  const overall = score?.overall ?? null;
  const verdict = scoreVerdict(overall);
  const summary = score?.summary?.replace(/Rule - based/g, "Rule-based");
  return (
    <section aria-label="Approval score" className="rounded-2xl bg-muted/60 p-4">
      <div className="flex items-center gap-4">
        <ScoreRing score={overall} size={84} stroke={7} label="Approval score" />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-medium text-sub">Approval score</div>
          <div className={clsx("text-[17px] font-semibold leading-snug", verdict.tone)}>{verdict.text}</div>
          {summary && <p className="text-[13px] text-sub mt-0.5 line-clamp-3" title={summary}>{summary}</p>}
        </div>
        {action && <div className="shrink-0 self-start">{action}</div>}
      </div>

      <ul className="mt-4 divide-y divide-line">
        {$L.map((c) => {
          const crit = score?.criteria?.find((x) => x.key === c.key);
          return (
            <li key={c.key} className="py-2.5 first:pt-0 last:pb-0" title={c.q}>
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="font-medium text-ink">{c.label}</span>
                <span className="num font-semibold text-ink">
                  {crit ? crit.score.toFixed(1) : "–"}
                  <span className="text-sub font-normal">/10</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-muted mt-1.5 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${(crit?.score ?? 0) * 10}%`, background: crit ? barColor(crit.score) : "transparent" }}
                />
              </div>
              {crit?.why && <p className="text-[12px] text-sub mt-1">{crit.why}</p>}
            </li>
          );
        })}
      </ul>

      {score && (
        <p className="text-[11.5px] text-sub mt-3">
          {score.method === "claude" ? "Scored by Claude" : "Rule-based score (Claude unavailable)"} · {dn(score.scoredAt)}
        </p>
      )}
      {note && (
        <p className="text-[11.5px] text-sub mt-1 flex gap-1">
          <InfoIcon size={12} className="shrink-0 mt-0.5" />
          {note}
        </p>
      )}

      {!!score?.suggestions?.length && (
        <div className="mt-4 rounded-xl bg-panel/70 p-3.5">
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink mb-1.5">
            <LightbulbIcon size={13} className="text-warning" />
            Suggested edits
          </div>
          <ul className="space-y-1 text-[13px]">
            {score.suggestions.map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 rounded-full bg-sub shrink-0" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The event card Luma attaches to every blast. Luma supplies the cover image. */
function EventCard({ event }) {
  if (!event) return null;
  return (
    <div className="mt-4 rounded-xl border border-line overflow-hidden">
      <div className="h-28 bg-muted/70 flex flex-col items-center justify-center gap-1 text-sub">
        <ImageIcon size={20} strokeWidth={1.6} aria-hidden="true" />
        <span className="text-[11.5px]">Event cover from Luma</span>
      </div>
      <div className="px-4 py-3 flex items-center gap-3">
        <span className="h-10 w-10 rounded-[10px] bg-accent/10 text-accent flex items-center justify-center shrink-0" aria-hidden="true">
          <CalendarDaysIcon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-ink truncate" title={ot(event.name)}>{ot(event.name)}</div>
          <div className="text-[12px] text-sub truncate">
            {Lj(event)}
            {event.city ? ` · ${event.city}` : ""}
          </div>
        </div>
        {event.url && (
          <a href={event.url} target="_blank" rel="noreferrer" className="btn !h-8 !px-2.5 !text-xs shrink-0">
            View event <ExternalLinkIcon size={12} />
          </a>
        )}
      </div>
    </div>
  );
}

const CHANNEL = {
  Blast: { label: "Luma blast", icon: MegaphoneIcon },
  "Inbox reply": { label: "Email reply from the Luma inbox", icon: MailIcon },
  "LinkedIn reply": { label: "LinkedIn message", icon: MessageSquareIcon },
  "Follow-up": { label: "Follow-up message", icon: SendIcon },
};

/** Message preview styled like the message the recipient will receive. */
export function MessagePreview({ type, subject, body, sender, event, to }) {
  const channel = CHANNEL[type] ?? CHANNEL["Follow-up"];
  const Icon = channel.icon;
  const isLinkedIn = type === "LinkedIn reply";
  const filledSubject = fillMerge(subject, sender);
  const filledBody = fillMerge(body, sender);
  return (
    <div className="rounded-2xl border border-line bg-panel overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-line text-[12px] text-sub">
        <Icon size={13} aria-hidden="true" />
        <span className="font-medium">{channel.label}</span>
        {to && <span className="ml-auto truncate" title={to}>To: {to}</span>}
      </div>
      <div className="p-4">
        {isLinkedIn ? (
          <>
            {filledSubject && <div className="text-[12px] text-sub mb-2">{filledSubject}</div>}
            <div className="max-w-[92%] rounded-2xl rounded-tl-md bg-muted px-4 py-3 text-[14px] leading-relaxed whitespace-pre-wrap break-words">
              <Linkified text={filledBody} />
            </div>
          </>
        ) : (
          <>
            {filledSubject && <h4 className="text-[16px] font-semibold leading-snug text-ink mb-3">{filledSubject}</h4>}
            <div className="text-[14px] leading-relaxed whitespace-pre-wrap break-words text-ink">
              <Linkified text={filledBody} />
            </div>
          </>
        )}
        {type === "Blast" && <EventCard event={event} />}
      </div>
      <div className="px-4 py-2 border-t border-line text-[11.5px] text-sub">
        Merge fields shown with a sample recipient (Maya).{type === "Blast" ? " Luma adds the event card and the unsubscribe link." : ""}
      </div>
    </div>
  );
}

/** Vertical activity timeline. */
export function History({ log }) {
  if (!log?.length) return <p className="text-[13px] text-sub">No activity yet.</p>;
  return (
    <ol className="relative space-y-3 pl-5 before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-line">
      {log.map((entry, i) => (
        <li key={i} className="relative text-[13px]">
          <span className="absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full border-2 border-panel bg-accent/70" aria-hidden="true" />
          <span className="font-medium capitalize text-ink">{entry.action}</span> <span className="text-sub">by</span> {entry.by}
          <div className="text-[12px] text-sub">
            {dn(entry.at)}
            {entry.note ? ` · ${entry.note}` : ""}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Small heading used inside drawers. */
export function DrawerBlock({ title, action, children, className }) {
  return (
    <section className={clsx("mt-6 first:mt-0", className)}>
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="text-[14px] font-semibold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/* ================================================================ */
/* Guest registrations                                               */
/* ================================================================ */

const CHECK_GROUPS = [
  { q: "Q1", label: "Not blacklisted, not an event organiser", emptyClear: true },
  { q: "Q2", label: "Founder of a product company" },
  { q: "Q3", label: "Revenue or funding in the right tier" },
  { q: "Q4", label: "Good for the room, not there to sell", emptyClear: true },
  { q: "Q5", label: "Investor flag" },
  { q: "Q6", label: "Sponsor interest" },
  { q: "other", label: "Other checks" },
];

const CHECK_STATUS = {
  fail: { icon: CircleXIcon, tone: "text-danger", label: "Does not meet" },
  missing: { icon: TriangleAlertIcon, tone: "text-warning", label: "Missing answer" },
  judge: { icon: CircleHelpIcon, tone: "text-accent", label: "Judgment call" },
  route: { icon: ArrowRightLeftIcon, tone: "text-sub", label: "Routing" },
  pass: { icon: CircleCheckIcon, tone: "text-success", label: "Meets" },
  clear: { icon: CircleCheckIcon, tone: "text-success", label: "Nothing flagged" },
  na: { icon: MinusIcon, tone: "text-sub", label: "Not applicable" },
};
const STATUS_ORDER = ["fail", "missing", "judge", "route", "pass"];

/** Every check from the evaluation, tagged with its status and Q-group. */
function buildChecklist(ev) {
  const items = [
    ...ev.failed.map((x) => ({ ...x, status: "fail" })),
    ...ev.missing.map((x) => ({ ...x, status: "missing" })),
    ...ev.subjective.map((x) => ({ ...x, status: "judge" })),
    ...ev.routing.map((x) => ({ ...x, status: "route" })),
    ...ev.meets.map((x) => ({ ...x, status: "pass" })),
  ];
  return CHECK_GROUPS.map((g) => {
    const list = items.filter((x) => {
      const m = /^Q(\d)/.exec(x.criterion ?? "");
      return g.q === "other" ? !m : m && `Q${m[1]}` === g.q;
    });
    const status = list.length ? STATUS_ORDER.find((s) => list.some((x) => x.status === s)) : g.emptyClear ? "clear" : "na";
    return { ...g, items: list, status };
  }).filter((g) => g.q !== "other" || g.items.length);
}

/**
 * Criteria fit out of 10: the share of checks that passed among the checks that
 * produced a result. Investors are not scored (the founder screen does not apply).
 */
function criteriaFit(ev) {
  if (ev.decision === "Investor flag") return null;
  const total = ev.meets.length + ev.failed.length + ev.missing.length + ev.subjective.length;
  if (!total) return null;
  return Math.round((ev.meets.length / total) * 100) / 10;
}

const initials = (name) =>
  (name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

function Avatar({ name, size = 44 }) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-full bg-accent/10 text-accent font-semibold shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials(name) || <UserRoundIcon size={size * 0.45} />}
    </span>
  );
}

function GuestDrawer({ row, open, onClose }) {
  const { s: sub, ev } = row;
  const user = kn();
  const recorded = Mg().byId[sub.id];
  const [confirm, setConfirm] = React.useState(null);
  const event = yt[sub.eventId];
  const answers = vo(sub);
  const name = answers["Full name"];
  const fit = criteriaFit(ev);
  const checklist = buildChecklist(ev);

  const record = async (decision) => {
    await kz({ id: sub.id, decision, by: user, at: new Date().toISOString() });
    setConfirm(null);
  };

  const referenced = (label) =>
    [...ev.missing, ...ev.failed, ...ev.subjective].some((h) => h.field?.split(" / ").some((m) => label.startsWith(m)) || h.field === label);

  const header = (
    <div className="flex items-center gap-3.5 min-w-0">
      <Avatar name={name} />
      <div className="min-w-0">
        <h2 className="text-[17px] font-semibold leading-snug text-ink truncate" title={name}>{name}</h2>
        <div className="text-[13px] text-sub truncate">
          {answers["Job title"]}
          {answers["Company name"] ? `, ${answers["Company name"]}` : ""}
        </div>
        <div className="text-[12px] text-sub truncate mt-0.5">
          {event ? ot(event.name) : sub.eventId} · submitted {dn(sub.submittedAt)}
        </div>
      </div>
    </div>
  );

  const footer = (close) =>
    recorded ? (
      <>
        <span className="text-[13px] text-sub mr-auto self-center">
          Recorded: <b className="text-ink">{Pk[recorded.decision]}</b> by {recorded.by} · {dn(recorded.at)}. Apply it in Luma.
        </span>
        <button className="btn" onClick={close}>Close</button>
      </>
    ) : (
      <>
        {ev.decision === "Decline (blacklist)" && (
          <button className="btn" onClick={() => setConfirm("declined")}>
            <CircleXIcon size={14} />
            Decline
          </button>
        )}
        {ev.decision === "Investor flag" ? (
          <button className="btn-primary" onClick={() => setConfirm("investor_flagged")}>
            <SendIcon size={14} />
            Send to Marian
          </button>
        ) : (
          <>
            <button className="btn" onClick={() => setConfirm("sent_to_patty")} id="g-patty">
              <CircleHelpIcon size={14} />
              Send to Patty
            </button>
            <button className="btn" onClick={() => setConfirm("waitlisted")} id="g-waitlist">
              <ClockIcon size={14} />
              Waitlist
            </button>
            <button className="btn-primary" onClick={() => setConfirm("approved")} id="g-approve">
              <UserCheckIcon size={14} />
              Approve
            </button>
          </>
        )}
      </>
    );

  return (
    <>
      <Drawer open={open} onClose={onClose} title={name} header={header} width={620} footer={footer}>
        {/* Recommendation */}
        <section data-section="assessment" className="rounded-2xl bg-muted/60 p-4">
          <div className="flex items-center gap-4">
            <ScoreRing score={fit} size={84} stroke={7} label="Criteria fit" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] font-medium text-sub">Recommendation</span>
                <ProvBadge prov="sample" compact />
              </div>
              <div className="mt-1">
                <Badge tone={PP[ev.decision]}>{ev.decision}</Badge>
              </div>
              <p className="text-[13px] text-sub mt-1.5">
                {fit == null
                  ? "Not scored: the founder criteria don't apply to this registration."
                  : `Criteria fit ${fit}/10: ${ev.meets.length} of ${ev.meets.length + ev.failed.length + ev.missing.length + ev.subjective.length} checks passed.`}
              </p>
            </div>
          </div>
          <p className="text-[14px] text-ink mt-3.5 leading-relaxed">{ev.summary}</p>
          <div className="grid grid-cols-3 gap-2 mt-3.5">
            {[
              ["Missing information", ev.missing.length, "text-warning"],
              ["Failed requirements", ev.failed.length, "text-danger"],
              ["Judgment calls", ev.subjective.length, "text-accent"],
            ].map(([label, count, tone]) => (
              <div className="rounded-xl bg-panel/70 px-3 py-2.5" key={label}>
                <div className={clsx("text-[20px] leading-6 font-semibold num", count ? tone : "text-sub")}>{count}</div>
                <div className="text-[11.5px] text-sub mt-0.5">{label}</div>
              </div>
            ))}
          </div>
          {ev.improve.length > 0 && (
            <div className="mt-3.5">
              <div className="text-[12px] font-semibold text-sub mb-1">What would need to change</div>
              <ul className="text-[13px] space-y-1">
                {ev.improve.map((p, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="mt-[7px] h-1 w-1 rounded-full bg-sub shrink-0" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Previous event attendance (verified check-ins only), with a show/hide switch */}
        <PreviousAttendance guest={sub} event={event} />

        {/* Criteria checklist */}
        <DrawerBlock title="Approval criteria">
          <p className="text-[12px] text-sub mb-3 flex gap-1.5">
            <InfoIcon size={12} className="shrink-0 mt-0.5" />
            <span>
              Every point comes from a submitted answer checked against the approval criteria in{" "}
              <Link to="/settings/business" className="text-accent">Business Settings</Link>. Nothing is inferred beyond what they wrote.
            </span>
          </p>
          <ol className="rounded-2xl border border-line divide-y divide-line overflow-hidden" data-section="reasoning">
            {checklist.map((g) => {
              const st = CHECK_STATUS[g.status];
              const Icon = st.icon;
              return (
                <li key={g.q} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Icon size={18} className={clsx("shrink-0", st.tone, g.status === "clear" && "opacity-70")} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-ink">
                        {g.q !== "other" && <span className="text-sub num mr-1.5">{g.q}</span>}
                        {g.label}
                      </div>
                    </div>
                    <span className={clsx("text-[12px] font-medium shrink-0", st.tone)}>{st.label}</span>
                  </div>
                  {g.items.length > 0 && (
                    <ul className="mt-2 ml-[30px] space-y-1.5">
                      {g.items.map((it, i) => {
                        const ist = CHECK_STATUS[it.status];
                        const ItemIcon = ist.icon;
                        return (
                          <li key={i} className="flex gap-2 text-[13px]">
                            <ItemIcon size={13} className={clsx("shrink-0 mt-[3px]", ist.tone)} aria-label={ist.label} />
                            <div className="min-w-0">
                              <div className="text-ink">{it.text}</div>
                              <div className="text-[11.5px] text-sub">
                                {it.field ? (
                                  <>
                                    Field: <b className="font-medium">{it.field}</b> ·{" "}
                                  </>
                                ) : null}
                                Rule: {it.criterion}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </DrawerBlock>

        {/* Answers */}
        <DrawerBlock
          title="Their answers"
          action={
            event && (
              <a href={event.url} target="_blank" rel="noreferrer" className="text-[12px] text-accent inline-flex items-center gap-1">
                Open event in Luma <ExternalLinkIcon size={11} />
              </a>
            )
          }
        >
          <p className="text-[12px] text-sub mb-3" data-section="submission">
            Every answer exactly as submitted. Highlighted answers are referenced above. Luma status:{" "}
            {sub.lumaStatus === "waitlist" ? "Waitlist" : "Pending approval"}.
          </p>
          <div className="space-y-3">
            {sub.sections.map((section) => (
              <div className="rounded-2xl border border-line overflow-hidden" key={section.title}>
                <div className="px-4 py-2 bg-muted/60 text-[12px] font-semibold text-sub">{section.title}</div>
                <dl className="divide-y divide-line">
                  {section.fields.map((field) => (
                    <div
                      className={clsx("grid grid-cols-[minmax(0,40%)_1fr] gap-3 px-4 py-2.5 text-[13px]", referenced(field.label) && "bg-warning-soft")}
                      key={field.label}
                    >
                      <dt className="text-sub">{field.label}</dt>
                      <dd className={clsx("break-words whitespace-pre-wrap", !field.value && "text-sub italic")}>{field.value || "No answer"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </DrawerBlock>
      </Drawer>
      {confirm && (
        <ConfirmDialog
          title={`${Pk[confirm]}: ${name}?`}
          body={
            <>
              This records the decision for the team. Make the same change in Luma. The dashboard never changes Luma statuses, and approved guests are never moved back.
            </>
          }
          confirm="Record decision"
          danger={confirm === "declined"}
          onCancel={() => setConfirm(null)}
          onConfirm={() => record(confirm)}
        />
      )}
    </>
  );
}

function IssueSummary({ ev }) {
  const total = ev.missing.length + ev.failed.length + ev.subjective.length;
  if (!total) return <span className="text-[12px] text-success inline-flex items-center gap-1"><CheckIcon size={12} />None</span>;
  return (
    <span className="text-[12px] whitespace-nowrap inline-flex gap-2">
      {ev.missing.length > 0 && <span className="text-warning">{ev.missing.length} missing</span>}
      {ev.failed.length > 0 && <span className="text-danger">{ev.failed.length} failed</span>}
      {ev.subjective.length > 0 && <span className="text-accent">{ev.subjective.length} to judge</span>}
    </span>
  );
}

function GuestQueue() {
  const { settings } = wP();
  const decisions = Mg();
  const [show, setShow] = React.useState("pending");
  const [eventFilter, setEventFilter] = React.useState("all");
  const [recFilter, setRecFilter] = React.useState("all");
  const [selectedId, setSelectedId] = React.useState(null);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const rows = React.useMemo(
    () => Zj.map((s) => ({ id: s.id, s, ev: wz(s, settings), dec: decisions.byId[s.id] })).map((r) => ({ ...r, fit: criteriaFit(r.ev) })),
    [settings, decisions.byId],
  );
  const pending = rows.filter((r) => !r.dec);
  const decided = rows.filter((r) => r.dec);
  const visible = (show === "pending" ? pending : decided).filter(
    (r) => (eventFilter === "all" || r.s.eventId === eventFilter) && (recFilter === "all" || r.ev.decision === recFilter),
  );
  const countRec = (k) => pending.filter((r) => r.ev.decision === k).length;
  const selected = rows.find((r) => r.id === selectedId);
  const events = Array.from(new Set(rows.map((r) => r.s.eventId))).map((id) => yt[id]).filter(Boolean);
  const toggleRec = (k) => setRecFilter((cur) => (cur === k ? "all" : k));

  const cols = [
    {
      key: "name",
      label: "Guest",
      sort: (r) => vo(r.s)["Full name"],
      render: (r) => {
        const a = vo(r.s);
        return (
          <div className="flex items-center gap-3 min-w-[200px]">
            <Avatar name={a["Full name"]} size={32} />
            <div className="min-w-0">
              <div className="font-semibold text-ink truncate">{a["Full name"]}</div>
              <div className="text-[12px] text-sub truncate max-w-[240px]" title={`${a["Job title"]}${a["Company name"] ? ` · ${a["Company name"]}` : ""}`}>
                {a["Job title"]}
                {a["Company name"] ? ` · ${a["Company name"]}` : ""}
              </div>
            </div>
          </div>
        );
      },
    },
    {
      key: "event",
      label: "Event",
      sort: (r) => r.s.eventId,
      render: (r) => <span className="whitespace-nowrap text-sub">{ot(yt[r.s.eventId]?.name ?? r.s.eventId)}</span>,
    },
    { key: "type", label: "Attendee type", render: (r) => <span className="whitespace-nowrap">{vo(r.s)["Type of attendee"]}</span> },
    {
      key: "rev",
      label: "Revenue",
      render: (r) => <span className="whitespace-nowrap">{vo(r.s)["Annual revenue"] || <span className="text-sub italic">No answer</span>}</span>,
    },
    {
      key: "raised",
      label: "Raised",
      render: (r) => <span className="whitespace-nowrap">{vo(r.s)["Total capital raised"] || <span className="text-sub italic">No answer</span>}</span>,
    },
    { key: "at", label: "Submitted", sort: (r) => r.s.submittedAt, render: (r) => <span className="whitespace-nowrap text-sub">{dn(r.s.submittedAt)}</span> },
    {
      key: "issues",
      label: "Issues",
      sort: (r) => r.ev.missing.length + r.ev.failed.length + r.ev.subjective.length,
      render: (r) => <IssueSummary ev={r.ev} />,
    },
    { key: "fit", label: "Fit", sort: (r) => r.fit ?? -1, render: (r) => <ScoreBadge score={r.fit ?? undefined} /> },
    {
      key: "rec",
      label: show === "pending" ? "Recommendation" : "Decision",
      sort: (r) => r.ev.decision,
      render: (r) =>
        r.dec ? <Badge tone="neutral">{Pk[r.dec.decision]}</Badge> : <Badge tone={PP[r.ev.decision]}>{r.ev.decision}</Badge>,
    },
  ];

  return (
    <>
      <StatStrip
        prov="sample"
        items={[
          { label: "Guests waiting", value: pending.length, tone: pending.length ? "warn" : "good" },
          { label: "Recommended approve", value: countRec("Approve"), tone: "good", onClick: () => toggleRec("Approve"), active: recFilter === "Approve" },
          { label: "Waitlist", value: countRec("Waitlist"), onClick: () => toggleRec("Waitlist"), active: recFilter === "Waitlist" },
          { label: "Patty to review", value: countRec("Patty to review"), onClick: () => toggleRec("Patty to review"), active: recFilter === "Patty to review" },
          { label: "Investor flags", value: countRec("Investor flag"), onClick: () => toggleRec("Investor flag"), active: recFilter === "Investor flag" },
          { label: "Blacklist", value: countRec("Decline (blacklist)"), tone: countRec("Decline (blacklist)") ? "bad" : undefined },
        ]}
      />
      <FilterBar
        onClear={() => {
          setEventFilter("all");
          setRecFilter("all");
        }}
        active={eventFilter !== "all" || recFilter !== "all"}
      >
        <Field label="Show">
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "pending", label: "Waiting", count: pending.length },
              { value: "decided", label: "Decided", count: decided.length },
            ]}
          />
        </Field>
        <Field label="Event">
          <Select
            label="Event"
            value={eventFilter}
            onChange={setEventFilter}
            options={[{ value: "all", label: "All events" }, ...events.map((e) => ({ value: e.id, label: ot(e.name) }))]}
          />
        </Field>
        <Field label="Recommendation">
          <Select
            label="Recommendation"
            value={recFilter}
            onChange={setRecFilter}
            options={[{ value: "all", label: "All" }, "Approve", "Waitlist", "Patty to review", "Investor flag", "Decline (blacklist)"]}
          />
        </Field>
      </FilterBar>
      <DataTable
        id="guest-table"
        rows={visible}
        cols={cols}
        search={(r) => JSON.stringify(vo(r.s))}
        searchPlaceholder="Search any answer"
        onRow={(r) => {
          setSelectedId(r.id);
          setDrawerOpen(true);
        }}
        initialSort={{ key: "at", dir: "asc" }}
        rowClass={(r) => (drawerOpen && r.id === selectedId ? "bg-accent/5" : undefined)}
        empty={
          <EmptyState icon={ShieldCheckIcon} title={show === "pending" ? "No guests waiting" : "No decisions yet"}>
            {show === "pending" ? "New Luma registrations appear here with a criteria breakdown." : undefined}
          </EmptyState>
        }
      />
      <p className="text-[11.5px] text-sub mt-3 flex items-center gap-1.5">
        <ProvBadge prov="sample" />
        Submissions are sample people on real upcoming events until the Luma connector supplies real registration answers. Recommendations follow the criteria in
        Settings → Business Settings and never change Luma.
      </p>
      {selected && <GuestDrawer key={selected.id} row={selected} open={drawerOpen} onClose={() => setDrawerOpen(false)} />}
    </>
  );
}

/* ================================================================ */
/* Messages                                                          */
/* ================================================================ */

const lNe = (e) => ({
  id: e.id,
  col: "blasts",
  type: "Blast",
  eventId: e.eventId,
  title: e.subject,
  subject: e.subject,
  body: e.body,
  audience: To[e.audience],
  recipients: e.recipients,
  submittedAt: e.submittedAt ?? e.createdAt,
  by: e.createdBy,
  score: e.score,
  status: e.status,
  log: e.log ?? [],
  raw: e,
});

const cNe = (e) => ({
  id: e.id,
  col: "followMessages",
  type: e.kind === "reply" ? "Inbox reply" : e.kind === "linkedin" ? "LinkedIn reply" : "Follow-up",
  eventId: e.eventId,
  title: `${e.contactName}${e.company ? ` · ${e.company}` : ""}`,
  subject: e.subject,
  body: e.body,
  audience: `1:1 · ${e.contactName}`,
  recipients: 1,
  submittedAt: e.submittedAt,
  by: e.createdBy,
  score: e.score,
  status: e.status,
  log: e.log ?? [],
  raw: e,
});

const MESSAGE_STATUS = {
  pending_approval: ["Awaiting approval", "warn"],
  approved_ready: ["Approved · ready", "good"],
  rejected: ["Rejected", "bad"],
  sent: ["Sent", "good"],
  failed: ["Failed", "bad"],
};
const messageStatus = (s) => MESSAGE_STATUS[s] ?? ["Approved · ready", "good"];

const CHANNEL_NAME = { Blast: "Luma blast", "Inbox reply": "Luma inbox (email)", "LinkedIn reply": "LinkedIn", "Follow-up": "Follow-back pipeline" };

function MessageDrawer({ it: e, open, onClose }) {
  const user = kn();
  const [editing, setEditing] = React.useState(false);
  const [subject, setSubject] = React.useState(e.subject);
  const [body, setBody] = React.useState(e.body);
  const [scoring, setScoring] = React.useState(false);
  const [scoreNote, setScoreNote] = React.useState("");
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [rejectNote, setRejectNote] = React.useState("");
  const [approveOpen, setApproveOpen] = React.useState(false);
  const event = yt[e.eventId];
  const isPending = e.status === "pending_approval";
  const now = () => new Date().toISOString();

  const rescore = async (subj = subject, text = body) => {
    setScoring(true);
    setScoreNote("");
    const { score, note } = await Dh({
      kind: e.type === "Blast" ? "Luma blast" : "Follow-up",
      subject: subj,
      body: text,
      eventName: event ? ot(event.name) : undefined,
      audience: e.audience,
    });
    await pt(e.col, e.id, {
      subject: subj,
      body: text,
      score,
      log: [...e.log, { at: now(), by: user, action: editing ? "edited" : "rescored", note: `AI score ${score.overall} /10` }],
    });
    setScoreNote(note ?? "");
    setScoring(false);
    setEditing(false);
  };

  const decide = async (approve) => {
    await pt(e.col, e.id, {
      status: approve ? "approved_ready" : "rejected",
      log: [...e.log, { at: now(), by: user, action: approve ? "approved" : "rejected", note: approve ? undefined : rejectNote }],
    });
    if (e.col === "followMessages" && e.raw.liReplyId) {
      await pt("liReplies", e.raw.liReplyId, { status: approve ? "ready" : "new" });
    }
    if (e.col === "followMessages" && e.raw.inboxId) {
      await pt("lumaInbox", e.raw.inboxId, { status: approve ? "ready" : "new", reviewNote: approve ? undefined : rejectNote });
    }
    if (e.col === "followMessages") {
      const msg = e.raw;
      const contact = await el("lumaPipeline", msg.contactId);
      if (contact) {
        await Yr(contact, {
          by: user,
          type: "message",
          text: approve ? `Follow-up "${msg.subject}" approved, ready to send` : `Follow-up rejected: ${rejectNote}`,
        });
      }
    }
    setApproveOpen(false);
    setRejectOpen(false);
    onClose();
  };

  const [statusLabel, statusTone] = messageStatus(e.status);
  const title = e.type === "Blast" ? e.subject : `${e.type} to ${e.title}`;

  const header = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
        <Badge tone={e.type === "Blast" ? "brand" : "neutral"}>{e.type}</Badge>
        <Badge tone={statusTone}>{statusLabel}</Badge>
        <span className="text-[12px] text-sub truncate">{event ? ot(event.name) : e.eventId}</span>
      </div>
      <h2 className="text-[17px] font-semibold leading-snug text-ink line-clamp-2" title={title}>{title}</h2>
      <div className="text-[13px] text-sub mt-0.5">
        {e.audience} · {e.recipients.toLocaleString()} recipient{e.recipients === 1 ? "" : "s"}
      </div>
    </div>
  );

  const footer = (close) =>
    isPending ? (
      editing ? (
        <>
          <button className="btn" onClick={() => setEditing(false)}>Cancel edit</button>
          <button className="btn-primary" onClick={() => rescore()} disabled={scoring}>
            {scoring ? <LoaderCircleIcon size={14} className="animate-spin" /> : <RefreshCwIcon size={14} />}
            Save and re-score
          </button>
        </>
      ) : (
        <>
          <button
            className="btn mr-auto"
            onClick={() => {
              setSubject(e.subject);
              setBody(e.body);
              setEditing(true);
            }}
            id="ap-edit"
          >
            <PencilIcon size={14} />
            Edit
          </button>
          <button className="btn" onClick={() => setRejectOpen(true)} id="ap-reject">
            <XIcon size={14} />
            Reject
          </button>
          <button className="btn-primary" onClick={() => setApproveOpen(true)} id="ap-approve">
            <CheckIcon size={14} />
            Approve
          </button>
        </>
      )
    ) : (
      <button className="btn" onClick={close}>Close</button>
    );

  const rescoreButton =
    isPending && !editing ? (
      <button className="btn !h-8 !px-2.5 !text-xs" onClick={() => rescore(e.subject, e.body)} disabled={scoring}>
        {scoring ? <LoaderCircleIcon size={12} className="animate-spin" /> : <RefreshCwIcon size={12} />}
        Re-score
      </button>
    ) : null;

  return (
    <>
      <Drawer open={open} onClose={onClose} title={title} header={header} width={640} footer={footer}>
        <ScoreSummary score={e.score} action={rescoreButton} note={scoreNote} />

        <DrawerBlock title={editing ? "Edit message" : "Preview"}>
          {editing ? (
            <div className="space-y-3">
              <FormField label="Subject">
                <input className="input" value={subject} onChange={(x) => setSubject(x.target.value)} />
              </FormField>
              <FormField label="Body" hint="Merge fields: {{firstName}}. Saving re-scores the message.">
                <textarea className="input min-h-[300px] font-mono text-[13px] leading-relaxed" value={body} onChange={(x) => setBody(x.target.value)} />
              </FormField>
            </div>
          ) : (
            <MessagePreview type={e.type} subject={e.subject} body={e.body} sender={user} event={event} to={e.audience} />
          )}
        </DrawerBlock>

        <DrawerBlock title="Details">
          <KeyValues
            items={[
              ["Type", e.type],
              [
                "Event",
                event ? (
                  <a href={event.url} target="_blank" rel="noreferrer" className="text-accent inline-flex items-center gap-1">
                    {ot(event.name)} <ExternalLinkIcon size={11} />
                  </a>
                ) : (
                  e.eventId
                ),
              ],
              ["Channel", CHANNEL_NAME[e.type]],
              ["Audience", e.audience],
              ["Recipients", <span className="num">{e.recipients.toLocaleString()}</span>],
              e.raw.company ? ["Company", e.raw.company] : null,
              ["Submitted", dn(e.submittedAt)],
              ["Author", e.by],
              ["Status", statusLabel],
            ]}
          />
        </DrawerBlock>

        <DrawerBlock title="History">
          <History log={e.log} />
        </DrawerBlock>
      </Drawer>

      {approveOpen && (
        <ConfirmDialog
          title="Approve this message?"
          body={
            <>
              It moves to <b>Ready to send</b>. Nothing is sent automatically:{" "}
              {e.type === "Blast" ? "someone sends it from Luma and marks it sent." : "the owner sends it and logs it in the pipeline."}
            </>
          }
          confirm="Approve"
          onCancel={() => setApproveOpen(false)}
          onConfirm={() => decide(true)}
        />
      )}
      {rejectOpen && (
        <ConfirmDialog
          title="Reject and send back"
          body={
            <textarea
              className="input mt-2 min-h-[80px]"
              autoFocus
              placeholder="What should change? (required)"
              value={rejectNote}
              onChange={(x) => setRejectNote(x.target.value)}
            />
          }
          confirm="Reject"
          danger
          onCancel={() => setRejectOpen(false)}
          onConfirm={() => {
            if (rejectNote.trim()) decide(false);
          }}
        />
      )}
    </>
  );
}

function MessageQueue() {
  const blasts = fl();
  const follow = pl();
  const [params] = useSearchParams();
  const [show, setShow] = React.useState("pending");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [selectedId, setSelectedId] = React.useState(params.get("open"));
  const [drawerOpen, setDrawerOpen] = React.useState(!!params.get("open"));

  const all = React.useMemo(
    () => [...blasts.items.filter((b) => b.status !== "draft").map(lNe), ...follow.items.map(cNe)],
    [blasts.items, follow.items],
  );
  const pending = all.filter((m) => m.status === "pending_approval");
  const decided = all.filter((m) => m.status !== "pending_approval");
  const scored = pending.filter((m) => m.score);
  const avg = scored.reduce((sum, m) => sum + m.score.overall / scored.length, 0);
  const selected = all.find((m) => m.id === selectedId);
  const today = new Date().toDateString();
  const approvedToday = all.filter((m) => m.log.some((l) => l.action === "approved" && new Date(l.at).toDateString() === today)).length;

  const cols = [
    {
      key: "title",
      label: "Message",
      sort: (m) => m.title,
      render: (m) => (
        <div className="min-w-[240px] max-w-[340px]">
          <div className="font-medium text-ink truncate" title={m.title}>{m.title}</div>
          <div className="text-[12px] text-sub truncate" title={m.body}>{fillMerge(m.body).replace(/\s+/g, " ").slice(0, 140)}</div>
        </div>
      ),
    },
    {
      key: "score",
      label: "Score",
      sort: (m) => m.score?.overall ?? 0,
      render: (m) => (
        <span title={m.score?.summary}>
          <ScoreBadge score={m.score?.overall} />
        </span>
      ),
    },
    {
      key: "type",
      label: "Type",
      sort: (m) => m.type,
      render: (m) => <Badge tone={m.type === "Blast" ? "brand" : "neutral"}>{m.type}</Badge>,
    },
    {
      key: "event",
      label: "Event",
      sort: (m) => m.eventId,
      render: (m) => (
        <span className="block whitespace-nowrap text-sub truncate max-w-[220px]" title={ot(yt[m.eventId]?.name ?? m.eventId)}>
          {ot(yt[m.eventId]?.name ?? m.eventId)}
        </span>
      ),
    },
    { key: "aud", label: "Audience", render: (m) => <span className="whitespace-nowrap text-sub">{m.audience}</span> },
    { key: "rec", label: "Recipients", align: "right", sort: (m) => m.recipients, render: (m) => m.recipients.toLocaleString() },
    {
      key: "at",
      label: "Submitted",
      sort: (m) => m.submittedAt,
      render: (m) => (
        <div className="whitespace-nowrap">
          <div>{dn(m.submittedAt)}</div>
          <div className="text-[12px] text-sub">{m.by}</div>
        </div>
      ),
    },
    ...(show === "decided"
      ? [
          {
            key: "status",
            label: "Decision",
            sort: (m) => m.status,
            render: (m) => {
              const [label, tone] = messageStatus(m.status);
              return <Badge tone={tone}>{label}</Badge>;
            },
          },
        ]
      : []),
  ];

  return (
    <>
      <StatStrip
        items={[
          { label: "Messages waiting", value: pending.length, tone: pending.length ? "warn" : "good" },
          { label: "Average score", value: scored.length ? `${avg.toFixed(1)}/10` : "–", hint: "of items waiting" },
          { label: "Below 6/10", value: pending.filter((m) => (m.score?.overall ?? 0) < 6).length, hint: "likely need edits" },
          { label: "Approved today", value: approvedToday, tone: "good" },
          { label: "Ready to send", value: all.filter((m) => m.status === "approved_ready").length, hint: "approved, not sent yet" },
        ]}
      />
      <FilterBar onClear={() => setTypeFilter("all")} active={typeFilter !== "all"}>
        <Field label="Show">
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "pending", label: "Pending approval", count: pending.length },
              { value: "decided", label: "Decided", count: decided.length },
            ]}
          />
        </Field>
        <Field label="Type">
          <Select
            label="Type"
            value={typeFilter}
            onChange={setTypeFilter}
            options={[{ value: "all", label: "All types" }, "Blast", "Follow-up", "Inbox reply", "LinkedIn reply"]}
          />
        </Field>
      </FilterBar>
      <DataTable
        id="approval-table"
        rows={(show === "pending" ? pending : decided).filter((m) => typeFilter === "all" || m.type === typeFilter)}
        cols={cols}
        loading={blasts.loading || follow.loading}
        error={blasts.error ?? follow.error}
        onRow={(m) => {
          setSelectedId(m.id);
          setDrawerOpen(true);
        }}
        rowClass={(m) => (drawerOpen && m.id === selectedId ? "bg-accent/5" : undefined)}
        initialSort={{ key: "at", dir: show === "pending" ? "asc" : "desc" }}
        search={(m) => `${m.title} ${m.subject} ${m.body}`}
        searchPlaceholder="Search messages"
        empty={
          <EmptyState icon={ShieldCheckIcon} title={show === "pending" ? "Nothing waiting for approval" : "No decisions yet"}>
            {show === "pending" ? "When someone submits a blast or a follow-up, it shows up here with its AI score." : undefined}
          </EmptyState>
        }
      />
      {selected && <MessageDrawer key={selected.id} it={selected} open={drawerOpen} onClose={() => setDrawerOpen(false)} />}
    </>
  );
}

/* ================================================================ */
/* Page                                                              */
/* ================================================================ */

function LumaApprovalPage() {
  const [params] = useSearchParams();
  const guestCount = sNe();
  const follow = pl();
  const messageCount =
    fl().items.filter((c) => c.status === "pending_approval").length + follow.items.filter((c) => c.status === "pending_approval").length;
  const [queue, setQueue] = React.useState(params.get("open") || params.get("queue") === "messages" ? "messages" : "guests");

  return (
    <>
      <PageHeader
        title="Approval"
        sub="Two queues, both decided by a person: guest registrations with a criteria breakdown, and messages with an AI quality score. Nothing is sent or changed in Luma automatically."
        actions={
          <Segmented
            label="Queue"
            value={queue}
            onChange={setQueue}
            options={[
              { value: "guests", label: "Guest registrations", count: guestCount },
              { value: "messages", label: "Messages", count: messageCount },
            ]}
          />
        }
      />
      {queue === "guests" ? <GuestQueue /> : <MessageQueue />}
    </>
  );
}

export { LumaApprovalPage };
export default LumaApprovalPage;
