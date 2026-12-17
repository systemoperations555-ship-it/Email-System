/*
  Integrations: the catalog, the live status of every service, and the actions on them.
  Used by the Integrations page, the Business Graph and the Ask the Brain panel, so all three show the same truth.

  Status comes from the backend (booleans only, never a key):
  - GET /api/integrations          which built-in services have their keys
  - GET /api/integrations/keys     which key names are saved
  - GET /api/integrations/custom   services the team added
  - GET /api/google/status         the Google sign-in and which Google services were allowed
  App storage is connected when the Supabase values are in the frontend build.
  "Check health" runs the backend's own tests (POST /api/connections/{claude|instantly}/test); the last result is
  kept in this browser so an authentication error stays visible until the next check.
*/
import React from "react";
import { supabaseDb } from "./supabaseStore.js";
import { connectGoogle, disconnectGoogle, removeKey, saveKey, useBackend } from "./brain.js";

const BASE = import.meta.env.VITE_API_URL ?? "";

/* ---------------------------------------------------------------- categories */

export const CATEGORIES = [
  { key: "ai", label: "AI Providers", hint: "The models that think, draft and answer." },
  { key: "communication", label: "Communication", hint: "Cold email, inboxes and team chat." },
  { key: "crm", label: "CRM", hint: "Where leads and deals are kept." },
  { key: "productivity", label: "Productivity", hint: "Calendar, documents and spreadsheets." },
  { key: "automation", label: "Automation", hint: "Webhooks and workflow tools." },
  { key: "data", label: "Data Sources", hint: "Events, enrichment and analytics." },
  { key: "infrastructure", label: "Infrastructure", hint: "Where the platform keeps its own data." },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.key, c.label]));

/* The backend stores a custom integration's category as one of these (app/api/integrations.py). */
export const BACKEND_CATEGORIES = ["Email", "CRM", "Events", "Data & enrichment", "Messaging", "Calendar", "Analytics", "AI", "Other"];
const FROM_BACKEND = {
  Email: "communication", Messaging: "communication", CRM: "crm", Calendar: "productivity",
  Events: "data", "Data & enrichment": "data", Analytics: "data", AI: "ai", Other: "automation",
};

/* ---------------------------------------------------------------- built-in services */

/* `vars`: the key names. `paste`: the page can save them. `plain`: not a secret (shown as text).
   `test`: the backend can check the saved key. `oauth`: connected by signing in (Google). */
