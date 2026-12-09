import React from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowLeft as ArrowLeftIcon,
  CalendarClock as CalendarClockIcon,
  CalendarDays as CalendarDaysIcon,
  Circle as CircleIcon,
  CircleCheck as CircleCheckIcon,
  ClipboardList as ClipboardListIcon,
  Clock as ClockIcon,
  Copy as CopyIcon,
  Download as DownloadIcon,
  ExternalLink as ExternalLinkIcon,
  Handshake as HandshakeIcon,
  History as HistoryIcon,
  Hourglass as HourglassIcon,
  Linkedin as LinkedinIcon,
  ListChecks as ListChecksIcon,
  LoaderCircle as LoaderCircleIcon,
  Mail as MailIcon,
  MapPin as MapPinIcon,
  Megaphone as MegaphoneIcon,
  Mic as MicIcon,
  Plus as PlusIcon,
  Repeat as RepeatIcon,
  Search as SearchIcon,
  Send as SendIcon,
  Split as SplitIcon,
  Sparkles as SparklesIcon,
  TrendingUp as TrendingUpIcon,
  UserCheck as UserCheckIcon,
  Users as UsersIcon,
} from "lucide-react";
import { Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { JD, _Component14 as EntityChip } from "../../components/shared.jsx";
import {
  Badge,
  Drawer,
  EmptyState,
  KeyValues,
  MetricCard,
  MetricGrid,
  PageHeader,
  Panel,
  ProgressBar,
  ProvBadge,
  Tabs,
} from "../../components/ui.jsx";
import { Cv, Fb, Fv, Gj, Kf, Mj, To, c0, pu, yn } from "../../data/seed.js";
import { Bt, Ca, Ds, Eb, Ig, Lj, Vu, an, bP, dP, dn, fn, gP, kn, mP, mt, ot, u0, yr, yt, zt } from "../../lib/core.js";

/* Cumulative registrations by day, with the pace needed to reach target. */
function buildDailySeries(ev) {
  const days = Object.keys(ev.daily).sort();
  if (!days.length) return [];
  const endDay = ev.bucket === "Completed" ? days[days.length - 1] : ev.start.slice(0, 10) > Cv ? Cv : ev.start.slice(0, 10);
  const out = [];
  let total = 0;
  const first = new Date(days[0] + "T00:00:00Z");
  const last = new Date(endDay + "T00:00:00Z");
  const eventDay = new Date(ev.start.slice(0, 10) + "T00:00:00Z");
  const span = Math.max(1, (eventDay.getTime() - first.getTime()) / Kf);
  for (let d = new Date(first); d <= last; d = new Date(d.getTime() + Kf)) {
    const key = d.toISOString().slice(0, 10);
    const daily = ev.daily[key] ?? 0;
    total += daily;
    const pace = ev.regTarget ? Math.round(ev.regTarget * Math.min(1, (d.getTime() - first.getTime()) / Kf / span)) : undefined;
    out.push({
      day: key,
      label: d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
      daily,
      total,
      pace,
    });
  }
  return out;
}

/* Default readiness when nobody has ticked an item yet. */
function defaultChecklist(ev) {
  const p = ev.presenters;
  return {
    "Warm list ready": true,
    "Cold list ready": true,
    "Sales Nav list ready": ev.city !== "Boston",
    "Luma registration on": ev.registered > 0,
    "Sponsor questions on form": ev.sponsors.length > 0,
    "Presenting VCs confirmed": p ? p.confirmed >= p.target : ev.bucket === "Completed",
    "Run of show (monday.com)": ev.bucket === "Completed" || ev.city === "New York",
    "Headcount sent to venue": ev.bucket === "Completed" || ev.city === "New York",
  };
}

const forecastApproved = (ev) => (ev.bucket !== "Completed" && ev.approvedTarget ? Math.round(ev.approved + ev.pending * 0.55 + 18) : null);

const REG_STATUS = {
  approved: "Approved",
  pending_approval: "Pending",
  waitlist: "Waitlist",
  declined: "Declined",
  invited: "Invited (not registered)",
};

const STATUS_PILL = {
  Upcoming: "bg-accent/10 text-accent",
  Future: "bg-muted text-ink",
  Completed: "bg-success-soft text-success",
};

function StatusPill({ ev }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[12px] font-semibold whitespace-nowrap", STATUS_PILL[ev.bucket])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {ev.bucket === "Completed" ? "Completed" : ev.bucket === "Upcoming" ? `Upcoming · in ${Eb(ev)} days` : "Future"}
    </span>
  );
}

const PanelTitle = ({ icon: Icon, children }) => (
  <span className="flex items-center gap-2">
    <Icon size={16} className="text-accent" aria-hidden="true" />
    {children}
  </span>
);

