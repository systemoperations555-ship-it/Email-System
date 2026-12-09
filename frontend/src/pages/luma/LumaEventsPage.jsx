import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays as CalendarDaysIcon, ChevronRight as ChevronRightIcon, Clock as ClockIcon, Copy as CopyIcon, LayoutGrid as LayoutGridIcon, MapPin as MapPinIcon, Plus as PlusIcon, Rows3 as Rows3Icon } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { JD as CloneEventDialog } from "../../components/shared.jsx";
import { Badge, DataTable, EmptyState, Field, FilterBar, PageHeader, Panel, ProvBadge, SearchInput, Section, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { Bt, Ds, Eb, Lj, an, bP, dP, fn, gP, ot, u0, yt, zt } from "../../lib/core.js";

const BASE = "/luma/events";

const useEventDrafts = () => {
  const store = fn("eventDrafts");
  return { ...store, items: store.docs };
};

const returningRate = e => (e.registered ? e.past / e.registered : null);
const inStatus = (e, status) => status === "All" || (status === "Active" ? e.bucket !== "Future" || e.registered > 0 : e.bucket === status);
const CITIES = ["All", ...Array.from(new Set(an.map(e => e.city).filter(Boolean))).sort()];
const TYPES = ["All", ...Array.from(new Set(an.map(e => e.type))).sort()];
const shortLabel = e => {
  const name = ot(e.name);
  return `${name.length > 18 ? name.slice(0, 17) + "…" : name} ${e.start.slice(5, 10).replace("-", "/")}`;
};

function SourceMixBar({ e }) {
  const chart = Ds();
  const mix = gP(e.sources);
  if (!mix.total) return <div className="h-1.5 rounded-full bg-muted" />;
  const colors = { Instantly: chart.s1, LinkedIn: chart.s2, Manual: chart.s3, "Other channels": chart.other };
  return <div className="flex h-1.5 rounded-full overflow-hidden gap-px bg-muted" title={mix.headline.map(h => `${h.name}: ${h.count}`).join(" · ")}>
    {mix.headline.filter(h => h.count).map(h => <div style={{ width: `${h.count / mix.total * 100}%`, background: colors[h.name] }} key={h.name} />)}
  </div>;
}

function SourceLegend() {
  const chart = Ds();
  return <span className="flex items-center gap-3 text-xs text-sub">
    {[["Instantly", chart.s1], ["LinkedIn", chart.s2], ["Manual", chart.s3], ["Other", chart.other]].map(([label, color]) => (
      <span className="inline-flex items-center gap-1" key={label}><span className="h-2 w-2 rounded-sm" style={{ background: color }} />{label}</span>
    ))}
  </span>;
}

function EventCard({ e }) {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate(`${BASE}/${e.id}`)} className="card p-5 text-left transition hover:-translate-y-0.5 hover:shadow-md group">
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <div className="font-semibold text-[15px] leading-snug text-ink line-clamp-2" title={ot(e.name)}>{ot(e.name)}</div>
        <div className="text-xs text-sub mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1"><CalendarDaysIcon size={12} />{Lj(e)}</span>
          <span className="inline-flex items-center gap-1"><ClockIcon size={12} />{dP(e)}</span>
          {e.city && <span className="inline-flex items-center gap-1"><MapPinIcon size={12} />{e.city}</span>}
        </div>
      </div>
      <Badge tone={e.bucket === "Upcoming" ? "brand" : "neutral"}>{e.bucket === "Upcoming" ? `In ${Eb(e)} days` : e.bucket === "Future" ? e.type : "Held"}</Badge>
    </div>
    <dl className="grid grid-cols-3 gap-2 mt-4">
      <div><dt className="text-xs text-sub">Registered</dt><dd className="num font-semibold text-base">{e.registered}{e.regTarget ? <span className="text-sub font-normal text-sm">/{e.regTarget}</span> : null}</dd></div>
      <div><dt className="text-xs text-sub">Approved</dt><dd className="num font-semibold text-base">{e.approved}{e.approvedTarget ? <span className="text-sub font-normal text-sm">/{e.approvedTarget}</span> : null}</dd></div>
      <div><dt className="text-xs text-sub">{e.bucket === "Completed" ? "Checked in" : "Past regs"}</dt><dd className="num font-semibold text-base">{e.bucket === "Completed" ? e.checkedIn : e.past}</dd></div>
    </dl>
    <div className="mt-4"><SourceMixBar e={e} /></div>
    <div className="flex items-center justify-between mt-3 text-xs text-sub">
      <span>{e.type}</span>
      <span className="inline-flex items-center gap-1 text-accent font-medium">Open analysis <ChevronRightIcon size={13} /></span>
    </div>
  </button>;
}