export const SERVICES = [
  { key: "claude", name: "Claude", vendor: "Anthropic", category: "ai", logo: "claude", hue: "#D97757", what: "Runs the agents, drafts replies and answers questions in Ask the Brain.", vars: ["ANTHROPIC_API_KEY"], paste: true, test: true, docs: "https://console.anthropic.com/settings/keys", how: "Open the Claude Console, sign in, press Create key, then paste it here. The API is billed per use, separately from Claude plans. Set a monthly spend limit under Billing." },
  { key: "openai", name: "OpenAI", vendor: "OpenAI", category: "ai", mono: "AI", hue: "#10A37F", optional: true, what: "GPT models. Pick one for any agent in Agent Setup.", vars: ["OPENAI_API_KEY"], paste: true, test: true, docs: "https://platform.openai.com/api-keys", how: "On platform.openai.com open API keys, press Create new secret key, then paste it here. Usage is billed by OpenAI." },
  { key: "gemini", name: "Google Gemini", vendor: "Google", category: "ai", mono: "Ge", hue: "#4285F4", optional: true, what: "Gemini models. Pick one for any agent in Agent Setup.", vars: ["GEMINI_API_KEY"], paste: true, test: true, docs: "https://aistudio.google.com/app/apikey", how: "In Google AI Studio press Get API key → Create API key, then paste it here." },
  { key: "deepseek", name: "DeepSeek", vendor: "DeepSeek", category: "ai", mono: "DS", hue: "#4D6BFE", optional: true, what: "DeepSeek chat and reasoning models for any agent.", vars: ["DEEPSEEK_API_KEY"], paste: true, test: true, docs: "https://platform.deepseek.com/api_keys", how: "On platform.deepseek.com open API keys, create one, then paste it here. Top up credit there first." },
  { key: "mistral", name: "Mistral", vendor: "Mistral AI", category: "ai", mono: "Mi", hue: "#FA520F", optional: true, what: "Mistral models for any agent.", vars: ["MISTRAL_API_KEY"], paste: true, test: true, docs: "https://console.mistral.ai/api-keys", how: "In the Mistral console open API keys, create one, then paste it here." },
  { key: "groq", name: "Groq", vendor: "Groq", category: "ai", mono: "Gq", hue: "#F55036", optional: true, what: "Very fast open models (Llama and others) for any agent.", vars: ["GROQ_API_KEY"], paste: true, test: true, docs: "https://console.groq.com/keys", how: "In the Groq console open API Keys, create one, then paste it here." },
  { key: "xai", name: "Grok", vendor: "xAI", category: "ai", mono: "xA", hue: "#111111", optional: true, what: "xAI Grok models for any agent.", vars: ["XAI_API_KEY"], paste: true, test: true, docs: "https://console.x.ai", how: "In the xAI console create an API key, then paste it here." },
  { key: "openrouter", name: "OpenRouter", vendor: "OpenRouter", category: "ai", mono: "OR", hue: "#6467F2", optional: true, what: "One key for hundreds of models from many providers.", vars: ["OPENROUTER_API_KEY"], paste: true, test: true, docs: "https://openrouter.ai/keys", how: "On openrouter.ai open Keys, create one, then paste it here. Model ids look like vendor/model." },
  { key: "instantly", name: "Instantly", vendor: "Instantly.ai", category: "communication", mono: "In", hue: "#2D6BFF", what: "Campaigns, replies and sending accounts. Feeds the Event Map's campaign picker.", vars: ["INSTANTLY_API_KEY"], paste: true, test: true, docs: "https://app.instantly.ai/app/settings/integrations", how: "In Instantly: Settings → Integrations → API keys → Create (API v2). Instantly takes a key, not a Google sign-in." },
  { key: "slack", name: "Slack", vendor: "Slack", category: "communication", mono: "Sl", hue: "#611F69", what: "The Brain reads channels and, once you approve, posts updates.", vars: ["SLACK_BOT_TOKEN"], paste: true, docs: "https://api.slack.com/apps", how: "At api.slack.com/apps create an app, add the bot scopes channels:read, channels:history, groups:read, groups:history and chat:write, press Install to Workspace, then copy the Bot User OAuth Token (xoxb-…). Invite the bot to the channels it should read." },
  { key: "google", name: "Google Workspace", vendor: "Google", category: "productivity", logo: "google", hue: "#4285F4", what: "One Google sign-in for Gmail, Calendar and Sheets across the platform.", vars: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"], plain: ["GOOGLE_OAUTH_CLIENT_ID"], paste: true, oauth: true, docs: "https://console.cloud.google.com/apis/credentials" },
  { key: "luma", name: "Luma", vendor: "Luma", category: "data", mono: "Lu", hue: "#B54CFF", what: "Events and registrations. Hosts the invite links the Event Map hands out.", vars: ["LUMA_API_KEY"], paste: true, docs: "https://lu.ma/home", how: "In Luma: Calendar → Settings → Developer → API key (needs Luma Plus)." },
  { key: "storage", name: "App storage", vendor: "Supabase", category: "infrastructure", logo: "supabase", hue: "#3ECF8E", what: "Saves workflows, the Event Map, memory and settings for the whole team.", vars: ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"], where: "frontend/.env.local (or the Vercel project's environment)" },
  { key: "database", name: "Database", vendor: "Supabase Postgres", category: "infrastructure", logo: "postgres", hue: "#4169E1", what: "Leads, replies, events and agent runs.", vars: ["DATABASE_URL"], where: "backend/.env (or the Vercel project's environment)" },
];
export const SERVICE_BY_KEY = Object.fromEntries(SERVICES.map((s) => [s.key, s]));

/* What each Google service does. Keys match the backend's SERVICE_SCOPES. */
export const GOOGLE_SERVICES = [
  { key: "gmail", name: "Gmail", logo: "gmail", powers: "Reads the inbox for Ask the Brain; sends replies only after you approve them." },
  { key: "calendar", name: "Calendar", logo: "calendar", powers: "Checks availability and adds meetings and event invites once approved." },
  { key: "sheets", name: "Sheets", logo: "sheets", powers: "Reads lead and event sheets; workflows write rows back." },
];

/* ---------------------------------------------------------------- catalog of services you can add */

/* `category` is the backend's value; `group` is where it shows on the page. Values must pass the backend's checks. */
export const CATALOG = [
  { name: "HubSpot", category: "CRM", group: "crm", logo: "hubspot", purpose: "Sync interested leads and meetings into the CRM.", base_url: "https://api.hubapi.com", key_env: "HUBSPOT_API_KEY" },
  { name: "Salesforce", category: "CRM", group: "crm", mono: "Sf", hue: "#00A1E0", purpose: "Create leads and log replies in Salesforce.", base_url: "", key_env: "SALESFORCE_TOKEN" },
  { name: "Pipedrive", category: "CRM", group: "crm", mono: "Pd", hue: "#1A1A1A", purpose: "Add interested leads as deals.", base_url: "https://api.pipedrive.com", key_env: "PIPEDRIVE_API_KEY" },
  { name: "Calendly", category: "Calendar", group: "productivity", logo: "calendly", purpose: "Track meetings booked from replies.", base_url: "https://api.calendly.com", key_env: "CALENDLY_TOKEN" },
  { name: "Notion", category: "Other", group: "productivity", logo: "notion", purpose: "Write call notes and lead pages into Notion.", base_url: "https://api.notion.com", key_env: "NOTION_API_KEY" },
  { name: "Zoom", category: "Calendar", group: "productivity", logo: "zoom", purpose: "Create meeting links for booked calls.", base_url: "https://api.zoom.us", key_env: "ZOOM_API_TOKEN" },
  { name: "Zapier", category: "Other", group: "automation", logo: "zapier", purpose: "Send platform events to your Zaps.", base_url: "https://hooks.zapier.com", key_env: "" },
  { name: "Make", category: "Other", group: "automation", logo: "make", purpose: "Trigger Make scenarios from workflows.", base_url: "https://hook.make.com", key_env: "" },
  { name: "n8n", category: "Other", group: "automation", logo: "n8n", purpose: "Call your n8n workflows by webhook.", base_url: "", key_env: "N8N_API_KEY" },
  { name: "Apollo", category: "Data & enrichment", group: "data", mono: "Ap", hue: "#F5C400", purpose: "Find and enrich leads before campaigns.", base_url: "https://api.apollo.io", key_env: "APOLLO_API_KEY" },
  { name: "Clay", category: "Data & enrichment", group: "data", mono: "Cl", hue: "#111111", purpose: "Enrich lead lists with company data.", base_url: "", key_env: "CLAY_API_KEY" },
  { name: "Airtable", category: "Data & enrichment", group: "data", logo: "airtable", purpose: "Read and update lead tables.", base_url: "https://api.airtable.com", key_env: "AIRTABLE_API_KEY" },
  { name: "Stripe", category: "Analytics", group: "data", logo: "stripe", purpose: "See which leads became paying customers.", base_url: "https://api.stripe.com", key_env: "STRIPE_SECRET_KEY" },
  { name: "Intercom", category: "Messaging", group: "communication", logo: "intercom", purpose: "Hand warm leads to the support inbox.", base_url: "https://api.intercom.io", key_env: "INTERCOM_TOKEN" },
  { name: "Mailchimp", category: "Email", group: "communication", logo: "mailchimp", purpose: "Move event guests into newsletter lists.", base_url: "", key_env: "MAILCHIMP_API_KEY" },
];
const CATALOG_BY_NAME = Object.fromEntries(CATALOG.map((c) => [c.name.toLowerCase(), c]));
export const catalogEntry = (name) => CATALOG_BY_NAME[String(name ?? "").toLowerCase()] ?? null;
export const groupOfCustom = (row) => catalogEntry(row.name)?.group ?? FROM_BACKEND[row.category] ?? "automation";

/* ---------------------------------------------------------------- requests */

const FIELD = { name: "Name", category: "Category", purpose: "What it's for", base_url: "API address", key_env: "Key variable" };

export async function send(path, method = "GET", body) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("The backend can't be reached. Check that it's running, then try again.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    throw new Error(typeof d === "string" ? d
      : Array.isArray(d) && d[0] ? `${FIELD[d[0].loc?.[d[0].loc.length - 1]] ?? "A field"} ${String(d[0].msg).replace(/^Value error, /, "")}`
        : res.status === 401 || res.status === 403 ? "Only admins can change integrations." : `Request failed (${res.status})`);
  }
  return data;
}

/* ---------------------------------------------------------------- health (last check, kept in this browser) */

const HEALTH_KEY = "fnf.integrations.health.v1";
const HEALTH_EVENT = "fnf:integration-health";
const readHealth = () => { try { return JSON.parse(localStorage.getItem(HEALTH_KEY) ?? "{}") ?? {}; } catch { return {}; } };
let health = readHealth();
function setHealth(key, value) {
  health = { ...health, [key]: value };
  if (!value) delete health[key];
  try { localStorage.setItem(HEALTH_KEY, JSON.stringify(health)); } catch { /* this session only */ }
  window.dispatchEvent(new Event(HEALTH_EVENT));
}
export function useHealth() {
  const [, rerender] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    window.addEventListener(HEALTH_EVENT, rerender);
    return () => window.removeEventListener(HEALTH_EVENT, rerender);
  }, []);
  return health;
}

