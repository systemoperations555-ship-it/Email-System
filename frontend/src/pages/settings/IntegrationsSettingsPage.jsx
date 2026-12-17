/*
  Integrations: connect, check and manage every service the platform uses.

  Layout, top to bottom:
  - Overview: total integrations, active connections, what needs attention, what can be added, backend health,
    and "Check health", which runs the backend's own connection tests.
  - Search, a status filter (all · connected · needs attention · available) and category chips.
  - Cards grouped by category: AI Providers, Communication, CRM, Productivity, Automation, Data Sources,
    Infrastructure. Each card shows the logo, status, health or sync state and its next action.
  - A card opens its setup sheet: health and test, authentication (Google sign-in, API keys or environment
    values), and disconnect or remove.

  Status is real (lib/integrations.js): booleans from the backend, never a key. Keys are pasted here
  (PUT /api/integrations/keys/NAME, saved in Supabase's server-only table app_private, or backend/.env without
  Supabase) and never shown again. Google's token stays on the backend. The selected card is shared with Ask the
  Brain on the right, with actions it can run after you confirm.
*/
import React from "react";
import clsx from "clsx";
import { Link, useSearchParams } from "react-router-dom";
import {
  BarChart3 as UsageIcon, Check as CheckIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, ExternalLink as ExternalLinkIcon,
  HeartPulse as HealthIcon, KeyRound as KeyIcon, Loader2 as LoaderIcon, LogIn as LogInIcon, Network as NetworkIcon, Plug as PlugIcon,
  PlugZap as PlugZapIcon, Plus as PlusIcon, RefreshCw as RefreshIcon, Search as SearchIcon, Server as ServerIcon, Settings2 as SettingsIcon,
  Sparkles as SparklesIcon, Trash2 as Trash2Icon, TriangleAlert as AlertIcon, Unplug as UnplugIcon, X as XIcon, Zap as ZapIcon,
} from "lucide-react";
import { ConfirmDialog, Drawer, PageHeader } from "../../components/ui.jsx";
import { BrandLogo } from "../../components/BrandLogo.jsx";
import { useBrainContext, useBrainDock } from "../../components/brain/BrainDock.jsx";
import {
  BACKEND_CATEGORIES, CATEGORIES, CATEGORY_LABEL, GOOGLE_SERVICES, STATUS, addFromCatalog, catalogEntry, connectGoogle, disconnect,
  integrationsSummary, isActive, removeCustom, removeKey, saveKey, send, testConnection, useIntegrations,
} from "../../lib/integrations.js";

const IS_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
const FILTERS = [
  { key: "all", label: "All" },
  { key: "connected", label: "Connected" },
  { key: "attention", label: "Needs attention" },
  { key: "available", label: "Available" },
];
const KEY_ENV = /^[A-Z][A-Z0-9_]{1,60}_(KEY|TOKEN|SECRET)$/;
const PAGE_SUGGESTIONS = ["Which integrations need attention?", "What should I connect next?", "What does each integration power?"];
const canDisconnectItem = (item, keys) => !item.catalog && !item.where
  && (item.oauth ? !!item.google?.connected : item.custom ? !!item.configured : (item.vars ?? []).some((v) => keys[v]));

/* ---------------------------------------------------------------- small pieces */

function StatusPill({ status, className }) {
  const s = STATUS[status];
  return (
    <span className={clsx("int-pill", `tone-${s.tone}`, className)}>
      <span className={clsx("h-1.5 w-1.5 rounded-full", s.dot)} aria-hidden="true" />{s.label}
    </span>
  );
}

function CopyChip({ text }) {
  const [done, setDone] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => { try { await navigator.clipboard?.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* ignore */ } }}
      className="group inline-flex max-w-full items-center gap-1.5 self-start rounded-[8px] bg-panel px-2 py-1 font-mono text-[11.5px] text-ink ring-1 ring-line transition-colors hover:bg-accent/10"
      title={`Copy ${text}`}
      aria-label={`Copy ${text}`}
    >
      <span className="truncate">{text}</span>
      {done ? <CheckIcon size={12} className="shrink-0 text-accent" /> : <CopyIcon size={12} className="shrink-0 text-sub group-hover:text-accent" />}
    </button>
  );
}

