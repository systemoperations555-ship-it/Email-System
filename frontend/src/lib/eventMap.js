/*
  Campaign Event Map: which Luma event (and so which invite link) each email campaign points people to.

  Rules (build plan R3), enforced here and later again in the backend's guarded_send:
  - The event is picked from a list of known Luma events: the seeded ones plus events a person added by hand
    on the Event Map page (name, city, date and its Luma link, checked to be a luma.com / lu.ma page, plus the
    Instantly campaign that invites people to it, picked from the connected account's live campaign list).
    A reply never contains a link typed into the reply itself.
  - A row only gives a link once a person has confirmed it. Any edit bumps the version and
    un-confirms the row until someone confirms the new version.
  - No link is given for an event that has passed or starts within LINK_CUTOFF_HOURS.
  - A reply may contain only the link of its own campaign's confirmed event. Any other Luma link blocks it.

  Shared by the team and live when Supabase is configured (public.app_store collections "event_map", one row per
  campaign, and "event_map_events", the hand-added events). Without Supabase it is kept in this browser.
*/
import React from "react";
import { _v, si } from "../data/seed.js";
import { supabaseAuth, supabaseDb } from "./supabaseStore.js";
import { INSTANTLY_CHANGE_EVENT, liveCampaigns, loadInstantly } from "./instantlyLive.js";
import { BASE } from "./brain.js";

const STORE_KEY = "fnf.eventMap.v1";
const EVENTS_KEY = "fnf.eventMap.events.v1";
const CHANGE_EVENT = "fnf:eventmap";
const MAP_COLLECTION = "event_map";
const EVENTS_COLLECTION = "event_map_events";
export const EVENT_MAP_SHARED = !!supabaseDb;
export const LINK_CUTOFF_HOURS = 24;
export const PLACEHOLDER = "[EVENT LINK]";

const SEED_CAMPAIGNS = _v.filter((c) => ["Instantly", "Team email"].includes(c.channel));
/*
  Seed campaigns plus the connected Instantly account's live campaigns (lib/instantlyLive.js). The array is
  refilled in place when live campaigns arrive, so every module holding it sees them.
*/
export const EMAIL_CAMPAIGNS = [...SEED_CAMPAIGNS];

function syncLiveCampaigns() {
  const seedIds = new Set(SEED_CAMPAIGNS.map((c) => c.id));
  EMAIL_CAMPAIGNS.splice(0, EMAIL_CAMPAIGNS.length, ...SEED_CAMPAIGNS, ...liveCampaigns().filter((c) => !seedIds.has(c.id)));
}

