/*
  Event Map: every email campaign next to the Luma event (and invite link) it invites people to.
  The Reply Agent only puts a link into a reply from a confirmed row here. See src/lib/eventMap.js for the rules.
  Events come from the list, plus any a person adds by hand with "Add event". Shared live with the team.
  A hand-added event is linked to the Instantly campaign that invites people to it, picked from the live
  campaign list of the connected Instantly account (GET /api/connections/instantly/campaigns).
*/
import React from "react";
import {
  CircleAlert as AlertIcon,
  CircleCheck as CheckIcon,
  ExternalLink as ExternalLinkIcon,
  Loader2 as LoaderIcon,
  Plus as PlusIcon,
  RefreshCw as RefreshIcon,
  Send as SendIcon,
  ShieldCheck as ShieldIcon,
  Trash2 as TrashIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, Drawer, PageHeader, Panel, StatStrip } from "../../components/ui.jsx";
import { useBackend } from "../../lib/brain.js";
import { yr } from "../../lib/core.js";
import {
  EMAIL_CAMPAIGNS,
  LINK_CUTOFF_HOURS,
  addEvent,
  eventUrl,
  hoursUntil,
  isConfirmed,
  lumaSlug,
  removeEvent,
  setEventCampaign,
  useEventMap,
} from "../../lib/eventMap.js";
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

const EMPTY = { name: "", city: "", date: "", link: "", campaignId: "" };
const CAMPAIGNS_PATH = "/api/connections/instantly/campaigns";

/**
 * The Instantly campaigns of the connected account, loaded live. `linked` maps a campaign id to the names of
 * events already linked to it, so the picker can say so.
 */
function CampaignPicker({ campaigns, value, onChange, linked = {}, id, compact = false, label }) {
  const { data, state, error, reload } = campaigns;
  const list = Array.isArray(data) ? data : [];
  const notConnected = state === "offline" && /not connected/i.test(error ?? "");
  // A saved campaign stays shown when the list is loading, unavailable, or no longer has it.
  const missing = value?.id && !list.some((c) => c.id === value.id) ? value : null;
  const select = (
    <select
      id={id}
      className={compact ? "input w-full !h-8 !text-[12.5px]" : "input w-full"}
      aria-label={label}
      value={value?.id ?? ""}
      disabled={state === "loading"}
      onChange={(e) => {
        const c = list.find((x) => x.id === e.target.value) ?? (missing?.id === e.target.value ? missing : null);
        onChange(c ? { id: c.id, name: c.name } : null);
      }}
    >
      <option value="">{state === "loading" ? "Loading campaigns…" : state === "offline" ? "Campaigns unavailable" : "No campaign yet"}</option>
      {missing && <option value={missing.id}>{missing.name}{state === "live" ? " (not found in Instantly)" : ""}</option>}
      {list.map((c) => {
        const others = (linked[c.id] ?? []).filter(Boolean);
        return <option key={c.id} value={c.id}>{c.name} · {c.status}{others.length ? ` · linked to ${others.join(", ")}` : ""}</option>;
      })}
    </select>
  );
  if (compact) return select;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1.5">
        <div className="min-w-0 flex-1">{select}</div>
        <button type="button" className="btn !px-2.5 shrink-0" onClick={reload} disabled={state === "loading"} aria-label="Reload Instantly campaigns" title="Reload campaigns">
          <RefreshIcon size={14} className={state === "loading" ? "animate-spin" : undefined} />
        </button>
      </div>
      <span className={state === "offline" ? "text-xs text-amber-600" : "text-xs text-sub"}>
        {state === "loading" ? "Fetching campaigns from your Instantly account…"
          : notConnected ? <>Instantly isn't connected. <Link to="/settings/integrations" className="text-accent hover:underline">Connect it on Integrations</Link>, then reload.</>
            : state === "offline" ? `Couldn't load campaigns: ${error}`
              : list.length ? `${list.length} campaign${list.length === 1 ? "" : "s"} in Instantly. Pick the one that invites people to this event.`
                : "No campaigns in Instantly yet. You can link one later."}
      </span>
    </div>
  );
}

function AddEventDrawer({ open, onClose, onAdded, campaigns, linked }) {
  const [form, setForm] = React.useState(EMPTY);
  const [campaign, setCampaign] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const { reload } = campaigns;
  React.useEffect(() => {
    if (!open) return;
    setForm(EMPTY);
    setCampaign(null);
    setError(null);
    reload(); // fresh list each time, so a campaign created a minute ago shows up
  }, [open, reload]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const slug = lumaSlug(form.link);
  const ready = form.name.trim() && form.date && slug;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const ev = await addEvent({ ...form, instantlyCampaign: campaign });
      onAdded(ev);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add an event"
      sub="For an event that isn't in the list yet. Once added, pick it for any campaign and confirm the row."
      width={480}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="add-event" className="btn-primary" disabled={busy || !ready}>
            {busy ? <LoaderIcon size={14} className="animate-spin" /> : <PlusIcon size={14} />}Add event
          </button>
        </div>
      }
    >
      <form id="add-event" onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[13px]">
          <span className="font-medium text-ink">Event name</span>
          <input className="input" value={form.name} onChange={set("name")} placeholder="Founders & Funders NYC Brunch" maxLength={120} autoFocus />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-medium text-ink">City</span>
            <input className="input" value={form.city} onChange={set("city")} placeholder="NYC" maxLength={60} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px]">
            <span className="font-medium text-ink">Date</span>
            <input className="input" type="date" value={form.date} onChange={set("date")} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-[13px]">
          <span className="font-medium text-ink">Luma link</span>
          <input className="input font-mono" value={form.link} onChange={set("link")} placeholder="https://luma.com/your-event" spellCheck={false} />
          <span className={form.link && !slug ? "text-xs text-red-600" : "text-xs text-sub"}>
            {form.link && !slug ? "This isn't a Luma event link. It should look like https://luma.com/your-event." : slug ? `Replies will use https://luma.com/${slug}` : "Copy it from the event's page on Luma."}
          </span>
        </label>
        <div className="flex flex-col gap-1.5 text-[13px]">
          <label htmlFor="add-event-campaign" className="flex items-center gap-1.5 font-medium text-ink">
            <SendIcon size={13} className="text-accent" />Instantly campaign
          </label>
          <CampaignPicker id="add-event-campaign" campaigns={campaigns} value={campaign} onChange={setCampaign} linked={linked} label="Instantly campaign for this event" />
        </div>
        {error && <p className="text-[13px] text-red-600" role="alert">{error}</p>}
      </form>
    </Drawer>
  );
}

