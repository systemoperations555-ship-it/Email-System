// Live Email Outreach data from the backend (/api/outreach/*), read from Instantly:
// the Inbox, one conversation, Sequences & A/B and the sending accounts.
// Each hook keeps the last good answer on screen when a reload fails, and reloads by itself
// every POLL_MS while the tab is visible (and when the tab becomes visible again).
import React from "react";
import { call } from "./brain.js";

export const POLL_MS = 120000;

/**
 * Load `path` and keep it fresh. Returns { data, state: "loading" | "live" | "offline", error, busy, reload }.
 * reload(true) asks the backend to skip its one-minute cache.
 */
export function useLive(path, { poll = POLL_MS } = {}) {
  const [s, setS] = React.useState({ data: null, state: "loading", error: null, busy: false });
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
        if (current()) setS({ data, state: "live", error: null, busy: false });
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
    setS({ data: null, state: "loading", error: null, busy: false });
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
  }, [load, poll]);

  return { ...s, reload: load };
}

const enc = encodeURIComponent;

export const useInbox = () => useLive("/api/outreach/inbox");
export const useSequences = () => useLive("/api/outreach/sequences", { poll: 0 });
export const useAccounts = () => useLive("/api/outreach/accounts", { poll: 0 });
/** One campaign's numbers per day. Pass a falsy id to load nothing. */
export const useCampaignDaily = (id) => useLive(id ? `/api/outreach/campaign/${enc(id)}/daily` : null, { poll: 0 });

export const loadThread = (id) => call(`/api/outreach/inbox/thread/${enc(id)}`);
export const setThreadState = (id, patch) => call(`/api/outreach/inbox/state/${enc(id)}`, { method: "PUT", body: patch });
export const markThreadRead = (id) => call(`/api/outreach/inbox/thread/${enc(id)}/read`, { method: "POST" });
export const sendReply = (emailId, body) => call("/api/outreach/inbox/reply", { method: "POST", body: { email_id: emailId, body } });
export const syncFollowUps = () => call("/api/outreach/followups/sync", { method: "POST" });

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
