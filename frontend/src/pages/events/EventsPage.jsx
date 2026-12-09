import React from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import {
  CalendarDays as CalendarDaysIcon,
  ChevronRight as ChevronRightIcon,
  CircleCheck as CircleCheckIcon,
  Clock as ClockIcon,
  Copy as CopyIcon,
  LayoutGrid as LayoutGridIcon,
  Linkedin as LinkedinIcon,
  Mail as MailIcon,
  MapPin as MapPinIcon,
  Megaphone as MegaphoneIcon,
  Percent as PercentIcon,
  Plus as PlusIcon,
  Repeat as RepeatIcon,
  Rows3 as Rows3Icon,
  Tag as TagIcon,
  UserCheck as UserCheckIcon,
  Users as UsersIcon,
} from "lucide-react";
import { JD } from "../../components/shared.jsx";
import {
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  MetricCard,
  MetricGrid,
  PageHeader,
  SearchInput,
  Section,
  Segmented,
  Select,
} from "../../components/ui.jsx";
import { Bt, Ds, Eb, Lj, an, bP, dP, fn, gP, ot, u0, yt, zt } from "../../lib/core.js";

/* Drafts created with "Clone event" (not on Luma yet). */
const useEventDrafts = () => {
  const store = fn("eventDrafts");
  return { ...store, items: store.docs };
};

const returningRate = (ev) => (ev.registered ? ev.past / ev.registered : null);

const shortName = (name) => name.replace(/^Founders & Funders:?\s*/, "").replace(/^F&F Ventures \|\s*/, "");

/* ------------------------------------------------------------------ */
/* Status colour language: one place, used by cards, tiles and table.  */
/*   Upcoming (next 14 days) = accent · Future = neutral               */
/*   Completed = success · Draft = warning                             */
/* ------------------------------------------------------------------ */
const STATUS = {
  Upcoming: { pill: "bg-accent/10 text-accent", tile: "bg-accent/10 text-accent" },
  Future: { pill: "bg-muted text-ink", tile: "bg-muted text-ink" },
  Completed: { pill: "bg-success-soft text-success", tile: "bg-muted text-sub" },
  Draft: { pill: "bg-warning-soft text-warning", tile: "bg-warning-soft text-warning" },
};

