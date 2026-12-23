// Live Email Outreach data from the backend (/api/outreach/*), read from Instantly:
// the Inbox, one conversation, Sequences & A/B and the sending accounts.
// Each hook keeps the last good answer on screen when a reload fails, and reloads by itself
// every POLL_MS while the tab is visible (and when the tab becomes visible again).
import React from "react";
import { call } from "./brain.js";

export const POLL_MS = 120000;

/*
  The last answer for each path, so a page shows what it had at once and refreshes in the background
  (the Inbox list takes several seconds to build on the server). Kept in memory, and for `persist` paths also
  in this browser for a day, so it's there on the next visit too. Cleared on sign-out (clearLiveCache).
*/
const CACHE_PREFIX = "fnf-live:";
const CACHE_MAX_MS = 24 * 3600 * 1000;
const memory = new Map();

function cachedAnswer(path, persist) {
  if (memory.has(path)) return memory.get(path);
  if (!persist) return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(CACHE_PREFIX + path) ?? "null");
    if (saved && Date.now() - saved.at < CACHE_MAX_MS) {
      memory.set(path, saved.data);
      return saved.data;
    }
  } catch {
    // Unreadable or blocked storage: load from the server as before.
  }
  return null;
}

function remember(path, data, persist) {
  memory.set(path, data);
  if (!persist) return;
  try {
    window.localStorage.setItem(CACHE_PREFIX + path, JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or blocked: the in-memory copy still helps within this visit.
  }
}

/** Forget every saved answer (on sign-out, so the next person on this browser never sees them). */
export function clearLiveCache() {
  memory.clear();
  threads.clear();
  try {
    Object.keys(window.localStorage).filter((k) => k.startsWith(CACHE_PREFIX)).forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Nothing saved, or storage blocked.
  }
}

/**
 * Load `path` and keep it fresh. Returns { data, state: "loading" | "live" | "offline", error, busy, reload }.
 * reload(true) asks the backend to skip its one-minute cache.
 */
export function useLive(path, { poll = POLL_MS, persist = false } = {}) {
  const initial = () => {
    const data = path ? cachedAnswer(path, persist) : null;
    return { data, state: data ? "live" : "loading", error: null, busy: false, cached: !!data };
  };
  const [s, setS] = React.useState(initial);
  const alive = React.useRef(true);
  const inFlight = React.useRef(null); // the path being loaded, so a new path is never blocked or overwritten

  const load = React.useCallback(
    async (refresh = false) => {
      if (!path || inFlight.current === path) return;
      inFlight.current = path;
      const current = () => alive.current && inFlight.current === path;
      setS((x) => ({ ...x, busy: true }));
      const sep = path.includes("?") ? "&" : "?";
      try {
        const data = await call(refresh ? `${path}${sep}refresh=true` : path);
        remember(path, data, persist);
        if (current()) setS({ data, state: "live", error: null, busy: false, cached: false });
      } catch (e) {
        // Keep what is on screen; say why it could not be refreshed.
        if (current()) setS((x) => ({ ...x, state: x.data ? "live" : "offline", error: e.message, busy: false }));
      } finally {
        if (inFlight.current === path) inFlight.current = null;
      }
    },
    [path]
  );

  React.useEffect(() => {
    alive.current = true;
    setS(initial());
    load();
    if (!poll) return () => { alive.current = false; };
    const tick = () => { if (document.visibilityState === "visible") load(); };
    const timer = window.setInterval(tick, poll);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
    // `initial` only reads the cache for `path`, which `load` already depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, poll]);

  return { ...s, reload: load };
}

const enc = encodeURIComponent;

export const useInbox = () => useLive("/api/outreach/inbox", { persist: true });
export const useSequences = () => useLive("/api/outreach/sequences", { poll: 0 });
export const useAccounts = () => useLive("/api/outreach/accounts", { poll: 0 });
/** One campaign's numbers per day. Pass a falsy id to load nothing. */
export const useCampaignDaily = (id) => useLive(id ? `/api/outreach/campaign/${enc(id)}/daily` : null, { poll: 0 });

/** One conversation. `cachedThread` gives the copy loaded earlier in this visit, to show while it reloads. */
const threads = new Map();
export const cachedThread = (id) => threads.get(id) ?? null;
export const loadThread = (id) =>
  call(`/api/outreach/inbox/thread/${enc(id)}`).then((messages) => {
    threads.set(id, messages);
    if (threads.size > 200) threads.delete(threads.keys().next().value);
    return messages;
  });
export const setThreadState = (id, patch) => call(`/api/outreach/inbox/state/${enc(id)}`, { method: "PUT", body: patch });
export const markThreadRead = (id) => call(`/api/outreach/inbox/thread/${enc(id)}/read`, { method: "POST" });
export const markThreadUnread = (id) => call(`/api/outreach/inbox/thread/${enc(id)}/unread`, { method: "POST" });
export const sendReply = (emailId, body) => call("/api/outreach/inbox/reply", { method: "POST", body: { email_id: emailId, body } });
export const syncFollowUps = () => call("/api/outreach/followups/sync", { method: "POST" });

/* The Inbox Manager and Reply Agent (backend app/api/inbox_agents.py). */
/** Sort one conversation and draft when it's routed to the Reply Agent; `write` drafts now, whatever the route. */
export const runAgents = (threadId, { force = false, write = false } = {}) => {
  const q = [force && "force=true", write && "write=true"].filter(Boolean).join("&");
  return call(`/api/outreach/agents/run/${encodeURIComponent(threadId)}${q ? `?${q}` : ""}`, { method: "POST" });
};
export const runNewAgents = (limit = 5, days = 3) => call("/api/outreach/agents/run-new", { method: "POST", body: { limit, days } });
export const agentSettings = () => call("/api/outreach/agents/settings");
/** Write drafts for up to `limit` waiting conversations (newest first). Returns {written, left, drafts: {id: draft}}. */
export const prewriteDrafts = (limit = 8) => call("/api/outreach/agents/prewrite", { method: "POST", body: { limit } });
export const setAgentAutoRun = (autoRun) => call("/api/outreach/agents/settings", { method: "PUT", body: { auto_run: autoRun } });

/** Who the Inbox Manager hands a reply to, in words. */
export const HANDOFF = { reviewer: "a reviewer", investor: "Jeff (investors)", sponsor_press: "Ian (sponsors and press)" };

/** Reply categories, in the order the Inbox shows them. */
export const CATEGORIES = [
  { key: "interested", label: "Interested", tone: "good", dot: "bg-current text-success" },
  { key: "meeting_requested", label: "Meeting requested", tone: "brand", dot: "bg-accent" },
  { key: "question", label: "Question", tone: "warn", dot: "bg-current text-warning" },
  { key: "other", label: "Other reply", tone: "neutral", dot: "bg-sub/60" },
  { key: "not_interested", label: "Not interested", tone: "bad", dot: "bg-current text-danger" },
  { key: "wrong_person", label: "Wrong person / left", tone: "neutral", dot: "bg-sub/40" },
  { key: "out_of_office", label: "Out of office", tone: "neutral", dot: "bg-current text-sub" },
  { key: "auto_reply", label: "Automatic reply", tone: "neutral", dot: "bg-line" },
];
export const CATEGORY = Object.fromEntries(CATEGORIES.map((c) => [c.key, c]));

/** A conversation still waits on us: a person wrote, we have not answered, and it is not closed. */
export const needsReply = (t) =>
  !t.archived && !t.done && !t.answered && ["interested", "meeting_requested", "question", "other"].includes(t.category);

/** Per 100 sent, two decimals (small rates still show); null when nothing was sent. */
export const rate = (n, sent) => (sent > 0 ? Math.round((n / sent) * 10000) / 100 : null);
