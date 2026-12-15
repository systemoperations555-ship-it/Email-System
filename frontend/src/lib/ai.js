/*
  Client for the backend's Ask the Brain endpoint (backend/app/api/ai.py, Claude Agent SDK).
  The browser never holds an API key: requests go to /api, which Vite proxies to the backend in dev.
  The Brain looks up live data with its own tools on the server. Nothing here sends email: actions it proposes
  wait in the Approval Center.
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
  s.state === "ready" ? `Claude (${s.model}) with live data and memory`
    : s.state === "unconfigured" ? "Add the Claude key on Settings → Integrations to use Claude"
      : s.state === "offline" ? "Start the backend to use Claude (see README)"
        : "Checking Claude…";

/** followUp: true when the question continues the conversation on screen. */
export const askBrain = (question, followUp = false) => post("/api/ai/ask", { question, follow_up: followUp });