function StatusPill({ status, children }) {
  return (
    <span className={clsx("inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0", STATUS[status]?.pill)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

const statusLabel = (ev) => (ev.bucket === "Upcoming" ? `In ${Eb(ev)} days` : ev.bucket === "Future" ? "Future" : "Held");

/** Calendar tile: month and day in the event's own time zone. */
function DateTile({ month, day, status }) {
  return (
    <div className={clsx("h-[58px] w-[54px] shrink-0 rounded-[12px] flex flex-col items-center justify-center leading-none", STATUS[status]?.tile)} aria-hidden="true">
      <span className="text-[11px] font-semibold">{month}</span>
      <span className="text-[22px] font-bold num tracking-tight mt-1">{day}</span>
    </div>
  );
}

function MetaChip({ icon: Icon, children, title }) {
  return (
    <span className="inline-flex items-center gap-1 h-6 px-2 rounded-[7px] bg-muted text-[12px] text-ink/80 max-w-full" title={title}>
      <Icon size={12} className="text-sub shrink-0" aria-hidden="true" />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Fill against target. Accent while filling, success at or above target. */
function FillMeter({ label, value, target, hint }) {
  const pct = target ? Math.round((value / target) * 100) : null;
  const done = pct !== null && pct >= 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="text-sub">{label}</span>
        <span className="num">
          <b className="font-semibold text-ink text-[15px]">{value.toLocaleString()}</b>
          {target ? <span className="text-sub"> / {target.toLocaleString()}</span> : null}
          {pct !== null && <span className={clsx("ml-2 text-[12px] font-semibold", done ? "text-success" : "text-sub")}>{pct}%</span>}
        </span>
      </div>
      {target ? (
        <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar" aria-valuenow={value} aria-valuemax={target} aria-label={label}>
          <div
            className={clsx("h-full rounded-full transition-[width] duration-500", !done && "bg-accent")}
            style={{ width: `${Math.min(100, pct)}%`, background: done ? "var(--success)" : undefined }}
          />
        </div>
      ) : (
        hint && <div className="mt-1 text-[12px] text-sub">{hint}</div>
      )}
    </div>
  );
}

/** Registration source mix bar (Instantly, LinkedIn, Manual, Other). */
function SourceBar({ ev }) {
  const theme = Ds();
  const mix = gP(ev.sources);
  if (!mix.total) return <div className="h-1.5 rounded-full bg-muted" />;
  const colour = { Instantly: theme.s1, LinkedIn: theme.s2, Manual: theme.s3, "Other channels": theme.other };
  return (
    <div className="flex h-1.5 rounded-full overflow-hidden gap-px bg-muted" title={mix.headline.map((h) => `${h.name}: ${h.count}`).join(" · ")}>
      {mix.headline.filter((h) => h.count).map((h) => (
        <div style={{ width: `${(h.count / mix.total) * 100}%`, background: colour[h.name] }} key={h.name} />
      ))}
    </div>
  );
}

function SourceLegend() {
  const theme = Ds();
  return (
    <span className="flex flex-wrap items-center gap-3 text-[12px] text-sub">
      {[["Instantly", theme.s1], ["LinkedIn", theme.s2], ["Manual", theme.s3], ["Other", theme.other]].map(([name, colour]) => (
        <span className="inline-flex items-center gap-1.5" key={name}>
          <span className="h-2 w-2 rounded-[3px]" style={{ background: colour }} />
          {name}
        </span>
      ))}
    </span>
  );
}

function EventCard({ ev, base }) {
  const navigate = useNavigate();
  const name = shortName(ev.name);
  const completed = ev.bucket === "Completed";
  return (
    <button
      type="button"
      onClick={() => navigate(`${base}/${ev.id}`)}
      className="card group flex flex-col p-5 text-left transition-[transform,box-shadow] duration-300 ease-spring hover:-translate-y-0.5 active:scale-[0.99]"
    >
      <div className="flex items-start gap-4">
        <DateTile month={Lj(ev, { month: "short" })} day={Lj(ev, { day: "numeric" })} status={ev.bucket} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-[15px] font-semibold leading-snug text-ink line-clamp-2" title={name}>{name}</h3>
            <StatusPill status={ev.bucket}>{statusLabel(ev)}</StatusPill>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-sub">
            <span className="inline-flex items-center gap-1"><CalendarDaysIcon size={12} aria-hidden="true" />{Lj(ev)}</span>
            <span className="inline-flex items-center gap-1"><ClockIcon size={12} aria-hidden="true" />{dP(ev)}</span>
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5">
        {ev.city && <MetaChip icon={MapPinIcon}>{ev.city}</MetaChip>}
        <MetaChip icon={TagIcon}>{ev.type}</MetaChip>
      </div>

      <div className="mt-5 space-y-3.5">
        <FillMeter label="Registered" value={ev.registered} target={ev.regTarget} hint="No registration target" />
        <FillMeter
          label="Approved"
          value={ev.approved}
          target={ev.approvedTarget}
          hint={ev.registered ? `${Bt(ev.approved, ev.registered)}% of registrations${ev.pending ? ` · ${ev.pending} pending` : ""}` : "No registrations yet"}
        />
        <div>
          <div className="text-[12px] text-sub mb-1.5">Sources</div>
          <SourceBar ev={ev} />
        </div>
      </div>

      <div className="mt-auto pt-5">
        <div className="flex items-center justify-between gap-3 pt-4 border-t border-line/60 text-[12.5px]">
          <span className="text-sub">
            {completed ? "Checked in" : "Past registrants"}{" "}
            <b className="num font-semibold text-ink">{(completed ? ev.checkedIn : ev.past).toLocaleString()}</b>
          </span>
          <span className="inline-flex items-center gap-0.5 font-medium text-accent">
            Open event
            <ChevronRightIcon size={14} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>
      </div>
    </button>
  );
}

function DraftCard({ draft }) {
  const d = new Date(draft.date && draft.date.length === 10 ? `${draft.date}T12:00:00` : draft.date);
  const valid = !Number.isNaN(d.getTime());
  const source = yt[draft.sourceId];
  return (
    <div className="card flex flex-col p-5 border-dashed">
      <div className="flex items-start gap-4">
        <DateTile
          month={valid ? d.toLocaleDateString("en-US", { month: "short" }) : "—"}
          day={valid ? d.getDate() : "—"}
          status="Draft"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-[15px] font-semibold leading-snug text-ink line-clamp-2" title={draft.name}>{draft.name}</h3>
            <StatusPill status="Draft">Draft</StatusPill>
          </div>
          <div className="mt-1.5 text-[12.5px] text-sub">{zt(draft.date)} · not on Luma yet</div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {draft.city && <MetaChip icon={MapPinIcon}>{draft.city}</MetaChip>}
        <MetaChip icon={TagIcon}>{draft.type}</MetaChip>
      </div>
      <dl className="mt-5 grid grid-cols-3 gap-3 text-[13px]">
        <div><dt className="text-[12px] text-sub">Targets</dt><dd className="num font-semibold text-ink mt-0.5">{draft.regTarget ?? "—"} / {draft.approvedTarget ?? "—"}</dd></div>
        <div><dt className="text-[12px] text-sub">Sponsors</dt><dd className="num font-semibold text-ink mt-0.5">{draft.sponsors.length}</dd></div>
        <div><dt className="text-[12px] text-sub">Checklist</dt><dd className="num font-semibold text-ink mt-0.5">{draft.checklist.length} items</dd></div>
      </dl>
      <div className="mt-auto pt-4">
        <p className="pt-4 border-t border-line/60 text-[12px] text-sub truncate" title={`Cloned from ${ot(source?.name ?? draft.sourceId)} by ${draft.by}`}>
          Cloned from {ot(source?.name ?? draft.sourceId)} by {draft.by}
        </p>
      </div>
    </div>
  );
}

function EventsPage({ mode }) {
  const navigate = useNavigate();
  const base = mode === "events" ? "/events" : "/luma/events";
  const { byEvent, blasts } = bP();
  const drafts = useEventDrafts();
  const [view, setView] = React.useState(mode === "events" ? "cards" : "table");
  const [status, setStatus] = React.useState(mode === "events" ? "Upcoming" : "Active");
  const [city, setCity] = React.useState("All");
  const [type, setType] = React.useState("All");
  const [query, setQuery] = React.useState("");
  const [cloneOpen, setCloneOpen] = React.useState(false);

  const cities = ["All", ...Array.from(new Set(an.map((ev) => ev.city).filter(Boolean))).sort()];
  const types = ["All", ...Array.from(new Set(an.map((ev) => ev.type))).sort()];
  const inStatus = (ev, s) => s === "All" || (s === "Active" ? ev.bucket !== "Future" || ev.registered > 0 : ev.bucket === s);

  const events = React.useMemo(
    () =>
      an
        .filter((ev) => inStatus(ev, status) && (city === "All" || ev.city === city) && (type === "All" || ev.type === type) && (!query || `${ev.name} ${ev.city}`.toLowerCase().includes(query.toLowerCase())))
        .sort((a, b) => (status === "Completed" || status === "Active" || status === "All" ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [status, city, type, query],
  );

  const blastsSent = (id) => (byEvent[id] ?? []).filter((b) => b.status === "sent").length;

  const totals = React.useMemo(() => {
    const rates = events.map(u0).filter((r) => r !== null);
    const reg = events.reduce((s, ev) => s + ev.registered, 0);
    return {
      events: events.length,
      withReg: events.filter((ev) => ev.registered > 0).length,
      reg,
      appr: events.reduce((s, ev) => s + ev.approved, 0),
      checked: events.reduce((s, ev) => s + ev.checkedIn, 0),
      emails: events.reduce((s, ev) => s + ev.emails, 0),
      li: events.reduce((s, ev) => s + ev.linkedin, 0),
      att: rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null,
      attN: rates.length,
      past: events.reduce((s, ev) => s + ev.past, 0),
      blastsSent: blasts.filter((b) => b.status === "sent" && events.some((ev) => ev.id === b.eventId)).length,
    };
  }, [events, blasts]);

  const visibleDrafts = drafts.items.filter((d) => (status === "Future" || status === "All") && (city === "All" || d.city === city));

  const cols = [
    {
      key: "name",
      label: "Event",
      sort: (ev) => ev.name,
      render: (ev) => (
        <div className="min-w-[220px]">
          <div className="font-semibold text-ink">{ot(ev.name)}</div>
          <div className="text-[12px] text-sub mt-0.5">{ev.type}</div>
        </div>
      ),
    },
    { key: "city", label: "Location", sort: (ev) => ev.city, render: (ev) => <span className="whitespace-nowrap">{ev.city || "—"}</span> },
    {
      key: "date",
      label: "Date",
      sort: (ev) => ev.start,
      render: (ev) => (
        <div className="whitespace-nowrap flex items-center gap-2.5">
          <span>{zt(ev.start)}</span>
          <StatusPill status={ev.bucket}>{ev.bucket === "Upcoming" ? "Upcoming" : ev.bucket === "Completed" ? "Held" : "Future"}</StatusPill>
        </div>
      ),
    },
    {
      key: "reg",
      label: "Registrations",
      align: "right",
      sort: (ev) => ev.registered,
      render: (ev) => (
        <span>
          {ev.registered.toLocaleString()}
          {ev.regTarget ? <span className="text-sub"> / {ev.regTarget}</span> : null}
        </span>
      ),
    },
    { key: "appr", label: "Approved", align: "right", sort: (ev) => ev.approved, render: (ev) => ev.approved.toLocaleString() },
    {
      key: "att",
      label: "Attendees",
      align: "right",
      sort: (ev) => ev.checkedIn,
      render: (ev) => (ev.bucket === "Completed" ? ev.checkedIn.toLocaleString() : <span className="text-sub">—</span>),
    },
    {
      key: "rate",
      label: "Attendance",
      align: "right",
      sort: (ev) => u0(ev) ?? -1,
      render: (ev) => {
        const rate = u0(ev);
        if (rate === null) {
          return <span className="text-sub" title={ev.bucket === "Completed" ? "No Luma check-ins recorded" : "Not held yet"}>—</span>;
        }
        return <span className={clsx("font-semibold", rate >= 0.6 ? "text-success" : "text-warning")}>{Math.round(rate * 100)}%</span>;
      },
    },
    { key: "em", label: "Contacts", align: "right", sort: (ev) => ev.emails, render: (ev) => ev.emails.toLocaleString() },
    { key: "li", label: "LinkedIn", align: "right", sort: (ev) => ev.linkedin, render: (ev) => ev.linkedin.toLocaleString() },
    { key: "bl", label: "Blasts sent", align: "right", sort: (ev) => blastsSent(ev.id), render: (ev) => blastsSent(ev.id) || <span className="text-sub">0</span> },
    {
      key: "eng",
      label: "Returning",
      align: "right",
      sort: (ev) => returningRate(ev) ?? -1,
      render: (ev) => {
        const r = returningRate(ev);
        return r === null ? <span className="text-sub">—</span> : `${Math.round(r * 100)}%`;
      },
    },
  ];

  const countIn = (s) => an.filter((ev) => inStatus(ev, s)).length;
  const filtersActive = city !== "All" || type !== "All" || !!query;

  return (
    <React.Fragment>
      <PageHeader
        title={mode === "events" ? "Events" : "Event Analysis"}
        sub={
          mode === "events"
            ? "Every F&F event from Luma as a war room: registrations and sources, who registered, the event plan, sponsors and the forecast."
            : "Registrations, attendance and the contacts each event collected. Click an event for the full analysis."
        }
        actions={
          <React.Fragment>
            <button className={mode === "luma" ? "btn" : "btn-primary"} onClick={() => setCloneOpen(true)} id="clone-event">
              <CopyIcon size={15} />
              Clone event
            </button>
            {mode === "luma" && (
              <Link to="/luma/blasts?new=1" className="btn-primary">
                <PlusIcon size={15} />
                New blast
              </Link>
            )}
          </React.Fragment>
        }
      />

      <div className="space-y-3 mb-6">
        <MetricGrid cols={5}>
          <MetricCard icon={CalendarDaysIcon} label="Events" value={totals.events} hint={`${totals.withReg} with registrations`} prov="live" />
          <MetricCard icon={UsersIcon} label="Registrations" value={totals.reg.toLocaleString()} />
          <MetricCard icon={CircleCheckIcon} label="Approved" value={totals.appr.toLocaleString()} hint={totals.reg ? `${Bt(totals.appr, totals.reg)}% of registrations` : undefined} />
          <MetricCard icon={UserCheckIcon} label="Attendees" value={totals.checked.toLocaleString()} hint="checked in on Luma" />
          <MetricCard
            icon={PercentIcon}
            label="Avg attendance"
            value={totals.att === null ? "—" : `${Math.round(totals.att * 100)}%`}
            hint={`${totals.attN} events with check-in`}
            tone={totals.att === null ? undefined : totals.att >= 0.6 ? "good" : "warn"}
          />
        </MetricGrid>
        <MetricGrid cols={4}>
          <MetricCard icon={MailIcon} label="Contacts collected" value={totals.emails.toLocaleString()} hint="with email" />
          <MetricCard icon={LinkedinIcon} label="LinkedIn contacts" value={totals.li.toLocaleString()} hint={`${Bt(totals.li, totals.emails)}% of contacts`} />
          <MetricCard icon={MegaphoneIcon} label="Blasts sent" value={totals.blastsSent} />
          <MetricCard icon={RepeatIcon} label="Returning" value={`${Bt(totals.past, totals.reg)}%`} hint="came to an earlier event" />
        </MetricGrid>
      </div>

      <FilterBar
        onClear={() => {
          setCity("All");
          setType("All");
          setQuery("");
        }}
        active={filtersActive}
        right={
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "cards", label: <React.Fragment><LayoutGridIcon size={14} />Cards</React.Fragment> },
              { value: "table", label: <React.Fragment><Rows3Icon size={14} />Table</React.Fragment> },
            ]}
          />
        }
      >
        <Field label="Status">
          <Segmented
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              ...(mode === "luma" ? [{ value: "Active", label: "Held & open", count: countIn("Active") }] : []),
              { value: "Upcoming", label: "Next 14 days", count: countIn("Upcoming") },
              { value: "Completed", label: "Completed", count: countIn("Completed") },
              { value: "Future", label: "Future", count: countIn("Future") + drafts.items.length },
              { value: "All", label: "All", count: countIn("All") },
            ]}
          />
        </Field>
        <Field label="Location">
          <Select label="Location" value={city} onChange={setCity} options={cities.map((c) => ({ value: c, label: c === "All" ? "All locations" : c }))} />
        </Field>
        <Field label="Type">
          <Select label="Type" value={type} onChange={setType} options={types.map((t) => ({ value: t, label: t === "All" ? "All types" : t }))} />
        </Field>
        <Field label="Search">
          <SearchInput value={query} onChange={setQuery} placeholder="Event or city" />
        </Field>
      </FilterBar>

      {visibleDrafts.length > 0 && (
        <Section title="Drafts from Clone event" sub={`${visibleDrafts.length} draft${visibleDrafts.length === 1 ? "" : "s"} waiting to be created on Luma`}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleDrafts.map((d) => <DraftCard draft={d} key={d.id} />)}
          </div>
        </Section>
      )}

      <Section
        title={mode === "events" ? "Events" : "All events"}
        sub={`${events.length} event${events.length === 1 ? "" : "s"} in this view`}
        action={view === "cards" && events.length ? <SourceLegend /> : null}
      >
        {view === "table" ? (
          <DataTable
            id="events-table"
            rows={events}
            cols={cols}
            onRow={(ev) => navigate(`${base}/${ev.id}`)}
            initialSort={{ key: "date", dir: status === "Upcoming" || status === "Future" ? "asc" : "desc" }}
            pageSize={60}
          />
        ) : events.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {events.map((ev) => <EventCard ev={ev} base={base} key={ev.id} />)}
          </div>
        ) : (
          <div className="card">
            <EmptyState icon={CalendarDaysIcon} title="No events in this view">Try another status or clear the filters.</EmptyState>
          </div>
        )}
        <p className="text-[12px] text-sub mt-4">
          Live from Luma (read-only, 26 Nov). Contacts are registrations with an email; LinkedIn counts answers with a profile URL. Attendance excludes events without Luma check-in.
        </p>
      </Section>

      {cloneOpen && <JD onClose={() => setCloneOpen(false)} />}
    </React.Fragment>
  );
}

export { EventsPage };
export default EventsPage;
