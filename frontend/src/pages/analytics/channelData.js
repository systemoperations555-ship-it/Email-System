/*
  Channel analytics for the Analytics page: a daily series per outreach channel.
  Email days come live from the connected Instantly account (lib/instantlyLive.js); until they arrive, or
  without Instantly, every day is zero.
  The aggregation helpers below stay so the page works unchanged once data arrives.
*/
import { an } from "../../lib/core.js";
import { Cv } from "../../data/seed.js";
import { liveDays } from "../../lib/instantlyLive.js";

/* ---------------------------------------------------------------- */
/* Dates (UTC day strings, YYYY-MM-DD)                               */
/* ---------------------------------------------------------------- */

const DAY_MS = 86400000;
const toTime = (day) => Date.parse(day + "T00:00:00Z");
const toDay = (time) => new Date(time).toISOString().slice(0, 10);
export const addDays = (day, n) => toDay(toTime(day) + n * DAY_MS);
export const daysBetween = (from, to) => Math.round((toTime(to) - toTime(from)) / DAY_MS) + 1;
const isDay = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toTime(value));

function eachDay(from, to) {
  const days = [];
  for (let t = toTime(from); t <= toTime(to); t += DAY_MS) days.push(toDay(t));
  return days;
}

/** Snapshot date: the last day with data. */
export const SNAPSHOT = Cv;
/** How far back the page lets you look. */
export const HISTORY_DAYS = 180;
export const DATA_START = addDays(SNAPSHOT, -(HISTORY_DAYS - 1));
/** We generate twice the history so the 6-month view has a previous period to compare with. */
const SERIES_START = addDays(SNAPSHOT, -(HISTORY_DAYS * 2 - 1));

/* ---------------------------------------------------------------- */
/* Exact integer allocation                */
/* ---------------------------------------------------------------- */

/** Split an integer total across weights so the parts are integers that add up exactly (largest remainder). */
function allocate(total, weights) {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (!sum || !total) return weights.map(() => 0);
  const raw = weights.map((w) => (w / sum) * total);
  const parts = raw.map(Math.floor);
  let left = total - parts.reduce((a, p) => a + p, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) parts[order[k][1]] += 1;
  return parts;
}

/* ---------------------------------------------------------------- */
/* Luma source codes → channel (same rules as the rest of the app)   */
/* ---------------------------------------------------------------- */

export function channelOfSourceCode(code) {
  const c = code.trim().toLowerCase();
  if (c === "is") return "Instantly";
  if (c === "em") return "Team email";
  if (c === "lm") return "Luma blast";
  if (c === "ff") return "F&F site";
  if (c.includes(".")) return "Web / AI search";
  return "Manual or no code";
}

/** Which outreach channel on this page a source channel counts toward. */
const OUTREACH_OF = {
  Instantly: "email",
  "Team email": "email",
  "Luma blast": "events",
};

/* ---------------------------------------------------------------- */
/* Events (Luma), from real data                                     */
/* ---------------------------------------------------------------- */

function localDate(iso, tz) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "UTC", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

