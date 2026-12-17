/*
  Reply alerts, on the Workflows page: turn on the Instantly webhook that runs published "Reply received"
  workflows the moment a lead replies (even with this site closed), and see what ran.
  Backend: backend/app/api/reply_alerts.py (GET / POST / DELETE /api/reply-alerts).
*/
import React from "react";
import { Link } from "react-router-dom";
import { CircleAlert as AlertIcon, CircleCheck as CheckIcon, Loader2 as LoaderIcon, MessageSquare as SlackIcon, Zap as ZapIcon } from "lucide-react";
import { Badge, Panel } from "../../components/ui.jsx";
import { ago, call, useBackend } from "../../lib/brain.js";

const STATUS_TONE = { done: "good", skipped: "neutral", error: "bad" };

function RunRow({ run }) {
  const [open, setOpen] = React.useState(false);
  return (
    <li className="px-5 py-3">
      <button type="button" className="w-full flex items-center gap-3 text-left" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        {run.ok ? <CheckIcon size={15} className="text-success shrink-0" /> : <AlertIcon size={15} className="text-danger shrink-0" />}
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-medium text-ink truncate">{run.workflow}</span>
          <span className="block text-xs text-sub truncate">Reply from {run.from_email ?? "a lead"}</span>
        </span>
        <span className="text-xs text-sub shrink-0" title={run.at}>{ago(run.at)}</span>
      </button>
      {open && (
        <ul className="mt-2 ml-7 space-y-1">
          {run.steps.map((s, i) => (
            <li key={i} className="flex items-center gap-2 text-xs">
              <Badge tone={STATUS_TONE[s.status] ?? "neutral"}>{s.status}</Badge>
              <span className="text-sub">{s.type}</span>
              <span className="text-ink truncate">{s.detail}</span>
            </li>
          ))}
          {!run.steps.length && <li className="text-xs text-sub">The workflow had no steps.</li>}
        </ul>
      )}
    </li>
  );
}

export function ReplyAlertsPanel({ hasSlackStep }) {
  const alerts = useBackend("/api/reply-alerts", null);
  const integ = useBackend("/api/integrations", []);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const on = !!alerts.data?.on;
  const slackOn = Array.isArray(integ.data) && integ.data.some((i) => i.key === "slack" && i.configured);
  const runs = alerts.data?.runs ?? [];

  const toggle = async () => {
    setBusy(true);
    setNote(null);
    try {
      await call("/api/reply-alerts", { method: on ? "DELETE" : "POST" });
      alerts.reload();
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      className="mb-4"
      title="Reply alerts"
      sub="When a lead replies, Instantly tells this app right away, even when the site is closed. Published workflows that start with “Reply received” then run on their own."
      action={alerts.state === "live" ? (
        <button type="button" className={on ? "btn" : "btn-primary"} onClick={toggle} disabled={busy}>
          {busy ? <LoaderIcon size={14} className="animate-spin" /> : <ZapIcon size={14} />}{on ? "Turn off" : "Turn on reply alerts"}
        </button>
      ) : null}
      flush
    >
      <div className="px-5 py-3 space-y-2 text-[13px]">
        {alerts.state === "offline" && <p className="text-danger" role="alert">Couldn't check reply alerts: {alerts.error}</p>}
        {alerts.state === "live" && (
          <p className="flex items-center gap-2">
            <Badge tone={on ? "good" : "neutral"}>{on ? "On" : "Off"}</Badge>
            <span className="text-sub">{on ? "Instantly sends every new reply here. Out-of-office replies are saved but start no workflow." : "Turn on to make published “Reply received” workflows run by themselves."}</span>
          </p>
        )}
        {note && <p className="text-danger" role="alert">{note}</p>}
        {alerts.state === "live" && !slackOn && (
          <p className="flex items-center gap-2 text-warning"><SlackIcon size={14} />Slack isn't connected. Add the Slack bot token on the <Link to="/settings/integrations" className="underline">Integrations page</Link> so Slack steps can post.</p>
        )}
        {alerts.state === "live" && on && !hasSlackStep && (
          <p className="text-sub">No published “Reply received” workflow has a Slack step yet. Create one, add “Slack: post message”, and publish it.</p>
        )}
        <p className="text-xs text-sub">Runs on their own: Slack messages, If / Else and End. Other steps are skipped for now and show as “skipped”; nothing here sends an email. Invite the Slack bot to the channel first (type <code>/invite @your-bot</code> in it).</p>
      </div>
      {runs.length > 0 && (
        <React.Fragment>
          <div className="px-5 pt-2 text-[12px] font-medium text-sub border-t border-line">Recent runs</div>
          <ul className="divide-y divide-line">{runs.slice(0, 8).map((r) => <RunRow key={r.id} run={r} />)}</ul>
        </React.Fragment>
      )}
    </Panel>
  );
}
