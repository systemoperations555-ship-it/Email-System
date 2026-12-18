/*
  Client for the backend's Ask the Brain endpoint (backend/app/api/ai.py). The Brain runs on the model chosen for it
  in Agent Setup: Claude by default, or any connected provider (OpenAI, Gemini, DeepSeek, …).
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

/** Check the model connection again (every status line on screen updates). */
export const refreshAiStatus = () => window.dispatchEvent(new Event("fnf:ai-status-refresh"));

/** { state: "loading" | "offline" | "unconfigured" | "ready", model?, provider?, providerName? }. Reloads when agents change. */
export function useAiStatus() {
  const [status, setStatus] = React.useState({ state: "loading", providerName: "Claude" });
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener("fnf:agents-refresh", bump);
    window.addEventListener("fnf:integrations-refresh", bump);
    window.addEventListener("fnf:ai-status-refresh", bump);
    return () => {
      window.removeEventListener("fnf:agents-refresh", bump);
      window.removeEventListener("fnf:integrations-refresh", bump);
      window.removeEventListener("fnf:ai-status-refresh", bump);
    };
  }, []);
  React.useEffect(() => {
    let live = true;
    let timer = null;
    // A server that is just starting can miss the first check: try up to 3 times before saying it's offline.
    const check = (tries) => fetch(`${BASE}/api/ai/status`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((s) => live && setStatus({
        state: s.configured ? "ready" : "unconfigured", model: s.model,
        provider: s.provider ?? "anthropic", providerName: s.provider_name ?? "Claude",
      }))
      .catch(() => {
        if (!live) return;
        if (tries > 1) timer = setTimeout(() => check(tries - 1), 2000);
        else setStatus({ state: "offline", providerName: "Claude" });
      });
    check(3);
    return () => { live = false; clearTimeout(timer); };
  }, [version]);
  return status;
}

/** The Integrations page item that holds the Brain's provider key. */
export const providerIntegration = (s) => (!s.provider || s.provider === "anthropic" ? "claude" : s.provider);

export const aiStatusHint = (s) =>
  s.state === "ready" ? `${s.providerName} (${s.model}) with live data and memory`
    : s.state === "unconfigured" ? `Add the ${s.providerName} key on Settings → Integrations to use it`
      : s.state === "offline" ? "Start the backend to ask the Brain (see README)"
        : "Checking the Brain…";

/**
 * followUp: true when the question continues the conversation on screen. context: what the page shows (optional).
 * history: the chat so far, oldest first: [{ role: "user" | "assistant", content }] (the last 20 turns are sent).
 */
/** Apply a setup change the Brain proposed (admins only): { ok, summary, result }. */
export const applySetupChange = (tool, args) => post("/api/ai/setup/apply", { tool, args });

export const askBrain = (question, followUp = false, context = null, history = null) =>
  post("/api/ai/ask", {
    question,
    follow_up: followUp,
    ...(context ? { context: String(context).slice(0, 19000) } : {}),
    ...(history?.length ? { history: history.slice(-20).map((h) => ({ role: h.role, content: String(h.content).slice(0, 5900) })) } : {}),
  });
