/*
  Integrations: every service the system can use, and whether it is set up.
  Status is real: the backend reports which keys are set (GET /api/integrations, booleans only),
  and app storage is connected when the Supabase values are in frontend/.env.local.
  "Add integration" registers any third-party service (GET/POST/DELETE /api/integrations/custom),
  starting from a template or from scratch.
  Connecting: paste a key on a card (PUT /api/integrations/keys/NAME, saved in Supabase's server-only table
  app_private, or backend/.env without Supabase, and never shown
  again), or sign in with Google once for Gmail, Google Calendar and Google Sheets (the token stays on the backend).
  Claude, Instantly, Luma and Slack aren't Google services, so Google sign-in can't connect them: they use a key.
*/
import React from "react";
import clsx from "clsx";
import {
  Check as CheckIcon, ChevronDown as ChevronDownIcon, CircleCheck as CircleCheckIcon, CircleDashed as CircleDashedIcon,
  Copy as CopyIcon, KeyRound as KeyIcon, LogIn as LogInIcon, Plus as PlusIcon, RefreshCw as RefreshIcon, Search as SearchIcon, Server as ServerIcon,
  Trash2 as Trash2Icon, TriangleAlert as AlertIcon,
} from "lucide-react";
import { Badge, ConfirmDialog, Drawer, PageHeader } from "../../components/ui.jsx";
import { supabaseDb } from "../../lib/supabaseStore.js";
import { connectGoogle, disconnectGoogle, removeKey, saveKey, useBackend } from "../../lib/brain.js";

const BASE = import.meta.env.VITE_API_URL ?? "";

/* Built-in services. `vars` are the environment variable names to set; `where` is the file.
   `paste`: the backend accepts these keys from the page. `plain`: the value is not a secret (shown as text). */
