import React from "react";
import { useSearchParams } from "react-router-dom";
import { CalendarDays as CalendarDaysIcon, Linkedin as LinkedinIcon, ListPlus as ListPlusIcon, Mail as MailIcon, UserSearch as UserSearchIcon, X as XIcon } from "lucide-react";
import { Mh, UL } from "../../components/shared.jsx";
import { Badge as _Component9, DataTable as _Component48, EmptyState as Cr, Field, FilterBar, PageHeader, Section, Select, StatStrip } from "../../components/ui.jsx";
import { Gs, vs } from "../../data/seed.js";
import { E1, Hd, ND, uc, un, zt } from "../../lib/core.js";

const fz = e => [...un.upcomingEvents(), ...un.historicalEvents()].find(t => t.id === e);

function _Ne({
  leads: e,
  defaults: t,
  id: n
}) {
  const r = un.existingIndex();
  const a = Hd();
  const [s, o] = React.useState(new Set());
  React.useEffect(() => {
    let v = false;
    Promise.all(a.items.map(m => ND(m.id))).then(m => {
      if (!v) {
        o(new Set(m.flat().flatMap(E1)));
      }
    });
    return () => {
      v = true;
    };
  }, [a.items.map(v => v.id + v.count).join()]);
  const [l, c] = React.useState(null);
  const [u, d] = React.useState(true);
  const f = v => uc(v).some(m => r.has(m));
  const p = v => uc(v).some(m => s.has(m));
  const h = [{
    key: "name",
    label: "Name",
    sort: v => v.name,
    render: v => <div className="min-w-[150px] max-w-[240px]"><div className="font-medium truncate" title={v.name}>{v.name}</div><div className="text-xs text-sub truncate" title={v.title}>{v.title}</div></div>
  }, {
    key: "company",
    label: "Company",
    sort: v => v.company,
    render: v => <div className="whitespace-nowrap">{v.company}<div className="text-xs text-sub">{v.industry}</div></div>
  }, {
    key: "city",
    label: "Location",
    sort: v => v.city,
    render: v => <span className="whitespace-nowrap">{v.city}</span>
  }, {
    key: "email",
    label: "Business email",
    sort: v => v.emailStatus,
    render: v => v.email ? <span className="whitespace-nowrap text-xs"><span className="text-sub">{v.email}</span> <_Component9 tone={v.emailStatus === "verified" ? "good" : "warn"}>{v.emailStatus === "verified" ? "Verified" : "Unverified"}</_Component9></span> : <span className="text-xs text-sub">Not found</span>
  }, {
    key: "li",
    label: "LinkedIn",
    render: v => v.linkedin ? <span className="text-xs text-sub whitespace-nowrap">{v.linkedin.replace("linkedin.com/in/", "in/")}</span> : <span className="text-xs text-sub">—</span>
  }, {
    key: "from",
    label: "Collected from",
    sort: v => v.sourceLabel,
    render: v => <div className="text-xs whitespace-nowrap">{v.sourceLabel}<div className="text-sub">{zt(v.collectedAt)}</div></div>
  }, {
    key: "dup",
    label: "Status",
    sort: v => (f(v) ? 2 : 0) + (p(v) ? 1 : 0),
    render: v => <div className="flex flex-wrap gap-1">{f(v) && <_Component9 tone="warn">In database</_Component9>}{p(v) && <_Component9 tone="brand">On a list</_Component9>}{v.dnc && <_Component9 tone="bad">Do not contact</_Component9>}{!f(v) && !p(v) && !v.dnc && <_Component9 tone="good">New</_Component9>}</div>
  }];
  return <React.Fragment><_Component48 id={n} rows={e} cols={h} selectable={true} search={v => `${v.name} ${v.company} ${v.title} ${v.email ?? ""}`} searchPlaceholder="Search name, company, title" initialSort={{
      key: "dup",
      dir: "asc"
    }} toolbar={<label className="flex items-center gap-1.5 text-xs text-sub"><input type="checkbox" checked={u} onChange={v => d(v.target.checked)} />Skip existing contacts when saving</label>} bulk={(v, m) => {
      const y = e.filter(b => v.includes(b.id));
      const x = y.filter(b => !b.dnc && (!u || !f(b) && !p(b)));
      return <React.Fragment><span className="text-xs text-sub">{y.length - x.length > 0 ? `${y.length - x.length} existing or do-not-contact will be skipped` : "All new"}</span><button className="btn-primary !py-1 !text-xs" disabled={!x.length} onClick={() => {
          c(x);
          m();
        }} id="add-to-list"><ListPlusIcon size={13} />Add {x.length} to a list</button></React.Fragment>;
    }} empty={<Cr icon={UserSearchIcon} title="No leads match">Widen the filters, or pick different events.</Cr>} />{l && <UL leads={l} defaults={t} onClose={() => c(null)} />}</React.Fragment>;
}