/** Ask the backend whether a service's saved key works. Resolves to { ok, detail, at } and remembers it. */
export async function testConnection(key) {
  let result;
  try {
    result = await send(`/api/connections/${key}/test`, "POST");
  } catch (e) {
    result = { ok: false, detail: e.message, unreachable: true };
  }
  const row = { ok: !!result.ok, detail: result.detail, at: new Date().toISOString(), unreachable: !!result.unreachable };
  if (!row.unreachable) setHealth(key, row);
  return row;
}

/* ---------------------------------------------------------------- status */

export const STATUS = {
  connected: { label: "Connected", tone: "good", dot: "bg-emerald-500", attention: false },
  error: { label: "Authentication error", tone: "bad", dot: "bg-rose-500", attention: true },
  partial: { label: "Needs permissions", tone: "warn", dot: "bg-amber-500", attention: true },
  ready: { label: "Ready to sign in", tone: "warn", dot: "bg-amber-500", attention: true },
  missing: { label: "Not connected", tone: "neutral", dot: "bg-sub/40", attention: false },
  added: { label: "Added", tone: "brand", dot: "bg-accent", attention: false },
  unknown: { label: "Can't check", tone: "warn", dot: "bg-amber-500", attention: false },
  checking: { label: "Checking…", tone: "neutral", dot: "bg-sub/40 animate-pulse", attention: false },
  available: { label: "Available", tone: "neutral", dot: "bg-transparent ring-1 ring-sub/40", attention: false },
};
export const isActive = (status) => status === "connected" || status === "added";

