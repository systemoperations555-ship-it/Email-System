/*
  Live Instantly numbers for the Overview, Analytics and Event Map pages.

  One request per page load (GET /api/connections/instantly/overview, read-only; the backend keeps the answer
  for a few minutes), shared by every page through a small store. Campaigns come back in the same shape as the
  seed campaigns (`channel: "Instantly"`), and days in the shape of the Analytics email series, so the pages
  only switch their source.

  state: "loading" | "live" | "off" (Instantly not connected) | "offline" (backend or Instantly unreachable).
*/
import React from "react";
import { BASE } from "./brain.js";

export const OVERVIEW_PATH = "/api/connections/instantly/overview";
export const INSTANTLY_CHANGE_EVENT = "instantly-live-change";
const CHANGE_EVENT = INSTANTLY_CHANGE_EVENT;

const store = { state: "loading", error: null, campaigns: [], days: [], fetchedAt: null, start: null, end: null };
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

/** Load (or with force, reload) the overview. Safe to call from many places: one request at a time. */
export function loadInstantly(force = false) {
  if (inflight) return inflight;
  if (!force && store.fetchedAt && store.state === "live") return Promise.resolve(store);
  if (force) publish({ state: "loading", error: null });
  inflight = (async () => {
    let r;
    try {
      r = await fetch(`${BASE}${OVERVIEW_PATH}${force ? "?refresh=true" : ""}`);
    } catch {
      publish({ state: "offline", error: "The backend can't be reached." });
      return store;
    }
    const data = await r.json().catch(() => ({}));
    if (r.status === 409) {
      publish({ state: "off", error: null, campaigns: [], days: [] });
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
      meetings: t.meetings,
    }),
    { sent: 0, contacted: 0, replies: 0, autoReplies: 0, bounces: 0, interested: 0, meetings: 0 },
  );
}

/** Re-render on new Instantly data and start loading it. Returns { ...snapshot, reload }. */
export function useInstantly() {
  const [, bump] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => {
    window.addEventListener(CHANGE_EVENT, bump);
    loadInstantly();
    return () => window.removeEventListener(CHANGE_EVENT, bump);
  }, []);
  const reload = React.useCallback(() => loadInstantly(true), []);
  return { ...store, reload };
}