/* Known Luma events from the seed. Only events with a Luma page can be picked. */
export const LUMA_EVENTS = si.map((e) => ({
  id: e.id,
  name: e.name,
  city: e.city,
  date: e.date,
  slug: e.luma ? e.luma.replace(/^https?:\/\//, "").replace(/^luma\.com\//, "") : null,
}));

/* Seeded events plus the ones added by hand; kept current by the shared store below. */
let customEvents = [];
export const allEvents = () => [...LUMA_EVENTS, ...customEvents];
export const eventById = (id) => (id ? allEvents().find((e) => e.id === id) ?? null : null);

/** The slug of a Luma event page ("https://luma.com/abc-123", "lu.ma/abc"), or null if it isn't one. */
export function lumaSlug(link) {
  const m = String(link ?? "").trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:luma\.com|lu\.ma)\/([A-Za-z0-9_-]{2,100})\/?(?:[?#].*)?$/i);
  return m ? m[1] : null;
}

/**
 * The full link as pasted, on luma.com: "lu.ma/abc?utm_source=x" -> "https://luma.com/abc?utm_source=x".
 * The part after the event name (a source ID, ?tk=...) is kept, so registrations are tracked. Null if not Luma.
 */
export function lumaUrl(link) {
  const text = String(link ?? "").trim();
  const slug = lumaSlug(text);
  if (!slug || /\s/.test(text)) return null;
  const tail = text.match(/[?#].*$/)?.[0] ?? "";
  return `https://luma.com/${slug}${tail}`.slice(0, 500);
}

export const eventUrl = (event) => event?.url ?? (event?.slug ? `https://luma.com/${event.slug}` : null);

/**
 * The event a campaign row points to: its pasted invite link (row.link), or, for rows saved before links were
 * pasted directly, the event picked from the list (row.eventId). A pasted link has no event date, so the
 * 24-hour cutoff only applies to events picked from the list.
 */
export function rowEvent(row) {
  const slug = lumaSlug(row?.link);
  if (slug) return { id: `link:${slug}`, name: `luma.com/${slug}`, slug, url: lumaUrl(row.link), date: null, pasted: true };
  return eventById(row?.eventId);
}

function initialMap() {
  return Object.fromEntries(
    EMAIL_CAMPAIGNS.map((c) => [c.id, {
      // Seed campaigns name their event; a live Instantly campaign starts with the hand-added event linked to it.
      eventId: (LUMA_EVENTS.find((e) => e.id === c.event)?.slug ? c.event : null) ?? customEvents.find((e) => e.instantlyCampaign?.id === c.id)?.id ?? null,
      version: 1, confirmedVersion: null, confirmedAt: null,
    }]),
  );
}

function readLocal(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return v && typeof v === "object" ? v : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: changes last for this session only */
  }
}

let lastSaved = null; // the saved rows last read, so the map can be rebuilt when live campaigns arrive

function merged(saved) {
  lastSaved = saved;
  const base = initialMap();
  for (const id of Object.keys(base)) if (saved?.[id]) base[id] = { ...base[id], ...saved[id] };
  return base;
}

/* One store for the whole app: every page using the Event Map sees the same rows. */
const shared = { map: merged(readLocal(STORE_KEY, null)), state: EVENT_MAP_SHARED ? "loading" : "local", error: null };
let started = false;

function publish(patch) {
  Object.assign(shared, patch);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/*
  The invite link each campaign's own emails send people to (GET /api/outreach/invite-links). A reply uses it
  when the campaign has no link in the Event Map at all; a link pasted here always wins, and must be confirmed.
*/
let foundLinks = {};
let foundLoading = false;
export const foundLinkFor = (campaignId) => foundLinks[campaignId] ?? null;

function loadFoundLinks() {
  if (foundLoading) return;
  foundLoading = true;
  fetch(`${BASE}/api/outreach/invite-links`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((d) => {
      foundLinks = d?.links && typeof d.links === "object" ? d.links : {};
      window.dispatchEvent(new Event(CHANGE_EVENT));
    })
    .catch(() => { foundLoading = false; }); // try again next time a page opens
}

/** The campaign's own link as an event, or null. */
export function foundEvent(campaignId) {
  const link = foundLinkFor(campaignId);
  const slug = lumaSlug(link);
  return slug ? { id: `found:${slug}`, name: `luma.com/${slug}`, slug, url: lumaUrl(link), date: null, found: true } : null;
}

function start() {
  loadFoundLinks();
  if (started) return;
  started = true;
  window.addEventListener(INSTANTLY_CHANGE_EVENT, () => {
    syncLiveCampaigns();
    publish({ map: merged(lastSaved) });
  });
  // Campaigns may already be loaded (another page asked first): use them now.
  if (liveCampaigns().length) {
    syncLiveCampaigns();
    publish({ map: merged(lastSaved) });
  }
  loadInstantly();
  if (!EVENT_MAP_SHARED) {
    customEvents = readLocal(EVENTS_KEY, []).filter((e) => e?.id && e.slug);
    publish({ map: merged(readLocal(STORE_KEY, null)) });
    window.addEventListener("storage", () => {
      customEvents = readLocal(EVENTS_KEY, []).filter((e) => e?.id && e.slug);
      publish({ map: merged(readLocal(STORE_KEY, null)) });
    });
    return;
  }
  let migrated = false;
  supabaseDb.collection(MAP_COLLECTION).onSnapshot(
    (snap) => {
      const rows = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
      // First shared use: carry over rows confirmed earlier in this browser.
      const local = readLocal(STORE_KEY, null);
      if (!migrated && !snap.docs.length && local && Object.keys(local).length) {
        migrated = true;
        for (const [id, row] of Object.entries(local)) supabaseDb.collection(MAP_COLLECTION).doc(id).set(row).catch(() => {});
      }
      publish({ map: merged(rows), state: "live", error: null });
    },
    (e) => publish({ state: "offline", error: e.message }),
  );
  supabaseDb.collection(EVENTS_COLLECTION).onSnapshot(
    (snap) => {
      customEvents = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => e.slug);
      publish({});
    },
    (e) => publish({ state: "offline", error: e.message }),
  );
}

async function saveRow(campaignId, row) {
  const map = { ...shared.map, [campaignId]: row };
  publish({ map });
  if (EVENT_MAP_SHARED) await supabaseDb.collection(MAP_COLLECTION).doc(campaignId).set(row);
  else writeLocal(STORE_KEY, map);
}

/** The Instantly campaign stored on an event: { id, name } from the live campaign list, or null. */
function cleanCampaign(c) {
  if (!c?.id) return null;
  return { id: String(c.id).slice(0, 80), name: String(c.name ?? "Untitled campaign").slice(0, 160) };
}

/**
 * Add an event by hand. Throws with a readable message when a field is missing or the link isn't a Luma page.
 * `instantlyCampaign` ({ id, name }, optional) is the Instantly campaign that invites people to this event.
 */
export async function addEvent({ name, city, date, link, instantlyCampaign }) {
  const slug = lumaSlug(link);
  if (!String(name ?? "").trim()) throw new Error("Give the event a name.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ""))) throw new Error("Pick the event date.");
  if (!slug) throw new Error("Paste the event's Luma link, like https://luma.com/your-event.");
  if (allEvents().some((e) => e.slug?.toLowerCase() === slug.toLowerCase())) throw new Error("That Luma event is already in the list.");
  const session = EVENT_MAP_SHARED ? await supabaseAuth.getSession().catch(() => null) : null;
  const event = {
    id: `ev_${Math.random().toString(36).slice(2, 10)}`,
    name: String(name).trim().slice(0, 120),
    city: String(city ?? "").trim().slice(0, 60),
    date,
    slug,
    url: lumaUrl(link),
    instantlyCampaign: cleanCampaign(instantlyCampaign),
    custom: true,
    by: session?.user?.email ?? null,
    created: new Date().toISOString(),
  };
  if (EVENT_MAP_SHARED) {
    await supabaseDb.collection(EVENTS_COLLECTION).doc(event.id).set(event);
  } else {
    customEvents = [...customEvents, event];
    writeLocal(EVENTS_KEY, customEvents);
    publish({});
  }
  return event;
}

/** Change (or clear, with null) the Instantly campaign linked to a hand-added event. */
export async function setEventCampaign(id, campaign) {
  const instantlyCampaign = cleanCampaign(campaign);
  if (EVENT_MAP_SHARED) {
    await supabaseDb.collection(EVENTS_COLLECTION).doc(id).update({ instantlyCampaign });
  } else {
    customEvents = customEvents.map((e) => (e.id === id ? { ...e, instantlyCampaign } : e));
    writeLocal(EVENTS_KEY, customEvents);
    publish({});
  }
}

/** Remove a hand-added event. Refused while a campaign still points to it. */
export async function removeEvent(id) {
  if (Object.values(shared.map).some((r) => r?.eventId === id)) throw new Error("A campaign still uses this event. Pick another event for it first.");
  if (EVENT_MAP_SHARED) {
    await supabaseDb.collection(EVENTS_COLLECTION).doc(id).delete();
  } else {
    customEvents = customEvents.filter((e) => e.id !== id);
    writeLocal(EVENTS_KEY, customEvents);
    publish({});
  }
}

export const isConfirmed = (row) => !!row && row.confirmedVersion === row.version;

/** Hours from now until the event starts (negative once it has started). */
export function hoursUntil(event) {
  if (!event?.date) return null;
  return (new Date(`${event.date}T18:00:00`).getTime() - Date.now()) / 3600000;
}

/** Why a campaign can or cannot give a link right now. */
export function resolveLink(campaignId, map) {
  const campaign = EMAIL_CAMPAIGNS.find((c) => c.id === campaignId);
  if (!campaign) return { ok: false, reason: "Campaign not known for this conversation." };
  const row = map[campaignId];
  const event = rowEvent(row);
  if (!event) {
    const found = foundEvent(campaignId);
    if (found) return { ok: true, campaign, event: found, url: eventUrl(found) };
    return { ok: false, campaign, reason: `${campaign.name} has no invite link in the Event Map or in its emails.` };
  }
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
  const [, rerender] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    window.addEventListener(CHANGE_EVENT, rerender); // listen first, so a change made by start() redraws
    start();
    return () => window.removeEventListener(CHANGE_EVENT, rerender);
  }, []);
  const { map } = shared;

  const setEvent = (campaignId, eventId) => {
    const row = map[campaignId];
    if ((row?.eventId ?? null) === (eventId || null)) return Promise.resolve();
    return saveRow(campaignId, { ...row, eventId: eventId || null, version: (row?.version ?? 0) + 1 });
  };
  /** Paste (or with "", clear) a campaign's Luma invite link. Any change un-confirms the row. */
  const setLink = (campaignId, link) => {
    const row = map[campaignId];
    const text = String(link ?? "").trim();
    const slug = lumaSlug(text);
    if (text && !(slug && lumaUrl(text))) return Promise.reject(new Error("Paste a Luma event link, like https://luma.com/your-event."));
    const next = slug ? lumaUrl(text) : null; // the whole link, source ID and all
    if ((row?.link ?? null) === next && !row?.eventId) return Promise.resolve();
    return saveRow(campaignId, { ...row, link: next, eventId: null, version: (row?.version ?? 0) + 1 });
  };
  const confirm = (campaignId) => {
    const row = map[campaignId];
    if (!rowEvent(row)) return Promise.resolve();
    return saveRow(campaignId, { ...row, confirmedVersion: row.version, confirmedAt: new Date().toISOString() });
  };
  return { map, events: allEvents(), state: shared.state, error: shared.error, shared: EVENT_MAP_SHARED, setEvent, setLink, confirm };
}
