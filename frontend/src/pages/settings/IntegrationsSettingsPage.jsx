/*
  Integrations: one place to connect, check and manage every service the platform uses.

  Layout, top to bottom:
  - Overview: how many services are connected, whether the backend is up, and a chip per service.
  - Core connections: Google Workspace (one sign-in for Gmail, Calendar and Sheets, with a 3-step setup tracker)
    and Claude (key, model, and a live "Test connection" that uses no tokens: POST /api/connections/claude/test).
  - Services (Instantly, Luma, Slack) and Infrastructure (Supabase) as expandable rows.
  - Third-party integrations the admin adds (GET/POST/DELETE /api/integrations/custom), from a template or scratch.

  Status is real: the backend reports which keys are set (GET /api/integrations, booleans only), and app storage is
  connected when the Supabase values are in frontend/.env.local. Keys are pasted on the page
  (PUT /api/integrations/keys/NAME, saved in Supabase's server-only table app_private, or backend/.env without
  Supabase) and never shown again. Google's token stays on the backend.
  Claude, Instantly, Luma and Slack aren't Google services, so Google sign-in can't connect them: they use a key.
*/
import React from "react";
import clsx from "clsx";
import {
  BarChart3 as UsageIcon, CalendarDays as CalendarIcon, Check as CheckIcon, ChevronDown as ChevronDownIcon,
  CircleCheck as CircleCheckIcon, CircleDashed as CircleDashedIcon, Copy as CopyIcon, ExternalLink as ExternalLinkIcon,
  KeyRound as KeyIcon, Loader2 as LoaderIcon, LogIn as LogInIcon, Mail as MailIcon, Plus as PlusIcon,
  RefreshCw as RefreshIcon, Server as ServerIcon, Sheet as SheetIcon, Sparkles as SparklesIcon, Trash2 as Trash2Icon,
  TriangleAlert as AlertIcon, Zap as ZapIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, ConfirmDialog, Drawer, PageHeader } from "../../components/ui.jsx";
import { supabaseDb } from "../../lib/supabaseStore.js";
import { call, connectGoogle, disconnectGoogle, removeKey, saveKey, useBackend } from "../../lib/brain.js";

const BASE = import.meta.env.VITE_API_URL ?? "";

/* Built-in services. `vars` are the environment variable names to set; `where` is the file.
   `paste`: the backend accepts these keys from the page. `plain`: the value is not a secret (shown as text).
   `test`: the backend can check the saved key (POST /api/connections/{key}/test). */
