/*
  Shared team store on Supabase.

  The app saves documents through a small Firestore-style API (collection(name).doc(id).set/get/
  update/delete, where(field, "==", value).get(), onSnapshot). This adapter provides that API on
  top of one Supabase table:

    public.app_store (collection text, id text, data jsonb, updated_at timestamptz, primary key (collection, id))

  It is used when VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set (frontend/.env.local).
  Without them the app falls back to saving in this browser.
*/
import { createClient } from "@supabase/supabase-js";

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const TABLE = "app_store";

const client = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: false } }) : null;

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
    /* Live updates: initial load, then refresh on any change to this collection. */
    onSnapshot(onNext, onError) {
      let alive = true;
      const refresh = () => load().then((rows) => alive && onNext(snap(rows))).catch((e) => alive && onError?.(e));
      refresh();
      const channel = client
        .channel(`app_store:${name}:${Math.random().toString(36).slice(2, 8)}`)
        .on("postgres_changes", { event: "*", schema: "public", table: TABLE, filter: `collection=eq.${name}` }, refresh)
        .subscribe();
      listeners.add(channel);
      return () => {
        alive = false;
        client.removeChannel(channel);
        listeners.delete(channel);
      };
    },
  };
}

/** Firestore-style db object, or null when Supabase is not configured. */
export const supabaseDb = client ? { collection } : null;
