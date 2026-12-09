/*
  Event Map: every email campaign next to the Luma event (and invite link) it invites people to.
  The Reply Agent only puts a link into a reply from a confirmed row here. See src/lib/eventMap.js for the rules.
*/
import React from "react";
import { CircleAlert as AlertIcon, CircleCheck as CheckIcon, ExternalLink as ExternalLinkIcon, ShieldCheck as ShieldIcon } from "lucide-react";
import { Badge, PageHeader, Panel, StatStrip } from "../../components/ui.jsx";
import { yr } from "../../lib/core.js";
import {
  EMAIL_CAMPAIGNS,
  LINK_CUTOFF_HOURS,
  LUMA_EVENTS,
  eventUrl,
  hoursUntil,
  isConfirmed,
  useEventMap,
} from "../../lib/eventMap.js";

const EVENTS = LUMA_EVENTS.filter((e) => e.slug).sort((a, b) => a.date.localeCompare(b.date));
const byId = Object.fromEntries(LUMA_EVENTS.map((e) => [e.id, e]));
const fmtDate = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function rowState(row, event) {
  if (!event) return { tone: "bad", label: "No event", note: "Replies to this campaign cannot include a link." };
  if (!isConfirmed(row)) {
    return { tone: "warn", label: row.confirmedVersion ? "Changed, confirm again" : "Needs confirmation", note: "Links stay off until someone confirms this row." };
  }
  const h = hoursUntil(event);
  if (h !== null && h < 0) return { tone: "bad", label: "Event passed", note: "Links are blocked for past events." };
  if (h !== null && h < LINK_CUTOFF_HOURS) return { tone: "warn", label: "Links paused", note: `Starts in under ${LINK_CUTOFF_HOURS} hours.` };
  return { tone: "good", label: `Confirmed · v${row.version}`, note: "The Reply Agent uses this link." };
}

function EventMapPage() {
  const { map, setEvent, confirm } = useEventMap();

  const rows = EMAIL_CAMPAIGNS.map((c) => {
    const row = map[c.id];
    const event = row?.eventId ? byId[row.eventId] : null;
    return { c, row, event, state: rowState(row, event) };
  });
  const count = (tone) => rows.filter((r) => r.state.tone === tone).length;

  return (
    <React.Fragment>
      <PageHeader
        title="Event Map"
        sub="Every campaign and the Luma event it invites people to. The Reply Agent only puts an invite link into a reply from a confirmed row, so a lead never gets the wrong event."
      />
      <StatStrip
        items={[
          { label: "Campaigns", value: rows.length },
          { label: "Confirmed", value: count("good"), tone: "good" },
          { label: "Need attention", value: count("warn"), tone: count("warn") ? "warn" : undefined },
          { label: "No event / blocked", value: count("bad"), tone: count("bad") ? "bad" : undefined },
        ]}
      />

      <Panel flush>
        <div className="overflow-x-auto">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-sub">
                <th className="px-5 py-3 font-medium">Campaign</th>
                <th className="px-3 py-3 font-medium">Luma event</th>
                <th className="px-3 py-3 font-medium">Invite link</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(({ c, row, event, state }) => (
                <tr key={c.id} className="align-top">
                  <td className="px-5 py-3">
                    <div className="font-medium text-ink">{c.name}</div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-sub">
                      <span>{c.channel === "Instantly" ? "Instantly" : "Manual email"}</span>
                      <Badge tone={yr(c.status)}>{c.status}</Badge>
                    </div>
                  </td>
                  <td className="px-3 py-3 min-w-[260px]">
                    <select
                      className="input w-full"
                      aria-label={`Luma event for ${c.name}`}
                      value={row?.eventId ?? ""}
                      onChange={(e) => setEvent(c.id, e.target.value)}
                    >
                      <option value="">No event</option>
                      {EVENTS.map((e) => (
                        <option key={e.id} value={e.id}>{e.name} · {e.city} · {fmtDate(e.date)}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-3">
                    {event?.slug ? (
                      <div>
                        <div className="font-mono text-[12.5px] text-ink">{event.slug}</div>
                        <a href={eventUrl(event)} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-xs text-accent">
                          luma.com/{event.slug} <ExternalLinkIcon size={11} />
                        </a>
                      </div>
                    ) : (
                      <span className="text-sub">—</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    <Badge tone={state.tone}>{state.label}</Badge>
                    <div className="mt-1 max-w-[220px] text-xs text-sub">{state.note}</div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    {event && !isConfirmed(row) ? (
                      <button type="button" className="btn-primary whitespace-nowrap" onClick={() => confirm(c.id)}>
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
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Events are picked from the list, never typed, so a typo can't send people to the wrong page.</li>
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Changing a row's event un-confirms it. Until someone confirms the new event, replies for that campaign can't include a link.</li>
          <li className="flex gap-2"><AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />A reply that has another event's link, any other link, or a missing link can't be approved. Links pause {LINK_CUTOFF_HOURS} hours before an event and stop after it.</li>
        </ul>
        <p className="mt-3 text-xs text-sub">Saved in this browser for now. When the backend Event Map API is ready, the same rules run on the server before anything is sent.</p>
      </Panel>
    </React.Fragment>
  );
}

export { EventMapPage };
export default EventMapPage;
