/*
  Integrations: every service the system can use, and whether it is set up.
  Status is real: the backend reports which keys are set (GET /api/integrations, booleans only),
  and app storage is connected when the Supabase values are in frontend/.env.local.
  "Add integration" registers any third-party service (GET/POST/DELETE /api/integrations/custom). The page
  only ever asks for the NAME of the key's environment variable; the key itself goes in backend/.env.
*/
import React from "react";
import { CircleCheck as CircleCheckIcon, CircleDashed as CircleDashedIcon, Plug as PlugIcon, Plus as PlusIcon, Puzzle as PuzzleIcon, Trash2 as Trash2Icon } from "lucide-react";
import { Badge, ConfirmDialog, Drawer, PageHeader } from "../../components/ui.jsx";
import { supabaseDb } from "../../lib/supabaseStore.js";

const BASE = import.meta.env.VITE_API_URL ?? "";

const SERVICES = [
  { key: "storage", name: "Supabase (app storage)", what: "Saves workflows and settings for the whole team.", setup: "VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in frontend/.env.local" },
  { key: "database", name: "Supabase (backend database)", what: "Leads, replies, events and agent runs.", setup: "DATABASE_URL in backend/.env" },
  { key: "claude", name: "Claude", what: "Runs the agents and answers questions in Ask the Brain.", setup: "ANTHROPIC_API_KEY in backend/.env" },
  { key: "instantly", name: "Instantly", what: "Campaigns, replies and sending accounts.", setup: "INSTANTLY_API_KEY in backend/.env" },
  { key: "luma", name: "Luma", what: "Events and registrations.", setup: "LUMA_API_KEY in backend/.env" },
  { key: "google", name: "Google sign-in", what: "Team sign-in to this dashboard.", setup: "GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env" },
];

function useBackendIntegrations() {
  const [state, setState] = React.useState({ loading: true, offline: false, byKey: {} });
  React.useEffect(() => {
    let alive = true;
    fetch(`${BASE}/api/integrations`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => alive && setState({ loading: false, offline: false, byKey: Object.fromEntries(rows.map((r) => [r.key, r.configured])) }))
      .catch(() => alive && setState({ loading: false, offline: true, byKey: {} }));
    return () => { alive = false; };
  }, []);
  return state;
}

function statusOf(service, backend) {
  if (service.key === "storage") return supabaseDb ? "connected" : "missing";
  if (backend.loading) return "checking";
  if (backend.offline) return "offline";
  return backend.byKey[service.key] ? "connected" : "missing";
}

const BADGE = {
  connected: { tone: "good", icon: CircleCheckIcon, label: "Key added" },
  missing: { tone: "neutral", icon: CircleDashedIcon, label: "Not connected" },
  offline: { tone: "warn", icon: CircleDashedIcon, label: "Backend offline" },
  checking: { tone: "neutral", icon: CircleDashedIcon, label: "Checking…" },
};

const CATEGORIES = ["Email", "CRM", "Events", "Data & enrichment", "Messaging", "Calendar", "Analytics", "AI", "Other"];
const EMPTY = { name: "", category: "CRM", purpose: "", base_url: "", key_env: "" };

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

const LABEL = { name: "Name", category: "Category", purpose: "What it's for", base_url: "API address", key_env: "Key variable" };

function useCustomIntegrations() {
  const [state, setState] = React.useState({ loading: true, offline: false, rows: [] });
  const load = React.useCallback(() => {
    send("/api/integrations/custom", "GET")
      .then((rows) => setState({ loading: false, offline: false, rows }))
      .catch(() => setState({ loading: false, offline: true, rows: [] }));
  }, []);
  React.useEffect(load, [load]);
  return { ...state, reload: load };
}

