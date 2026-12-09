import React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft as ArrowLeftIcon, ArrowRight as ArrowRightIcon, ChevronRight as ChevronRightIcon, History as HistoryIcon, MapPin as MapPinIcon } from "lucide-react";
import { Mh } from "../../components/shared.jsx";
import { DataTable as _Component48, EmptyState, PageHeader as Zd, ProvBadge as _Component3, Section, StatStrip as Ft } from "../../components/ui.jsx";
import { Gs } from "../../data/seed.js";
import { un, zt } from "../../lib/core.js";

function IcpHistoricalPage() {
  const e = useNavigate();
  const [t, n] = useSearchParams();
  const r = t.get("city");
  const a = un.historicalEvents();
  const s = Gs.map(c => {
    var d;
    const u = a.filter(f => f.city === c);
    return {
      city: c,
      events: u.length,
      own: u.filter(f => f.own).length,
      contacts: u.reduce((f, p) => f + (p.contacts ?? 0), 0),
      linkedin: u.reduce((f, p) => f + (p.linkedin ?? 0), 0),
      last: (d = u[0]) == null ? undefined : d.date
    };
  });
  const o = r ? a.filter(c => c.city === r) : [];
  const l = [{
    key: "name",
    label: "Event",
    sort: c => c.name,
    render: c => <div className="min-w-[200px] max-w-[320px]"><div className="font-medium flex items-center gap-1.5 min-w-0"><span className="truncate" title={c.name}>{c.name}</span>{c.own && <_Component3 prov="live" compact />}</div><div className="text-xs text-sub truncate">{c.source}</div></div>
  }, {
    key: "date",
    label: "Date",
    sort: c => c.date,
    render: c => <span className="whitespace-nowrap">{zt(c.date)}</span>
  }, {
    key: "type",
    label: "Type",
    render: c => <span className="text-sub">{c.type} · {c.category}</span>
  }, {
    key: "att",
    label: "Attendees",
    align: "right",
    sort: c => c.attendees ?? 0,
    render: c => (c.attendees || 0).toLocaleString()
  }, {
    key: "c",
    label: "Contacts",
    align: "right",
    sort: c => c.contacts ?? 0,
    render: c => (c.contacts ?? 0).toLocaleString()
  }, {
    key: "li",
    label: "LinkedIn",
    align: "right",
    sort: c => c.linkedin ?? 0,
    render: c => (c.linkedin ?? 0).toLocaleString()
  }, {
    key: "go",
    label: "",
    render: c => c.own ? <Link to={`/luma/events/${c.lumaSlug}`} onClick={u => u.stopPropagation()} className="text-xs inline-flex items-center gap-1 hover:underline">Event Analysis <ArrowRightIcon size={12} /></Link> : <span className="text-xs text-sub inline-flex items-center gap-1">View leads <ArrowRightIcon size={12} /></span>
  }];
  return <React.Fragment>
    <Zd title={r ? `Historical Events: ${r}` : "Historical Events"} sub="Past events in each location, with the contacts and LinkedIn profiles they produced." actions={r ? <button className="btn" onClick={() => n({})}><ArrowLeftIcon size={14} />All locations</button> : undefined} />
    {r ? <React.Fragment>
      <Ft items={[{
        label: `${r}: past events`,
        value: o.length,
        hint: `${o.filter(c => c.own).length} F&F events (live)`
      }, {
        label: "Attendees",
        value: o.reduce((c, u) => c + (u.attendees ?? 0), 0).toLocaleString()
      }, {
        label: "Contacts",
        value: o.reduce((c, u) => c + (u.contacts ?? 0), 0).toLocaleString()
      }, {
        label: "LinkedIn profiles",
        value: o.reduce((c, u) => c + (u.linkedin ?? 0), 0).toLocaleString()
      }, {
        label: "In our database",
        value: un.database().filter(c => c.city === r).length.toLocaleString(),
        hint: "sample"
      }]} />
      <Section title="Past events" sub="F&F events open their Event Analysis; others open Lead Discovery.">
        <_Component48 id="hist-table" rows={o} cols={l} search={c => c.name} searchPlaceholder="Search events…" initialSort={{
          key: "date",
          dir: "desc"
        }} onRow={c => c.own ? e(`/luma/events/${c.lumaSlug}`) : e(`/icp/leads?events=${c.id}`)} empty={<EmptyState icon={HistoryIcon} title="No past events here yet" />} />
      </Section>
    </React.Fragment> : <Section title="Locations" sub="Pick a location to see its past events.">
      <div className="card overflow-hidden">
        <div className="overflow-x-auto scroll-thin">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-sub border-b border-line bg-muted/60">
              <th className="h-10 px-4 font-medium">Location</th>
              <th className="h-10 px-4 font-medium text-right">Past events</th>
              <th className="h-10 px-4 font-medium text-right">F&F events</th>
              <th className="h-10 px-4 font-medium text-right">Contacts</th>
              <th className="h-10 px-4 font-medium text-right">LinkedIn</th>
              <th className="h-10 px-4 font-medium">Last event</th>
              <th className="h-10 px-4 w-8" aria-label="Open" />
            </tr></thead>
            <tbody className="divide-y divide-line">
              {s.map(c => <tr onClick={() => n({ city: c.city })} className="cursor-pointer hover:bg-muted/70" key={c.city}>
                <td className="py-3 px-4"><button type="button" className="font-medium inline-flex items-center gap-1.5" onClick={ev => { ev.stopPropagation(); n({ city: c.city }); }}><MapPinIcon size={14} className="text-sub" />{c.city}</button></td>
                <td className="py-3 px-4 text-right num">{c.events}</td>
                <td className="py-3 px-4 text-right num">{c.own}</td>
                <td className="py-3 px-4 text-right num">{c.contacts.toLocaleString()}</td>
                <td className="py-3 px-4 text-right num">{c.linkedin.toLocaleString()}</td>
                <td className="py-3 px-4 text-sub whitespace-nowrap">{c.last ? zt(c.last) : "—"}</td>
                <td className="py-3 px-4 text-sub"><ChevronRightIcon size={15} /></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </Section>}
    <Mh />
  </React.Fragment>;
}

export { IcpHistoricalPage };
export default IcpHistoricalPage;
