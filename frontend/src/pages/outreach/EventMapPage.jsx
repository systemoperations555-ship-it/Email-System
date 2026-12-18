/*
  Event Map: every email campaign next to the Luma invite link it sends people to.
  Paste the link on a campaign's row, then confirm it. The Reply Agent only puts a link into a reply from a
  confirmed row here. See src/lib/eventMap.js for the rules. Campaigns are the connected Instantly account's
  live campaigns (src/lib/instantlyLive.js), kept current on their own. Shared live with the team.
*/
import React from "react";
import {
  CircleAlert as AlertIcon,
  CircleCheck as CheckIcon,
  ExternalLink as ExternalLinkIcon,
  ShieldCheck as ShieldIcon,
} from "lucide-react";
import { Badge, PageHeader, Panel, StatStrip } from "../../components/ui.jsx";
import { yr } from "../../lib/core.js";
import { EMAIL_CAMPAIGNS, LINK_CUTOFF_HOURS, eventUrl, foundEvent, hoursUntil, isConfirmed, rowEvent, useEventMap } from "../../lib/eventMap.js";
import { useInstantly } from "../../lib/instantlyLive.js";

function rowState(row, event, found) {
  if (!event && found) return { tone: "good", label: "From its emails", note: `Replies use ${found.name}, the link in this campaign's own emails. Paste a link to use another.` };
  if (!event) return { tone: "bad", label: "No link", note: "Replies to this campaign cannot include a link." };
  if (!isConfirmed(row)) {
    return { tone: "warn", label: row.confirmedVersion ? "Changed, confirm again" : "Needs confirmation", note: "Links stay off until someone confirms this row." };
  }
  const h = hoursUntil(event);
  if (h !== null && h < 0) return { tone: "bad", label: "Event passed", note: "Links are blocked for past events." };
  if (h !== null && h < LINK_CUTOFF_HOURS) return { tone: "warn", label: "Links paused", note: `Starts in under ${LINK_CUTOFF_HOURS} hours.` };
  return { tone: "good", label: `Confirmed · v${row.version}`, note: "The Reply Agent uses this link." };
}

/** The invite link box for one campaign: saved when you press Enter or leave the box. */
function InviteLinkInput({ campaign, url, onSave }) {
  const [value, setValue] = React.useState(url ?? "");
  const [error, setError] = React.useState(null);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { setValue(url ?? ""); setError(null); }, [url]);

  const save = () => {
    if (value.trim() === (url ?? "")) return;
    setSaving(true);
    Promise.resolve(onSave(value))
      .then(() => setError(null), (e) => setError(e.message))
      .finally(() => setSaving(false));
  };

  return (
    <div>
      <input
        className="input w-full font-mono text-[12.5px]"
        type="url"
        inputMode="url"
        placeholder="https://luma.com/your-event"
        aria-label={`Invite link for ${campaign}`}
        aria-invalid={!!error}
        value={value}
        disabled={saving}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { setValue(url ?? ""); setError(null); }
        }}
      />
      {error ? (
        <p className="mt-1 text-xs text-danger" role="alert">{error}</p>
      ) : url ? (
        <a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-accent">
          Open the invite page <ExternalLinkIcon size={11} />
        </a>
      ) : null}
    </div>
  );
}

function EventMapPage() {
  const { map, shared, state, error, setLink, confirm } = useEventMap();
  const live = useInstantly(); // live campaign list, kept current on its own
  const [note, setNote] = React.useState(null);
  const act = (p) => Promise.resolve(p).then(() => setNote(null), (e) => setNote(e.message));

  const rows = EMAIL_CAMPAIGNS.map((c) => {
    const row = map[c.id];
    const event = rowEvent(row);
    return { c, row, event, state: rowState(row, event, foundEvent(c.id)) };
  });
  const count = (tone) => rows.filter((r) => r.state.tone === tone).length;

  return (
    <React.Fragment>
      <PageHeader
        title="Event Map"
        sub="Every campaign and the Luma invite link it sends people to. The Reply Agent only puts a link into a reply from a confirmed row, so a lead never gets the wrong event."
        actions={<Badge tone={state === "offline" ? "warn" : shared ? "good" : "neutral"}>{state === "offline" ? "Can't reach Supabase" : shared ? "Shared live with the team" : "Saved in this browser"}</Badge>}
      />
      {(note || (state === "offline" && error)) && <p className="mb-3 text-[13px] text-red-600" role="alert">{note ?? error}</p>}
      {live.state === "offline" && <p className="mb-3 text-[13px] text-red-600" role="alert">Couldn't load Instantly campaigns: {live.error}</p>}
      <StatStrip
        items={[
          { label: "Campaigns", value: rows.length },
          { label: "Link ready", value: count("good"), tone: "good" },
          { label: "Need attention", value: count("warn"), tone: count("warn") ? "warn" : undefined },
          { label: "No link / blocked", value: count("bad"), tone: count("bad") ? "bad" : undefined },
        ]}
      />

      <Panel flush>
        <div className="overflow-x-auto">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-sub">
                <th className="px-5 py-3 font-medium">Campaign</th>
                <th className="px-3 py-3 font-medium">Invite link</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!rows.length && (
                <tr>
                  <td colSpan={4} className="px-5 py-6 text-center text-sub">
                    {live.state === "loading" ? "Loading your Instantly campaigns…" : live.state === "off" ? "Connect Instantly on the Integrations page to see your campaigns here." : "No campaigns yet."}
                  </td>
                </tr>
              )}
              {rows.map(({ c, row, event, state }) => (
                <tr key={c.id} className="align-top">
                  <td className="px-5 py-3">
                    <div className="font-medium text-ink">{c.name}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-sub">
                      <span>{c.channel === "Instantly" ? "Instantly" : "Manual email"}</span>
                      <Badge tone={yr(c.status)}>{c.status}</Badge>
                    </div>
                  </td>
                  <td className="px-3 py-3 min-w-[300px]">
                    <InviteLinkInput campaign={c.name} url={eventUrl(event)} onSave={(v) => setLink(c.id, v)} />
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={state.tone}>{state.label}</Badge>
                    <div className="mt-1 max-w-[220px] text-xs text-sub">{state.note}</div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {event && !isConfirmed(row) ? (
                      <button type="button" className="btn-primary whitespace-nowrap" onClick={() => act(confirm(c.id))}>
                        <CheckIcon size={14} />Confirm
                      </button>
                    ) : event ? (
                      <span className="inline-flex items-center gap-1 text-xs text-success"><CheckIcon size={13} />Confirmed</span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-4" title="How the Reply Agent uses this">
        <ul className="space-y-2 text-[13.5px] text-ink">
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Claude never writes a link. It writes {"[EVENT LINK]"}, and the app fills in the link from the reply's campaign row above.</li>
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Only a Luma event link (luma.com or lu.ma) can be saved here, and a row needs confirming before it is used.</li>
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Changing a row's link un-confirms it. Until someone confirms the new link, replies for that campaign can't include a link.</li>
          <li className="flex gap-2"><AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />A reply that has another event's link, any other link, or a missing link can't be approved. Clear a campaign's link once its event is over.</li>
        </ul>
        <p className="mt-3 text-xs text-sub">{shared ? "Shared with the whole team and updated live." : "Saved in this browser (Supabase is not set up)."} The same rules run on the server again before anything is sent.</p>
      </Panel>
    </React.Fragment>
  );
}

export { EventMapPage };
export default EventMapPage;