function serviceStatus(s, { backend, google, health: h }) {
  if (s.key === "storage") return supabaseDb ? "connected" : "missing";
  if (backend.loading) return "checking";
  if (backend.offline) return "unknown";
  const configured = !!backend.byKey[s.key];
  if (s.oauth) {
    if (!google?.connected) return configured ? "ready" : "missing";
    return GOOGLE_SERVICES.every((g) => google.services?.[g.key]) ? "connected" : "partial";
  }
  if (!configured) return "missing";
  if (s.test && h[s.key] && !h[s.key].ok) return "error";
  return "connected";
}

/** A short sentence about the service's current state, for cards and the Brain. */
export function statusDetail(item) {
  const h = item.health;
  switch (item.status) {
    case "connected":
      if (item.key === "google" && item.google?.email) return `Signed in as ${item.google.email}`;
      return h?.ok ? `Healthy · checked ${ago(h.at)}` : item.test ? "Key saved · not checked yet" : "Key saved on the server";
    case "error": return h?.detail ?? "The saved key was refused.";
    case "partial": return `Allow ${GOOGLE_SERVICES.filter((g) => !item.google?.services?.[g.key]).map((g) => g.name).join(", ")} to finish`;
    case "ready": return "Client saved · sign in with Google";
    case "added": return "Added · no key needed";
    case "unknown": return "Backend unreachable";
    case "checking": return "Checking…";
    case "available": return "Not added yet";
    default: return item.paste || item.key_env ? "Needs a key" : "Needs setup";
  }
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function useBuiltinStatus(version) {
  const [state, setState] = React.useState({ loading: true, offline: false, byKey: {} });
  React.useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetch(`${BASE}/api/integrations`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => alive && setState({ loading: false, offline: false, byKey: Object.fromEntries(rows.map((r) => [r.key, r.configured])) }))
      .catch(() => alive && setState({ loading: false, offline: true, byKey: {} }));
    return () => { alive = false; };
  }, [version]);
  return state;
}

function useCustomRows(version) {
  const [state, setState] = React.useState({ loading: true, offline: false, rows: [] });
  React.useEffect(() => {
    let alive = true;
    send("/api/integrations/custom")
      .then((rows) => alive && setState({ loading: false, offline: false, rows }))
      .catch(() => alive && setState({ loading: false, offline: true, rows: [] }));
    return () => { alive = false; };
  }, [version]);
  return state;
}