/* Small number well used inside panels (not a card). */
const Well = ({ label, value, sub, onClick, swatch }) => {
  const body = (
    <React.Fragment>
      <div className="flex items-center gap-1.5 text-[12px] text-sub">
        {swatch && <span className="h-2 w-2 rounded-[3px]" style={{ background: swatch }} />}
        {label}
      </div>
      <div className="text-[20px] font-semibold num text-ink mt-0.5 tracking-tight">{typeof value === "number" ? value.toLocaleString() : value}</div>
      {sub && <div className="text-[12px] text-sub">{sub}</div>}
    </React.Fragment>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="rounded-[12px] bg-muted/70 px-3.5 py-3 text-left transition hover:bg-muted active:scale-[0.98]">
        {body}
      </button>
    );
  }
  return <div className="rounded-[12px] bg-muted/70 px-3.5 py-3">{body}</div>;
};

/* ------------------------------------------------------------------ */
/* Event plan tab                                                      */
/* ------------------------------------------------------------------ */
function EventPlan({ e }) {
  const me = kn();
  const plans = fn("eventPlans");
  const playsStore = fn("eventPlays");
  const [sending, setSending] = React.useState(false);
  const saved = plans.docs.find((g) => g.id === e.id)?.checklist ?? {};
  const defaults = defaultChecklist(e);
  const isDone = (item) => (saved[item] ? saved[item].done : defaults[item]);
  const readyCount = pu.filter(isDone).length;
  const forecast = forecastApproved(e);
  const linkedEvent = Mj[e.id];
  const tasks = linkedEvent ? yn.filter((g) => g.event === linkedEvent) : [];
  const sentPlays = playsStore.docs.filter((g) => g.eventId === e.id).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const lift = c0.reduce((s, p) => s + p.lift, 0);

  const toggle = async (item) => {
    const next = { ...saved, [item]: { done: !isDone(item), by: me, at: new Date().toISOString() } };
    await mt("eventPlans", e.id, { eventId: e.id, checklist: next });
  };
  const sendPlays = async () => {
    setSending(true);
    const id = Ca("ep_");
    await mt("eventPlays", id, {
      eventId: e.id,
      eventName: ot(e.name),
      plays: c0,
      expectedLift: lift,
      status: "needs_approval",
      by: me,
      at: new Date().toISOString(),
    });
    setSending(false);
  };
  const presenters = e.presenters;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title={<PanelTitle icon={TrendingUpIcon}>Forecast for event day</PanelTitle>} action={<ProvBadge prov="estimate" />}>
        {forecast !== null ? (
          <React.Fragment>
            <div className="flex items-end gap-3">
              <span className={clsx("text-[34px] leading-none font-semibold num tracking-tight", forecast < (e.approvedTarget ?? 0) ? "text-warning" : "text-success")}>{forecast}</span>
              <span className="text-[13px] text-sub pb-0.5">approved founders expected · range {forecast - 14}–{forecast + 16}</span>
            </div>
            <div className="mt-4">
              <ProgressBar value={forecast} max={e.approvedTarget ?? forecast} />
            </div>
            <p className="text-[12px] text-sub mt-2">
              Target {e.approvedTarget}. Method: approved today ({e.approved}) + 55% of pending ({e.pending}) + typical late approvals.
            </p>
          </React.Fragment>
        ) : (
          <p className="text-sm text-sub">
            {e.bucket === "Completed" ? `Event held. ${e.checkedIn} checked in of ${e.approved} approved.` : "No approval target set for this event, so no forecast."}
          </p>
        )}
        <div className="flex items-center gap-2 mt-5 pt-4 border-t border-line/60 text-sm">
          <MicIcon size={15} className="text-sub" aria-hidden="true" />
          Presenting VCs:{" "}
          {presenters ? (
            <b className={clsx("font-semibold", presenters.confirmed === 0 && "text-danger")}>
              {presenters.confirmed} of {presenters.target} confirmed
            </b>
          ) : (
            <span className="text-sub">not tracked for this format</span>
          )}
        </div>
      </Panel>

      <Panel title={<PanelTitle icon={ListChecksIcon}>Readiness checklist</PanelTitle>} sub={`${readyCount} of ${pu.length} ready · click an item to change it`}>
        <div className="mb-3">
          <ProgressBar value={readyCount} max={pu.length} />
        </div>
        <ul className="divide-y divide-line -mx-2">
          {pu.map((item) => {
            const done = isDone(item);
            const rec = saved[item];
            return (
              <li key={item}>
                <button
                  onClick={() => toggle(item)}
                  data-check={item}
                  className="w-full flex items-center gap-3 py-2.5 px-2 text-left text-sm rounded-[10px] transition hover:bg-muted/60 active:scale-[0.99]"
                  aria-pressed={done}
                >
                  {done ? <CircleCheckIcon size={18} className="text-success shrink-0" /> : <CircleIcon size={18} className="text-warning shrink-0" />}
                  <span className={clsx("flex-1", done ? "text-ink" : "font-medium text-ink")}>{item}</span>
                  <span className="text-[12px] text-sub">{rec ? `${rec.by.split(" ")[0]} · ${dn(rec.at)}` : "default"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title={<PanelTitle icon={HandshakeIcon}>Sponsors & deliverables</PanelTitle>}>
        {e.sponsors.length ? (
          <ul className="divide-y divide-line">
            {e.sponsors.map((s) => {
              const sp = Vu[s.id];
              return (
                <li className="py-3 first:pt-0 last:pb-0" key={s.id}>
                  <div className="flex items-center justify-between gap-2">
                    <EntityChip r={{ kind: "sponsor", id: s.id, label: s.name }} />
                    {sp?.target ? (
                      <span className="text-sm num">
                        <b className="font-semibold">{sp.delivered ?? 0}</b>
                        <span className="text-sub"> / {sp.target}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[12px] text-sub mt-1">{sp?.deliverable ?? "Deliverable not recorded"}</div>
                  {sp?.target ? (
                    <div className="mt-2">
                      <ProgressBar value={sp.delivered ?? 0} max={sp.target} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-sub">No sponsors recorded for this event.</p>
        )}
      </Panel>

      <Panel
        title={<PanelTitle icon={SparklesIcon}>Play mix (Forecaster)</PanelTitle>}
        sub="Plays that would add approved founders. Sending asks for approval; nothing runs automatically."
        action={<ProvBadge prov="estimate" />}
      >
        <ul className="divide-y divide-line">
          {c0.map((p) => (
            <li className="flex justify-between py-2.5 text-sm" key={p.name}>
              <span>{p.name}</span>
              <b className="text-success num font-semibold">+{p.lift}</b>
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-line/60">
          <span className="text-sm text-sub">
            Expected lift <b className="num font-semibold text-ink">+{lift}</b>
          </span>
          {e.bucket !== "Completed" && (
            <button className="btn-primary" onClick={sendPlays} disabled={sending || sentPlays.some((g) => g.status === "needs_approval")} id="send-plays">
              {sending ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SendIcon size={14} />}
              Send to approvals
            </button>
          )}
        </div>
        {sentPlays.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {sentPlays.map((g) => (
              <li className="text-[12px] flex items-center gap-2" key={g.id}>
                <Badge tone={g.status === "approved" ? "good" : g.status === "rejected" ? "bad" : "warn"}>
                  {g.status === "needs_approval" ? "Waiting for approval" : g.status === "approved" ? "Approved" : "Rejected"}
                </Badge>
                <span className="text-sub">sent by {g.by} · {dn(g.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="lg:col-span-2" title={<PanelTitle icon={ClipboardListIcon}>Tasks for this event</PanelTitle>}>
        {tasks.length ? (
          <div className="flex flex-wrap gap-1.5">
            {tasks.map((g) => (
              <EntityChip r={{ kind: "task", id: g.id, label: `${g.priority} · ${g.title}` }} key={g.id} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-sub">No tasks linked to this event.</p>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Comparison & contacts tab                                           */
/* ------------------------------------------------------------------ */
function Comparison({ e }) {
  const theme = Ds();
  const { byEvent } = bP();
  const completed = an.filter((p) => p.id !== e.id && p.registered > 0 && p.bucket === "Completed");
  const sameCity = completed.filter((p) => p.city === e.city);
  const sameType = completed.filter((p) => p.type === e.type);
  const avg = (list, f) => (list.length ? Math.round(list.reduce((s, m) => s + f(m), 0) / list.length) : 0);
  const compare = [
    { m: "Registrations", f: (p) => p.registered },
    { m: "Approved", f: (p) => p.approved },
    { m: "Checked in", f: (p) => p.checkedIn },
    { m: "LinkedIn", f: (p) => p.linkedin },
  ].map(({ m, f }) => ({
    metric: m,
    "This event": f(e),
    [`${e.city || "City"} avg`]: avg(sameCity, f),
    [`${e.type} avg`]: avg(sameType, f),
  }));
  const history = an
    .filter((p) => p.city === e.city && p.registered > 0 && p.start <= e.start)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(-10)
    .map((p) => ({
      label: p.start.slice(2, 7),
      name: ot(p.name),
      Registrations: p.registered,
      Attendees: p.bucket === "Completed" ? p.checkedIn : null,
      current: p.id === e.id,
    }));
  const eventBlasts = (byEvent[e.id] ?? []).sort((a, b) => (b.sentAt ?? b.createdAt).localeCompare(a.sentAt ?? a.createdAt));
  const emailOnly = e.emails - e.emailAndLinkedin;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel
        title="Compared with similar events"
        sub={`Average of ${sameCity.length} completed ${e.city} events and ${sameType.length} completed ${e.type} events`}
        action={<ProvBadge prov="live" />}
      >
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={compare} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke={theme.grid} vertical={false} />
              <XAxis dataKey="metric" {...theme.axis} />
              <YAxis {...theme.axis} />
              <Tooltip {...theme.tooltip} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="This event" fill={theme.s1} radius={[3, 3, 0, 0]} />
              <Bar isAnimationActive={false} dataKey={`${e.city || "City"} avg`} fill={theme.s3} radius={[3, 3, 0, 0]} />
              <Bar isAnimationActive={false} dataKey={`${e.type} avg`} fill={theme.s2} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <Panel title="Contact statistics" sub="What this event added to the contact database" action={<ProvBadge prov="live" />}>
        <div className="grid grid-cols-3 gap-2 mb-5">
          <Well label="Contacts (email)" value={e.emails} />
          <Well label="LinkedIn profiles" value={e.linkedin} />
          <Well label="Email + LinkedIn" value={e.emailAndLinkedin} />
        </div>
        {e.emails > 0 ? (
          <React.Fragment>
            <div className="flex h-2.5 rounded-full overflow-hidden bg-muted gap-px">
              <div style={{ width: `${Bt(e.emailAndLinkedin, e.emails)}%`, background: theme.s1 }} title="Email and LinkedIn" />
              <div style={{ width: `${Bt(emailOnly, e.emails)}%`, background: theme.other }} title="Email only" />
            </div>
            <div className="flex gap-4 text-[12px] text-sub mt-2">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[3px]" style={{ background: theme.s1 }} />
                Email + LinkedIn {Bt(e.emailAndLinkedin, e.emails)}%
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[3px]" style={{ background: theme.other }} />
                Email only {Bt(emailOnly, e.emails)}%
              </span>
            </div>
            <p className="text-sm mt-4">
              <b className="num font-semibold">{e.past}</b> of these registrants ({Bt(e.past, e.registered)}%) had registered for an earlier F&F event.
            </p>
          </React.Fragment>
        ) : (
          <p className="text-sm text-sub">No registrations yet.</p>
        )}
      </Panel>

      <Panel title={`${e.city || "This city"}: event history`} sub="Registrations and attendees at each event in this city, up to this one" action={<ProvBadge prov="live" />}>
        {history.length > 1 ? (
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={history} margin={{ left: -10, right: 8, top: 8 }}>
                <CartesianGrid stroke={theme.grid} vertical={false} />
                <XAxis dataKey="label" {...theme.axis} />
                <YAxis {...theme.axis} />
                <Tooltip {...theme.tooltip} labelFormatter={(_l, payload) => payload?.[0]?.payload?.name ?? ""} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar isAnimationActive={false} dataKey="Registrations" fill={theme.s1} radius={[3, 3, 0, 0]} barSize={18} />
                <Line isAnimationActive={false} dataKey="Attendees" stroke={theme.s2} strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-sm text-sub">This is the first event with registrations in {e.city || "this city"}.</p>
        )}
      </Panel>

      <Panel
        title="Blasts for this event"
        sub="From the Blasts page"
        flush
        action={
          <Link to={`/luma/blasts?new=1&event=${e.id}`} className="btn !h-8 !text-[13px]">
            <PlusIcon size={13} />
            New blast
          </Link>
        }
      >
        {eventBlasts.length ? (
          <ul className="divide-y divide-line">
            {eventBlasts.map((b) => (
              <li className="px-5 py-3 flex items-center gap-3 text-sm" key={b.id}>
                <span className="h-8 w-8 rounded-[9px] bg-muted flex items-center justify-center shrink-0">
                  <MegaphoneIcon size={14} className="text-sub" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate font-medium text-ink" title={b.subject}>{b.subject}</span>
                  <span className="block text-[12px] text-sub truncate">
                    {To[b.audience]} · {b.recipients} recipients{b.sentAt ? ` · sent ${zt(b.sentAt)}` : ""}
                  </span>
                </span>
                <Badge tone={Gj[b.status]}>{Fv[b.status]}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={MegaphoneIcon} title="No blasts yet">Blasts created for this event will show here with their status.</EmptyState>
        )}
      </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Registrant drawer                                                   */
/* ------------------------------------------------------------------ */
function RegistrantBody({ r, base, close }) {
  return (
    <div className="space-y-6">
      <KeyValues
        items={[
          ["Email", r.email],
          ["LinkedIn", r.linkedin],
          ["City", r.city],
          ["Attendee type", r.attendeeType],
          ["Registered", r.registeredAt],
          ["Status", <Badge tone={yr(REG_STATUS[r.status] === "Approved" ? "approved" : r.status === "waitlist" ? "pending" : r.status)} key="s">{REG_STATUS[r.status]}</Badge>],
          ["Checked in", r.checkedIn ? "Yes" : "No"],
          ["Source", `${r.channel} (code “${r.sourceCode}”)`],
        ]}
      />
      <div>
        <h3 className="panel-title mb-3">Registration history</h3>
        {r.history.length ? (
          <ol className="relative space-y-3 pl-5 before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-line">
            {r.history.map((h, i) => (
              <li className="relative text-sm" key={i}>
                <span className="absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full bg-panel border-2 border-line" aria-hidden="true" />
                <Link to={`${base}/${h.eventId}`} onClick={close} className="font-medium text-ink hover:text-accent">
                  {h.eventName}
                </Link>
                <div className="text-[12px] text-sub">{h.date} · {REG_STATUS[h.status] ?? h.status}</div>
              </li>
            ))}
            <li className="relative text-sm">
              <span className="absolute -left-5 top-1.5 h-[11px] w-[11px] rounded-full bg-accent" aria-hidden="true" />
              <b className="font-semibold">This event</b>
              <div className="text-[12px] text-sub">{r.registeredAt} · {REG_STATUS[r.status]}</div>
            </li>
          </ol>
        ) : (
          <p className="text-sm text-sub">First F&F registration.</p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
function EventDetailPage() {
  const { id } = useParams();
  const isLuma = useLocation().pathname.startsWith("/luma/");
  const back = isLuma ? { to: "/luma?tab=events", label: "Event Analysis" } : { to: "/events", label: "All events" };
  const ev = yt[id ?? ""];
  const theme = Ds();
  const [tab, setTab] = React.useState("overview");
  const [search, setSearch] = React.useState("");
  const [source, setSource] = React.useState("All");
  const [regStatus, setRegStatus] = React.useState("All");
  const [openReg, setOpenReg] = React.useState(null);
  const [cloneOpen, setCloneOpen] = React.useState(false);
  const [sort, setSort] = React.useState("registeredAt");
  const registrants = React.useMemo(() => (ev ? Ig.list(ev.id) : []), [ev]);
  const lastReg = React.useRef(null);
  if (openReg) lastReg.current = openReg;
  const shownReg = openReg ?? lastReg.current;

  if (!ev) {
    return (
      <div className="card">
        <EmptyState icon={CalendarDaysIcon} title="Event not found" action={<Link to={back.to} className="btn">Back to {back.label.toLowerCase()}</Link>} />
      </div>
    );
  }

  const mix = gP(ev.sources);
  const series = buildDailySeries(ev);
  const sourceColour = { Instantly: theme.s1, LinkedIn: theme.s2, Manual: theme.s3, "Other channels": theme.other };
  const pctOfSources = (n) => (mix.total ? Math.round((n / mix.total) * 100) : 0);
  const filtered = registrants
    .filter(
      (r) =>
        (source === "All" || r.channel === source) &&
        (regStatus === "All" || r.status === regStatus) &&
        (tab !== "previous" || r.history.length > 0) &&
        `${r.name} ${r.company} ${r.email} ${r.title}`.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : sort === "channel" ? a.channel.localeCompare(b.channel) : b.registeredAt.localeCompare(a.registeredAt)));

  const exportCsv = () => {
    const rows = [
      ["Name", "Email", "Company", "Title", "LinkedIn", "Source", "Code", "Registered", "Status", "Previous registrations"],
      ...filtered.map((r) => [r.name, r.email, r.company, r.title, r.linkedin, r.channel, r.sourceCode, r.registeredAt, REG_STATUS[r.status], String(r.history.length)]),
    ];
    mP(`${ev.id}-registrants.csv`, rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n"));
  };

  const title = ev.name.replace(/^Founders & Funders:?\s*/, "").replace(/^F&F Ventures \|\s*/, "");
  const regPct = ev.regTarget ? Math.round((ev.registered / ev.regTarget) * 100) : null;
  const forecast = forecastApproved(ev);
  const attendRate = u0(ev);

  return (
    <React.Fragment>
      <PageHeader
        title={title}
        sub={
          <React.Fragment>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <StatusPill ev={ev} />
              <span className="inline-flex items-center gap-1.5"><CalendarDaysIcon size={14} aria-hidden="true" />{Lj(ev)}</span>
              <span className="inline-flex items-center gap-1.5"><ClockIcon size={14} aria-hidden="true" />{dP(ev)}</span>
              {ev.city && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPinIcon size={14} aria-hidden="true" />
                  {ev.city}
                  {ev.venue ? ` · ${ev.venue}` : ""}
                </span>
              )}
              <span className="inline-flex items-center gap-1 h-6 px-2 rounded-[7px] bg-muted text-[12px] text-ink/80">{ev.type}</span>
            </span>
            {ev.description && <span className="block mt-2 text-ink/80">{ev.description}</span>}
          </React.Fragment>
        }
        actions={
          <React.Fragment>
            <Link to={back.to} className="btn">
              <ArrowLeftIcon size={14} />
              {back.label}
            </Link>
            <button className="btn" onClick={() => setCloneOpen(true)}>
              <CopyIcon size={14} />
              Clone event
            </button>
            <a href={ev.url} target="_blank" rel="noreferrer" className="btn">
              <ExternalLinkIcon size={14} />
              Open in Luma
            </a>
          </React.Fragment>
        }
      />

      <MetricGrid cols={5} className="mb-7">
        <MetricCard
          icon={UsersIcon}
          label="Registrations"
          value={ev.registered}
          hint={ev.regTarget ? `${regPct}% of ${ev.regTarget} target` : undefined}
          tone={regPct !== null && regPct < 50 ? "warn" : undefined}
          prov="live"
          footer={ev.regTarget ? <div className="mt-1"><ProgressBar value={ev.registered} max={ev.regTarget} tone="brand" /></div> : null}
        />
        <MetricCard icon={CircleCheckIcon} label="Approved" value={ev.approved} hint={ev.approvedTarget ? `target ${ev.approvedTarget}` : `${ev.approvedFounders} founders`} />
        <MetricCard icon={HourglassIcon} label="Pending / waitlist" value={`${ev.pending} / ${ev.waitlist}`} />
        {forecast !== null && (
          <MetricCard icon={SparklesIcon} label="Forecast approved" value={forecast} hint="AI estimate, event day" tone={forecast < (ev.approvedTarget ?? 0) ? "warn" : "good"} prov="estimate" />
        )}
        {ev.bucket === "Completed" ? (
          <MetricCard icon={UserCheckIcon} label="Attendees" value={ev.checkedIn} hint={attendRate !== null ? `${Math.round(attendRate * 100)}% of approved` : "no Luma check-ins"} />
        ) : (
          <MetricCard icon={CalendarClockIcon} label="Days to event" value={Math.max(0, Eb(ev))} />
        )}
        <MetricCard icon={MailIcon} label="Contacts" value={ev.emails} hint="with email" />
        <MetricCard icon={LinkedinIcon} label="LinkedIn" value={ev.linkedin} hint={ev.emails ? `${Math.round((ev.linkedin / ev.emails) * 100)}% of contacts` : undefined} />
        <MetricCard icon={RepeatIcon} label="Past registrants" value={ev.past} hint={ev.registered ? `${Math.round((ev.past / ev.registered) * 100)}% came back` : undefined} />
        <MetricCard
          icon={SplitIcon}
          label="By source"
          value={`${mix.headline[0].count} · ${mix.headline[1].count} · ${mix.headline[2].count}`}
          hint="Instantly · LinkedIn · Manual"
        />
      </MetricGrid>

      <Tabs
        tabs={[
          { id: "overview", label: "Overview & performance" },
          { id: "plan", label: "Event plan" },
          { id: "compare", label: "Comparison & contacts" },
          { id: "sources", label: "Registration sources" },
          { id: "registrants", label: "Registrants", count: registrants.length },
          { id: "previous", label: "Previous registrants", count: registrants.filter((r) => r.history.length).length },
        ]}
        value={tab}
        onChange={(t) => {
          setTab(t);
          setSource("All");
        }}
      />

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <Panel
            title="Registration performance"
            sub={ev.regTarget ? "Cumulative registrations vs the pace needed to hit target" : "Cumulative registrations by day"}
            action={<ProvBadge prov="live" />}
          >
            {series.length ? (
              <div className="h-72">
                <ResponsiveContainer>
                  <ComposedChart data={series} margin={{ left: -14, right: 8, top: 8 }}>
                    <CartesianGrid stroke={theme.grid} vertical={false} />
                    <XAxis dataKey="label" {...theme.axis} interval={Math.max(0, Math.floor(series.length / 7))} />
                    <YAxis {...theme.axis} />
                    <Tooltip {...theme.tooltip} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar isAnimationActive={false} name="Per day" dataKey="daily" fill={theme.s3} radius={[3, 3, 0, 0]} barSize={6} />
                    <Area isAnimationActive={false} type="monotone" name="Total registered" dataKey="total" stroke={theme.s1} fill={theme.s1} fillOpacity={0.15} strokeWidth={2} />
                    {ev.regTarget && (
                      <Line isAnimationActive={false} type="linear" name={`Pace to ${ev.regTarget}`} dataKey="pace" stroke={theme.s2} strokeDasharray="5 4" dot={false} strokeWidth={1.5} />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState icon={TrendingUpIcon} title="No registrations yet">Registration may not be open.</EmptyState>
            )}
          </Panel>

          <div className="space-y-4">
            <Panel title="Funnel">
              <div className="space-y-3.5">
                {[["Registered", ev.registered], ["Approved", ev.approved], ...(ev.bucket === "Completed" ? [["Checked in", ev.checkedIn]] : [["Approved founders", ev.approvedFounders]])].map(([label, value], i, all) => (
                  <div key={label}>
                    <div className="flex justify-between text-sm mb-1.5">
                      <span className="text-sub">{label}</span>
                      <span className="num">
                        <b className="font-semibold text-ink">{value}</b>
                        {i > 0 && all[0][1] ? <span className="text-sub text-[12px]"> ({Math.round((value / (all[i - 1][1] || 1)) * 100)}%)</span> : null}
                      </span>
                    </div>
                    <ProgressBar value={value} max={Math.max(1, ev.registered)} tone="brand" />
                  </div>
                ))}
              </div>
            </Panel>

            <Panel title="Status breakdown">
              <div className="grid grid-cols-2 gap-2 text-sm">
                {Object.entries(ev.statuses).map(([k, v]) => (
                  <div className="flex justify-between rounded-[10px] bg-muted/70 px-3 py-2" key={k}>
                    <span className="text-sub">{REG_STATUS[k] ?? k}</span>
                    <b className="num font-semibold">{v}</b>
                  </div>
                ))}
              </div>
            </Panel>

            {(ev.sponsors.length > 0 || ev.notes || ev.presenters) && (
              <Panel title="Sponsors & notes">
                {ev.presenters && (
                  <p className={clsx("text-sm mb-3", ev.presenters.confirmed === 0 && "text-danger font-medium")}>
                    Presenting VCs: {ev.presenters.confirmed} of {ev.presenters.target} confirmed
                  </p>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {ev.sponsors.map((s) => (
                    <EntityChip r={{ kind: "sponsor", id: s.id, label: s.name }} key={s.id} />
                  ))}
                </div>
                {ev.notes && <p className="text-sm text-sub mt-3">{ev.notes}</p>}
              </Panel>
            )}
          </div>
        </div>
      )}

      {tab === "plan" && <EventPlan e={ev} />}
      {tab === "compare" && <Comparison e={ev} />}

      {tab === "sources" && (
        <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
          <Panel title="Where registrations came from" sub={`${mix.total} registrations with a known path · click a source to see its registrants`} action={<ProvBadge prov="live" />}>
            <div className="grid grid-cols-2 gap-2 mb-4">
              {mix.headline.map((h) => (
                <Well
                  key={h.name}
                  label={h.name}
                  swatch={sourceColour[h.name]}
                  value={h.count}
                  sub={`${pctOfSources(h.count)}% of total`}
                  onClick={
                    h.name !== "Other channels"
                      ? () => {
                          setSource(h.name);
                          setTab("registrants");
                        }
                      : undefined
                  }
                />
              ))}
            </div>
            <div className="h-52">
              <ResponsiveContainer>
                <PieChart>
                  <Pie isAnimationActive={false} data={mix.headline.filter((h) => h.count)} dataKey="count" nameKey="name" innerRadius="58%" outerRadius="90%" paddingAngle={1.5} stroke="none">
                    {mix.headline.filter((h) => h.count).map((h) => (
                      <Cell fill={sourceColour[h.name]} key={h.name} />
                    ))}
                  </Pie>
                  <Tooltip {...theme.tooltip} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="text-center text-sm text-sub -mt-2">
              <b className="num font-semibold text-ink">{mix.total}</b> total across all sources
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title="Every channel" sub="Instantly, LinkedIn and Manual, plus the other channels that feed registrations">
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart
                    data={Fb.map((c) => ({ channel: c, count: mix.channels.find((x) => x.channel === c)?.count ?? 0 }))}
                    layout="vertical"
                    margin={{ left: 30, right: 16 }}
                  >
                    <CartesianGrid stroke={theme.grid} horizontal={false} />
                    <XAxis type="number" {...theme.axis} />
                    <YAxis type="category" dataKey="channel" {...theme.axis} width={100} />
                    <Tooltip {...theme.tooltip} />
                    <Bar isAnimationActive={false} name="Registrations" dataKey="count" fill={theme.s1} radius={[0, 4, 4, 0]} barSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel title="Raw Luma source codes" sub="So misfiled codes are easy to spot" flush>
              <div className="overflow-x-auto scroll-thin">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[12px] text-sub border-y border-line">
                      <th className="h-9 px-5 font-semibold">Code</th>
                      <th className="px-3 font-semibold">Meaning</th>
                      <th className="px-3 font-semibold">Counted as</th>
                      <th className="px-5 font-semibold text-right">Registrations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {mix.codes.map((c) => (
                      <tr key={c.code}>
                        <td className="py-2.5 px-5 font-mono text-[12px]">{c.code}</td>
                        <td className="px-3">{c.label}</td>
                        <td className="px-3"><Badge>{c.channel}</Badge></td>
                        <td className="px-5 text-right num">{c.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {(tab === "registrants" || tab === "previous") && (
        <Panel
          flush
          title={tab === "previous" ? "Previous registrants" : "Registrants"}
          sub={tab === "previous" ? "People who registered for an earlier F&F event too" : "Everyone who registered. Click a person for their details and history."}
          action={
            <span className="text-[12px] text-sub inline-flex items-center gap-2">
              <UsersIcon size={13} />
              <b className="num font-semibold text-ink">{filtered.length}</b> shown <ProvBadge prov="sample" /> people are sample; totals match Luma
            </span>
          }
        >
          <div className="flex flex-wrap items-center gap-2 px-5 pb-4">
            <label className="relative">
              <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
              <input id="reg-search" value={search} onChange={(x) => setSearch(x.target.value)} placeholder="Search name, company, email" aria-label="Search registrants" className="ctl pl-8 w-64" />
            </label>
            <select id="reg-source" value={source} onChange={(x) => setSource(x.target.value)} className="ctl pr-8" aria-label="Source">
              <option value="All">All sources</option>
              {Fb.map((c) => (
                <option value={c} key={c}>{c}</option>
              ))}
            </select>
            <select id="reg-status" value={regStatus} onChange={(x) => setRegStatus(x.target.value)} className="ctl pr-8" aria-label="Status">
              <option value="All">All statuses</option>
              {Object.entries(REG_STATUS).map(([k, v]) => (
                <option value={k} key={k}>{v}</option>
              ))}
            </select>
            <select id="reg-sort" value={sort} onChange={(x) => setSort(x.target.value)} className="ctl pr-8" aria-label="Sort">
              <option value="registeredAt">Newest first</option>
              <option value="name">Name A–Z</option>
              <option value="channel">Source</option>
            </select>
            <button className="btn ml-auto" onClick={exportCsv}>
              <DownloadIcon size={14} />
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto scroll-thin">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[12px] text-sub border-y border-line">
                  <th className="h-10 px-5 font-semibold">Name</th>
                  <th className="px-3 font-semibold">Company</th>
                  <th className="px-3 font-semibold">Email</th>
                  <th className="px-3 font-semibold">LinkedIn</th>
                  <th className="px-3 font-semibold">Source</th>
                  <th className="px-3 font-semibold">Registered</th>
                  <th className="px-3 font-semibold">Status</th>
                  <th className="px-5 font-semibold">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.slice(0, 300).map((r) => (
                  <tr className="cursor-pointer" onClick={() => setOpenReg(r)} key={r.id}>
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      <div className="font-medium text-ink">{r.name}</div>
                      <div className="text-[12px] text-sub">{r.title}</div>
                    </td>
                    <td className="px-3 whitespace-nowrap">{r.company}</td>
                    <td className="px-3 whitespace-nowrap text-sub">{r.email}</td>
                    <td className="px-3 whitespace-nowrap text-sub">{r.linkedin.replace("linkedin.com/in/", "in/")}</td>
                    <td className="px-3 whitespace-nowrap">
                      <Badge>{r.channel}</Badge> <span className="font-mono text-[11px] text-sub">{r.sourceCode}</span>
                    </td>
                    <td className="px-3 whitespace-nowrap num">{r.registeredAt}</td>
                    <td className="px-3">
                      <Badge tone={yr(REG_STATUS[r.status] === "Approved" ? "approved" : r.status === "waitlist" ? "pending" : r.status)}>{REG_STATUS[r.status]}</Badge>
                    </td>
                    <td className="px-5 whitespace-nowrap">
                      {r.history.length ? (
                        <span className="inline-flex items-center gap-1 text-accent font-medium">
                          <HistoryIcon size={13} />
                          {r.history.length} earlier
                        </span>
                      ) : (
                        <span className="text-sub">New</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > 300 && <p className="text-[12px] text-sub px-5 py-3 border-t border-line">Showing the first 300. Use search or filters to narrow down, or export the full list.</p>}
            {!filtered.length && <EmptyState icon={UsersIcon} title="No registrants match these filters">Try another source or status, or clear the search.</EmptyState>}
          </div>
        </Panel>
      )}

      {cloneOpen && <JD sourceId={ev.id} onClose={() => setCloneOpen(false)} />}

      <Drawer
        open={!!openReg}
        onClose={() => setOpenReg(null)}
        width={460}
        title={shownReg?.name}
        sub={
          shownReg ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              {shownReg.title}, {shownReg.company} <ProvBadge prov="sample" />
            </span>
          ) : null
        }
      >
        {(close) => (shownReg ? <RegistrantBody r={shownReg} base={isLuma ? "/luma/events" : "/events"} close={close} /> : null)}
      </Drawer>
    </React.Fragment>
  );
}

export { EventDetailPage };
export default EventDetailPage;
