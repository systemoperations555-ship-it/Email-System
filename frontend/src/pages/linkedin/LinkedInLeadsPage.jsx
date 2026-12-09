import React from "react";
import { Link } from "react-router-dom";
import { CircleCheck as CircleCheckIcon, ExternalLink as ExternalLinkIcon, ListPlus as ListPlusIcon, UserPlus as UserPlusIcon } from "lucide-react";
import { Lh, UL } from "../../components/shared.jsx";
import { Badge, DataTable, Field, FilterBar, PageHeader, SearchInput, Select, StatStrip } from "../../components/ui.jsx";
import { Ei } from "../../data/seed.js";
import { Ca, Xj, fh, kn, mt, uc, un } from "../../lib/core.js";

const io = un.database().filter(e => e.linkedin && e.industry !== "Venture capital").slice(0, 220).map((e, t) => ({
  ...e,
  list: `${e.city.replace("Salt Lake City", "SLC").replace("San Francisco", "SF").replace("Los Angeles", "LA")} founders (Sales Nav)`,
  connection: ["Not contacted", "Not contacted", "Request sent", "Connected", "1st degree"][t % 5],
  owner: Ei[t % Ei.length].id
}));

function LinkedInLeadsPage() {
  const e = kn();
  const t = Xj();
  const [n, r] = React.useState("all");
  const [a, s] = React.useState("all");
  const [o, l] = React.useState("");
  const [c, u] = React.useState(null);
  const [d, f] = React.useState("");
  const p = Array.from(new Set(io.map(x => x.list)));
  const h = React.useMemo(() => new Set(t.items.map(x => x.linkedin)), [t.items]);
  const v = io.filter(x => (n === "all" || x.list === n) && (a === "all" || x.connection === a) && (!o || `${x.name} ${x.company} ${x.title}`.toLowerCase().includes(o.toLowerCase())));
  const m = async (x, b) => {
    let g = 0;
    for (const w of x) {
      if (h.has(w.linkedin)) {
        continue;
      }
      const k = new Date().toISOString();
      const N = Ca("li_");
      const S = {
        "Salt Lake City": "slcvcrp1203",
        "New York": "fnfxnyc1226",
        Boston: "bosvcrp1210"
      }[w.city] ?? "fnfxnyc1226";
      const _ = {
        id: N,
        name: w.name,
        title: w.title,
        company: w.company,
        city: w.city,
        linkedin: w.linkedin,
        account: w.owner,
        eventId: S,
        stage: "sent",
        lastAt: k,
        history: [{
          at: k,
          by: e,
          text: `Added from ${w.list}`
        }],
        sample: true
      };
      await mt("liPipeline", N, _);
      g++;
    }
    b();
    f(`${g} added to the LinkedIn pipeline${x.length - g ? `, ${x.length - g} were already there` : ""}.`);
  };
  const y = [{
    key: "name",
    label: "Lead",
    sort: x => x.name,
    render: x => <div className="min-w-[180px]"><div className="font-semibold text-ink">{x.name}</div><div className="text-xs text-sub line-clamp-1" title={x.title}>{x.title}</div></div>
  }, {
    key: "company",
    label: "Company",
    sort: x => x.company,
    render: x => <div>{x.company}<div className="text-xs text-sub">{x.industry}</div></div>
  }, {
    key: "city",
    label: "Location",
    sort: x => x.city,
    render: x => x.city
  }, {
    key: "li",
    label: "LinkedIn",
    render: x => {
      var b;
      return <span className="text-xs text-sub whitespace-nowrap">{(b = x.linkedin) == null ? undefined : b.replace("linkedin.com/in/", "in/")}</span>;
    }
  }, {
    key: "conn",
    label: "Connection",
    sort: x => x.connection,
    render: x => <Badge tone={x.connection === "Not contacted" ? "neutral" : x.connection === "Request sent" ? "warn" : "good"}>{x.connection}</Badge>
  }, {
    key: "owner",
    label: "Account",
    render: x => {
      var b;
      if ((b = fh[x.owner]) == null) {
        return undefined;
      } else {
        return b.name;
      }
    }
  }, {
    key: "list",
    label: "Sales Nav list",
    sort: x => x.list,
    render: x => <span className="text-xs text-sub whitespace-nowrap">{x.list}</span>
  }, {
    key: "dup",
    label: "Status",
    render: x => h.has(x.linkedin) ? <Badge tone="brand">In pipeline</Badge> : uc(x).some(b => un.existingIndex().has(b)) ? <Badge tone="warn">In database</Badge> : <Badge tone="good">New</Badge>
  }];
  return <React.Fragment><PageHeader title="Leads" sub="Sales Navigator leads by city list. Select people to start LinkedIn outreach or save them to a list." actions={<Link to="/icp/leads" className="btn"><ExternalLinkIcon size={14} />Find more in ICP Finder</Link>} /><StatStrip prov="sample" items={[{
      label: "Leads",
      value: io.length
    }, {
      label: "Not contacted",
      value: io.filter(x => x.connection === "Not contacted").length
    }, {
      label: "Requests pending",
      value: io.filter(x => x.connection === "Request sent").length
    }, {
      label: "Connected",
      value: io.filter(x => x.connection === "Connected" || x.connection === "1st degree").length,
      tone: "good"
    }, {
      label: "In LinkedIn pipeline",
      value: io.filter(x => h.has(x.linkedin)).length
    }]} /><FilterBar onClear={() => {
      r("all");
      s("all");
      l("");
    }} active={n !== "all" || a !== "all" || !!o}><Field label="Sales Nav list"><Select label="List" value={n} onChange={r} options={[{
          value: "all",
          label: "All lists"
        }, ...p]} /></Field><Field label="Connection"><Select label="Connection" value={a} onChange={s} options={[{
          value: "all",
          label: "Any"
        }, "Not contacted", "Request sent", "Connected", "1st degree"]} /></Field><Field label="Search"><SearchInput value={o} onChange={l} placeholder="Name, company, title" /></Field></FilterBar>{d && <div className="mb-4 flex items-center gap-2 rounded-xl bg-success-soft px-4 py-2.5 text-sm" role="status"><CircleCheckIcon size={15} className="shrink-0 text-success" />{d}</div>}<DataTable id="li-leads" rows={v} cols={y} selectable={true} initialSort={{
      key: "name",
      dir: "asc"
    }} bulk={(x, b) => {
      const g = io.filter(w => x.includes(w.id));
      return <React.Fragment><button className="btn h-8 !py-0 !text-[13px]" onClick={() => {
          u(g);
          b();
        }}><ListPlusIcon size={13} />Save to list</button><button className="btn-primary h-8 !py-0 !text-[13px]" onClick={() => m(g, b)} id="li-add-pipeline"><UserPlusIcon size={13} />Add to LinkedIn pipeline</button></React.Fragment>;
    }} />{c && <UL leads={c} defaults={{
      campaign: "LinkedIn outreach"
    }} onClose={() => u(null)} />}<Lh what="Leads" /></React.Fragment>;
}

export { LinkedInLeadsPage };
export default LinkedInLeadsPage;
