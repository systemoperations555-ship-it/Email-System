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
  delegate: { label: "Delegate", tone: "brand", hint: "Starts another agent in its own session, if the routing policy allows it." },
  human: { label: "Hand-off", tone: "good", hint: "Hands the item to a person in the Review Queue." },
};

export const KIND_LABEL = { head: "Head", specialist: "Specialist", assistant: "Assistant" };

export function useAgentSetup() {
  const [state, setState] = React.useState({ agents: SNAPSHOT, source: "loading" });
  React.useEffect(() => {
    let alive = true;
    fetch(`${BASE}/api/agents`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((agents) => alive && setState({ agents, source: "live" }))
      .catch(() => alive && setState({ agents: SNAPSHOT, source: "snapshot" }));
    return () => { alive = false; };
  }, []);
  return state;
}
