/*
  Live Instantly numbers for the Overview, Analytics and Event Map pages.

  One request per page load (GET /api/connections/instantly/overview, read-only; the backend keeps the answer
  for a few minutes), shared by every page through a small store. Campaigns come back in the same shape as the
  seed campaigns (`channel: "Instantly"`), and days in the shape of the Analytics email series, so the pages
  only switch their source.

  state: "loading" | "live" | "off" (Instantly not connected) | "offline" (backend or Instantly unreachable).

  Stays current on its own: while a page using it is open and visible, it asks again every POLL_MS (the backend
  answers from Instantly at most once a minute), and again when the tab comes back into view. Instantly has no
  push for metrics, so this is how a change in Instantly reaches the page.
*/
import React from "react";
import { BASE } from "./brain.js";

export const OVERVIEW_PATH = "/api/connections/instantly/overview";
export const INSTANTLY_CHANGE_EVENT = "instantly-live-change";
const CHANGE_EVENT = INSTANTLY_CHANGE_EVENT;

export const POLL_MS = 120000;
const store = { state: "loading", error: null, campaigns: [], days: [], replies: [], repliesError: null, meetingsBooked: null, fetchedAt: null, start: null, end: null };
let inflight = null;

function publish(patch) {
  Object.assign(store, patch);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** A backend campaign row in the seed campaign shape the pages already use. */
export function toCampaign(c) {
  return {
    id: String(c.id),
    name: String(c.name || "Untitled campaign"),
    channel: "Instantly",
    status: String(c.status || "Unknown"),
    leads: n(c.leads),
    contacted: n(c.contacted),
    completed: n(c.completed),
    sent: n(c.sent),
    replies: n(c.replies),
    autoReplies: n(c.auto_replies),
    positive: n(c.opportunities),
    bounces: n(c.bounces),
    unsubscribed: n(c.unsubscribed),
    opened: n(c.opened),
    registrations: 0,
    live: true,
  };
}

/** A backend day row in the Analytics email-series shape. Instantly's daily numbers have no bounces or meetings. */
export function toDay(d) {
  return {
    day: String(d.day),
    sent: n(d.sent),
    contacted: n(d.contacted),
    replied: n(d.replies),
    positive: n(d.opportunities),
    autoReplies: n(d.auto_replies),
    bounces: 0,
    meetings: 0,
    opened: n(d.opened),
  };
}

/** A received email from the backend, for the Latest replies list. */
export function toReply(r) {
  return {
    id: String(r.id),
    from: r.from_email ? String(r.from_email) : "Unknown sender",
    subject: r.subject ? String(r.subject) : "(no subject)",
    preview: String(r.preview ?? ""),
    campaign: r.campaign_name ? String(r.campaign_name) : null,
    receivedAt: r.received_at ? String(r.received_at) : null,
    unread: !!r.unread,
    auto: !!r.auto,
  };
}

/**
 * Load the overview. Safe to call from many places: one request at a time.
 * mode "auto": only if not loaded yet. "poll": fetch again quietly (keeps showing the current numbers, and keeps
 * them if the fetch fails). "force": the Refresh link, which also asks the backend to skip its one-minute cache.
 */
export function loadInstantly(mode = "auto") {
  const force = mode === true || mode === "force";
  const poll = mode === "poll";
  if (inflight) return inflight;
  if (!force && !poll && store.fetchedAt && store.state === "live") return Promise.resolve(store);
  if (force) publish({ state: "loading", error: null });
  inflight = (async () => {
    let r;
    try {
      r = await fetch(`${BASE}${OVERVIEW_PATH}${force ? "?refresh=true" : ""}`);
    } catch {
      if (!(poll && store.state === "live")) publish({ state: "offline", error: "The backend can't be reached." });
      return store;
    }
    const data = await r.json().catch(() => ({}));
    if (r.status === 409) {
      publish({ state: "off", error: null, campaigns: [], days: [] });
    } else if (!r.ok && poll && store.state === "live") {
      // A failed background check keeps the numbers already shown.
    } else if (!r.ok) {
      const detail = typeof data.detail === "string" ? data.detail : `Request failed (${r.status})`;
      publish({ state: "offline", error: detail });
    } else {
      publish({
        state: "live",
        error: null,
        campaigns: (Array.isArray(data.campaigns) ? data.campaigns : []).map(toCampaign),
        days: (Array.isArray(data.daily) ? data.daily : []).filter((d) => d?.day).map(toDay),
        fetchedAt: data.fetched_at ? data.fetched_at * 1000 : Date.now(),
        start: data.start ?? null,
        end: data.end ?? null,
        replies: (Array.isArray(data.replies) ? data.replies : []).filter((x) => x?.id).map(toReply),
        repliesError: typeof data.replies_error === "string" ? data.replies_error : null,
        meetingsBooked: Number.isFinite(data.meetings_booked) ? data.meetings_booked : null,
      });
    }
    return store;
  })().finally(() => { inflight = null; });
  return inflight;
}

/** The current snapshot (read anywhere; components re-render through useInstantly). */
export const instantlyLive = () => store;
export const liveCampaigns = () => store.campaigns;
export const liveDays = () => store.days;
export const liveReplies = () => store.replies;

/* Background refresh while at least one page using the data is open. */
let watchers = 0;
let timer = null;
const visible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
function onVisible() {
  if (visible() && store.fetchedAt && Date.now() - store.fetchedAt > 60000) loadInstantly("poll");
}
function watch() {
  watchers += 1;
  if (watchers > 1) return;
  timer = setInterval(() => { if (visible()) loadInstantly("poll"); }, POLL_MS);
  document.addEventListener?.("visibilitychange", onVisible);
}
function unwatch() {
  watchers = Math.max(0, watchers - 1);
  if (watchers) return;
  clearInterval(timer);
  timer = null;
  document.removeEventListener?.("visibilitychange", onVisible);
}

/** Totals across live campaigns, in the shape of the seed `He` totals. */
export function liveTotals(campaigns = store.campaigns) {
  return campaigns.reduce(
    (t, c) => ({
      sent: t.sent + c.sent,
      contacted: t.contacted + c.contacted,
      replies: t.replies + c.replies,
      autoReplies: t.autoReplies + c.autoReplies,
      bounces: t.bounces + c.bounces,
      interested: t.interested + c.positive,
      leads: t.leads + c.leads,
      unsubscribed: t.unsubscribed + c.unsubscribed,
      meetings: t.meetings,
    }),
    { sent: 0, contacted: 0, replies: 0, autoReplies: 0, bounces: 0, interested: 0, leads: 0, unsubscribed: 0, meetings: store.meetingsBooked },
  );
}

/*
  The one place the dashboard's rates are worked out, so every page agrees with Instantly:
  reply and positive (interested) rates are per person contacted, as Instantly shows them; bounce rate is per
  email sent. Each returns a fraction, or null when there is nothing to divide by.
*/
const per = (n, d) => (d > 0 ? n / d : null);
export const replyRate = (c) => per(c.replies, c.contacted || c.sent);
export const positiveRate = (c) => per(c.positive ?? c.interested ?? 0, c.contacted || c.sent);
export const bounceRate = (c) => per(c.bounces, c.sent);

/** Re-render on new Instantly data and start loading it. Returns { ...snapshot, reload }. */
export function useInstantly() {
  const [, bump] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => {
    window.addEventListener(CHANGE_EVENT, bump);
    loadInstantly();
    watch();
    return () => {
      window.removeEventListener(CHANGE_EVENT, bump);
      unwatch();
    };
  }, []);
  const reload = React.useCallback(() => loadInstantly("force"), []);
  return { ...store, reload };
}