const SERVICES = [
  { key: "google", name: "Google Workspace", label: "Gmail · Calendar · Sheets", group: "Core", mono: "G", hue: "#4285F4", what: "One Google sign-in for the whole platform.", vars: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"], plain: ["GOOGLE_OAUTH_CLIENT_ID"], where: "backend/.env", paste: true, oauth: true },
  { key: "claude", name: "Claude", label: "AI", group: "Core", mono: "Cl", hue: "#D97757", what: "Runs the agents, drafts replies and answers questions in Ask the Brain.", vars: ["ANTHROPIC_API_KEY"], where: "backend/.env", paste: true, test: true },
  { key: "instantly", name: "Instantly", label: "Cold email", group: "Services", mono: "In", hue: "#2D6BFF", what: "Campaigns, replies and sending accounts. Feeds the Event Map's campaign picker.", vars: ["INSTANTLY_API_KEY"], where: "backend/.env", paste: true, test: true, how: "In Instantly: Settings → Integrations → API keys → Create (API v2). Instantly's API takes a key, not Google sign-in." },
  { key: "luma", name: "Luma", label: "Events", group: "Services", mono: "Lu", hue: "#B54CFF", what: "Events and registrations.", vars: ["LUMA_API_KEY"], where: "backend/.env", paste: true, how: "In Luma: Calendar → Settings → Developer → API key (needs Luma Plus)." },
  { key: "slack", name: "Slack", label: "Team chat", group: "Services", mono: "Sl", hue: "#611F69", what: "The Brain reads channels and, once you approve, posts updates.", vars: ["SLACK_BOT_TOKEN"], where: "backend/.env", paste: true, how: "At api.slack.com/apps create an app, add bot scopes channels:read, channels:history, groups:read, groups:history and chat:write, press “Install to Workspace”, then copy the Bot User OAuth Token (xoxb-…). Invite the bot to the channels it should read." },
  { key: "storage", name: "Supabase", label: "App storage", group: "Infrastructure", mono: "Sb", hue: "#3ECF8E", what: "Saves workflows, the Event Map and settings for the whole team.", vars: ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"], where: "frontend/.env.local" },
  { key: "database", name: "Supabase", label: "Backend database", group: "Infrastructure", mono: "DB", hue: "#3ECF8E", what: "Leads, replies, events and agent runs.", vars: ["DATABASE_URL"], where: "backend/.env" },
];

/* What each Google service does across the platform. Keys match the backend's SERVICE_SCOPES. */
const GOOGLE_SERVICES = [
  { key: "gmail", name: "Gmail", icon: MailIcon, color: "#EA4335", powers: "Reads the inbox for Ask the Brain; sends replies only after you approve them." },
  { key: "calendar", name: "Calendar", icon: CalendarIcon, color: "#4285F4", powers: "Checks availability and adds meetings and event invites once approved." },
  { key: "sheets", name: "Sheets", icon: SheetIcon, color: "#34A853", powers: "Reads lead and event sheets; workflows write rows back." },
];

const CLAUDE_POWERS = ["Ask the Brain", "Reply drafts", "Agents & workflows", "Copy analysis"];

/* Quick starts for the Add drawer. Values must pass the backend's checks. */
const TEMPLATES = [
  { name: "HubSpot", category: "CRM", purpose: "Sync interested leads and meetings into the CRM.", base_url: "https://api.hubapi.com", key_env: "HUBSPOT_API_KEY" },
  { name: "Salesforce", category: "CRM", purpose: "Create leads and log replies in Salesforce.", base_url: "", key_env: "SALESFORCE_TOKEN" },
  { name: "Pipedrive", category: "CRM", purpose: "Add interested leads as deals.", base_url: "https://api.pipedrive.com", key_env: "PIPEDRIVE_API_KEY" },
  { name: "Apollo", category: "Data & enrichment", purpose: "Find and enrich leads before campaigns.", base_url: "https://api.apollo.io", key_env: "APOLLO_API_KEY" },
  { name: "Clay", category: "Data & enrichment", purpose: "Enrich lead lists with company data.", base_url: "", key_env: "CLAY_API_KEY" },
  { name: "Calendly", category: "Calendar", purpose: "Track meetings booked from replies.", base_url: "https://api.calendly.com", key_env: "CALENDLY_TOKEN" },
];

const CATEGORIES = ["Email", "CRM", "Events", "Data & enrichment", "Messaging", "Calendar", "Analytics", "AI", "Other"];
const EMPTY = { name: "", category: "CRM", purpose: "", base_url: "", key_env: "" };
const LABEL = { name: "Name", category: "Category", purpose: "What it's for", base_url: "API address", key_env: "Key variable" };
const KEY_ENV = /^[A-Z][A-Z0-9_]{1,60}_(KEY|TOKEN|SECRET)$/;
const IS_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);

async function send(path, method, body) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("The backend is not running. Start it from the backend folder.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data.detail;
    const msg = typeof d === "string" ? d
      : Array.isArray(d) && d[0] ? `${LABEL[d[0].loc?.[d[0].loc.length - 1]] ?? "A field"} ${String(d[0].msg).replace(/^Value error, /, "")}`
        : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

function useBackendIntegrations(version) {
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

function useCustomIntegrations(version) {
  const [state, setState] = React.useState({ loading: true, offline: false, rows: [] });
  React.useEffect(() => {
    let alive = true;
    send("/api/integrations/custom", "GET")
      .then((rows) => alive && setState({ loading: false, offline: false, rows }))
      .catch(() => alive && setState({ loading: false, offline: true, rows: [] }));
    return () => { alive = false; };
  }, [version]);
  return state;
}

function statusOf(service, backend, google) {
  if (service.key === "storage") return supabaseDb ? "connected" : "missing";
  if (backend.loading) return "checking";
  if (backend.offline) return "unknown";
  if (service.oauth) return google?.connected ? "connected" : backend.byKey[service.key] ? "ready" : "missing";
  return backend.byKey[service.key] ? "connected" : "missing";
}

const STATUS = {
  connected: { tone: "good", icon: CircleCheckIcon, label: "Connected", dot: "bg-emerald-500" },
  missing: { tone: "neutral", icon: CircleDashedIcon, label: "Not connected", dot: "bg-sub/50" },
  ready: { tone: "warn", icon: LogInIcon, label: "Ready to sign in", dot: "bg-amber-500" },
  unknown: { tone: "warn", icon: AlertIcon, label: "Can't check", dot: "bg-amber-500" },
  checking: { tone: "neutral", icon: CircleDashedIcon, label: "Checking…", dot: "bg-sub/50 animate-pulse" },
  nokey: { tone: "neutral", icon: CircleDashedIcon, label: "No key needed", dot: "bg-sub/50" },
};

/* ---------------------------------------------------------------- small pieces */

function Monogram({ text, hue, size = 40 }) {
  return (
    <span
      aria-hidden="true"
      className="shrink-0 inline-flex items-center justify-center rounded-[11px] font-display font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `linear-gradient(145deg, ${hue}, color-mix(in srgb, ${hue} 70%, #000))`, boxShadow: `0 4px 12px -6px ${hue}` }}
    >
      {text}
    </span>
  );
}

function GoogleMark({ size = 40 }) {
  return (
    <span aria-hidden="true" className="shrink-0 inline-flex items-center justify-center rounded-[11px] bg-white ring-1 ring-black/5 shadow-sm" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" width={size * 0.55} height={size * 0.55}>
        <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
        <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
        <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
        <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
      </svg>
    </span>
  );
}

const HUES = ["#2D6BFF", "#B54CFF", "#FF7A45", "#14B8A6", "#E11D74", "#6366F1", "#0EA5E9", "#F59E0B"];
const hueFor = (s) => HUES[[...s].reduce((n, c) => n + c.charCodeAt(0), 0) % HUES.length];
const initials = (s) => (s.match(/\b[A-Za-z0-9]/g) ?? ["?"]).slice(0, 2).join("").toUpperCase();

function StatusPill({ status }) {
  const s = STATUS[status];
  return <Badge tone={s.tone}><s.icon size={12} className="inline -mt-0.5 mr-1" />{s.label}</Badge>;
}

function CopyChip({ text }) {
  const [done, setDone] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => { try { await navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* ignore */ } }}
      className="group inline-flex max-w-full items-center gap-1.5 self-start rounded-[7px] bg-panel px-2 py-1 font-mono text-[11.5px] text-ink ring-1 ring-line transition-colors hover:bg-accent/10"
      title={`Copy ${text}`}
      aria-label={`Copy ${text}`}
    >
      <span className="truncate">{text}</span>
      {done ? <CheckIcon size={12} className="shrink-0 text-accent" /> : <CopyIcon size={12} className="shrink-0 text-sub group-hover:text-accent" />}
    </button>
  );
}

/** Smoothly opens and closes its children. Closed content is inert, so it can't be tabbed into. */
function Collapse({ open, children }) {
  return (
    <div className={clsx("grid transition-[grid-template-rows,opacity] duration-300 ease-spring", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} {...(open ? {} : { inert: "" })}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function SectionTitle({ children, sub, action }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-sub">{children}</h2>
        {sub && <p className="mt-1 text-[13px] text-sub">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

/** "Test connection": asks the backend whether the saved key works. */
function TestButton({ service, disabled }) {
  const [state, setState] = React.useState({ busy: false, result: null });
  const run = async () => {
    setState({ busy: true, result: null });
    try {
      setState({ busy: false, result: await send(`/api/connections/${service}/test`, "POST") });
    } catch (e) {
      setState({ busy: false, result: { ok: false, detail: e.message } });
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <button type="button" className="btn !py-1 !px-2.5 !text-xs self-start" onClick={run} disabled={disabled || state.busy}>
        {state.busy ? <LoaderIcon size={13} className="animate-spin" /> : <ZapIcon size={13} />}{state.busy ? "Testing…" : "Test connection"}
      </button>
      {state.result && (
        <span role="status" className={clsx("flex items-start gap-1.5 text-[12px]", state.result.ok ? "text-emerald-600" : "text-danger")}>
          {state.result.ok ? <CheckIcon size={13} className="mt-px shrink-0" /> : <AlertIcon size={13} className="mt-px shrink-0" />}{state.result.detail}
        </span>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- paste a key */

/** One key: paste and save, or remove. The value goes straight to the backend and is never shown again. */
function KeyForm({ name, isSet, plain = false, disabled, onChange }) {
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setValue("");
      onChange?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e) => { e.preventDefault(); if (value.trim()) run(() => saveKey(name, value.trim())); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11.5px] text-ink truncate">{name}</span>
        {isSet && <span className="text-[11.5px] text-emerald-600 flex items-center gap-1 shrink-0"><CheckIcon size={12} />Saved</span>}
      </div>
      <div className="flex gap-1.5">
        <input
          type={plain ? "text" : "password"}
          className="input flex-1 min-w-0 !h-8 !text-[13px] font-mono"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={isSet ? "Paste a new value to replace it" : plain ? "Paste the value" : "Paste the key"}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled || busy}
          aria-label={`${name} value`}
        />
        <button type="submit" className="btn-primary !h-8 !py-0 !px-2.5 !text-xs shrink-0" disabled={disabled || busy || !value.trim()}>{busy ? "Saving…" : "Save"}</button>
        {isSet && (
          <button type="button" className="btn !h-8 !p-0 !w-8 justify-center shrink-0" title={`Remove ${name}`} aria-label={`Remove ${name}`} disabled={disabled || busy} onClick={() => run(() => removeKey(name))}>
            <Trash2Icon size={13} />
          </button>
        )}
      </div>
      {error && <span className="text-[12px] text-danger" role="alert">{error}</span>}
    </form>
  );
}

const SavedNote = ({ offline }) => (offline
  ? <span className="text-xs text-amber-600">Start the backend to save keys.</span>
  : <span className="flex items-center gap-1.5 text-xs text-sub"><KeyIcon size={12} />Saved on the server only. Never shown again.</span>);

/* ---------------------------------------------------------------- Google Workspace */

function Step({ n, done, active, last = false, title, children }) {
  return (
    <li className={clsx("relative flex gap-3", !last && "pb-4")}>
      {!last && <span className="absolute left-[11px] top-7 bottom-1 w-px bg-line" aria-hidden="true" />}
      <span className={clsx(
        "relative mt-px flex h-[23px] w-[23px] shrink-0 items-center justify-center rounded-full text-[11.5px] font-semibold transition-colors duration-300",
        done ? "bg-emerald-500 text-white" : active ? "bg-accent text-white" : "bg-muted text-sub",
      )}>
        {done ? <CheckIcon size={13} strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <div className={clsx("text-[13.5px] font-medium", done || active ? "text-ink" : "text-sub")}>{title}</div>
        {children && <div className="mt-1.5">{children}</div>}
      </div>
    </li>
  );
}

function GooglePanel({ s, status, google, keys, offline, onChange }) {
  const clientReady = !!keys.GOOGLE_OAUTH_CLIENT_ID && !!keys.GOOGLE_OAUTH_CLIENT_SECRET;
  const services = google.services ?? {};
  const allGranted = GOOGLE_SERVICES.every((g) => services[g.key]);
  const missing = GOOGLE_SERVICES.filter((g) => !services[g.key]).map((g) => g.name);
  const [setupOpen, setSetupOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(null);
  const [error, setError] = React.useState(null);
  const showSetup = setupOpen || (!clientReady && !offline);
  const redirect = IS_LOCAL ? (google.redirect_uri ?? "http://localhost:8000/api/google/callback") : `${window.location.origin}/api/google/callback`;

  const go = async () => {
    setBusy("connect");
    setError(null);
    try { await connectGoogle(); } catch (e) { setError(e.message); setBusy(null); }
  };
  const disconnect = async () => {
    setBusy("disconnect");
    setError(null);
    try { await disconnectGoogle(); onChange(); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };

  return (
    <section className="card flex w-full min-w-0 flex-col overflow-hidden" aria-labelledby="google-title">
      <div className="flex items-start gap-3 p-5 pb-4">
        <GoogleMark size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="google-title" className="font-display text-[16px] font-semibold">{s.name}</h3>
            <StatusPill status={status} />
          </div>
          <p className="mt-0.5 text-[13px] text-sub">Connect once and Gmail, Calendar and Sheets work everywhere in the platform.</p>
        </div>
      </div>

      <div className="grid gap-5 px-5 pb-5 md:grid-cols-2">
      <ul className="flex flex-col gap-2" aria-label="Google services">
        {GOOGLE_SERVICES.map((g) => {
          const on = !!services[g.key];
          return (
            <li key={g.key} className={clsx("flex items-start gap-3 rounded-[11px] border px-3 py-2.5 transition-colors", on ? "border-emerald-500/30 bg-emerald-500/5" : "border-line")}>
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px]" style={{ background: `color-mix(in srgb, ${g.color} 14%, transparent)` }}>
                <g.icon size={15} style={{ color: g.color }} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium">{g.name}</span>
                  <span className={clsx("ml-auto text-[11px]", on ? "text-emerald-600" : "text-sub")}>{on ? "Allowed" : "Not allowed yet"}</span>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug text-sub">{g.powers}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <ol aria-label="Google setup steps">
        <Step n={1} done={clientReady} active={!clientReady} title="Add your Google OAuth client">
          {clientReady && !setupOpen && (
            <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setSetupOpen(true)}>Change client ID or secret</button>
          )}
          <Collapse open={showSetup}>
            <div className="flex flex-col gap-3 rounded-[11px] bg-muted/60 p-3 text-xs text-sub">
              <span className="leading-relaxed">
                In Google Cloud, turn on the Gmail, Google Calendar and Google Sheets APIs, add yourself as a test user on the
                OAuth consent screen, then create an OAuth client (type “Web application”) with this redirect address:
              </span>
              <CopyChip text={redirect} />
              {s.vars.map((v) => <KeyForm key={v} name={v} isSet={!!keys[v]} plain={s.plain?.includes(v)} disabled={offline} onChange={onChange} />)}
              <div className="flex items-center justify-between gap-2">
                <SavedNote offline={offline} />
                {clientReady && <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setSetupOpen(false)}>Done</button>}
              </div>
            </div>
          </Collapse>
        </Step>
        <Step n={2} done={!!google.connected} active={clientReady && !google.connected} title={google.connected ? <>Signed in{google.email ? <> as <span className="font-semibold">{google.email}</span></> : ""}</> : "Sign in with Google"}>
          {!google.connected && clientReady && <span className="text-[12px] text-sub">Choose the account whose inbox, calendar and sheets the platform may use, and tick every permission.</span>}
        </Step>
        <Step last n={3} done={!!google.connected && allGranted} active={!!google.connected && !allGranted} title={google.connected && !allGranted ? `Allow ${missing.join(", ")}` : "Every Google service ready"} />
      </ol>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line bg-muted/30 px-5 py-3.5">
        {!google.connected ? (
          <button type="button" className="btn-primary" disabled={!clientReady || offline || busy === "connect"} onClick={go}>
            {busy === "connect" ? <LoaderIcon size={14} className="animate-spin" /> : <LogInIcon size={14} />}Connect with Google
          </button>
        ) : (
          <>
            {!allGranted && (
              <button type="button" className="btn-primary" disabled={offline || !!busy} onClick={go}>
                <LogInIcon size={14} />Reconnect for {missing.join(", ")}
              </button>
            )}
            <button type="button" className="btn" disabled={offline || !!busy} onClick={go}>Switch account</button>
            <button type="button" className="btn" disabled={offline || !!busy} onClick={disconnect}>{busy === "disconnect" ? "Disconnecting…" : "Disconnect"}</button>
          </>
        )}
        <span className="ml-auto text-[11.5px] text-sub">{!clientReady && !offline ? "Finish step 1 first." : "The token stays on the server."}</span>
        {error && <span className="basis-full text-[12px] text-danger" role="alert">{error}</span>}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Claude */

/* Claude chats signed in through the connector (admins only: others get a 403 and see nothing here). */
function ClaudeSessions({ version }) {
  const sessions = useBackend(`/api/mcp/sessions?v=${version}`, null);
  const [busy, setBusy] = React.useState("");
  const [error, setError] = React.useState("");
  const active = Array.isArray(sessions.data) ? sessions.data.filter((x) => x.active) : [];
  if (!active.length) return null;
  const disconnect = async (id) => {
    setBusy(id); setError("");
    try { await call(`/api/mcp/sessions/${encodeURIComponent(id)}/revoke`, { method: "POST" }); sessions.reload(); }
    catch (e) { setError(e.message); }
    setBusy("");
  };
  return (
    <div className="flex flex-col gap-1.5 border-t border-line pt-2">
      <span className="text-[12px] font-medium text-ink">Connected Claude sessions</span>
      {active.map((x) => (
        <div key={x.id} className="flex items-center justify-between gap-2">
          <span className="truncate">{x.email} · {x.client} · since {String(x.created || "").slice(0, 10)}</span>
          <button type="button" className="shrink-0 text-[12px] text-danger hover:underline disabled:opacity-60" disabled={busy === x.id} onClick={() => disconnect(x.id)}>
            {busy === x.id ? "Disconnecting…" : "Disconnect"}
          </button>
        </div>
      ))}
      {error && <span className="text-danger">{error}</span>}
    </div>
  );
}

function ClaudePanel({ s, status, keys, offline, onChange, version }) {
  const ai = useBackend(`/api/ai/status?v=${version}`, null);
  const model = ai.data?.model;
  const connected = status === "connected";
  const [editing, setEditing] = React.useState(false);
  const showKey = editing || (!connected && !offline);
  return (
    <section className="card flex w-full min-w-0 flex-col overflow-hidden" aria-labelledby="claude-title">
      <div className="flex items-start gap-3 p-5 pb-4">
        <Monogram text={<SparklesIcon size={19} />} hue={s.hue} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="claude-title" className="font-display text-[16px] font-semibold">Claude</h3>
            <StatusPill status={status} />
          </div>
          <p className="mt-0.5 text-[13px] text-sub">{s.what}</p>
        </div>
      </div>

      <div className="grid gap-5 px-5 pb-5 md:grid-cols-2">
      <div className="flex flex-col gap-3">
      <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
        <div className="rounded-[11px] border border-line px-3 py-2.5">
          <dt className="text-sub">Model</dt>
          <dd className="mt-0.5 truncate font-mono text-[12.5px] text-ink" title={model}>{model ?? (ai.state === "loading" ? "…" : "—")}</dd>
        </div>
        <div className="rounded-[11px] border border-line px-3 py-2.5">
          <dt className="text-sub">API key</dt>
          <dd className="mt-0.5 text-ink">{keys.ANTHROPIC_API_KEY ? "Saved on the server" : offline ? "Can't check" : "Not added"}</dd>
        </div>
      </dl>

      <div className="flex flex-wrap gap-1.5" aria-label="Claude powers">
        {CLAUDE_POWERS.map((p) => <span key={p} className="chip bg-muted text-[11.5px] text-sub">{p}</span>)}
      </div>

      <div className="flex flex-col gap-2 rounded-[11px] border border-line px-3 py-2.5 text-xs text-sub">
        <span className="text-[12.5px] font-medium text-ink">Have a Claude plan (Pro, Max, Team)? Use it here.</span>
        <span className="leading-relaxed">
          In claude.ai open Settings → Connectors → Add custom connector, paste this address, then sign in and press Allow.
          Your Claude chats can then use this system's tools; usage counts against your plan. Ask the Brain and the
          agents on this website still need an API key.
        </span>
        <div><CopyChip text={`${window.location.origin}/api/mcp`} /></div>
        <ClaudeSessions version={version} />
      </div>
      </div>

      <div className="flex flex-col gap-3">
        {connected && !editing && (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <TestButton service="claude" disabled={offline} />
            <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setEditing(true)}>Replace key</button>
          </div>
        )}
        <Collapse open={showKey}>
          <div className="flex flex-col gap-3 rounded-[11px] bg-muted/60 p-3 text-xs text-sub">
            <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="btn-primary !text-[13px] justify-center">
              Open Claude Console <ExternalLinkIcon size={13} />
            </a>
            <span className="leading-relaxed">
              Sign in there (Continue with Google works), press Create key, copy it and paste it below. Claude plans
              (Pro, Max, Team) can't be used by apps like this one: the API is billed per use, separately. Set a
              monthly spend limit under Billing in the Console.
            </span>
            <KeyForm name="ANTHROPIC_API_KEY" isSet={!!keys.ANTHROPIC_API_KEY} disabled={offline} onChange={() => { setEditing(false); onChange(); }} />
            <div className="flex items-center justify-between gap-2">
              <SavedNote offline={offline} />
              {connected && <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setEditing(false)}>Cancel</button>}
            </div>
          </div>
        </Collapse>
      </div>
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-line bg-muted/30 px-5 py-3.5">
        <Link to="/settings/usage" className="btn"><UsageIcon size={14} />Usage & cost</Link>
        <span className="ml-auto text-[11.5px] text-sub">{connected ? "Testing reads the model's details. It uses no tokens." : "The key is used only on the server."}</span>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- service row */

function ServiceRow({ s, status, keys, offline, onChange }) {
  const [open, setOpen] = React.useState(false);
  const connected = status === "connected";
  const panelId = `svc-${s.key}`;
  return (
    <li id={`integration-${s.key}`} className="scroll-mt-24">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
        <Monogram text={s.mono} hue={s.hue} size={38} />
        <div className="min-w-[180px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{s.name}</span>
            <span className="text-xs text-sub">{s.label}</span>
          </div>
          <p className="mt-0.5 text-[13px] text-sub">{s.what}</p>
        </div>
        <StatusPill status={status} />
        <button type="button" className={clsx(connected || !s.paste ? "btn" : "btn-primary", "!py-1.5 !px-3 !text-xs")} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((o) => !o)}>
          {connected ? "Manage" : s.paste ? "Connect" : "Set up"}
          <ChevronDownIcon size={13} className={clsx("transition-transform duration-200", open && "rotate-180")} />
        </button>
      </div>
      <Collapse open={open}>
        <div id={panelId} className="px-5 pb-5 sm:pl-[78px]">
          {s.paste ? (
            <div className="grid gap-4 rounded-[12px] bg-muted/60 p-4 text-xs text-sub md:grid-cols-2">
              <div className="flex flex-col gap-3">
                {s.how && <span className="leading-relaxed">{s.how}</span>}
                {s.test && connected && <TestButton service={s.key} disabled={offline} />}
              </div>
              <div className="flex flex-col gap-3">
                {s.vars.map((v) => <KeyForm key={v} name={v} isSet={!!keys[v]} plain={s.plain?.includes(v)} disabled={offline} onChange={onChange} />)}
                <SavedNote offline={offline} />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-[12px] bg-muted/60 p-4 text-xs text-sub">
              <span>{connected ? "Set in" : "Add to"} <code className="text-ink">{s.where}</code>:</span>
              <div className="flex flex-wrap gap-1.5">{s.vars.map((v) => <CopyChip key={v} text={v} />)}</div>
              {!connected && <span>Then restart {s.where.startsWith("frontend") ? "the frontend" : "the backend"} and press Refresh.</span>}
            </div>
          )}
        </div>
      </Collapse>
    </li>
  );
}

/* ---------------------------------------------------------------- third-party card */

function CustomCard({ r, onRemove, onChange }) {
  return (
    <div className="card p-4 flex flex-col min-w-0">
      <div className="flex items-start gap-3">
        <Monogram text={initials(r.name)} hue={hueFor(r.name)} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold truncate" title={r.name}>{r.name}</span>
            <span className="chip bg-muted text-[11px] text-sub shrink-0">{r.category}</span>
          </div>
          <p className="text-[13px] text-sub mt-0.5 line-clamp-2">{r.purpose}</p>
        </div>
        <button type="button" className="btn !p-1.5 shrink-0" onClick={() => onRemove(r)} aria-label={`Remove ${r.name}`} title="Remove"><Trash2Icon size={14} /></button>
      </div>
      <div className="mt-3 pt-3 border-t border-line flex flex-wrap items-center gap-2">
        <StatusPill status={r.status} />
        {r.key_env && <CopyChip text={r.key_env} />}
        {r.base_url && <span className="text-xs text-sub truncate min-w-0" title={r.base_url}>{r.base_url.replace(/^https:\/\//, "")}</span>}
      </div>
      {r.key_env && <div className="mt-3"><KeyForm name={r.key_env} isSet={r.configured} onChange={onChange} /></div>}
    </div>
  );
}

/* ---------------------------------------------------------------- add drawer */

function AddIntegrationDrawer({ open, onClose, onAdded, existing }) {
  const [form, setForm] = React.useState(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [picked, setPicked] = React.useState(null);
  React.useEffect(() => { if (open) { setForm(EMPTY); setError(null); setPicked(null); } }, [open]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const taken = new Set(existing.map((r) => r.name.toLowerCase()));
  const pick = (t) => { setForm({ ...t }); setPicked(t.name); setError(null); };

  const keyOk = !form.key_env || KEY_ENV.test(form.key_env);
  const urlOk = !form.base_url || /^https:\/\/[^\s?]+$/.test(form.base_url);
  const ready = form.name.trim().length >= 2 && form.purpose.trim().length >= 3 && keyOk && urlOk;

  const submit = async (e) => {
    e?.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const row = await send("/api/integrations/custom", "POST", { ...form, base_url: form.base_url || null, key_env: form.key_env || null });
      onAdded(row);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const field = "flex flex-col gap-1.5 text-sm";
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add an integration"
      sub="Pick a common service or describe your own, then paste its key on its card."
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="add-integration" className="btn-primary" disabled={busy || !ready}>{busy ? "Adding…" : "Add integration"}</button>
        </div>
      }
    >
      <div className="mb-5">
        <div className="text-xs font-semibold uppercase tracking-wide text-sub mb-2">Quick start</div>
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATES.map((t) => {
            const already = taken.has(t.name.toLowerCase());
            return (
              <button
                type="button"
                key={t.name}
                disabled={already}
                onClick={() => pick(t)}
                aria-pressed={picked === t.name}
                className={clsx(
                  "flex items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors disabled:opacity-45 disabled:cursor-not-allowed",
                  picked === t.name ? "border-accent bg-accent/10" : "border-line hover:bg-muted",
                )}
              >
                <Monogram text={initials(t.name)} hue={hueFor(t.name)} size={28} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium truncate">{t.name}</span>
                  <span className="block text-[11px] text-sub truncate">{already ? "Already added" : t.category}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <form id="add-integration" className="flex flex-col gap-4" onSubmit={submit}>
        <div className="text-xs font-semibold uppercase tracking-wide text-sub -mb-1">{picked ? `${picked} details` : "Or describe your own"}</div>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <label className={field}>
            <span className="font-medium">Name</span>
            <input className="input w-full" value={form.name} onChange={(e) => { set("name")(e); setPicked(null); }} placeholder="HubSpot" maxLength={60} required />
          </label>
          <label className={field}>
            <span className="font-medium">Category</span>
            <select className="input" value={form.category} onChange={set("category")}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className={field}>
          <span className="font-medium">What it's for</span>
          <textarea className="input w-full" rows={2} value={form.purpose} onChange={set("purpose")} placeholder="Sync interested leads into the CRM." maxLength={240} required />
        </label>
        <label className={field}>
          <span className="font-medium">API address <span className="text-sub font-normal">(optional)</span></span>
          <input className={clsx("input w-full", !urlOk && "!border-danger")} value={form.base_url} onChange={set("base_url")} placeholder="https://api.example.com" maxLength={300} inputMode="url" aria-invalid={!urlOk} />
          <span className={clsx("text-xs", urlOk ? "text-sub" : "text-danger")}>{urlOk ? "Starts with https://. Never put a key in the address." : "Use an https:// address with no ? part."}</span>
        </label>
        <label className={field}>
          <span className="font-medium">Key variable name <span className="text-sub font-normal">(optional)</span></span>
          <input className={clsx("input w-full font-mono", !keyOk && "!border-danger")} value={form.key_env} onChange={(e) => setForm((f) => ({ ...f, key_env: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))} placeholder="HUBSPOT_API_KEY" maxLength={64} autoComplete="off" spellCheck={false} aria-invalid={!keyOk} />
          <span className={clsx("text-xs", keyOk ? "text-sub" : "text-danger")}>{keyOk ? "The name to store it under, ending in _KEY, _TOKEN or _SECRET. Not the key itself." : "End the name with _KEY, _TOKEN or _SECRET."}</span>
        </label>
        {form.key_env && keyOk && (
          <div className="rounded-[10px] bg-muted px-3 py-2.5 text-xs text-sub">
            After adding, paste the key on the integration's card. It is saved on the server as <code className="text-ink">{form.key_env}</code> and never shown again.
          </div>
        )}
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </form>
    </Drawer>
  );
}

/* ---------------------------------------------------------------- page */

const isOk = (x) => x.status === "connected" || x.status === "nokey";
const GROUPS = [
  ["Services", "Outreach, events and team chat. Each takes an API key."],
  ["Infrastructure", "Where the app keeps its data. Set in environment files."],
];

function IntegrationsSettingsPage() {
  const [version, setVersion] = React.useState(0);
  const backend = useBackendIntegrations(version);
  const custom = useCustomIntegrations(version);
  const keyState = useBackend(`/api/integrations/keys?v=${version}`, {});
  const googleState = useBackend(`/api/google/status?v=${version}`, {});
  const keys = keyState.data ?? {};
  const google = googleState.data ?? {};
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState(null);
  const [note, setNote] = React.useState(null);
  const refresh = () => setVersion((v) => v + 1);

  const services = SERVICES.map((s) => ({ ...s, status: statusOf(s, backend, google) }));
  const byKey = Object.fromEntries(services.map((s) => [s.key, s]));
  const customRows = custom.rows.map((r) => ({ ...r, status: r.key_env ? (r.configured ? "connected" : "missing") : "nokey" }));
  const all = [...services, ...customRows];
  const connected = all.filter(isOk).length;
  const pct = all.length ? Math.round((connected / all.length) * 100) : 0;
  const offline = backend.offline;

  const remove = async () => {
    const row = removing;
    setRemoving(null);
    try {
      await send(`/api/integrations/custom/${encodeURIComponent(row.id)}`, "DELETE");
      setNote({ tone: "ok", text: `Removed ${row.name}.` });
    } catch (e) {
      setNote({ tone: "bad", text: e.message });
    }
    refresh();
  };
  const jump = (key) => document.getElementById(`integration-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <React.Fragment>
      <PageHeader
        title="Integrations"
        sub="Connect, check and manage every service the platform uses. Keys are saved on the server and never shown again."
        actions={
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={refresh}><RefreshIcon size={14} className={clsx((backend.loading || custom.loading) && "animate-spin")} />Refresh</button>
            <button type="button" className="btn-primary" onClick={() => setAdding(true)} disabled={custom.offline} title={custom.offline ? "Start the backend to add an integration" : undefined}>
              <PlusIcon size={14} />Add integration
            </button>
          </div>
        }
      />

      {/* Overview */}
      <div className="card mb-6 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <div className="relative h-14 w-14 shrink-0" role="img" aria-label={`${connected} of ${all.length} connected`}>
              <svg viewBox="0 0 36 36" className="h-14 w-14 -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgb(var(--muted))" strokeWidth="4" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgb(var(--accent))" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} style={{ transition: "stroke-dasharray .6s cubic-bezier(.2,.9,.25,1)" }} />
              </svg>
              <span className="num absolute inset-0 flex items-center justify-center text-[13px] font-semibold">{pct}%</span>
            </div>
            <div className="min-w-0">
              <div className="font-display text-lg font-semibold leading-tight"><span className="num">{connected}</span> of <span className="num">{all.length}</span> connected</div>
              <div className="text-sm text-sub">{all.length - connected ? `${all.length - connected} still need${all.length - connected === 1 ? "s" : ""} a key or setup.` : "Everything is set up."}</div>
            </div>
          </div>
          <div className={clsx("flex items-center gap-2.5 self-start rounded-[10px] px-3 py-2 text-sm sm:self-auto", offline ? "bg-amber-500/10" : "bg-muted")}>
            <ServerIcon size={15} className={offline ? "text-amber-500" : "text-sub"} />
            <span className="flex items-center gap-1.5">
              <span className={clsx("h-2 w-2 rounded-full", backend.loading ? "bg-sub animate-pulse" : offline ? "bg-amber-500" : "bg-emerald-500")} />
              {backend.loading ? "Checking backend…" : offline ? "Backend offline" : "Backend online"}
            </span>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-4">
          {services.map((s) => (
            <button key={s.key} type="button" onClick={() => jump(s.key)} className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-[12px] text-ink transition-colors hover:bg-muted" title={STATUS[s.status].label}>
              <span className={clsx("h-1.5 w-1.5 rounded-full", STATUS[s.status].dot)} aria-hidden="true" />
              {s.key === "database" ? "Database" : s.key === "storage" ? "App storage" : s.name}
              <span className="sr-only">: {STATUS[s.status].label}</span>
            </button>
          ))}
        </div>
      </div>
      {offline && (
        <div className="mb-6 flex gap-3 rounded-[12px] border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          <AlertIcon size={16} className="mt-0.5 shrink-0 text-amber-500" />
          <div className="min-w-0 text-sub">
            <span className="font-medium text-ink">Server keys can't be checked right now.</span> The backend isn't running, so only app storage shows its real status. Start it from the <code className="text-ink">backend</code> folder, then press Refresh.
          </div>
        </div>
      )}

      {/* Core connections */}
      <SectionTitle sub="Google and Claude power most of the platform. Set these up first.">Core connections</SectionTitle>
      <div className="mb-8 grid gap-4">
        <div id="integration-google" className="flex scroll-mt-24">
          <GooglePanel s={byKey.google} status={byKey.google.status} google={google} keys={keys} offline={offline} onChange={refresh} />
        </div>
        <div id="integration-claude" className="flex scroll-mt-24">
          <ClaudePanel s={byKey.claude} status={byKey.claude.status} keys={keys} offline={offline} onChange={refresh} version={version} />
        </div>
      </div>

      {/* Services and infrastructure */}
      {GROUPS.map(([group, sub]) => (
        <section key={group} className="mb-8">
          <SectionTitle sub={sub}>{group}</SectionTitle>
          <ul className="card divide-y divide-line overflow-hidden">
            {services.filter((s) => s.group === group).map((s) => <ServiceRow key={s.key} s={s} status={s.status} keys={keys} offline={offline} onChange={refresh} />)}
          </ul>
        </section>
      ))}

      {/* Third-party */}
      <section>
        <SectionTitle
          sub="Services you added. Paste each key on its card. Agents can use one once a connector for it is built."
          action={customRows.length > 0 && <button type="button" className="btn !py-1 !text-xs" onClick={() => setAdding(true)} disabled={custom.offline}><PlusIcon size={13} />Add</button>}
        >
          Third-party
        </SectionTitle>
        {note && <p className={clsx("mb-3 text-sm", note.tone === "bad" ? "text-danger" : "text-sub")} role="status">{note.text}</p>}
        {custom.loading ? (
          <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1].map((i) => <div key={i} className="card h-[132px] animate-pulse" />)}</div>
        ) : custom.offline ? (
          <div className="card p-6 text-center text-sm text-sub">Start the backend to see and add third-party integrations.</div>
        ) : customRows.length ? (
          <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {customRows.map((r) => <CustomCard key={r.id} r={r} onRemove={setRemoving} onChange={refresh} />)}
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="group w-full rounded-[14px] border-2 border-dashed border-line p-6 text-center transition-colors hover:border-accent/50 hover:bg-accent/5">
            <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 text-accent transition-transform group-hover:scale-105"><PlusIcon size={18} /></span>
            <span className="block text-sm font-medium">Add your first third-party integration</span>
            <span className="mt-1 block text-xs text-sub">HubSpot, Apollo, Calendly and more, or any service with an API.</span>
          </button>
        )}
      </section>

      <AddIntegrationDrawer
        open={adding}
        existing={custom.rows}
        onClose={() => setAdding(false)}
        onAdded={(row) => { setNote({ tone: "ok", text: `Added ${row.name}.${row.key_env && !row.configured ? " Paste its key on its card to finish." : ""}` }); refresh(); }}
      />
      {removing && (
        <ConfirmDialog
          danger={true}
          title={`Remove ${removing.name}?`}
          body={<p>This removes it from the list. If you saved a key for it, remove the key on its card first.</p>}
          confirm="Remove"
          onConfirm={remove}
          onCancel={() => setRemoving(null)}
        />
      )}
    </React.Fragment>
  );
}

export { IntegrationsSettingsPage };
export default IntegrationsSettingsPage;