function SheetSection({ title, children, action }) {
  return (
    <section className="int-sheet-section">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-sub">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One key: paste and save, or remove. The value goes straight to the backend and is never shown again. */
function KeyForm({ name, isSet, plain = false, disabled, onChange }) {
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [saved, setSaved] = React.useState(false);
  const run = async (fn, ok) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setValue("");
      setSaved(ok);
      if (ok) setTimeout(() => setSaved(false), 2200);
      onChange?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e) => { e.preventDefault(); if (value.trim()) run(() => saveKey(name, value.trim()), true); };
  return (
    <form onSubmit={submit} className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`key-${name}`} className="font-mono text-[11.5px] text-ink truncate">{name}</label>
        {(isSet || saved) && <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-emerald-600"><CheckIcon size={12} />{saved ? "Saved just now" : "Saved"}</span>}
      </div>
      <div className="flex gap-1.5">
        <input
          id={`key-${name}`}
          type={plain ? "text" : "password"}
          className="input !h-9 min-w-0 flex-1 font-mono !text-[13px]"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={isSet ? "Paste a new value to replace it" : plain ? "Paste the value" : "Paste the key"}
          autoComplete="off"
          spellCheck={false}
          disabled={disabled || busy}
        />
        <button type="submit" className="btn-primary !h-9 shrink-0 !px-3 !py-0 !text-xs" disabled={disabled || busy || !value.trim()}>{busy ? "Saving…" : "Save"}</button>
        {isSet && (
          <button type="button" className="btn !h-9 !w-9 shrink-0 justify-center !p-0" title={`Remove ${name}`} aria-label={`Remove ${name}`} disabled={disabled || busy} onClick={() => run(() => removeKey(name), false)}>
            <Trash2Icon size={13} />
          </button>
        )}
      </div>
      {error && <span className="text-[12px] text-danger" role="alert">{error}</span>}
    </form>
  );
}

const SavedNote = ({ offline }) => (offline
  ? <span className="text-xs text-warning">The backend is unreachable, so keys can't be saved right now.</span>
  : <span className="flex items-center gap-1.5 text-xs text-sub"><KeyIcon size={12} />Saved on the server only. Never shown again.</span>);

function TestButton({ item, disabled, compact = false }) {
  const [state, setState] = React.useState({ busy: false, result: null });
  const run = async (e) => {
    e?.stopPropagation();
    setState({ busy: true, result: null });
    setState({ busy: false, result: await testConnection(item.key) });
  };
  if (compact) {
    return (
      <button type="button" className="icon-btn !h-8 !w-8" onClick={run} disabled={disabled || state.busy} aria-label={`Test ${item.name}`} title={state.result ? state.result.detail : "Test connection"}>
        {state.busy ? <LoaderIcon size={14} className="animate-spin" /> : state.result ? (state.result.ok ? <CheckIcon size={14} className="text-emerald-600" /> : <AlertIcon size={14} className="text-danger" />) : <ZapIcon size={14} />}
      </button>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <button type="button" className="btn !py-1.5 !text-xs self-start" onClick={run} disabled={disabled || state.busy}>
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

/* ---------------------------------------------------------------- card */

function primaryAction(item) {
  switch (item.status) {
    case "available": return { label: "Add", icon: PlusIcon, primary: true };
    case "ready": return { label: "Sign in", icon: LogInIcon, primary: true };
    case "partial":
    case "error": return { label: "Reconnect", icon: RefreshIcon, primary: true };
    case "missing": return { label: item.paste || item.key_env ? "Connect" : "Set up", icon: PlugIcon, primary: true };
    case "unknown":
    case "checking": return { label: "Details", icon: SettingsIcon, primary: false };
    default: return { label: "Configure", icon: SettingsIcon, primary: false };
  }
}

function IntegrationCard({ item, selected, offline, busy, onOpen, onPrimary }) {
  const action = primaryAction(item);
  const DetailIcon = item.status === "error" ? AlertIcon : item.status === "connected" && item.health?.ok ? HealthIcon : item.status === "connected" ? CircleCheckIcon : item.status === "available" ? PlusIcon : item.status === "missing" ? UnplugIcon : PlugZapIcon;
  return (
    <article
      className={clsx("int-card", `is-${item.status}`, selected && "is-selected")}
      onClick={() => onOpen(item)}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onOpen(item); } }}
      tabIndex={0}
      role="button"
      aria-label={`${item.name}: ${STATUS[item.status].label}. Open setup.`}
      aria-pressed={selected}
      id={`integration-${item.key}`}
    >
      <div className="flex items-start gap-3">
        <BrandLogo logo={item.logo} mono={item.mono} hue={item.hue} size={42} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="truncate text-[15px] font-semibold leading-tight text-ink" title={item.name}>{item.name}</h3>
            <StatusPill status={item.status} className="shrink-0" />
          </div>
          <p className="mt-0.5 truncate text-[12px] text-sub">{item.vendor}{item.custom ? " · added by your team" : ""}</p>
        </div>
      </div>
      <p className="mt-3 line-clamp-2 min-h-[2.6em] text-[13px] leading-snug text-sub">{item.what}</p>
      <div className="mt-3 flex items-center gap-2 border-t border-line/70 pt-3">
        <span className={clsx("flex min-w-0 flex-1 items-center gap-1.5 text-[12px]", item.status === "error" ? "text-danger" : STATUS[item.status].attention ? "text-warning" : "text-sub")}>
          <DetailIcon size={13} className={clsx("shrink-0", item.status === "connected" && "text-emerald-600")} />
          <span className="truncate" title={item.detail}>{item.detail}</span>
        </span>
        {item.test && isActive(item.status) && <span onClick={(e) => e.stopPropagation()}><TestButton item={item} compact disabled={offline} /></span>}
        <button
          type="button"
          className={clsx(action.primary ? "btn-primary" : "btn", "!py-1.5 !px-3 !text-xs shrink-0")}
          onClick={(e) => { e.stopPropagation(); onPrimary(item); }}
          disabled={busy || (offline && item.status !== "connected" && item.status !== "unknown")}
        >
          {busy ? <LoaderIcon size={13} className="animate-spin" /> : <action.icon size={13} />}{action.label}
        </button>
      </div>
    </article>
  );
}

/* ---------------------------------------------------------------- setup sheet */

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

function GoogleSetup({ item, keys, offline, onChange }) {
  const google = item.google ?? {};
  const clientReady = !!keys.GOOGLE_OAUTH_CLIENT_ID && !!keys.GOOGLE_OAUTH_CLIENT_SECRET;
  const services = google.services ?? {};
  const allGranted = GOOGLE_SERVICES.every((g) => services[g.key]);
  const missing = GOOGLE_SERVICES.filter((g) => !services[g.key]).map((g) => g.name);
  const [editing, setEditing] = React.useState(!clientReady);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const redirect = IS_LOCAL ? (google.redirect_uri ?? "http://localhost:8000/api/google/callback") : `${window.location.origin}/api/google/callback`;
  const go = async () => {
    setBusy(true);
    setError(null);
    try { await connectGoogle(); } catch (e) { setError(e.message); setBusy(false); }
  };
  return (
    <>
      <SheetSection title="Google services">
        <ul className="grid gap-2">
          {GOOGLE_SERVICES.map((g) => {
            const on = !!services[g.key];
            return (
              <li key={g.key} className={clsx("flex items-start gap-3 rounded-[12px] border px-3 py-2.5", on ? "border-emerald-500/30 bg-emerald-500/5" : "border-line")}>
                <BrandLogo logo={g.logo} size={30} />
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
      </SheetSection>
      <SheetSection title="Authentication">
        <ol aria-label="Google setup steps">
          <Step n={1} done={clientReady} active={!clientReady} title="Add your Google OAuth client">
            {clientReady && !editing && <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setEditing(true)}>Change client ID or secret</button>}
            {editing && (
              <div className="flex flex-col gap-3 rounded-[12px] bg-muted/60 p-3 text-xs text-sub">
                <span className="leading-relaxed">
                  In Google Cloud, turn on the Gmail, Google Calendar and Google Sheets APIs, add yourself as a test user on the OAuth consent
                  screen, then create an OAuth client (type “Web application”) with this redirect address:
                </span>
                <CopyChip text={redirect} />
                {item.vars.map((v) => <KeyForm key={v} name={v} isSet={!!keys[v]} plain={item.plain?.includes(v)} disabled={offline} onChange={onChange} />)}
                <div className="flex items-center justify-between gap-2">
                  <SavedNote offline={offline} />
                  {clientReady && <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setEditing(false)}>Done</button>}
                </div>
              </div>
            )}
          </Step>
          <Step n={2} done={!!google.connected} active={clientReady && !google.connected} title={google.connected ? <>Signed in{google.email ? <> as <span className="font-semibold">{google.email}</span></> : ""}</> : "Sign in with Google"}>
            {!google.connected && clientReady && <span className="text-[12px] text-sub">Choose the account whose inbox, calendar and sheets the platform may use, and tick every permission.</span>}
          </Step>
          <Step last n={3} done={!!google.connected && allGranted} active={!!google.connected && !allGranted} title={google.connected && !allGranted ? `Allow ${missing.join(", ")}` : "Every Google service ready"} />
        </ol>
        <div className="mt-3 flex flex-wrap gap-2">
          {!google.connected ? (
            <button type="button" className="btn-primary" disabled={!clientReady || offline || busy} onClick={go}>
              {busy ? <LoaderIcon size={14} className="animate-spin" /> : <LogInIcon size={14} />}Connect with Google
            </button>
          ) : (
            <>
              {!allGranted && <button type="button" className="btn-primary" disabled={offline || busy} onClick={go}><RefreshIcon size={14} />Reconnect for {missing.join(", ")}</button>}
              <button type="button" className="btn" disabled={offline || busy} onClick={go}>Switch account</button>
            </>
          )}
        </div>
        {error && <p className="mt-2 text-[12px] text-danger" role="alert">{error}</p>}
      </SheetSection>
    </>
  );
}

function KeySetup({ item, keys, offline, onChange }) {
  const isSet = (v) => (item.custom ? !!item.configured : !!keys[v]);
  const vars = item.custom ? (item.key_env ? [item.key_env] : []) : item.vars;
  return (
    <SheetSection title="Authentication" action={item.docs && <a href={item.docs} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline">Get a key<ExternalLinkIcon size={11} /></a>}>
      <div className="flex flex-col gap-3 rounded-[12px] bg-muted/60 p-3.5 text-xs text-sub">
        {item.how && <p className="leading-relaxed">{item.how}</p>}
        {item.custom && item.base_url && <p>API address: <span className="font-mono text-ink">{item.base_url.replace(/^https:\/\//, "")}</span></p>}
        {vars.length ? vars.map((v) => <KeyForm key={v} name={v} isSet={isSet(v)} plain={item.plain?.includes(v)} disabled={offline} onChange={onChange} />)
          : <p>No key needed. {item.name} is used through webhooks from your workflows.</p>}
        {vars.length > 0 && <SavedNote offline={offline} />}
      </div>
    </SheetSection>
  );
}

function EnvSetup({ item }) {
  const connected = item.status === "connected";
  return (
    <SheetSection title="Configuration">
      <div className="flex flex-col gap-2.5 rounded-[12px] bg-muted/60 p-3.5 text-xs text-sub">
        <span>{connected ? "Set in" : "Add these to"} <span className="text-ink">{item.where}</span>:</span>
        <div className="flex flex-wrap gap-1.5">{item.vars.map((v) => <CopyChip key={v} text={v} />)}</div>
        {!connected && <span>Then redeploy (or restart {item.where.startsWith("frontend") ? "the frontend" : "the backend"}) and press Refresh.</span>}
        <span>These are part of the deployment, so they can't be changed from this page.</span>
      </div>
    </SheetSection>
  );
}

function ClaudeExtras() {
  return (
    <SheetSection title="Use a Claude plan too">
      <div className="flex flex-col gap-2 rounded-[12px] border border-line px-3.5 py-3 text-xs text-sub">
        <span className="text-[12.5px] font-medium text-ink">Have Claude Pro, Max or Team? Add this system to claude.ai.</span>
        <span className="leading-relaxed">
          In claude.ai open Settings → Connectors → Add custom connector, paste this address, then sign in and press Allow. Your Claude chats can
          then use this system's tools on your plan. Ask the Brain and the agents on this website still use the API key above.
        </span>
        <div><CopyChip text={`${window.location.origin}/api/mcp`} /></div>
      </div>
    </SheetSection>
  );
}

function IntegrationSheet({ item, keys, offline, onChange, onAsk, onDisconnect, onRemove, onAdd }) {
  if (!item) return null;
  const canDisconnect = canDisconnectItem(item, keys);
  const showTest = item.test && (isActive(item.status) || item.status === "error");
  return (
    <div className="flex flex-col gap-5">
      <SheetSection title="Status">
        <div className={clsx("rounded-[12px] px-3.5 py-3", item.status === "error" ? "bg-rose-500/[0.07]" : STATUS[item.status].attention ? "bg-amber-500/10" : isActive(item.status) ? "bg-emerald-500/[0.07]" : "bg-muted/60")}>
          <div className="flex items-center justify-between gap-2">
            <StatusPill status={item.status} />
            {item.health?.at && <span className="text-[11px] text-sub">Last check {new Date(item.health.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>}
          </div>
          <p className={clsx("mt-1.5 text-[13px]", item.status === "error" ? "text-danger" : "text-ink")}>{item.detail}</p>
          {showTest && <div className="mt-2.5"><TestButton item={item} disabled={offline} /></div>}
        </div>
        <p className="mt-2 text-[12.5px] leading-relaxed text-sub">{item.what}</p>
      </SheetSection>

      {item.catalog ? (
        <SheetSection title="Add to your workspace">
          <div className="flex flex-col gap-3 rounded-[12px] bg-muted/60 p-3.5 text-xs text-sub">
            <p className="leading-relaxed">Adding {item.name} lists it for the whole team{item.key_env ? <> and asks for its key, saved on the server as <span className="font-mono text-ink">{item.key_env}</span></> : ""}. Agents can use it once a connector for it is built.</p>
            <button type="button" className="btn-primary self-start" onClick={() => onAdd(item)} disabled={offline}><PlusIcon size={14} />Add {item.name}</button>
          </div>
        </SheetSection>
      ) : item.oauth ? (
        <GoogleSetup item={item} keys={keys} offline={offline} onChange={onChange} />
      ) : item.where ? (
        <EnvSetup item={item} />
      ) : (
        <KeySetup item={item} keys={keys} offline={offline} onChange={onChange} />
      )}

      {item.key === "claude" && <ClaudeExtras />}

      <SheetSection title="More">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn !text-accent" onClick={onAsk}><SparklesIcon size={14} />Ask the Brain about {item.name}</button>
          {!item.catalog && <Link to={`/settings/graph?node=${encodeURIComponent(`int:${item.key}`)}`} className="btn"><NetworkIcon size={14} />View in Business Graph</Link>}
          {item.category === "ai" && !item.custom && <Link to="/agents/setup" className="btn"><SparklesIcon size={14} />Choose models in Agent Setup</Link>}
          {item.key === "claude" && <Link to="/settings/usage" className="btn"><UsageIcon size={14} />Usage & cost</Link>}
        </div>
      </SheetSection>

      {(canDisconnect || item.custom) && (
        <SheetSection title="Danger zone">
          <div className="flex flex-wrap gap-2">
            {canDisconnect && <button type="button" className="btn-danger-soft" onClick={() => onDisconnect(item)} disabled={offline}><UnplugIcon size={14} />Disconnect</button>}
            {item.custom && <button type="button" className="btn" onClick={() => onRemove(item)} disabled={offline}><Trash2Icon size={14} />Remove from workspace</button>}
          </div>
          <p className="mt-2 text-[11.5px] text-sub">{item.oauth ? "Disconnecting signs the platform out of Google. Your OAuth client stays saved." : "Disconnecting removes the saved key from the server. Agents and workflows that use it stop until you connect again."}</p>
        </SheetSection>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- add your own */

const EMPTY = { name: "", category: "CRM", purpose: "", base_url: "", key_env: "" };

function AddCustomDrawer({ open, onClose, onAdded, existing }) {
  const [form, setForm] = React.useState(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  React.useEffect(() => { if (open) { setForm(EMPTY); setError(null); } }, [open]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const taken = existing.some((r) => r.name.toLowerCase() === form.name.trim().toLowerCase());
  const keyOk = !form.key_env || KEY_ENV.test(form.key_env);
  const urlOk = !form.base_url || /^https:\/\/[^\s?]+$/.test(form.base_url);
  const ready = form.name.trim().length >= 2 && form.purpose.trim().length >= 3 && keyOk && urlOk && !taken;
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
      title="Add a custom integration"
      sub="Any service with an API. Paste its key on its card afterwards."
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="add-integration" className="btn-primary" disabled={busy || !ready}>{busy ? "Adding…" : "Add integration"}</button>
        </div>
      }
    >
      <form id="add-integration" className="flex flex-col gap-4" onSubmit={submit}>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <label className={field}>
            <span className="font-medium">Name</span>
            <input className={clsx("input w-full", taken && "!border-danger")} value={form.name} onChange={set("name")} placeholder="Close CRM" maxLength={60} required />
            {taken && <span className="text-xs text-danger">That name is already in the list.</span>}
            {!taken && catalogEntry(form.name) && <span className="text-xs text-sub">{catalogEntry(form.name).name} is in the catalog: you can add it from its card.</span>}
          </label>
          <label className={field}>
            <span className="font-medium">Category</span>
            <select className="input" value={form.category} onChange={set("category")}>
              {BACKEND_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>
        <label className={field}>
          <span className="font-medium">What it's for</span>
          <textarea className="input w-full" rows={2} value={form.purpose} onChange={set("purpose")} placeholder="Sync interested leads into the CRM." maxLength={240} required />
        </label>
        <label className={field}>
          <span className="font-medium">API address <span className="font-normal text-sub">(optional)</span></span>
          <input className={clsx("input w-full", !urlOk && "!border-danger")} value={form.base_url} onChange={set("base_url")} placeholder="https://api.example.com" maxLength={300} inputMode="url" aria-invalid={!urlOk} />
          <span className={clsx("text-xs", urlOk ? "text-sub" : "text-danger")}>{urlOk ? "Starts with https://. Never put a key in the address." : "Use an https:// address with no ? part."}</span>
        </label>
        <label className={field}>
          <span className="font-medium">Key variable name <span className="font-normal text-sub">(optional)</span></span>
          <input className={clsx("input w-full font-mono", !keyOk && "!border-danger")} value={form.key_env} onChange={(e) => setForm((f) => ({ ...f, key_env: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))} placeholder="CLOSE_API_KEY" maxLength={64} autoComplete="off" spellCheck={false} aria-invalid={!keyOk} />
          <span className={clsx("text-xs", keyOk ? "text-sub" : "text-danger")}>{keyOk ? "The name to store it under, ending in _KEY, _TOKEN or _SECRET. Not the key itself." : "End the name with _KEY, _TOKEN or _SECRET."}</span>
        </label>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </form>
    </Drawer>
  );
}

/* ---------------------------------------------------------------- overview */

function Stat({ icon: Icon, label, value, hint, tone, active, onClick }) {
  return (
    <button type="button" onClick={onClick} className={clsx("int-stat", tone && `tone-${tone}`, active && "is-active")} aria-pressed={active}>
      <span className="int-stat-icon"><Icon size={15} /></span>
      <span className="min-w-0 text-left">
        <span className="block font-display text-[24px] font-semibold leading-none tracking-tight text-ink num">{value}</span>
        <span className="mt-1 block truncate text-[12.5px] font-medium text-ink">{label}</span>
        <span className="block truncate text-[11.5px] text-sub">{hint}</span>
      </span>
    </button>
  );
}

/* ---------------------------------------------------------------- page */

const ORDER = { error: 0, partial: 1, ready: 2, connected: 3, added: 4, unknown: 5, checking: 6, missing: 7, available: 8 };

function IntegrationsSettingsPage() {
  const [params, setParams] = useSearchParams();
  const integ = useIntegrations();
  const dock = useBrainDock();
  const { items, counts, keys, offline } = integ;
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState("all");
  const [category, setCategory] = React.useState("all");
  const [selectedKey, setSelectedKey] = React.useState(() => params.get("focus"));
  const [sheetOpen, setSheetOpen] = React.useState(() => !!params.get("focus"));
  const [confirm, setConfirm] = React.useState(null);
  const [adding, setAdding] = React.useState(false);
  const [busyKey, setBusyKey] = React.useState(null);
  const [checking, setChecking] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const searchRef = React.useRef(null);
  const noteTimer = React.useRef(0);

  const selected = selectedKey ? items.find((i) => i.key === selectedKey) ?? null : null;

  /* A deep link (?focus=claude) opens that integration; closing the sheet clears it. */
  React.useEffect(() => {
    const f = params.get("focus");
    if (f && f !== selectedKey) { setSelectedKey(f); setSheetOpen(true); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  const open = React.useCallback((item) => { setSelectedKey(item.key); setSheetOpen(true); }, []);
  const closeSheet = () => {
    setSheetOpen(false);
    if (params.get("focus")) setParams((p) => { const x = new URLSearchParams(p); x.delete("focus"); return x; }, { replace: true });
  };
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && !e.target.closest?.("input, textarea, select, [contenteditable]")) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const flash = (tone, text) => {
    setNote({ tone, text });
    window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => setNote(null), 6000);
  };

  /* ------------------------------------------------ actions */
  const add = async (entry) => {
    setBusyKey(entry.key);
    try {
      const row = await addFromCatalog(entry);
      flash("ok", `Added ${row.name}.${row.key_env ? " Paste its key to finish connecting." : ""}`);
      setSelectedKey(`custom:${row.id}`);
      setSheetOpen(true);
      return row;
    } catch (e) {
      flash("bad", e.message);
      throw e;
    } finally {
      setBusyKey(null);
    }
  };
  const doDisconnect = async (item) => {
    setBusyKey(item.key);
    try { await disconnect(item); flash("ok", `${item.name} is disconnected.`); } catch (e) { flash("bad", e.message); } finally { setBusyKey(null); }
  };
  const doRemove = async (item) => {
    setBusyKey(item.key);
    try { await removeCustom(item); flash("ok", `Removed ${item.name}.`); setSheetOpen(false); setSelectedKey(null); } catch (e) { flash("bad", e.message); } finally { setBusyKey(null); }
  };
  const onPrimary = (item) => {
    if (item.status === "available") { add(item).catch(() => {}); return; }
    if (item.status === "ready" || (item.oauth && item.status === "partial")) {
      setBusyKey(item.key);
      connectGoogle().catch((e) => { flash("bad", e.message); setBusyKey(null); });
      return;
    }
    open(item);
  };
  const checkHealth = async () => {
    const targets = items.filter((i) => i.test && (i.status === "connected" || i.status === "error"));
    if (!targets.length) { flash("info", "Nothing to check yet: connect Claude or Instantly first."); return; }
    setChecking(true);
    const results = [];
    for (const t of targets) results.push({ name: t.name, ...(await testConnection(t.key)) });
    setChecking(false);
    integ.refresh();
    const bad = results.filter((r) => !r.ok);
    flash(bad.length ? "bad" : "ok", bad.length ? `${bad.map((r) => r.name).join(", ")}: ${bad[0].detail}` : `All ${results.length} checked connections are healthy.`);
  };

  /* ------------------------------------------------ filter */
  const q = query.trim().toLowerCase();
  const matches = (i) => {
    if (q && !`${i.name} ${i.vendor ?? ""} ${i.what ?? ""} ${CATEGORY_LABEL[i.category]}`.toLowerCase().includes(q)) return false;
    if (filter === "connected" && !isActive(i.status)) return false;
    if (filter === "attention" && !STATUS[i.status].attention) return false;
    if (filter === "available" && i.status !== "available") return false;
    return true;
  };
  const filtered = items.filter(matches);
  const visible = filtered.filter((i) => category === "all" || i.category === category);
  const catCounts = Object.fromEntries(CATEGORIES.map((c) => [c.key, filtered.filter((i) => i.category === c.key).length]));
  const groups = CATEGORIES
    .map((c) => ({ ...c, items: visible.filter((i) => i.category === c.key).sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.name.localeCompare(b.name)) }))
    .filter((g) => g.items.length);

  /* ------------------------------------------------ Ask the Brain context */
  const summary = React.useMemo(
    () => `Integrations: ${counts.total} added, ${counts.active} active, ${counts.attention} need attention, ${counts.available} more can be added.${offline ? " The backend is unreachable, so server keys can't be checked." : ""}\n${integrationsSummary(integ.installed)}`,
    [counts, offline, integ.installed],
  );
  const focus = React.useMemo(() => {
    if (!selected) return null;
    const s = selected;
    const actions = [];
    if (s.test && (isActive(s.status) || s.status === "error")) {
      actions.push({ id: "test", label: "Test connection", icon: ZapIcon, confirm: `Check ${s.name}'s saved key with a live call now? It changes nothing.`, confirmLabel: "Test", run: async () => { const r = await testConnection(s.key); if (!r.ok) throw new Error(r.detail); return r.detail; } });
    }
    if (s.oauth && ["ready", "partial", "connected"].includes(s.status)) {
      actions.push({ id: "google", label: s.status === "connected" ? "Switch Google account" : s.status === "partial" ? "Reconnect Google" : "Sign in with Google", icon: LogInIcon, confirm: "This leaves the page for Google's consent screen, then brings you back here.", confirmLabel: "Continue to Google", run: async () => { await connectGoogle(); return "Opening Google…"; } });
    }
    if (s.status === "available") {
      actions.push({ id: "add", label: `Add ${s.name}`, icon: PlusIcon, confirm: `Add ${s.name} to the team's integrations?${s.key_env ? ` You'll paste its key (${s.key_env}) next.` : ""}`, confirmLabel: "Add", run: async () => { await add(s); return `${s.name} added. Paste its key in the setup panel.`; } });
    }
    if (!s.catalog) {
      actions.push({ id: "configure", label: "Open setup", icon: SettingsIcon, confirm: `Open ${s.name}'s setup panel?`, confirmLabel: "Open", run: async () => { open(s); return "Setup panel opened."; } });
    }
    if (canDisconnectItem(s, keys)) {
      actions.push({ id: "disconnect", label: "Disconnect", icon: UnplugIcon, danger: true, confirm: s.oauth ? "Sign the platform out of Google? Gmail, Calendar and Sheets stop working until someone signs in again." : `Remove ${s.name}'s saved key from the server? Agents and workflows that use it stop until it's connected again.`, confirmLabel: "Disconnect", run: async () => { await disconnect(s); return `${s.name} is disconnected.`; } });
    }
    const facts = [`Status: ${STATUS[s.status].label}. ${s.detail}.`, s.what, `Category: ${CATEGORY_LABEL[s.category]}.`, s.vars?.length ? `Keys it uses: ${s.vars.join(", ")} (names only).` : null].filter(Boolean);
    return {
      id: `int:${s.key}`, kind: "integration", kindLabel: "Integration", label: s.name, sub: `${STATUS[s.status].label} · ${CATEGORY_LABEL[s.category]}`,
      logo: s.logo, mono: s.mono, hue: s.hue,
      context: `${facts.join("\n")}${s.how ? `\nHow to get its key: ${s.how}` : ""}`,
      facts,
      suggestions: s.status === "available"
        ? [`What would ${s.name} add to my system?`, `How do I get a ${s.name} key?`]
        : STATUS[s.status].attention
          ? [`Why does ${s.name} need attention?`, `How do I fix ${s.name}?`, `What stops working without ${s.name}?`]
          : [`What does ${s.name} power here?`, `Is ${s.name} healthy?`, `What depends on ${s.name}?`],
      actions,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, keys]);
  useBrainContext({ page: "Integrations", summary, suggestions: PAGE_SUGGESTIONS, focus, preferOpen: true });
  const askAbout = (item) => {
    setSheetOpen(false);
    dock?.setOpen(true);
    dock?.ask(STATUS[item.status].attention ? `How do I fix ${item.name}?` : item.status === "available" ? `What would ${item.name} add to my system?` : `What does ${item.name} power here?`);
  };

  const pct = counts.total ? Math.round((counts.active / counts.total) * 100) : 0;

  return (
    <React.Fragment>
      <PageHeader title="Integrations" />

      {/* Overview */}
      <section className="int-hero" aria-label="Integrations overview">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-semibold tracking-tight text-ink">Integrations</h1>
            <p className="mt-0.5 text-[13px] text-sub">Connect and manage the services your agents and workflows use. Keys stay on the server.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={clsx("int-backend", integ.backend.loading ? "is-checking" : offline ? "is-offline" : "is-online")}>
              <ServerIcon size={13} />
              <span className={clsx("h-1.5 w-1.5 rounded-full", integ.backend.loading ? "bg-sub animate-pulse" : offline ? "bg-amber-500" : "bg-emerald-500")} />
              {integ.backend.loading ? "Checking backend…" : offline ? "Backend offline" : "Backend online"}
            </span>
            <button type="button" className="btn" onClick={checkHealth} disabled={checking || offline}>
              {checking ? <LoaderIcon size={14} className="animate-spin" /> : <HealthIcon size={14} />}{checking ? "Checking…" : "Check health"}
            </button>
            <button type="button" className="btn !px-2.5" onClick={integ.refresh} aria-label="Refresh status" title="Refresh status"><RefreshIcon size={14} className={clsx(integ.loading && "animate-spin")} /></button>
            <button type="button" className="btn-primary" onClick={() => setAdding(true)} disabled={integ.customOffline}><PlusIcon size={14} />Custom</button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <Stat icon={PlugIcon} label="Total integrations" value={counts.total} hint="Built in and added by your team" active={filter === "all" && category === "all" && !q} onClick={() => { setFilter("all"); setCategory("all"); setQuery(""); }} />
          <Stat icon={CircleCheckIcon} label="Active connections" value={counts.active} hint={`${pct}% connected`} tone="good" active={filter === "connected"} onClick={() => setFilter(filter === "connected" ? "all" : "connected")} />
          <Stat icon={AlertIcon} label="Need attention" value={counts.attention} hint={counts.attention ? "Errors, sign-ins or permissions" : "Nothing to fix"} tone={counts.attention ? "warn" : undefined} active={filter === "attention"} onClick={() => setFilter(filter === "attention" ? "all" : "attention")} />
          <Stat icon={PlusIcon} label="Available to add" value={counts.available} hint="CRM, automation, data and more" active={filter === "available"} onClick={() => setFilter(filter === "available" ? "all" : "available")} />
        </div>
      </section>

      {offline && (
        <div className="mb-5 flex gap-3 rounded-[14px] border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm">
          <AlertIcon size={16} className="mt-0.5 shrink-0 text-warning" />
          <div className="min-w-0 text-sub"><span className="font-medium text-ink">Server keys can't be checked right now.</span> The backend isn't answering, so only app storage shows its real status. Press Refresh once it's back.</div>
        </div>
      )}

      {/* Search and filters */}
      <div className="int-toolbar">
        <label className="int-search">
          <SearchIcon size={15} className="text-sub" />
          <span className="sr-only">Search integrations</span>
          <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search integrations" className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-sub/80" />
          {query
            ? <button type="button" className="text-sub hover:text-ink" onClick={() => setQuery("")} aria-label="Clear search"><XIcon size={14} /></button>
            : <kbd className="hidden rounded border border-line px-1 text-[10px] text-sub sm:inline">/</kbd>}
        </label>
        <div className="seg" role="radiogroup" aria-label="Status">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" role="radio" aria-checked={filter === f.key} className="seg-item whitespace-nowrap" onClick={() => setFilter(f.key)}>
              {f.label}{f.key === "attention" && counts.attention > 0 && <span className="ml-1 rounded-full bg-amber-500/15 px-1.5 text-[10.5px] text-warning num">{counts.attention}</span>}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-5 flex gap-1.5 overflow-x-auto scroll-thin pb-1" role="tablist" aria-label="Categories">
        <button type="button" role="tab" aria-selected={category === "all"} className={clsx("int-cat", category === "all" && "is-on")} onClick={() => setCategory("all")}>All<span className="num">{filtered.length}</span></button>
        {CATEGORIES.map((c) => (
          <button key={c.key} type="button" role="tab" aria-selected={category === c.key} className={clsx("int-cat", category === c.key && "is-on")} onClick={() => setCategory(category === c.key ? "all" : c.key)} disabled={!catCounts[c.key] && category !== c.key}>
            {c.label}<span className="num">{catCounts[c.key]}</span>
          </button>
        ))}
      </div>

      {note && (
        <p className={clsx("mb-4 flex items-start gap-2 rounded-[12px] px-3.5 py-2.5 text-[13px]", note.tone === "bad" ? "bg-rose-500/[0.07] text-danger" : note.tone === "ok" ? "bg-emerald-500/[0.07] text-ink" : "bg-muted text-sub")} role="status">
          {note.tone === "bad" ? <AlertIcon size={15} className="mt-px shrink-0" /> : <CheckIcon size={15} className="mt-px shrink-0 text-emerald-600" />}{note.text}
        </p>
      )}

      {/* Cards by category */}
      {integ.loading && !items.some((i) => i.status !== "checking" && !i.catalog) ? (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">{[0, 1, 2, 3].map((k) => <div key={k} className="int-card h-[164px] animate-pulse" />)}</div>
      ) : groups.length ? (
        <div className="space-y-8">
          {groups.map((g) => {
            const installed = g.items.filter((i) => !i.catalog);
            return (
              <section key={g.key} aria-labelledby={`cat-${g.key}`} className="int-group">
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <h2 id={`cat-${g.key}`} className="font-display text-[17px] font-semibold tracking-tight text-ink">{g.label}</h2>
                    <p className="text-[12.5px] text-sub">{g.hint}</p>
                  </div>
                  {installed.length > 0 && <span className="text-[12px] text-sub num">{installed.filter((i) => isActive(i.status)).length} of {installed.length} active</span>}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                  {g.items.map((item) => (
                    <IntegrationCard key={item.key} item={item} selected={selectedKey === item.key && sheetOpen} offline={offline} busy={busyKey === item.key} onOpen={open} onPrimary={onPrimary} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="card flex flex-col items-center gap-2 px-6 py-12 text-center">
          <SearchIcon size={20} className="text-sub" />
          <p className="text-sm font-medium text-ink">No integrations match.</p>
          <p className="text-[13px] text-sub">Try another word or filter, or add any service with an API as a custom integration.</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn" onClick={() => { setQuery(""); setFilter("all"); setCategory("all"); }}>Clear filters</button>
            <button type="button" className="btn-primary" onClick={() => setAdding(true)} disabled={integ.customOffline}><PlusIcon size={14} />Custom integration</button>
          </div>
        </div>
      )}

      {/* Setup sheet */}
      <Drawer
        open={sheetOpen && !!selected}
        onClose={closeSheet}
        width={520}
        title={selected?.name}
        header={selected && (
          <div className="flex items-center gap-3">
            <BrandLogo logo={selected.logo} mono={selected.mono} hue={selected.hue} size={44} />
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold leading-snug text-ink">{selected.name}</h2>
              <div className="text-[12.5px] text-sub">{selected.vendor} · {CATEGORY_LABEL[selected.category]}</div>
            </div>
          </div>
        )}
      >
        <IntegrationSheet
          item={selected}
          keys={keys}
          offline={offline}
          onChange={integ.refresh}
          onAsk={() => askAbout(selected)}
          onAdd={(entry) => add(entry).catch(() => {})}
          onDisconnect={(item) => setConfirm({ kind: "disconnect", item })}
          onRemove={(item) => setConfirm({ kind: "remove", item })}
        />
      </Drawer>

      <AddCustomDrawer
        open={adding}
        existing={integ.custom}
        onClose={() => setAdding(false)}
        onAdded={(row) => { flash("ok", `Added ${row.name}.${row.key_env ? " Paste its key to finish connecting." : ""}`); integ.refresh(); setSelectedKey(`custom:${row.id}`); setSheetOpen(true); }}
      />

      {confirm && (
        <ConfirmDialog
          danger={true}
          title={confirm.kind === "remove" ? `Remove ${confirm.item.name}?` : `Disconnect ${confirm.item.name}?`}
          body={<p>{confirm.kind === "remove"
            ? `This removes ${confirm.item.name} from the team's list${confirm.item.configured ? " and leaves its saved key on the server; disconnect first to delete the key" : ""}.`
            : confirm.item.oauth ? "The platform signs out of Google. Gmail, Calendar and Sheets stop working until someone signs in again. Your OAuth client stays saved."
              : `${confirm.item.name}'s saved key is removed from the server. Agents and workflows that use it stop until you connect it again.`}</p>}
          confirm={confirm.kind === "remove" ? "Remove" : "Disconnect"}
          onConfirm={() => { const c = confirm; setConfirm(null); if (c.kind === "remove") doRemove(c.item); else doDisconnect(c.item); }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </React.Fragment>
  );
}

export { IntegrationsSettingsPage };
export default IntegrationsSettingsPage;
