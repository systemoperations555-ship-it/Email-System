/*
  Client for the backend's Claude endpoints (backend/app/api/ai.py, Claude Agent SDK).
  The browser never holds an API key: requests go to /api, which Vite proxies to the backend in dev.
  Every call only returns text. Nothing here sends email.
*/
import React from "react";

const BASE = import.meta.env.VITE_API_URL ?? "";

async function post(path, body) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("Backend is not running. Start it from the backend folder (see README).");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.detail === "string" ? data.detail : `Request failed (${res.status})`);
  return data;
}

/** { state: "loading" | "offline" | "unconfigured" | "ready", model? } */
export function useAiStatus() {
  const [status, setStatus] = React.useState({ state: "loading" });
  React.useEffect(() => {
    let live = true;
    fetch(`${BASE}/api/ai/status`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s) => live && setStatus({ state: s.configured ? "ready" : "unconfigured", model: s.model }))
      .catch(() => live && setStatus({ state: "offline" }));
    return () => { live = false; };
  }, []);
  return status;
}

export const aiStatusHint = (s) =>
  s.state === "ready" ? `Claude (${s.model}) via the Agent SDK`
    : s.state === "unconfigured" ? "Set ANTHROPIC_API_KEY in backend/.env to use Claude"
      : s.state === "offline" ? "Start the backend to use Claude (see README)"
        : "Checking Claude…";

export const draftReply = (body) => post("/api/ai/draft-reply", body);
export const askBrain = (question, context) => post("/api/ai/ask", { question, context });
