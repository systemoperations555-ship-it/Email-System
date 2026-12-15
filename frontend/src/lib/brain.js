/*
  Client for the Brain's memory and chats, the agent activity log, the approval queue, pasted keys and the
  Google Sheets connection (backend/app/api/brain.py, google.py, integrations.py).
  Keys go from the key box straight to the backend; nothing here ever reads a key back.
*/
import React from "react";

export const BASE = import.meta.env.VITE_API_URL ?? "";

async function call(path, { method = "GET", body } = {}) {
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

export const listChats = (limit = 10) => call(`/api/brain/chats?limit=${limit}`);
export const addMemory = (text) => call("/api/brain/memory", { method: "POST", body: { text } });
export const deleteMemory = (id) => call(`/api/brain/memory/${encodeURIComponent(id)}`, { method: "DELETE" });
export const clearChats = () => call("/api/brain/chats", { method: "DELETE" });
export const approveAction = (id) => call(`/api/approvals/${encodeURIComponent(id)}/approve`, { method: "POST" });
export const rejectAction = (id) => call(`/api/approvals/${encodeURIComponent(id)}/reject`, { method: "POST" });
export const saveKey = (name, value) => call(`/api/integrations/keys/${encodeURIComponent(name)}`, { method: "PUT", body: { value } });
export const removeKey = (name) => call(`/api/integrations/keys/${encodeURIComponent(name)}`, { method: "DELETE" });
export const disconnectGoogle = () => call("/api/google", { method: "DELETE" });

/** Full-page trip to Google's consent screen; Google sends the browser back to this page. */
export function connectGoogle() {
  const back = window.location.href;
  window.location.assign(`${BASE}/api/google/connect?return_to=${encodeURIComponent(back)}`);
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
  propose_action: "Proposed an action",
  list_approvals: "Approvals",
};

export const ACTION_LABELS = {
  instantly_pause_campaign: "Pause campaign",
  instantly_activate_campaign: "Start campaign",
  instantly_reply: "Send reply",
  sheets_append_row: "Add sheet row",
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
