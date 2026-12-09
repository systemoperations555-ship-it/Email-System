import React from "react";
import { Link, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { ArrowRight, CalendarSearch, ChevronRight, Database, History, Linkedin, ListChecks, MailCheck, MapPin, Radar, UserCheck, UserSearch } from "lucide-react";
import { Mh } from "../../components/shared.jsx";
import { EmptyState, MetricCard, MetricGrid, PageHeader, Panel, Section } from "../../components/ui.jsx";
import { Gs as CITIES } from "../../data/seed.js";
import { Bt, Hd, un, zt } from "../../lib/core.js";

const TOOLS = [{
  to: "/icp/upcoming", icon: Radar, title: "Upcoming Events", d: "Find events by location, date and industry"
}, {
  to: "/icp/historical", icon: History, title: "Historical Events", d: "Past events and the contacts they produced"
}, {
  to: "/icp/database", icon: Database, title: "Database Overview", d: "What we already have, by location and industry"
}, {
  to: "/icp/leads", icon: UserSearch, title: "Lead Discovery", d: "Find LinkedIn profiles and business emails"
}, {
  to: "/icp/lists", icon: ListChecks, title: "Saved Lists", d: "Organise, dedupe and export lists"
}];

function EventPick({ ev, checked, onToggle }) {
  return <li>
    <label className={clsx("flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors", checked ? "bg-accent/10" : "hover:bg-muted/70")}>
      <input type="checkbox" checked={checked} onChange={onToggle} />
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium truncate" title={ev.name}>{ev.name}</span>
        <span className="block text-xs text-sub truncate">{zt(ev.date)} · {ev.type} · {ev.category}</span>
      </span>
      <span className="text-xs text-sub num whitespace-nowrap">{ev.own ? `${ev.contacts} contacts` : ev.expectedAttendees ? `~${ev.expectedAttendees}` : "—"}</span>
    </label>
  </li>;
}

function EventColumn({ title, events, selected, toggle, empty }) {
  return <div className="min-w-0">
    <h4 className="text-sm font-semibold mb-2">{title} <span className="text-sub font-normal num">{events.length}</span></h4>
    <div className="rounded-[12px] border border-line overflow-hidden">
      {events.length ? (
        <ul className="divide-y divide-line max-h-72 overflow-y-auto scroll-thin">
          {events.map(ev => <EventPick ev={ev} checked={selected.has(ev.id)} onToggle={() => toggle(ev.id)} key={ev.id} />)}
        </ul>
      ) : <p className="text-sm text-sub px-3 py-6 text-center">{empty}</p>}
    </div>
  </div>;
}

function IcpPage() {
  const navigate = useNavigate();
  const stats = un.databaseStats();
  const lists = Hd();
  const [city, setCity] = React.useState("Salt Lake City");
  const [selected, setSelected] = React.useState(new Set());
  const upcoming = un.upcomingEvents().filter(ev => ev.city === city);
  const past = un.historicalEvents(city).filter(ev => !ev.own);
  const toggle = id => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return <React.Fragment>
    <PageHeader title="List Building" sub="Find the right founders and investors: discover events, see who we already know, find new leads and build targeted lists." />

    <MetricGrid cols={6}>
      <MetricCard icon={Database} label="Contacts in database" value={stats.total.toLocaleString()} prov="sample" to="/icp/database" />
      <MetricCard icon={MailCheck} label="Verified emails" value={stats.verified.toLocaleString()} hint={`${Bt(stats.verified, stats.total)}% of contacts`} />
      <MetricCard icon={Linkedin} label="LinkedIn profiles" value={stats.linkedin.toLocaleString()} hint={`${Bt(stats.linkedin, stats.total)}% of contacts`} />
      <MetricCard icon={UserCheck} label="Available for outreach" value={stats.available.toLocaleString()} tone="good" hint="Not DNC, not registered" />
      <MetricCard icon={ListChecks} label="Saved lists" value={lists.items.length} to="/icp/lists" />
      <MetricCard icon={CalendarSearch} label="Upcoming events found" value={un.upcomingEvents().length} to="/icp/upcoming" />
    </MetricGrid>

    <Section title="Build a list" sub="1. Pick a location · 2. Pick events · 3. Review the leads and save them">
      <Panel flush>
        <div className="px-5 pt-5 pb-4 border-b border-line">
          <div className="text-xs font-medium text-sub mb-2">Location</div>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Location">
            {CITIES.map(c => (
              <button
                type="button"
                role="radio"
                aria-checked={city === c}
                onClick={() => { setCity(c); setSelected(new Set()); }}
                className={clsx("chip !text-xs !px-2.5 !py-1 transition-colors", city === c ? "border-accent bg-accent/10 text-accent font-semibold" : "border-line hover:bg-muted")}
                key={c}
              >
                <MapPin size={11} />{c}
              </button>
            ))}
          </div>
        </div>
        <div className="grid md:grid-cols-2 gap-4 p-5">
          <EventColumn title={`Upcoming in ${city}`} events={upcoming} selected={selected} toggle={toggle} empty="No upcoming events found here yet." />
          <EventColumn title={`Past events in ${city}`} events={past} selected={selected} toggle={toggle} empty="None yet." />
        </div>
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-line">
          <span className="text-sm text-sub"><b className="text-ink num">{selected.size}</b> event{selected.size === 1 ? "" : "s"} selected</span>
          <button className="btn-primary" disabled={!selected.size} onClick={() => navigate(`/icp/leads?events=${[...selected].join(",")}&city=${encodeURIComponent(city)}`)} id="find-leads">Find leads <ArrowRight size={14} /></button>
        </div>
      </Panel>
    </Section>

    <Section title="Tools">
      <Panel flush>
        <ul className="divide-y divide-line">
          {TOOLS.map(t => (
            <li key={t.to}>
              <Link to={t.to} className="flex items-center gap-3 px-5 py-3.5 hover:bg-muted/70 transition-colors">
                <span className="h-9 w-9 rounded-[10px] bg-accent/10 text-accent flex items-center justify-center shrink-0"><t.icon size={17} /></span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium text-sm">{t.title}</span>
                  <span className="block text-xs text-sub truncate">{t.d}</span>
                </span>
                <ChevronRight size={16} className="text-sub" />
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </Section>

    <Mh />
  </React.Fragment>;
}

export { IcpPage };
export default IcpPage;