const SERVICES = [
  { key: "storage", name: "Supabase", label: "App storage", group: "Core", mono: "Sb", hue: "#3ECF8E", what: "Saves workflows and settings for the whole team.", vars: ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"], where: "frontend/.env.local" },
  { key: "database", name: "Supabase", label: "Backend database", group: "Core", mono: "DB", hue: "#3ECF8E", what: "Leads, replies, events and agent runs.", vars: ["DATABASE_URL"], where: "backend/.env" },
  { key: "claude", name: "Claude", label: "AI", group: "Core", mono: "Cl", hue: "#D97757", what: "Runs the agents and answers questions in Ask the Brain.", vars: ["ANTHROPIC_API_KEY"], where: "backend/.env", paste: true, how: "Create a key at console.anthropic.com → API keys. Claude has no Google sign-in for API access." },
  { key: "google", name: "Google", label: "Gmail · Calendar · Sheets", group: "Core", mono: "G", hue: "#4285F4", what: "One Google sign-in: the Brain reads your inbox, calendar and sheets, and sends or adds things only after you approve.", vars: ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET"], plain: ["GOOGLE_OAUTH_CLIENT_ID"], where: "backend/.env", paste: true, oauth: true },
  { key: "instantly", name: "Instantly", label: "Cold email", group: "Data sources", mono: "In", hue: "#2D6BFF", what: "Campaigns, replies and sending accounts.", vars: ["INSTANTLY_API_KEY"], where: "backend/.env", paste: true, how: "In Instantly: Settings → Integrations → API keys → Create (API v2). Instantly's API takes a key, not Google sign-in." },
  { key: "luma", name: "Luma", label: "Events", group: "Data sources", mono: "Lu", hue: "#B54CFF", what: "Events and registrations.", vars: ["LUMA_API_KEY"], where: "backend/.env", paste: true, how: "In Luma: Calendar → Settings → Developer → API key (needs Luma Plus)." },
  { key: "slack", name: "Slack", label: "Team chat", group: "Data sources", mono: "Sl", hue: "#611F69", what: "The Brain reads channels and, once you approve, posts updates.", vars: ["SLACK_BOT_TOKEN"], where: "backend/.env", paste: true, how: "At api.slack.com/apps create an app, add bot scopes channels:read, channels:history, groups:read, groups:history and chat:write, press “Install to Workspace”, then copy the Bot User OAuth Token (xoxb-…). Invite the bot to the channels it should read." },
];

/* Quick starts for the Add drawer. Values must pass the backend's checks. */
const TEMPLATES = [
  { name: "HubSpot", category: "CRM", purpose: "Sync interested leads and meetings into the CRM.", base_url: "https://api.hubapi.com", key_env: "HUBSPOT_API_KEY" },
  { name: "Salesforce", category: "CRM", purpose: "Create leads and log replies in Salesforce.", base_url: "", key_env: "SALESFORCE_TOKEN" },
  { name: "Pipedrive", category: "CRM", purpose: "Add interested leads as deals.", base_url: "https://api.pipedrive.com", key_env: "PIPEDRIVE_API_KEY" },
  { name: "Apollo", category: "Data & enrichment", purpose: "Find and enrich leads before campaigns.", base_url: "https://api.apollo.io", key_env: "APOLLO_API_KEY" },
  { name: "Clay", category: "Data & enrichment", purpose: "Enrich lead lists with company data.", base_url: "", key_env: "CLAY_API_KEY" },
  { name: "Slack", category: "Messaging", purpose: "Post hot leads and alerts to a team channel.", base_url: "https://slack.com/api", key_env: "SLACK_BOT_TOKEN" },
  { name: "Calendly", category: "Calendar", purpose: "Track meetings booked from replies.", base_url: "https://api.calendly.com", key_env: "CALENDLY_TOKEN" },
];

const CATEGORIES = ["Email", "CRM", "Events", "Data & enrichment", "Messaging", "Calendar", "Analytics", "AI", "Other"];
const EMPTY = { name: "", category: "CRM", purpose: "", base_url: "", key_env: "" };
const LABEL = { name: "Name", category: "Category", purpose: "What it's for", base_url: "API address", key_env: "Key variable" };
const KEY_ENV = /^[A-Z][A-Z0-9_]{1,60}_(KEY|TOKEN|SECRET)$/;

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
  connected: { tone: "good", icon: CircleCheckIcon, label: "Connected" },
  missing: { tone: "neutral", icon: CircleDashedIcon, label: "Not connected" },
  ready: { tone: "warn", icon: LogInIcon, label: "Ready to sign in" },
  unknown: { tone: "warn", icon: AlertIcon, label: "Can't check" },
  checking: { tone: "neutral", icon: CircleDashedIcon, label: "Checking…" },
  nokey: { tone: "neutral", icon: CircleDashedIcon, label: "No key needed" },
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
      className="group inline-flex max-w-full items-center gap-1.5 rounded-[7px] bg-muted px-2 py-1 font-mono text-[11.5px] text-ink transition-colors hover:bg-accent/10"
      title={`Copy ${text}`}
      aria-label={`Copy ${text}`}
    >
      <span className="truncate">{text}</span>
      {done ? <CheckIcon size={12} className="shrink-0 text-accent" /> : <CopyIcon size={12} className="shrink-0 text-sub group-hover:text-accent" />}
    </button>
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

const GOOGLE_SERVICES = { gmail: "Gmail", calendar: "Calendar", sheets: "Sheets" };

/** Google: the OAuth client (two values), then one real Google sign-in for Gmail, Calendar and Sheets. */
function GoogleConnect({ google, configured, offline, onChange }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const missing = Object.entries(google.services ?? {}).filter(([, ok]) => !ok).map(([k]) => GOOGLE_SERVICES[k]);
  if (google.connected) {
    const disconnect = async () => {
      setBusy(true);
      setError(null);
      try { await disconnectGoogle(); onChange(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };
    return (
      <div className="flex flex-col gap-2 rounded-[10px] bg-emerald-500/10 px-3 py-2.5">
        <span className="text-[13px] text-ink">Signed in{google.email ? <> as <span className="font-medium">{google.email}</span></> : ""}.</span>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(GOOGLE_SERVICES).map(([k, label]) => (
            <Badge key={k} tone={google.services?.[k] ? "good" : "warn"}>{label}{google.services?.[k] ? "" : " · not allowed"}</Badge>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {missing.length > 0 && <button type="button" className="btn-primary !py-1 !text-xs" disabled={offline} onClick={() => connectGoogle().catch((e) => setError(e.message))}><LogInIcon size={13} />Reconnect for {missing.join(", ")}</button>}
          <button type="button" className="btn !py-1 !text-xs" disabled={busy || offline} onClick={disconnect}>{busy ? "Disconnecting…" : "Disconnect"}</button>
        </div>
        {error && <span className="text-[12px] text-danger" role="alert">{error}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" className="btn-primary !text-[13px] justify-center" disabled={!configured || offline} onClick={() => connectGoogle().catch((e) => setError(e.message))}>
        <LogInIcon size={14} />Connect with Google
      </button>
      <span className="text-[11.5px] text-sub">{configured ? "Opens Google's sign-in. Choose the account whose inbox, calendar and sheets the Brain may use, and tick every permission." : "Save the client ID and secret above first."}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- built-in service card */

function ServiceCard({ s, status, keys, google, offline, onChange }) {
  const [open, setOpen] = React.useState(false);
  const connected = status === "connected";
  return (
    <div className="card p-4 flex flex-col min-w-0">
      <div className="flex items-start gap-3">
        <Monogram text={s.mono} hue={s.hue} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">{s.name}</span>
            <span className="text-xs text-sub">· {s.label}</span>
          </div>
          <p className="text-[13px] text-sub mt-0.5">{s.what}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <StatusPill status={status} />
        <button type="button" className="btn !py-1 !px-2 !text-xs" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {connected ? "Manage" : "Connect"}
          <ChevronDownIcon size={13} className={clsx("transition-transform duration-200", open && "rotate-180")} />
        </button>
      </div>
      <div className={clsx("grid transition-[grid-template-rows,opacity] duration-300 ease-spring", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} {...(open ? {} : { inert: "" })}>
        <div className="min-h-0 overflow-hidden">
          {s.paste ? (
            <div className="mt-3 pt-3 border-t border-line text-xs text-sub flex flex-col gap-3">
              {s.how && <span>{s.how}</span>}
              {s.oauth && (
                <span>
                  1. In Google Cloud, turn on the Gmail, Google Calendar and Google Sheets APIs, add yourself as a test user on the
                  OAuth consent screen, then create an OAuth client (type “Web application”) with this redirect address: <span className="inline-block mt-1"><CopyChip text={/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname) ? (google.redirect_uri ?? "http://localhost:8000/api/google/callback") : `${window.location.origin}/api/google/callback`} /></span>
                </span>
              )}
              {s.oauth && <span>2. Paste its client ID and secret:</span>}
              {s.vars.map((v) => <KeyForm key={v} name={v} isSet={!!keys[v]} plain={s.plain?.includes(v)} disabled={offline} onChange={onChange} />)}
              {s.oauth && <span>3. Sign in:</span>}
              {s.oauth && <GoogleConnect google={google} configured={!!keys.GOOGLE_OAUTH_CLIENT_ID && !!keys.GOOGLE_OAUTH_CLIENT_SECRET} offline={offline} onChange={onChange} />}
              {offline ? <span className="text-amber-600">Start the backend to save keys.</span> : <span className="flex items-center gap-1.5"><KeyIcon size={12} />Saved on the server only. It is never shown again.</span>}
            </div>
          ) : (
            <div className="mt-3 pt-3 border-t border-line text-xs text-sub flex flex-col gap-2">
              <span>{connected ? "Set in" : "Add to"} <code className="text-ink">{s.where}</code>:</span>
              <div className="flex flex-wrap gap-1.5">{s.vars.map((v) => <CopyChip key={v} text={v} />)}</div>
              {!connected && <span>Then restart {s.where.startsWith("frontend") ? "the frontend" : "the backend"} and press Refresh.</span>}
            </div>
          )}
        </div>
      </div>
    </div>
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

const FILTERS = [["all", "All"], ["connected", "Connected"], ["missing", "Needs setup"]];
const isOk = (x) => x.status === "connected" || x.status === "nokey";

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
  const [filter, setFilter] = React.useState("all");
  const [q, setQ] = React.useState("");
  const refresh = () => setVersion((v) => v + 1);

  const services = SERVICES.map((s) => ({ ...s, status: statusOf(s, backend, google) }));
  const customRows = custom.rows.map((r) => ({ ...r, status: r.key_env ? (r.configured ? "connected" : "missing") : "nokey" }));
  const all = [...services, ...customRows];
  const connected = all.filter(isOk).length;
  const pct = all.length ? Math.round((connected / all.length) * 100) : 0;
  const match = (x) => {
    if (filter === "connected" && !isOk(x)) return false;
    if (filter === "missing" && isOk(x)) return false;
    const hay = `${x.name} ${x.label ?? ""} ${x.category ?? ""} ${x.what ?? x.purpose ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  };
  const groups = ["Core", "Data sources"].map((g) => [g, services.filter((s) => s.group === g && match(s))]).filter(([, rows]) => rows.length);
  const shownCustom = customRows.filter(match);
  const nothingShown = !groups.length && !shownCustom.length && (q || filter !== "all");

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

  return (
    <React.Fragment>
      <PageHeader
        title="Integrations"
        sub="Connect a service by pasting its API key, or sign in with Google once for Gmail, Calendar and Sheets. Keys are saved on the server and never shown again."
        actions={
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={refresh}><RefreshIcon size={14} className={clsx((backend.loading || custom.loading) && "animate-spin")} />Refresh</button>
            <button type="button" className="btn-primary" onClick={() => setAdding(true)} disabled={custom.offline} title={custom.offline ? "Start the backend to add an integration" : undefined}>
              <PlusIcon size={14} />Add integration
            </button>
          </div>
        }
      />

      {/* Summary */}
      <div className="card p-4 mb-5 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="relative h-14 w-14 shrink-0" role="img" aria-label={`${connected} of ${all.length} connected`}>
            <svg viewBox="0 0 36 36" className="h-14 w-14 -rotate-90">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgb(var(--muted))" strokeWidth="4" />
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgb(var(--accent))" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(pct / 100) * 97.4} 97.4`} style={{ transition: "stroke-dasharray .6s cubic-bezier(.2,.9,.25,1)" }} />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[13px] font-semibold num">{pct}%</span>
          </div>
          <div className="min-w-0">
            <div className="font-display text-lg font-semibold leading-tight"><span className="num">{connected}</span> of <span className="num">{all.length}</span> connected</div>
            <div className="text-sm text-sub">{all.length - connected ? `${all.length - connected} still need${all.length - connected === 1 ? "s" : ""} a key or setup.` : "Everything is set up."}</div>
          </div>
        </div>
        <div className={clsx("flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm self-start sm:self-auto", backend.offline ? "bg-amber-500/10" : "bg-muted")}>
          <ServerIcon size={15} className={backend.offline ? "text-amber-500" : "text-sub"} />
          <span className="flex items-center gap-1.5">
            <span className={clsx("h-2 w-2 rounded-full", backend.loading ? "bg-sub animate-pulse" : backend.offline ? "bg-amber-500" : "bg-emerald-500")} />
            {backend.loading ? "Checking backend…" : backend.offline ? "Backend offline" : "Backend online"}
          </span>
        </div>
      </div>
      {backend.offline && (
        <div className="mb-5 flex gap-3 rounded-[12px] border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          <AlertIcon size={16} className="text-amber-500 shrink-0 mt-0.5" />
          <div className="min-w-0 text-sub">
            <span className="text-ink font-medium">Server keys can't be checked right now.</span> The backend isn't running, so only app storage shows its real status. Start it from the <code className="text-ink">backend</code> folder, then press Refresh.
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex self-start rounded-[10px] bg-muted p-0.5" role="tablist" aria-label="Filter integrations">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}
              className={clsx("rounded-[8px] px-3 py-1.5 text-[13px] transition-all", filter === k ? "bg-panel text-ink font-medium shadow-sm" : "text-sub hover:text-ink")}>
              {label}
            </button>
          ))}
        </div>
        <label className="relative block sm:w-64">
          <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an integration" aria-label="Find an integration" className="ctl w-full !pl-8" />
        </label>
      </div>

      {nothingShown && <div className="card p-6 mb-7 text-center text-sm text-sub">Nothing matches. <button type="button" className="text-accent hover:underline" onClick={() => { setQ(""); setFilter("all"); }}>Show all</button></div>}

      {groups.map(([g, rows]) => (
        <section key={g} className="mb-7">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-sub mb-2.5">{g}</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 items-start">
            {rows.map((s) => <ServiceCard key={s.key} s={s} status={s.status} keys={keys} google={google} offline={backend.offline} onChange={refresh} />)}
          </div>
        </section>
      ))}

      {!nothingShown && (
        <section>
          <div className="mb-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-sub">Third-party</h2>
            <p className="text-[13px] text-sub mt-1">Services you added. Paste each key on its card. Agents can use one once a connector for it is built.</p>
          </div>
          {note && <p className={clsx("mb-3 text-sm", note.tone === "bad" ? "text-danger" : "text-sub")} role="status">{note.text}</p>}
          {custom.loading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 items-start">{[0, 1].map((i) => <div key={i} className="card h-[132px] animate-pulse" />)}</div>
          ) : custom.offline ? (
            <div className="card p-6 text-center text-sm text-sub">Start the backend to see and add third-party integrations.</div>
          ) : shownCustom.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 items-start">
              {shownCustom.map((r) => <CustomCard key={r.id} r={r} onRemove={setRemoving} onChange={refresh} />)}
            </div>
          ) : customRows.length ? (
            <div className="card p-6 text-center text-sm text-sub">No third-party integrations match this filter.</div>
          ) : (
            <button type="button" onClick={() => setAdding(true)} className="group w-full rounded-[14px] border-2 border-dashed border-line p-6 text-center transition-colors hover:border-accent/50 hover:bg-accent/5">
              <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-accent/10 text-accent transition-transform group-hover:scale-105"><PlusIcon size={18} /></span>
              <span className="block text-sm font-medium">Add your first third-party integration</span>
              <span className="block text-xs text-sub mt-1">HubSpot, Apollo, Slack, Calendly and more, or any service with an API.</span>
            </button>
          )}
        </section>
      )}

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
