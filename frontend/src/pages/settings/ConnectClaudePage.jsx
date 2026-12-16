/*
  "Allow Claude" page for the Claude connector (backend/app/api/mcp.py).

  When someone adds this system as a custom connector in claude.ai, Claude sends them to
  /api/mcp/authorize, which redirects here with a signed request (?req=...). The person is already signed
  in to the website (AuthGate). Allow asks the backend for a one-time code and sends the browser back to
  Claude with it; Cancel sends Claude a refusal.
*/
import React from "react";
import { useSearchParams } from "react-router-dom";
import { ShieldCheck as ShieldCheckIcon } from "lucide-react";
import { call } from "../../lib/brain.js";

export function ConnectClaudePage() {
  const [params] = useSearchParams();
  const req = params.get("req") || "";
  const [info, setInfo] = React.useState(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!req) {
      setError("This page is opened from Claude when you add the connector.");
      return;
    }
    call(`/api/mcp/request?req=${encodeURIComponent(req)}`).then(setInfo, (e) => setError(e.message));
  }, [req]);

  async function answer(allow) {
    setBusy(true);
    try {
      const { redirect } = await call("/api/mcp/approve", { method: "POST", body: { req, allow } });
      window.location.assign(redirect);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col gap-4 px-4 py-10">
      <section className="card flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[11px] bg-muted text-accent">
            <ShieldCheckIcon size={20} />
          </span>
          <h1 className="font-display text-[18px] font-semibold">Connect Claude to this system</h1>
        </div>
        {error && <p className="rounded-[11px] bg-muted/60 p-3 text-sm text-ink">{error}</p>}
        {!error && !info && <p className="text-sm text-sub">Checking the request…</p>}
        {info && (
          <>
            <p className="text-sm leading-relaxed text-ink">
              A Claude connector wants to use the F&amp;F Cold Email System as <strong>{info.email}</strong>.
            </p>
            <div className="rounded-[11px] border border-line px-3 py-2.5 text-sm">
              <span className="text-sub">Access goes to </span>
              <strong className="font-mono text-ink">{info.redirect_host}</strong>
              <span className="mt-0.5 block text-xs text-sub">
                Only allow this if you just added the connector in Claude yourself. The connector calls itself “{info.client}”.
              </span>
            </div>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-sub">
              <li>It can read campaigns, replies, leads, events, connected Google and Slack data, and the team's memory.</li>
              <li>It can save notes to the team's memory.</li>
              <li>Anything that sends, posts or changes something only goes to the Approval Center, where a person approves it.</li>
              <li>Claude's usage counts against your Claude plan, not this system's API key.</li>
            </ul>
            <p className="text-xs text-sub">
              After you allow it, you go back to {info.redirect_host}. Remove the connector in Claude at any time; an admin
              can also disconnect it under Settings → Integrations → Claude.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn" disabled={busy} onClick={() => answer(false)}>Cancel</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => answer(true)}>
                {busy ? "Connecting…" : "Allow"}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
