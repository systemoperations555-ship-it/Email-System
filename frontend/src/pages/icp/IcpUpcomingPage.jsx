import React from "react";
import { useNavigate } from "react-router-dom";
import { Radar as RadarIcon, UserSearch as UserSearchIcon } from "lucide-react";
import { Mh, Mv } from "../../components/shared.jsx";
import { Badge as _Component9, DataTable as _Component48, EmptyState as Cr, Field as Ve, FilterBar as Tr, PageHeader as Zd, Section, Select as Zt } from "../../components/ui.jsx";
import { Gs, Lb, vs } from "../../data/seed.js";
import { un, zt } from "../../lib/core.js";

function IcpUpcomingPage() {
  const e = useNavigate();
  const [t, n] = React.useState("all");
  const [r, a] = React.useState("all");
  const [s, o] = React.useState("all");
  const [l, c] = React.useState("");
  const [u, d] = React.useState("");
  const f = un.upcomingEvents().filter(h => (t === "all" || h.city === t) && (r === "all" || h.category === r) && (s === "all" || h.type === s) && (!l || h.date >= l) && (!u || h.date <= u));
  const p = [{
    key: "name",
    label: "Event",
    sort: h => h.name,
    render: h => <div className="min-w-[200px] max-w-[320px]"><div className="font-medium truncate" title={h.name}>{h.name}</div><div className="text-xs text-sub truncate">{h.source}</div></div>
  }, {
    key: "date",
    label: "Date",
    sort: h => h.date,
    render: h => <span className="whitespace-nowrap">{zt(h.date)}</span>
  }, {
    key: "city",
    label: "Location",
    sort: h => h.city,
    render: h => <span className="whitespace-nowrap">{h.city}</span>
  }, {
    key: "venue",
    label: "Venue",
    render: h => <span className="whitespace-nowrap text-sub">{h.venue}</span>
  }, {
    key: "cat",
    label: "Category",
    sort: h => h.category,
    render: h => <_Component9>{h.category}</_Component9>
  }, {
    key: "type",
    label: "Type",
    sort: h => h.type,
    render: h => <span className="text-sub">{h.type}</span>
  }, {
    key: "exp",
    label: "Expected attendees",
    align: "right",
    sort: h => h.expectedAttendees ?? -1,
    render: h => {
      var v;
      return ((v = h.expectedAttendees) == null ? undefined : v.toLocaleString()) ?? <span className="text-sub" title="The organiser has not published a number">Unknown</span>;
    }
  }];
  return <React.Fragment><Zd title="Upcoming Events" sub="Events happening in our cities where our ICP will be. Select events to find the people attending or speaking." /><Tr onClear={() => {
      n("all");
      a("all");
      o("all");
      c("");
      d("");
    }} active={t !== "all" || r !== "all" || s !== "all" || !!l || !!u}><Ve label="Location"><Zt label="Location" value={t} onChange={n} options={[{
          value: "all",
          label: "All locations"
        }, ...Gs]} /></Ve><Ve label="Industry"><Zt label="Industry" value={r} onChange={a} options={[{
          value: "all",
          label: "All industries"
        }, ...vs]} /></Ve><Ve label="Event type"><Zt label="Event type" value={s} onChange={o} options={[{
          value: "all",
          label: "All types"
        }, ...Lb]} /></Ve><Ve label="From"><Mv label="From" value={l} onChange={c} /></Ve><Ve label="To"><Mv label="To" value={u} onChange={d} /></Ve></Tr><Section title="Events" sub="Select events, then find the people attending or speaking."><_Component48 id="up-table" rows={f} cols={p} selectable={true} search={h => `${h.name} ${h.venue} ${h.city}`} searchPlaceholder="Search events" initialSort={{
      key: "date",
      dir: "asc"
    }} bulk={h => <button className="btn-primary !py-1 !text-xs" onClick={() => e(`/icp/leads?events=${h.join(",")}`)} id="find-selected"><UserSearchIcon size={13} />Find leads for selected</button>} empty={<Cr icon={RadarIcon} title="No events match these filters">Try a wider date range or another location.</Cr>} /></Section><Mh /></React.Fragment>;
}

export { IcpUpcomingPage };
export default IcpUpcomingPage;