function EventMapPage() {
  const { map, events, shared, state, error, setEvent, confirm } = useEventMap();
  const [adding, setAdding] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const pickable = events.filter((e) => e.slug).sort((a, b) => a.date.localeCompare(b.date));
  const byId = Object.fromEntries(events.map((e) => [e.id, e]));
  const custom = events.filter((e) => e.custom);
  const campaigns = useBackend(CAMPAIGNS_PATH, []);
  const linked = {};
  for (const e of custom) if (e.instantlyCampaign?.id) (linked[e.instantlyCampaign.id] ??= []).push(e.name);
  const act = (p) => Promise.resolve(p).then(() => setNote(null), (e) => setNote(e.message));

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
        actions={<>
          <Badge tone={state === "offline" ? "warn" : shared ? "good" : "neutral"}>{state === "offline" ? "Can't reach Supabase" : shared ? "Shared live with the team" : "Saved in this browser"}</Badge>
          <button type="button" className="btn-primary" onClick={() => setAdding(true)}><PlusIcon size={14} />Add event</button>
        </>}
      />
      {(note || (state === "offline" && error)) && <p className="mb-3 text-[13px] text-red-600" role="alert">{note ?? error}</p>}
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
                      onChange={(e) => act(setEvent(c.id, e.target.value))}
                    >
                      <option value="">No event</option>
                      {pickable.map((e) => (
                        <option key={e.id} value={e.id}>{e.name}{e.city ? ` · ${e.city}` : ""} · {fmtDate(e.date)}{e.custom ? " · added" : ""}</option>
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

      <Panel
        className="mt-4"
        title="Events added by hand"
        sub="Events you added that aren't in the Luma list, each with the Instantly campaign that invites people to it. Remove one only after no campaign uses it."
        action={<button type="button" className="btn !py-1 !text-xs" onClick={() => setAdding(true)}><PlusIcon size={13} />Add event</button>}
        flush
      >
        {custom.length === 0 ? (
          <p className="px-5 py-4 text-[13.5px] text-sub">None yet. Use “Add event” for an event that isn't in the list.</p>
        ) : (
          <ul className="divide-y divide-line">
            {custom.map((e) => {
              const used = Object.values(map).some((r) => r?.eventId === e.id);
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-[13.5px]">
                  <div className="min-w-[220px] flex-1">
                    <div className="font-medium text-ink">{e.name}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-sub">
                      {e.city && <span>{e.city}</span>}
                      <span>{fmtDate(e.date)}</span>
                      <a href={eventUrl(e)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent">luma.com/{e.slug} <ExternalLinkIcon size={11} /></a>
                      {e.by && <span>added by {e.by}</span>}
                    </div>
                  </div>
                  <div className="w-[240px] shrink-0">
                    <CampaignPicker
                      compact
                      campaigns={campaigns}
                      value={e.instantlyCampaign}
                      linked={Object.fromEntries(Object.entries(linked).map(([k, names]) => [k, names.filter((n) => n !== e.name)]))}
                      onChange={(c) => act(setEventCampaign(e.id, c))}
                      label={`Instantly campaign for ${e.name}`}
                    />
                  </div>
                  {used && <Badge tone="neutral">In use</Badge>}
                  <button
                    type="button"
                    className="btn !p-1.5"
                    aria-label={`Remove ${e.name}`}
                    title={used ? "A campaign uses this event" : "Remove"}
                    disabled={used}
                    onClick={() => act(removeEvent(e.id))}
                  >
                    <TrashIcon size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel className="mt-4" title="How the Reply Agent uses this">
        <ul className="space-y-2 text-[13.5px] text-ink">
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Claude never writes a link. It writes {"[EVENT LINK]"}, and the app fills in the link from the reply's campaign row above.</li>
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Events are picked from the list, never typed into a reply. An event added by hand must have a real Luma link, and its row still needs confirming.</li>
          <li className="flex gap-2"><ShieldIcon size={15} className="mt-0.5 shrink-0 text-accent" />Changing a row's event un-confirms it. Until someone confirms the new event, replies for that campaign can't include a link.</li>
          <li className="flex gap-2"><AlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />A reply that has another event's link, any other link, or a missing link can't be approved. Links pause {LINK_CUTOFF_HOURS} hours before an event and stop after it.</li>
        </ul>
        <p className="mt-3 text-xs text-sub">{shared ? "Shared with the whole team and updated live." : "Saved in this browser (Supabase is not set up)."} The same rules run on the server again before anything is sent.</p>
      </Panel>
      <AddEventDrawer open={adding} onClose={() => setAdding(false)} onAdded={() => setNote(null)} campaigns={campaigns} linked={linked} />
    </React.Fragment>
  );
}

export { EventMapPage };
export default EventMapPage;
