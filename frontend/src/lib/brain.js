/*
  Client for the Brain's memory and chats, the agent activity log, the approval queue, pasted keys and the
  Google and Slack connections (backend/app/api/brain.py, google.py, integrations.py).
  Keys go from the key box straight to the backend; nothing here ever reads a key back.

  Memory, chats, activity and approvals are shared by the whole team. With Supabase configured they are read
  live from public.app_store (the backend writes the same rows, see backend/app/shared_store.py), so they show
  on the website even while the backend is off. Without Supabase they come from the local backend.
*/
import React from "react";
import { supabaseAuth, supabaseDb } from "./supabaseStore.js";

export const BASE = import.meta.env.VITE_API_URL ?? "";

export async function call(path, { method = "GET", body } = {}) {
  let r;
  try {
    r = await fetch(`${BASE}${path}`, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The backend is offline. Start it, then try again.");
  }
  if (r.status === 204) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const d = data.detail;
    throw new Error(typeof d === "string" ? d : Array.isArray(d) && d[0]?.msg ? d[0].msg : `Request failed (${r.status})`);
  }
  return data;
}

/** Load `path` from the backend. Returns { data, state: "loading" | "live" | "offline", error, reload }. */
export function useBackend(path, fallback) {
  const [state, setState] = React.useState({ data: fallback, state: "loading", error: null });
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    if (!path) return undefined;
    let alive = true;
    call(path)
      .then((data) => alive && setState({ data, state: "live", error: null }))
      .catch((e) => alive && setState({ data: fallback, state: "offline", error: e.message }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, version]);
  const reload = React.useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/** Team-shared lists: Supabase collection name, backend path, and the timestamp field used for newest-first. */
export const SHARED = {
  memory: { collection: "brain_memory", path: "/api/brain/memory", order: "created" },
  chats: { collection: "brain_chats", path: "/api/brain/chats?limit=200", order: "created" },
  activity: { collection: "agent_activity", path: "/api/activity?limit=500", order: "ended" },
  approvals: { collection: "agent_approvals", path: "/api/approvals", order: "created" },
  usage: { collection: "ai_usage", path: "/api/usage", order: "created" },
};

/** True when shared lists are live from Supabase (everyone sees the same rows as they change). */
export const SHARED_LIVE = !!supabaseDb;

/**
 * A team-shared list, newest first: live from Supabase when configured, else from the local backend.
 * Returns { data, state: "loading" | "live" | "offline", error, reload, cloud }.
 */
export function useShared(kind, limit) {
  const { collection, path, order } = SHARED[kind];
  const fromBackend = useBackend(SHARED_LIVE ? null : path, []);
  const [cloud, setCloud] = React.useState({ data: [], state: "loading", error: null });
  React.useEffect(() => {
    if (!SHARED_LIVE) return undefined;
    return supabaseDb.collection(collection).onSnapshot(
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        rows.sort((a, b) => String(b[order] ?? "").localeCompare(String(a[order] ?? "")));
        setCloud({ data: rows, state: "live", error: null });
      },
      (e) => setCloud({ data: [], state: "offline", error: e.message }),
    );
  }, [collection, order]);
  const result = SHARED_LIVE ? { ...cloud, reload: () => {} } : fromBackend;
  return { ...result, data: limit ? result.data.slice(0, limit) : result.data, cloud: SHARED_LIVE };
}

const newId = (prefix) => `${prefix}_${Math.random().toString(16).slice(2, 14).padEnd(12, "0")}`;

export async function addMemory(text) {
  if (!SHARED_LIVE) return call("/api/brain/memory", { method: "POST", body: { text } });
  const clean = text.split(/\s+/).filter(Boolean).join(" ").slice(0, 1000);
  const session = await supabaseAuth.getSession().catch(() => null);
  const row = { id: newId("mem"), text: clean, source: "you", by: session?.user?.email ?? null, created: new Date().toISOString().replace(/\.\d+Z$/, "+00:00") };
  await supabaseDb.collection(SHARED.memory.collection).doc(row.id).set(row);
  return row;
}
export const deleteMemory = (id) =>
  SHARED_LIVE ? supabaseDb.collection(SHARED.memory.collection).doc(id).delete() : call(`/api/brain/memory/${encodeURIComponent(id)}`, { method: "DELETE" });
export const clearChats = () =>
  SHARED_LIVE ? supabaseDb.collection(SHARED.chats.collection).clear() : call("/api/brain/chats", { method: "DELETE" });
export const approveAction = (id) => call(`/api/approvals/${encodeURIComponent(id)}/approve`, { method: "POST" });
export const rejectAction = (id) => call(`/api/approvals/${encodeURIComponent(id)}/reject`, { method: "POST" });
export const saveKey = (name, value) => call(`/api/integrations/keys/${encodeURIComponent(name)}`, { method: "PUT", body: { value } });
export const removeKey = (name) => call(`/api/integrations/keys/${encodeURIComponent(name)}`, { method: "DELETE" });
export const disconnectGoogle = () => call("/api/google", { method: "DELETE" });

/** Full-page trip to Google's consent screen; Google sends the browser back to this page.
    The address comes from a signed-in request (a plain link can't carry the sign-in). */
export async function connectGoogle() {
  const { url } = await call("/api/google/connect", { method: "POST", body: { return_to: window.location.href } });
  window.location.assign(url);
}

/** Friendly names for the Brain's tools, shown under each answer. */
export const TOOL_LABELS = {
  list_agents: "Agents",
  get_agent: "Agent setup",
  get_skill: "Skills",
  agent_activity: "Agent activity",
  integration_status: "Integrations",
  search_memory: "Memory",
  remember: "Saved to memory",
  recent_chats: "Earlier chats",
  instantly_campaigns: "Instantly campaigns",
  instantly_campaign: "Instantly campaign",
  instantly_analytics: "Instantly analytics",
  instantly_emails: "Instantly emails",
  instantly_leads: "Instantly leads",
  luma_events: "Luma events",
  luma_guests: "Luma registrations",
  sheets_info: "Google Sheets",
  sheets_read: "Google Sheets",
  gmail_search: "Gmail",
  gmail_read: "Gmail",
  calendar_events: "Google Calendar",
  slack_channels: "Slack",
  slack_read: "Slack",
  propose_action: "Proposed an action",
  list_approvals: "Approvals",
  inbox_replies: "Inbox replies",
  follow_ups: "Follow-ups",
};

export const ACTION_LABELS = {
  instantly_pause_campaign: "Pause campaign",
  instantly_activate_campaign: "Start campaign",
  instantly_reply: "Send reply",
  sheets_append_row: "Add sheet row",
  gmail_send: "Send email",
  calendar_create_event: "Add calendar event",
  slack_post: "Post in Slack",
};

/** "3 min ago" style time for ISO timestamps. */
export function ago(iso) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
