/*
  Shared team store on Supabase.

  The app saves documents through a small Firestore-style API (collection(name).doc(id).set/get/
  update/delete, where(field, "==", value).get(), onSnapshot). This adapter provides that API on
  top of one Supabase table:

    public.app_store (collection text, id text, data jsonb, updated_at timestamptz, primary key (collection, id))

  It is used when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (frontend/.env.local).
  Without them the app falls back to saving in this browser.

  Access needs a signed-in team member: the table's row-level security only lets authenticated users
  whose email is in public.app_members read or write (backend/docs/supabase_lock_app_store.sql).
  The anon key alone can do nothing. Sign-in is handled by components/AuthGate.jsx.
*/
import { createClient } from "@supabase/supabase-js";

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const TABLE = "app_store";

const client = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;

const snap = (rows) => ({
  metadata: { fromCache: false },
  docs: rows.map((r) => ({ id: r.id, exists: true, data: () => r.data ?? {} })),
});

function fail(error) {
  const e = new Error(error?.message ?? "Supabase request failed");
  e.code = error?.code;
  throw e;
}

function collection(name) {
  const listeners = new Set();
  const load = async () => {
    const { data, error } = await client.from(TABLE).select("id,data").eq("collection", name);
    if (error) fail(error);
    return data ?? [];
  };

  return {
    doc(id) {
      return {
        async set(value) {
          const { error } = await client.from(TABLE).upsert({ collection: name, id, data: value, updated_at: new Date().toISOString() });
          if (error) fail(error);
        },
        async update(patch) {
          const { data: cur, error: readErr } = await client.from(TABLE).select("data").eq("collection", name).eq("id", id).maybeSingle();
          if (readErr) fail(readErr);
          const { error } = await client.from(TABLE).upsert({ collection: name, id, data: { id, ...(cur?.data ?? {}), ...patch }, updated_at: new Date().toISOString() });
          if (error) fail(error);
        },
        async delete() {
          const { error } = await client.from(TABLE).delete().eq("collection", name).eq("id", id);
          if (error) fail(error);
        },
        async get() {
          const { data, error } = await client.from(TABLE).select("data").eq("collection", name).eq("id", id).maybeSingle();
          if (error) fail(error);
          return { id, exists: !!data, data: () => data?.data ?? {} };
        },
      };
    },
    where(field, op, value) {
      return {
        async get() {
          if (op !== "==") throw new Error(`Unsupported operator ${op}`);
          const { data, error } = await client.from(TABLE).select("id,data").eq("collection", name).eq(`data->>${field}`, String(value));
          if (error) fail(error);
          return snap(data ?? []);
        },
      };
    },
    /** Delete every document in this collection. */
    async clear() {
      const { error } = await client.from(TABLE).delete().eq("collection", name);
      if (error) fail(error);
    },
    /* Live updates: initial load, then refresh on any change to this collection. */
    onSnapshot(onNext, onError) {
      let alive = true;
      const reload = () => load().then((rows) => alive && onNext(snap(rows))).catch((e) => alive && onError?.(e));
      // A burst of changes (a sync writing hundreds of rows) reloads the list once, not once per row.
      let timer = null;
      const refresh = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = null; if (alive) reload(); }, 400);
      };
      reload();
      // Realtime can't filter DELETE events, so deletes are received unfiltered and matched here on
      // the primary key (collection, id), which Postgres always includes in a delete's old record.
      const channel = client
        .channel(`app_store:${name}:${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: TABLE, filter: `collection=eq.${name}` }, refresh)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: TABLE, filter: `collection=eq.${name}` }, refresh)
        .on("postgres_changes", { event: "DELETE", schema: "public", table: TABLE }, (payload) => {
          if (!payload.old?.collection || payload.old.collection === name) refresh();
        })
        .subscribe();
      listeners.add(channel);
      return () => {
        alive = false;
        clearTimeout(timer);
        client.removeChannel(channel);
        listeners.delete(channel);
      };
    },
  };
}

/** The project's public anon key (also sent to the backend with each request, see lib/apiAuth.js). */
export const supabaseAnonKey = KEY ?? "";

/** Firestore-style db object, or null when Supabase is not configured. */
export const supabaseDb = client ? { collection } : null;

/** Team sign-in (Supabase Auth, email and password). Null when Supabase is not configured. */
export const supabaseAuth = client
  ? {
    getSession: async () => (await client.auth.getSession()).data.session,
    onChange: (fn) => client.auth.onAuthStateChange((_event, session) => fn(session)).data.subscription,
    signIn: async (email, password) => {
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message === "Invalid login credentials" ? "That email and password don't match a team account." : error.message);
    },
    signOut: () => client.auth.signOut(),
    /** True when the signed-in email is on the team list (public.app_members). */
    isMember: async (email) => {
      const { data, error } = await client.from("app_members").select("email").eq("email", String(email).toLowerCase()).maybeSingle();
      if (error) throw new Error(error.message);
      return !!data;
    },
  }
  : null;
