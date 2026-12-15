/*
  Sends the team sign-in with every request to the backend.

  The backend (backend/app/auth.py) answers only signed-in team members. When Supabase sign-in is set up,
  this wraps window.fetch once: requests to the backend's /api/ get the session's access token
  (Authorization: Bearer ...) and the project's public anon key (apikey), which the backend uses to ask
  Supabase who is calling. Other requests (Supabase itself, anything else) are left alone.
  Without Supabase (local mode) nothing changes; the backend then trusts only this computer.
*/
import { supabaseAnonKey, supabaseAuth } from "./supabaseStore";

const API_BASE = import.meta.env.VITE_API_URL ?? "";

function isBackend(url) {
  try {
    const u = new URL(url, window.location.origin);
    if (API_BASE) return u.href.startsWith(new URL("/api/", new URL(API_BASE, window.location.origin)).href);
    return u.origin === window.location.origin && u.pathname.startsWith("/api/");
  } catch {
    return false;
  }
}

if (supabaseAuth && typeof window !== "undefined" && !window.__fnfApiAuth) {
  window.__fnfApiAuth = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = typeof input === "string" || input instanceof URL ? String(input) : input.url;
    if (!isBackend(url)) return original(input, init);
    const session = await supabaseAuth.getSession().catch(() => null);
    if (!session?.access_token) return original(input, init);
    const headers = new Headers(init.headers ?? (input instanceof Request ? input.headers : undefined));
    headers.set("Authorization", `Bearer ${session.access_token}`);
    headers.set("apikey", supabaseAnonKey);
    return original(input, { ...init, headers });
  };
}
