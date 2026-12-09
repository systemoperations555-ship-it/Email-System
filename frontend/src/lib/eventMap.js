/*
  Campaign Event Map: which Luma event (and so which invite link) each email campaign points people to.

  Rules (build plan R3), enforced here and later again in the backend's guarded_send:
  - The event is picked from a list of known Luma events. Links are never typed by hand.
  - A row only gives a link once a person has confirmed it. Any edit bumps the version and
    un-confirms the row until someone confirms the new version.
  - No link is given for an event that has passed or starts within LINK_CUTOFF_HOURS.
  - A reply may contain only the link of its own campaign's confirmed event. Any other Luma link blocks it.

  Stored in this browser until the backend Event Map API (M5) exists.
*/
import React from "react";
import { _v, cP, si } from "../data/seed.js";

const STORE_KEY = "fnf.eventMap.v1";
const CHANGE_EVENT = "fnf:eventmap";
export const LINK_CUTOFF_HOURS = 24;
export const PLACEHOLDER = "[EVENT LINK]";

/* "Now" for the sample data is the app's snapshot date, so dates line up with the rest of the app. */
export const SNAPSHOT = new Date(`${cP} 09:00`);

export const EMAIL_CAMPAIGNS = _v.filter((c) => ["Instantly", "Team email"].includes(c.channel));

/* Known Luma events. Only events with a Luma page can be picked. */
export const LUMA_EVENTS = si.map((e) => ({
  id: e.id,
  name: e.name,
  city: e.city,
  date: e.date,
  slug: e.luma ? e.luma.replace(/^https?:\/\//, "").replace(/^luma\.com\//, "") : null,
}));
const EVENT_BY_ID = Object.fromEntries(LUMA_EVENTS.map((e) => [e.id, e]));

export const eventUrl = (event) => (event?.slug ? `https://luma.com/${event.slug}` : null);

function initialMap() {
  return Object.fromEntries(
    EMAIL_CAMPAIGNS.map((c) => [c.id, { eventId: EVENT_BY_ID[c.event]?.slug ? c.event : null, version: 1, confirmedVersion: null, confirmedAt: null }]),
  );
}

function load() {
  const base = initialMap();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "null");
    if (saved && typeof saved === "object") {
      for (const id of Object.keys(base)) if (saved[id]) base[id] = { ...base[id], ...saved[id] };
    }
  } catch {
    /* unreadable storage: start from the campaign defaults */
  }
  return base;
}

function save(map) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(map));
  } catch {
    /* storage unavailable: changes last for this session only */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export const isConfirmed = (row) => !!row && row.confirmedVersion === row.version;

/** Hours from the snapshot until the event starts (negative once it has started). */
export function hoursUntil(event) {
  if (!event?.date) return null;
  return (new Date(`${event.date}T18:00:00`).getTime() - SNAPSHOT.getTime()) / 3600000;
}

/** Why a campaign can or cannot give a link right now. */
export function resolveLink(campaignId, map) {
  const campaign = EMAIL_CAMPAIGNS.find((c) => c.id === campaignId);
  if (!campaign) return { ok: false, reason: "Campaign not known for this conversation." };
  const row = map[campaignId];
  const event = row?.eventId ? EVENT_BY_ID[row.eventId] : null;
  if (!event) return { ok: false, campaign, reason: `${campaign.name} has no Luma event in the Event Map.` };
  if (!isConfirmed(row)) return { ok: false, campaign, event, reason: `The event for ${campaign.name} is not confirmed yet.` };
  const h = hoursUntil(event);
  if (h !== null && h < LINK_CUTOFF_HOURS) {
    return { ok: false, campaign, event, reason: h < 0 ? `${event.name} has already happened.` : `${event.name} starts in under ${LINK_CUTOFF_HOURS} hours, so links are paused.` };
  }
  return { ok: true, campaign, event, url: eventUrl(event) };
}

const LUMA_LINK = /(?:https?:\/\/)?(?:www\.)?(?:luma\.com|lu\.ma)\/[A-Za-z0-9_-]+/gi;
const ANY_URL = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const IS_LUMA = /(?:luma\.com|lu\.ma)\//i;

/**
 * Fill the placeholder from the map, then check the draft.
 * Returns { text, blocked, reason } — blocked drafts must not be approved.
 */
export function applyEventLink(text, campaignId, map) {
  const r = resolveLink(campaignId, map);
  let out = text;
  if (out.includes(PLACEHOLDER)) {
    if (!r.ok) return { text: out, blocked: true, reason: r.reason };
    out = out.split(PLACEHOLDER).join(r.url);
  }
  const links = out.match(LUMA_LINK) ?? [];
  const allowed = r.ok ? r.event.slug.toLowerCase() : null;
  const wrong = links.filter((l) => l.toLowerCase().split("/").pop() !== allowed);
  if (wrong.length) {
    return { text: out, blocked: true, reason: r.ok ? `Wrong event link (${wrong[0]}). ${r.campaign.name} must use ${r.url}.` : `Contains an event link, but ${r.reason.charAt(0).toLowerCase()}${r.reason.slice(1)}` };
  }
  const other = (out.match(ANY_URL) ?? []).filter((u) => !IS_LUMA.test(u));
  if (other.length) return { text: out, blocked: true, reason: `Contains a link that is not an event link (${other[0]}).` };
  return { text: out, blocked: false, reason: null };
}

export function useEventMap() {
  const [map, setMap] = React.useState(load);
  React.useEffect(() => {
    const sync = () => setMap(load());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = (next) => {
    setMap(next);
    save(next);
  };
  const setEvent = (campaignId, eventId) => {
    const row = map[campaignId];
    if ((row?.eventId ?? null) === (eventId || null)) return;
    update({ ...map, [campaignId]: { ...row, eventId: eventId || null, version: (row?.version ?? 0) + 1 } });
  };
  const confirm = (campaignId) => {
    const row = map[campaignId];
    if (!row?.eventId) return;
    update({ ...map, [campaignId]: { ...row, confirmedVersion: row.version, confirmedAt: new Date().toISOString() } });
  };
  return { map, setEvent, confirm };
}