const shortName = (name) => name.replace(/^(Founders\s*(&|N'|N’|and)\s*Funders|F\s*&\s*F Ventures)\s*:?\s*\|?\s*/i, "").trim();

/** One record per Luma event with everything the page needs, already bucketed by day. */
export const EVENTS = an.map((event) => {
  const dailyEntries = Object.entries(event.daily ?? {})
    .filter(([day]) => day <= SNAPSHOT)
    .sort(([a], [b]) => a.localeCompare(b));
  const dailyDays = dailyEntries.map(([day]) => day);
  const dailyCounts = dailyEntries.map(([, n]) => n);

  // Registrations per channel per day: split each channel's source-code count over the event's daily curve.
  const byChannel = {};
  for (const [code, count] of Object.entries(event.sources ?? {})) {
    const channel = channelOfSourceCode(code);
    byChannel[channel] = (byChannel[channel] ?? 0) + count;
  }
  const dailyByChannel = {};
  for (const [channel, count] of Object.entries(byChannel)) {
    allocate(count, dailyCounts).forEach((n, i) => {
      if (!n) return;
      const bucket = (dailyByChannel[dailyDays[i]] ??= {});
      bucket[channel] = (bucket[channel] ?? 0) + n;
    });
  }

  const date = localDate(event.start, event.tz);
  // Luma blast sends are not imported yet, so invitations stay empty until they are.
  const blasts = [];

  return {
    id: event.id,
    name: shortName(event.name) || event.name,
    fullName: event.name,
    city: event.city || "Other",
    date,
    held: date <= SNAPSHOT,
    created: dailyDays[0] ?? null,
    daily: Object.fromEntries(dailyEntries),
    dailyByChannel,
    blasts,
    registered: event.registered,
    approved: event.approved,
    checkedIn: event.checkedIn ?? 0,
    checkInRecorded: (event.checkedIn ?? 0) > 0,
  };
});

export const CITIES = [...new Set(EVENTS.map((e) => e.city))].sort();

/* ---------------------------------------------------------------- */
/* Email daily series                                   */
/* ---------------------------------------------------------------- */

const DAYS = eachDay(SERIES_START, SNAPSHOT);
/* Every day in the window, zero until Instantly has numbers for it. */
function buildEmail() {
  return DAYS.map((day) => ({ day, sent: 0, contacted: 0, replied: 0, positive: 0, autoReplies: 0, bounces: 0, meetings: 0, opened: 0 }));
}

const ZERO_DAYS = buildEmail();
let mergedFrom = null;
let mergedDays = ZERO_DAYS;

/** The email series: Instantly's live day rows over the zero days (recomputed only when new data arrives). */
function emailDays() {
  const live = liveDays();
  if (live !== mergedFrom) {
    const byDay = new Map(live.map((d) => [d.day, d]));
    mergedDays = ZERO_DAYS.map((z) => byDay.get(z.day) ?? z);
    mergedFrom = live;
  }
  return mergedDays;
}

/* ---------------------------------------------------------------- */
/* Aggregation                                                       */
/* ---------------------------------------------------------------- */

const inRange = (day, from, to) => day >= from && day <= to;
const ratio = (a, b) => (b ? a / b : null);

function sumRows(rows, from, to, keys) {
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const r of rows) if (inRange(r.day, from, to)) for (const k of keys) out[k] += r[k];
  return out;
}

/** Registrations in the range, by source channel, optionally for one city. */
export function registrationsBySource(from, to, city = "all") {
  const out = {};
  for (const e of EVENTS) {
    if (city !== "all" && e.city !== city) continue;
    for (const [day, channels] of Object.entries(e.dailyByChannel)) {
      if (!inRange(day, from, to)) continue;
      for (const [channel, n] of Object.entries(channels)) out[channel] = (out[channel] ?? 0) + n;
    }
  }
  return out;
}

function conversionsFor(outreach, from, to) {
  const bySource = registrationsBySource(from, to);
  return Object.entries(bySource).reduce((a, [channel, n]) => a + (OUTREACH_OF[channel] === outreach ? n : 0), 0);
}

/**
 * Registrations for one event that carried an email source code, over the event's whole sign-up window.
 * Instantly = code "is", team email = code "em". Registrations without a code are not counted.
 */
export function emailRegistrationsOf(event) {
  let instantly = 0;
  let team = 0;
  for (const channels of Object.values(event.dailyByChannel ?? {})) {
    instantly += channels.Instantly ?? 0;
    team += channels["Team email"] ?? 0;
  }
  return { instantly, team, total: instantly + team };
}

/** Events held in the range (by local event date), optionally for one city. */
export function eventsInRange(from, to, city = "all") {
  return EVENTS
    .filter((e) => e.held && inRange(e.date, from, to) && (city === "all" || e.city === city))
    .sort((a, b) => a.date.localeCompare(b.date));
}


/** Combine provenance: any estimate makes the total an estimate. */
function combineProv(...provs) {
  if (provs.includes("estimate")) return "estimate";
  return "live";
}

/**
 * Totals for one channel ("email" | "events" | "overview") between two days, inclusive.
 * `options.city` filters event-based numbers to one city.
 */
export function summarize(channel, from, to, options = {}) {
  const city = options.city ?? "all";

  if (channel === "email") {
    const t = sumRows(emailDays(), from, to, ["sent", "contacted", "replied", "positive", "autoReplies", "bounces", "meetings", "opened"]);
    const delivered = t.sent - t.bounces;
    const conversions = conversionsFor("email", from, to);
    const prov = "live";
    return {
      ...t,
      delivered,
      conversions,
      volume: t.sent,
      responses: t.replied,
      deliveryRate: ratio(delivered, t.sent),
      bounceRate: ratio(t.bounces, t.sent),
      openRate: ratio(t.opened, delivered),
      replyRate: ratio(t.replied, delivered),
      positiveRate: ratio(t.positive, t.replied),
      responseRate: ratio(t.replied, t.sent),
      conversionRate: ratio(conversions, t.sent),
      prov: { sent: prov, delivered: prov, replied: prov, positive: prov, bounces: prov, meetings: prov, contacted: prov, autoReplies: prov, opened: "estimate", conversions: "live" },
    };
  }

  if (channel === "events") {
    const scoped = EVENTS.filter((e) => city === "all" || e.city === city);
    let created = 0, invitations = 0, engaged = 0, registrations = 0;
    for (const e of scoped) {
      if (e.created && inRange(e.created, from, to)) created += 1;
      for (const b of e.blasts) if (inRange(b.date, from, to)) { invitations += b.sent; engaged += b.engaged; }
      for (const [day, n] of Object.entries(e.daily)) if (inRange(day, from, to)) registrations += n;
    }
    const held = eventsInRange(from, to, city);
    const recorded = held.filter((e) => e.checkInRecorded);
    const attendance = held.reduce((a, e) => a + e.checkedIn, 0);
    const recordedRegistered = recorded.reduce((a, e) => a + e.registered, 0);
    const recordedApproved = recorded.reduce((a, e) => a + e.approved, 0);
    const recordedAttended = recorded.reduce((a, e) => a + e.checkedIn, 0);
    const blastRegistrations = registrationsBySource(from, to, city)["Luma blast"] ?? 0;
    return {
      created,
      invitations,
      engaged,
      registrations,
      attendance,
      eventsHeld: held.length,
      eventsWithCheckIn: recorded.length,
      approvedHeld: held.reduce((a, e) => a + e.approved, 0),
      registeredHeld: held.reduce((a, e) => a + e.registered, 0),
      showRate: ratio(recordedAttended, recordedApproved),
      /** Engagement: share of registrants who attended, for events held in the range that recorded check-ins. */
      engagement: ratio(recordedAttended, recordedRegistered),
      conversions: blastRegistrations,
      volume: invitations,
      responses: engaged,
      responseRate: ratio(engaged, invitations),
      conversionRate: ratio(blastRegistrations, invitations),
      prov: { created: "estimate", invitations: "live", engaged: "live", registrations: "live", attendance: "live", engagement: "live", showRate: "live", conversions: "live" },
    };
  }

  if (channel === "overview") {
    const email = summarize("email", from, to);
    const events = summarize("events", from, to);
    const touches = email.sent + events.invitations;
    const responses = email.replied + events.engaged;
    const attributed = email.conversions + events.conversions;
    return {
      touches,
      responses,
      registrations: events.registrations,
      attributed,
      attendance: events.attendance,
      eventsHeld: events.eventsHeld,
      responseRate: ratio(responses, touches),
      conversionRate: ratio(attributed, touches),
      prov: {
        touches: combineProv(email.prov.sent, events.prov.invitations),
        responses: combineProv(email.prov.replied, events.prov.engaged),
        registrations: "live",
        conversionRate: combineProv(email.prov.sent, events.prov.invitations),
        attendance: "live",
      },
      channels: { email, events },
    };
  }

  throw new Error(`Unknown channel: ${channel}`);
}

/** Previous period of the same length just before [from, to]. */
export function previousPeriod(from, to) {
  const length = daysBetween(from, to);
  return { from: addDays(from, -length), to: addDays(from, -1), length };
}

/** Summary for the range and for the previous period of equal length. */
export function summarizeWithPrevious(channel, from, to, options) {
  const prev = previousPeriod(from, to);
  return { current: summarize(channel, from, to, options), previous: summarize(channel, prev.from, prev.to, options), period: prev };
}

/* ---------------------------------------------------------------- */
/* Time series for charts                                            */
/* ---------------------------------------------------------------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const formatDay = (day, withYear = false) => {
  const [y, m, d] = day.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}${withYear ? `, ${y}` : ""}`;
};

/** Daily buckets up to a month, weekly (Monday start) beyond that. */
export const granularityFor = (from, to) => (daysBetween(from, to) <= 31 ? "day" : "week");

function bucketStart(day, granularity) {
  if (granularity === "day") return day;
  const dow = (new Date(toTime(day)).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -dow);
}

/**
 * Chart rows between two days: one row per day or week with every channel's
 * key numbers. `city` filters the event-based numbers.
 */
export function timeSeries(from, to, city = "all") {
  const granularity = granularityFor(from, to);
  const rows = new Map();
  const row = (day) => {
    const key = bucketStart(day, granularity);
    if (!rows.has(key)) {
      rows.set(key, {
        key, label: formatDay(key < from ? from : key),
        emailSent: 0, emailReplies: 0, emailConversions: 0,
        invitations: 0, registrations: 0, eventConversions: 0,
      });
    }
    return rows.get(key);
  };
  for (const day of eachDay(from, to)) row(day);
  for (const r of emailDays()) if (inRange(r.day, from, to)) { const b = row(r.day); b.emailSent += r.sent; b.emailReplies += r.replied; }
  for (const e of EVENTS) {
    for (const [day, channels] of Object.entries(e.dailyByChannel)) {
      if (!inRange(day, from, to)) continue;
      const b = row(day);
      b.emailConversions += (channels.Instantly ?? 0) + (channels["Team email"] ?? 0);
      if (city === "all" || e.city === city) b.eventConversions += channels["Luma blast"] ?? 0;
    }
    if (city !== "all" && e.city !== city) continue;
    for (const [day, n] of Object.entries(e.daily)) if (inRange(day, from, to)) row(day).registrations += n;
    for (const bl of e.blasts) if (inRange(bl.date, from, to)) row(bl.date).invitations += bl.sent;
  }
  return { granularity, rows: [...rows.values()].sort((a, b) => a.key.localeCompare(b.key)) };
}

/* ---------------------------------------------------------------- */
/* Date range presets and URL parsing                                */
/* ---------------------------------------------------------------- */

export const RANGE_PRESETS = [
  { value: "7d", label: "7D", days: 7 },
  { value: "30d", label: "30D", days: 30 },
  { value: "90d", label: "90D", days: 90 },
  { value: "6m", label: "6M", days: HISTORY_DAYS },
];
export const DEFAULT_RANGE = "30d";

const clampDay = (day) => (day < DATA_START ? DATA_START : day > SNAPSHOT ? SNAPSHOT : day);

/**
 * Resolve URL parameters to a concrete range. Custom ranges are clamped to the
 * available history; a reversed range is swapped.
 */
export function resolveRange({ range, from, to }) {
  if (range === "custom" || (isDay(from) && isDay(to))) {
    let start = clampDay(isDay(from) ? from : addDays(SNAPSHOT, -29));
    let end = clampDay(isDay(to) ? to : SNAPSHOT);
    if (start > end) [start, end] = [end, start];
    return { preset: "custom", from: start, to: end, days: daysBetween(start, end) };
  }
  const preset = RANGE_PRESETS.find((p) => p.value === range) ?? RANGE_PRESETS.find((p) => p.value === DEFAULT_RANGE);
  return { preset: preset.value, from: addDays(SNAPSHOT, -(preset.days - 1)), to: SNAPSHOT, days: preset.days };
}

/** "Oct 28 – Nov 26, 2026" */
export function formatRange(from, to) {
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  if (from === to) return formatDay(from, true);
  return `${formatDay(from, !sameYear)} – ${formatDay(to, true)}`;
}