function IcpLeadsPage() {
  var _;
  const [e] = useSearchParams();
  const t = (e.get("events") ?? "").split(",").filter(Boolean);
  const [n, r] = React.useState(t);
  const [a, s] = React.useState(e.get("city") ?? "all");
  const [o, l] = React.useState("all");
  const [c, u] = React.useState("");
  const [d, f] = React.useState("");
  const [p, h] = React.useState(false);
  const [v, m] = React.useState(false);
  const [y, x] = React.useState("");
  const b = n.map(fz).filter(Boolean);
  const g = React.useMemo(() => un.discoverLeads({
    eventIds: n,
    city: a === "all" ? undefined : a,
    industry: o === "all" ? undefined : o,
    title: c,
    company: d,
    hasEmail: p,
    hasLinkedin: v
  }), [n.join(), a, o, c, d, p, v]);
  const w = un.existingIndex();
  const k = g.filter(j => uc(j).some(T => w.has(T))).length;
  const N = [...un.upcomingEvents(), ...un.historicalEvents().filter(j => !j.own)].filter(j => (a === "all" || j.city === a) && !n.includes(j.id));
  const S = {
    event: b.length === 1 ? b[0].name : undefined,
    location: a !== "all" ? a : (_ = b[0]) == null ? undefined : _.city,
    industry: o !== "all" ? o : undefined
  };
  const active = a !== "all" || o !== "all" || !!c || !!d || p || v;
  const clear = () => {
    s("all");
    l("all");
    u("");
    f("");
    h(false);
    m(false);
  };
  return <React.Fragment>
    <PageHeader title="Lead Discovery" sub="Search people by event or location, filter by industry, title and company, and find their LinkedIn and business email." />

    <StatStrip prov="sample" items={[
      { label: "Leads found", value: g.length.toLocaleString() },
      { label: "With business email", value: g.filter(j => j.email).length.toLocaleString(), hint: `${g.filter(j => j.emailStatus === "verified").length} verified` },
      { label: "With LinkedIn", value: g.filter(j => j.linkedin).length.toLocaleString() },
      { label: "Already in database", value: k.toLocaleString(), tone: k ? "warn" : undefined, hint: "flagged, skipped on save" },
      { label: "New contacts", value: (g.length - k).toLocaleString(), tone: "good" }
    ]} />

    <FilterBar onClear={clear} active={active}>
      <Field label="Location"><Select label="Location" value={a} onChange={s} options={[{ value: "all", label: "All locations" }, ...Gs]} /></Field>
      <Field label="Industry"><Select label="Industry" value={o} onChange={l} options={[{ value: "all", label: "All industries" }, ...vs]} /></Field>
      <Field label="Title"><input className="ctl w-40" placeholder="e.g. founder" value={c} onChange={j => u(j.target.value)} aria-label="Title" /></Field>
      <Field label="Company"><input className="ctl w-40" placeholder="Company name" value={d} onChange={j => f(j.target.value)} aria-label="Company" /></Field>
      <Field label="Must have">
        <div className="h-9 flex items-center gap-4 text-sm">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={p} onChange={j => h(j.target.checked)} /><MailIcon size={13} className="text-sub" />Email</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={v} onChange={j => m(j.target.checked)} /><LinkedinIcon size={13} className="text-sub" />LinkedIn</label>
        </div>
      </Field>
      <div className="basis-full flex flex-wrap items-center gap-1.5 pt-3 border-t border-line">
        <span className="text-xs font-medium text-sub mr-1">Events</span>
        {b.map(j => <span className="chip border-accent/30 bg-accent/10 text-accent !py-1 max-w-full" key={j.id}>
          <CalendarDaysIcon size={11} className="shrink-0" /><span className="truncate" title={`${j.name} · ${j.city}`}>{j.name} · {j.city}</span>
          <button type="button" onClick={() => r(T => T.filter(E => E !== j.id))} aria-label={`Remove ${j.name}`} className="ml-0.5 hover:text-ink"><XIcon size={12} /></button>
        </span>)}
        {!b.length && <span className="text-xs text-sub">{a === "all" ? "None selected: showing people from recent events in every city" : `All events in ${a}`}</span>}
        <select className="ctl !h-7 !text-xs" value={y} onChange={j => {
          if (j.target.value) {
            r(T => [...T, j.target.value]);
          }
          x("");
        }} aria-label="Add event"><option value="">+ Add event</option>{N.slice(0, 80).map(j => <option value={j.id} key={j.id}>{j.name} · {j.city} · {j.date}</option>)}</select>
      </div>
    </FilterBar>

    <Section title="Leads" sub="Select people to save them to a list. Existing contacts and do-not-contact people are flagged.">
      <_Ne id="leads-table" leads={g} defaults={S} />
    </Section>
    <Mh />
  </React.Fragment>;
}

export { IcpLeadsPage };
export default IcpLeadsPage;
