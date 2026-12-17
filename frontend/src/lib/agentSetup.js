/*
  Agent setup: role, tasks, tools, skills, output and limits for every agent.
  Source of truth is backend/agents/registry.py, served at GET /api/agents.
  When the API is offline the page shows the snapshot in src/data/agents.json
  (written by `python -m scripts.export_agents`; a backend test fails if it is stale).
*/
import React from "react";
import SNAPSHOT from "../data/agents.json";

const BASE = import.meta.env.VITE_API_URL ?? "";

export const ACCESS = {
  read: { label: "Read", tone: "neutral", hint: "Reads data. Changes nothing." },
  write: { label: "Write", tone: "warn", hint: "Changes data in Instantly or our database, within code-checked limits." },
  send: { label: "Send", tone: "bad", hint: "Submits a message. Only through guarded send, which runs every check first." },
  delegate: { label: "Delegate", tone: "brand", hint: "Starts another agent or sets its access for one job, if the routing policy allows it." },
  human: { label: "Hand-off", tone: "good", hint: "Hands the item to a person, or reports to you." },
  report: { label: "Report", tone: "neutral", hint: "Reports an error or problem to the Orchestrator." },
};

export const KIND_LABEL = { head: "Head", specialist: "Specialist", assistant: "Assistant" };

export function useAgentSetup() {
  const [state, setState] = React.useState({ agents: SNAPSHOT, source: "loading" });
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    let alive = true;
    fetch(`${BASE}/api/agents`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((agents) => alive && setState({ agents, source: "live" }))
      .catch(() => alive && setState({ agents: SNAPSHOT, source: "snapshot" }));
    return () => { alive = false; };
  }, [version]);
  const reload = React.useCallback(() => setVersion((v) => v + 1), []);
  React.useEffect(() => {
    window.addEventListener("fnf:agents-refresh", reload);
    return () => window.removeEventListener("fnf:agents-refresh", reload);
  }, [reload]);
  return { ...state, reload };
}

/** The backend's error message, or a plain one when it gave none. */
async function errorText(r) {
  try {
    const body = await r.json();
    if (typeof body.detail === "string") return body.detail;
    if (Array.isArray(body.detail) && body.detail[0]?.msg) return body.detail[0].msg;
  } catch {}
  return r.status === 404 ? "The backend doesn't know this agent." : `The backend refused the request (${r.status}).`;
}

/** Upload a SKILL.md (its full text) to one agent. Resolves to the saved skill. */
export async function uploadSkill(agentKey, content) {
  let r;
  try {
    r = await fetch(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/skills`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  } catch {
    throw new Error("The backend is offline. Start it, then upload again.");
  }
  if (!r.ok) throw new Error(await errorText(r));
  return r.json();
}

async function send(url, method, body) {
  let r;
  try {
    r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("The backend is offline. Start it, then try again.");
  }
  if (!r.ok) throw new Error(await errorText(r));
  return r.json();
}

/** Save an agent's behavior (its full instructions). The backend uses it from the next run. */
export const saveBehavior = (agentKey, text) => send(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/behavior`, "PUT", { text });

/** Drop the saved behavior so the default instructions apply again. */
export const resetBehavior = (agentKey) => send(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/behavior`, "DELETE");

/** Change a skill's description and instructions (built-in: saved beside the Git copy). */
export const editSkill = (name, description, body) => send(`${BASE}/api/skills/${encodeURIComponent(name)}`, "PUT", { description, body });

/** Drop the edit of a built-in skill so the original text applies again. */
export const resetSkillEdit = (name) => send(`${BASE}/api/skills/${encodeURIComponent(name)}/edit`, "DELETE");

/** Remove an uploaded skill from one agent. Built-in skills can't be removed. */
export async function removeSkill(agentKey, name) {
  let r;
  try {
    r = await fetch(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/skills/${encodeURIComponent(name)}`, { method: "DELETE" });
  } catch {
    throw new Error("The backend is offline. Start it, then try again.");
  }
  if (!r.ok) throw new Error(await errorText(r));
}

/* ---------------------------------------------------------------- models (Agent Setup → Model) */

/** Choose the AI model an agent runs on. provider: anthropic, openai, gemini, deepseek, … */
export const setAgentModel = (agentKey, provider, model) => send(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/model`, "PUT", { provider, model });

/** Back to the default model (Claude). */
export const resetAgentModel = (agentKey) => send(`${BASE}/api/agents/${encodeURIComponent(agentKey)}/model`, "DELETE");

/** Every AI provider and whether its key is saved: [{ key, name, vendor, configured, docs, integration }]. */
export const listProviders = () => send(`${BASE}/api/ai/providers`, "GET");

/** The models a provider's saved key can use: [{ id, name }]. */
export const listModels = (provider) => send(`${BASE}/api/ai/providers/${encodeURIComponent(provider)}/models`, "GET");

/* Anything that changes agents (the Brain's setup tools included) fires this so open pages reload. */
export const AGENTS_REFRESH_EVENT = "fnf:agents-refresh";
export const refreshAgents = () => window.dispatchEvent(new Event(AGENTS_REFRESH_EVENT));