/* One refresh signal for every component that shows integrations. */
const REFRESH_EVENT = "fnf:integrations-refresh";
export const refreshIntegrations = () => window.dispatchEvent(new Event(REFRESH_EVENT));

/**
 * Every integration with its live status.
 * Returns { items, installed, builtins, custom, available, keys, google, backend, counts, loading, offline, refresh }.
 * Each item: { id, key, name, vendor, category, status, detail, health, custom? | catalog?, ...catalog fields }.
 */
export function useIntegrations() {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(REFRESH_EVENT, bump);
    return () => window.removeEventListener(REFRESH_EVENT, bump);
  }, []);
  const backend = useBuiltinStatus(version);
  const customState = useCustomRows(version);
  const keyState = useBackend(`/api/integrations/keys?v=${version}`, {});
  const googleState = useBackend(`/api/google/status?v=${version}`, {});
  const h = useHealth();
  const keys = keyState.data ?? {};
  const google = googleState.data ?? {};

  return React.useMemo(() => {
    const builtins = SERVICES.map((s) => {
      const status = serviceStatus(s, { backend, google, health: h });
      const item = { ...s, id: s.key, status, health: h[s.key], google: s.oauth ? google : undefined };
      return { ...item, detail: statusDetail(item) };
    });
    const custom = customState.rows.map((r) => {
      const cat = catalogEntry(r.name);
      const status = r.key_env ? (r.configured ? "connected" : "missing") : "added";
      const item = {
        ...cat, ...r, id: `custom:${r.id}`, key: `custom:${r.id}`, rowId: r.id, custom: true, category: groupOfCustom(r),
        vendor: r.category, what: r.purpose, status, logo: cat?.logo, mono: cat?.mono ?? initials(r.name), hue: cat?.hue ?? hueFor(r.name),
      };
      return { ...item, detail: statusDetail(item) };
    });
    const taken = new Set(custom.map((c) => c.name.toLowerCase()));
    const available = CATALOG.filter((c) => !taken.has(c.name.toLowerCase())).map((c) => {
      const item = { ...c, id: `catalog:${c.name}`, key: `catalog:${c.name}`, catalog: true, category: c.group, vendor: c.category, what: c.purpose, status: "available" };
      return { ...item, detail: statusDetail(item) };
    });
    const installed = [...builtins, ...custom];
    const counts = {
      total: installed.length,
      active: installed.filter((i) => isActive(i.status)).length,
      attention: installed.filter((i) => STATUS[i.status].attention).length,
      available: available.length,
    };
    return {
      items: [...installed, ...available], installed, builtins, custom, available, keys, google, backend, counts,
      loading: backend.loading || customState.loading, offline: backend.offline, customOffline: customState.offline,
      refresh: refreshIntegrations,
    };
  }, [backend, customState, keys, google, h]);
}

/* ---------------------------------------------------------------- actions */

/** Disconnect: Google signs out; a key-based service has its saved keys removed from the server. */
export async function disconnect(item) {
  if (item.oauth) await disconnectGoogle();
  else if (item.custom) { if (item.key_env && item.configured) await removeKey(item.key_env); }
  else for (const v of item.vars ?? []) await removeKey(v);
  setHealth(item.key, null);
  refreshIntegrations();
}

/** Add a catalog service to the team's list (it then takes a key on its card). */
export async function addFromCatalog(entry) {
  const row = await send("/api/integrations/custom", "POST", { name: entry.name, category: entry.category, purpose: entry.purpose, base_url: entry.base_url || null, key_env: entry.key_env || null });
  refreshIntegrations();
  return row;
}

export async function removeCustom(item) {
  await send(`/api/integrations/custom/${encodeURIComponent(item.rowId)}`, "DELETE");
  refreshIntegrations();
}

export { connectGoogle, saveKey, removeKey };

/* ---------------------------------------------------------------- monograms */

const HUES = ["#2D6BFF", "#B54CFF", "#FF7A45", "#14B8A6", "#E11D74", "#6366F1", "#0EA5E9", "#F59E0B"];
export const hueFor = (s) => HUES[[...String(s)].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length];
export const initials = (s) => (String(s).match(/\b[A-Za-z0-9]/g) ?? ["?"]).slice(0, 2).join("").toUpperCase();

/** A plain-text summary of every installed integration, for Ask the Brain's page context. */
export function integrationsSummary(items) {
  return items.filter((i) => !i.catalog).map((i) => `- ${i.name} (${CATEGORY_LABEL[i.category]}): ${STATUS[i.status].label}. ${i.detail}`).join("\n");
}