function AddIntegrationDrawer({ open, onClose, onAdded }) {
  const [form, setForm] = React.useState(EMPTY);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  React.useEffect(() => { if (open) { setForm(EMPTY); setError(null); } }, [open]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e?.preventDefault();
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
      sub="Register a third-party service, such as a CRM, enrichment tool or calendar."
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="add-integration" className="btn-primary" disabled={busy || form.name.trim().length < 2 || form.purpose.trim().length < 3}>
            {busy ? "Adding…" : "Add integration"}
          </button>
        </div>
      }
    >
      <form id="add-integration" className="flex flex-col gap-4" onSubmit={submit}>
        <label className={field}>
          <span className="font-medium">Name</span>
          <input className="input w-full" value={form.name} onChange={set("name")} placeholder="HubSpot" maxLength={60} required />
        </label>
        <label className={field}>
          <span className="font-medium">Category</span>
          <select className="input w-full" value={form.category} onChange={set("category")}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className={field}>
          <span className="font-medium">What it's for</span>
          <textarea className="input w-full" rows={2} value={form.purpose} onChange={set("purpose")} placeholder="Sync interested leads into the CRM." maxLength={240} required />
        </label>
        <label className={field}>
          <span className="font-medium">API address <span className="text-sub font-normal">(optional)</span></span>
          <input className="input w-full" value={form.base_url} onChange={set("base_url")} placeholder="https://api.hubapi.com" maxLength={300} inputMode="url" />
          <span className="text-xs text-sub">Must start with https://. Don't put a key in the address.</span>
        </label>
        <label className={field}>
          <span className="font-medium">Key variable name <span className="text-sub font-normal">(optional)</span></span>
          <input className="input w-full font-mono" value={form.key_env} onChange={(e) => setForm((f) => ({ ...f, key_env: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_") }))} placeholder="HUBSPOT_API_KEY" maxLength={64} autoComplete="off" spellCheck={false} />
          <span className="text-xs text-sub">The name only, ending in _KEY, _TOKEN or _SECRET. Never paste the key here: add the line <code>NAME=your-key</code> to <code>backend/.env</code> yourself, and this page shows "Key added" once it's there.</span>
        </label>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </form>
    </Drawer>
  );
}

function IntegrationsSettingsPage() {
  const backend = useBackendIntegrations();
  const custom = useCustomIntegrations();
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState(null);
  const [note, setNote] = React.useState(null);
  const remove = async () => {
    const row = removing;
    setRemoving(null);
    try {
      await send(`/api/integrations/custom/${encodeURIComponent(row.id)}`, "DELETE");
      setNote(`Removed ${row.name}.`);
    } catch (e) {
      setNote(e.message);
    }
    custom.reload();
  };
  return (
    <React.Fragment>
      <PageHeader
        title="Integrations"
        sub="The services this system uses, and whether each one is set up. Keys stay on the server; this page only shows whether they are set."
        actions={
          <button type="button" className="btn-primary" onClick={() => setAdding(true)} disabled={custom.offline} title={custom.offline ? "Start the backend to add an integration" : undefined}>
            <PlusIcon size={14} />Add integration
          </button>
        }
      />
      {backend.offline && (
        <p className="mb-4 rounded-[10px] bg-muted px-4 py-3 text-sm text-sub">
          The backend is not running, so the server-side keys can't be checked. Start it from the backend folder to see their status.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {SERVICES.map((s) => {
          const b = BADGE[statusOf(s, backend)];
          return (
            <div className="card p-4 flex flex-col gap-3 min-w-0" key={s.key}>
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="h-9 w-9 shrink-0 rounded-[10px] bg-accent/10 text-accent inline-flex items-center justify-center"><PlugIcon size={16} /></span>
                  <div className="min-w-0">
                    <div className="font-semibold truncate" title={s.name}>{s.name}</div>
                    <div className="text-xs text-sub">{s.what}</div>
                  </div>
                </div>
                <Badge tone={b.tone}><b.icon size={12} className="inline -mt-0.5 mr-1" />{b.label}</Badge>
              </div>
              <div className="rounded-[8px] bg-muted px-2.5 py-2 text-xs"><span className="text-sub">Set up with </span><span className="font-medium break-words">{s.setup}</span></div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 mb-3 flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">Third-party integrations</h2>
          <p className="text-sm text-sub">Services you added. Agents can't call one until a connector for it is built; this list records what it is and whether its key is set.</p>
        </div>
      </div>
      {note && <p className="mb-3 text-sm text-sub" role="status">{note}</p>}
      {custom.loading ? (
        <p className="text-sm text-sub">Loading…</p>
      ) : custom.offline ? (
        <p className="rounded-[10px] bg-muted px-4 py-3 text-sm text-sub">Start the backend to see and add third-party integrations.</p>
      ) : custom.rows.length === 0 ? (
        <div className="card p-6 text-center">
          <PuzzleIcon size={20} className="mx-auto text-sub" />
          <p className="mt-2 text-sm font-medium">No third-party integrations yet</p>
          <p className="text-xs text-sub mt-1">Add a CRM, enrichment tool, calendar or any other service you use.</p>
          <button type="button" className="btn mt-3" onClick={() => setAdding(true)}><PlusIcon size={14} />Add integration</button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {custom.rows.map((r) => {
            const b = r.key_env ? BADGE[r.configured ? "connected" : "missing"] : { tone: "neutral", icon: CircleDashedIcon, label: "No key needed" };
            return (
              <div className="card p-4 flex flex-col gap-3 min-w-0" key={r.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="h-9 w-9 shrink-0 rounded-[10px] bg-accent/10 text-accent inline-flex items-center justify-center"><PuzzleIcon size={16} /></span>
                    <div className="min-w-0">
                      <div className="font-semibold truncate" title={r.name}>{r.name}</div>
                      <div className="text-xs text-sub">{r.category} · {r.purpose}</div>
                    </div>
                  </div>
                  <Badge tone={b.tone}><b.icon size={12} className="inline -mt-0.5 mr-1" />{b.label}</Badge>
                </div>
                <div className="rounded-[8px] bg-muted px-2.5 py-2 text-xs flex flex-col gap-1">
                  {r.key_env && <div><span className="text-sub">Key in </span><span className="font-medium font-mono break-all">{r.key_env}</span><span className="text-sub"> in backend/.env</span></div>}
                  {r.base_url && <div className="truncate" title={r.base_url}><span className="text-sub">API </span><span className="font-medium">{r.base_url}</span></div>}
                  {!r.key_env && !r.base_url && <span className="text-sub">No key or address recorded.</span>}
                </div>
                <div className="flex justify-end">
                  <button type="button" className="btn !py-1 !text-xs" onClick={() => setRemoving(r)}><Trash2Icon size={12} />Remove</button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AddIntegrationDrawer open={adding} onClose={() => setAdding(false)} onAdded={(row) => { setNote(`Added ${row.name}.${row.key_env && !row.configured ? ` Add ${row.key_env} to backend/.env to finish.` : ""}`); custom.reload(); }} />
      {removing && (
        <ConfirmDialog
          danger={true}
          title={`Remove ${removing.name}?`}
          body={<p>This removes it from the list. Its key, if any, stays in backend/.env until you delete it there.</p>}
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