/**
 * Standalone page, or the Event analysis tab inside the Luma overview (embedded: no PageHeader;
 * `toolbar(actions)` renders the host's tab row). Event detail stays at /luma/events/:id.
 */
function LumaEventsPage({ embedded = false, toolbar } = {}) {
  const navigate = useNavigate();
  const chart = Ds();
  const { byEvent, blasts } = bP();
  const drafts = useEventDrafts();
  const [view, setView] = React.useState("table");
  const [status, setStatus] = React.useState("Active");
  const [city, setCity] = React.useState("All");
  const [type, setType] = React.useState("All");
  const [query, setQuery] = React.useState("");
  const [cloneOpen, setCloneOpen] = React.useState(false);

  const rows = React.useMemo(() => an
    .filter(e => inStatus(e, status) && (city === "All" || e.city === city) && (type === "All" || e.type === type) && (!query || `${e.name} ${e.city}`.toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => (status === "Completed" || status === "Active" || status === "All" ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start))), [status, city, type, query]);

  const blastsSentFor = id => (byEvent[id] ?? []).filter(b => b.status === "sent").length;

  const stats = React.useMemo(() => {
    const rates = rows.map(u0).filter(r => r !== null);
    const reg = rows.reduce((s, e) => s + e.registered, 0);
    return {
      events: rows.length,
      withReg: rows.filter(e => e.registered > 0).length,
      reg,
      appr: rows.reduce((s, e) => s + e.approved, 0),
      checked: rows.reduce((s, e) => s + e.checkedIn, 0),
      emails: rows.reduce((s, e) => s + e.emails, 0),
      li: rows.reduce((s, e) => s + e.linkedin, 0),
      att: rates.length ? rates.reduce((s, r) => s + r, 0) / rates.length : null,
      attN: rates.length,
      past: rows.reduce((s, e) => s + e.past, 0),
      blastsSent: blasts.filter(b => b.status === "sent" && rows.some(e => e.id === b.eventId)).length
    };
  }, [rows, blasts]);

  /* Comparison chart: the 12 most recent events in view that have registrations, oldest first. */
  const compare = rows.filter(e => e.registered > 0).slice().sort((a, b) => b.start.localeCompare(a.start)).slice(0, 12).reverse().map(e => ({
    id: e.id,
    label: shortLabel(e),
    full: ot(e.name),
    Registered: e.registered,
    Approved: e.approved,
    "Checked in": e.bucket === "Completed" ? e.checkedIn : 0
  }));

  const visibleDrafts = drafts.items.filter(d => (status === "Future" || status === "All") && (city === "All" || d.city === city));
  const countFor = s => an.filter(e => inStatus(e, s)).length;
  const filtersActive = city !== "All" || type !== "All" || !!query;

  const cols = [{
    key: "name",
    label: "Event",
    sort: e => e.name,
    render: e => <div className="min-w-[200px]"><div className="font-semibold text-ink">{ot(e.name)}</div><div className="text-xs text-sub">{e.type}</div></div>
  }, {
    key: "city",
    label: "Location",
    sort: e => e.city,
    render: e => <span className="whitespace-nowrap">{e.city || "—"}</span>
  }, {
    key: "date",
    label: "Date",
    sort: e => e.start,
    render: e => <div className="whitespace-nowrap"><div>{zt(e.start)}</div><span className="text-xs text-sub">{e.bucket === "Upcoming" ? "Upcoming" : e.bucket === "Completed" ? "Held" : "Future"}</span></div>
  }, {
    key: "reg",
    label: "Registrations",
    align: "right",
    sort: e => e.registered,
    render: e => <span>{e.registered.toLocaleString()}{e.regTarget ? <span className="text-sub"> / {e.regTarget}</span> : null}</span>
  }, {
    key: "appr",
    label: "Approved",
    align: "right",
    sort: e => e.approved,
    render: e => <span>{e.approved.toLocaleString()}{e.approvedTarget ? <span className="text-sub"> / {e.approvedTarget}</span> : null}</span>
  }, {
    key: "pend",
    label: "Pending",
    align: "right",
    sort: e => e.pending,
    render: e => (e.pending ? e.pending.toLocaleString() : <span className="text-sub">0</span>)
  }, {
    key: "att",
    label: "Attendees",
    align: "right",
    sort: e => e.checkedIn,
    render: e => (e.bucket === "Completed" ? e.checkedIn.toLocaleString() : <span className="text-sub">—</span>)
  }, {
    key: "rate",
    label: "Attendance",
    align: "right",
    sort: e => u0(e) ?? -1,
    render: e => {
      const rate = u0(e);
      if (rate === null) return <span className="text-sub" title={e.bucket === "Completed" ? "No Luma check-ins recorded" : "Not held yet"}>—</span>;
      return <span className={rate >= 0.6 ? "text-success" : "text-warning"}>{Math.round(rate * 100)}%</span>;
    }
  }, {
    key: "em",
    label: "Contacts",
    align: "right",
    sort: e => e.emails,
    render: e => e.emails.toLocaleString()
  }, {
    key: "li",
    label: "LinkedIn",
    align: "right",
    sort: e => e.linkedin,
    render: e => e.linkedin.toLocaleString()
  }, {
    key: "bl",
    label: "Blasts sent",
    align: "right",
    sort: e => blastsSentFor(e.id),
    render: e => blastsSentFor(e.id) || <span className="text-sub">0</span>
  }, {
    key: "eng",
    label: "Returning",
    align: "right",
    sort: e => returningRate(e) ?? -1,
    render: e => {
      const r = returningRate(e);
      return r === null ? <span className="text-sub">—</span> : `${Math.round(r * 100)}%`;
    }
  }];

  const headerActions = <>
    <button type="button" className="btn" onClick={() => setCloneOpen(true)} id="clone-event"><CopyIcon size={15} />Clone event</button>
    <Link to="/luma/blasts?new=1" className="btn-primary"><PlusIcon size={15} />New blast</Link>
  </>;

  return <React.Fragment>
    {embedded
      ? toolbar?.(headerActions)
      : <PageHeader
        title="Event Analysis"
        sub="Compare Luma events side by side: registrations, approvals, attendance and the contacts each event collected. Open an event for its full analysis."
        actions={headerActions}
      />}

    <StatStrip prov="live" items={[
      { label: "Events", value: stats.events, hint: `${stats.withReg} with registrations` },
      { label: "Registrations", value: stats.reg.toLocaleString() },
      { label: "Approved", value: stats.appr.toLocaleString(), hint: `${Bt(stats.appr, stats.reg)}% of registrations` },
      { label: "Attendees", value: stats.checked.toLocaleString(), hint: "checked in on Luma" },
      { label: "Avg attendance", value: stats.att === null ? "—" : `${Math.round(stats.att * 100)}%`, hint: `${stats.attN} events with check-in` },
      { label: "Contacts collected", value: stats.emails.toLocaleString(), hint: "with email" },
      { label: "LinkedIn contacts", value: stats.li.toLocaleString(), hint: `${Bt(stats.li, stats.emails)}% of contacts` },
      { label: "Blasts sent", value: stats.blastsSent },
      { label: "Returning", value: `${Bt(stats.past, stats.reg)}%`, hint: "came to an earlier event" }
    ]} />

    <FilterBar
      onClear={() => { setCity("All"); setType("All"); setQuery(""); }}
      active={filtersActive}
      right={<Segmented label="View" value={view} onChange={setView} options={[
        { value: "cards", label: <><LayoutGridIcon size={14} />Cards</> },
        { value: "table", label: <><Rows3Icon size={14} />Table</> }
      ]} />}
    >
      <Field label="Status">
        <Segmented label="Status" value={status} onChange={setStatus} options={[
          { value: "Active", label: "Held & open", count: countFor("Active") },
          { value: "Upcoming", label: "Next 14 days", count: countFor("Upcoming") },
          { value: "Completed", label: "Completed", count: countFor("Completed") },
          { value: "Future", label: "Future", count: countFor("Future") + drafts.items.length },
          { value: "All", label: "All", count: countFor("All") }
        ]} />
      </Field>
      <Field label="Location"><Select label="Location" value={city} onChange={setCity} options={CITIES.map(c => ({ value: c, label: c === "All" ? "All locations" : c }))} /></Field>
      <Field label="Type"><Select label="Type" value={type} onChange={setType} options={TYPES.map(t => ({ value: t, label: t === "All" ? "All types" : t }))} /></Field>
      <Field label="Search"><SearchInput value={query} onChange={setQuery} placeholder="Event or city" /></Field>
    </FilterBar>

    <Section title="Compare events" sub="The 12 most recent events in this view. Click a bar to open the event.">
      <Panel title="Registered, approved and checked in" sub="Checked in is shown for held events only" action={<ProvBadge prov="live" />}>
        {compare.length ? <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={compare} margin={{ left: -8, right: 8, top: 8 }} onClick={s => { const id = s?.activePayload?.[0]?.payload?.id; if (id) navigate(`${BASE}/${id}`); }}>
              <CartesianGrid stroke={chart.grid} vertical={false} />
              <XAxis dataKey="label" {...chart.axis} interval={0} angle={-20} textAnchor="end" height={56} tick={{ ...chart.axis.tick, fontSize: 10 }} />
              <YAxis {...chart.axis} allowDecimals={false} />
              <Tooltip {...chart.tooltip} labelFormatter={(_, p) => p?.[0]?.payload?.full ?? ""} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar isAnimationActive={false} dataKey="Registered" fill={chart.other} radius={[3, 3, 0, 0]} barSize={10} cursor="pointer" />
              <Bar isAnimationActive={false} dataKey="Approved" fill={chart.s1} radius={[3, 3, 0, 0]} barSize={10} cursor="pointer" />
              <Bar isAnimationActive={false} dataKey="Checked in" fill={chart.s3} radius={[3, 3, 0, 0]} barSize={10} cursor="pointer" />
            </BarChart>
          </ResponsiveContainer>
        </div> : <EmptyState icon={CalendarDaysIcon} title="No registrations in this view">Try another status or clear the filters.</EmptyState>}
      </Panel>
    </Section>

    {visibleDrafts.length > 0 && <Section title="Drafts from Clone event" sub="Not on Luma yet.">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visibleDrafts.map(d => (
          <div className="card p-5 border-dashed" key={d.id}>
            <div className="flex items-start justify-between gap-2"><div className="font-semibold text-ink">{d.name}</div><Badge tone="warn">Draft</Badge></div>
            <div className="text-xs text-sub mt-1">{zt(d.date)} · {d.city} · {d.type}</div>
            <div className="text-sm mt-3">Targets {d.regTarget ?? "—"} / {d.approvedTarget ?? "—"} · {d.sponsors.length} sponsors · {d.checklist.length}-item checklist</div>
            <div className="text-xs text-sub mt-2">Cloned from {ot(yt[d.sourceId]?.name ?? d.sourceId)} by {d.by}</div>
          </div>
        ))}
      </div>
    </Section>}

    <Section title="Events" sub={view === "table" ? "Sort any column. Click a row for the full analysis." : "Bar under each card shows where registrations came from."} action={view === "cards" && rows.length ? <SourceLegend /> : null}>
      {view === "table"
        ? <DataTable
          id="events-table"
          rows={rows}
          cols={cols}
          onRow={e => navigate(`${BASE}/${e.id}`)}
          initialSort={{ key: "date", dir: status === "Upcoming" || status === "Future" ? "asc" : "desc" }}
          pageSize={60}
          empty={<EmptyState icon={CalendarDaysIcon} title="No events in this view">Try another status or clear the filters.</EmptyState>}
        />
        : rows.length
          ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{rows.map(e => <EventCard e={e} key={e.id} />)}</div>
          : <div className="card"><EmptyState icon={CalendarDaysIcon} title="No events in this view">Try another status or clear the filters.</EmptyState></div>}
    </Section>

    <p className="text-[11px] text-sub mt-4">Live from Luma (read-only, 26 Nov). Contacts are registrations with an email; LinkedIn counts answers with a profile URL. Attendance excludes events without Luma check-in.</p>
    {cloneOpen && <CloneEventDialog onClose={() => setCloneOpen(false)} />}
  </React.Fragment>;
}

export { LumaEventsPage };
export default LumaEventsPage;
