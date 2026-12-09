import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft as ArrowLeftIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, Download as DownloadIcon, Info as InfoIcon, LoaderCircle as LoaderCircleIcon, Sparkles as SparklesIcon, Trash2 as Trash2Icon, TriangleAlert as TriangleAlertIcon } from "lucide-react";
import { ConfirmDialog as Br, DataTable as _Component48, EmptyState as Cr, PageHeader as Je, Panel, ProvBadge as _Component3, StatStrip as Ft } from "../../components/ui.jsx";
import { jD } from "../../data/seed.js";
import { Bt, E1, Hd, Ip, Ku, ND, Og, dn, kn, mP, mt, qu, uN, un, zt } from "../../lib/core.js";

async function ame(e, t, n, r) {
  const a = await Og("listContacts", "listId", e.id);
  for (const s of a) {
    await qu("listContacts", s.id);
  }
  await Ku("listContacts", "listId", e.id, t);
  await mt("lists", e.id, {
    ...e,
    ...uN(t),
    history: [...(e.history ?? []), {
      at: new Date().toISOString(),
      by: n,
      text: r
    }]
  });
}

async function sme(e) {
  const t = await Og("listContacts", "listId", e);
  for (const n of t) {
    await qu("listContacts", n.id);
  }
  await qu("lists", e);
}

function ime(e, t) {
  const n = [...jD];
  const r = [n.join(","), ...t.map(a => n.map(s => `"${String(a[s] ?? "").replace(/"/g, "\"\"")}"`).join(","))].join(`
`);
  return mP(`${e.replace(/[^\w-]+/g, "-").toLowerCase() || "list"}.csv`, r);
}

function IcpListDetailPage() {
  var x;
  var b;
  var g;
  const {
    id: e
  } = useParams();
  const t = useNavigate();
  const n = kn();
  const {
    items: r,
    loading: a
  } = Hd();
  const s = r.find(w => w.id === e);
  const [o, l] = React.useState(null);
  const [c, u] = React.useState("");
  const [d, f] = React.useState("");
  React.useEffect(() => {
    if (e) {
      ND(e).then(l);
    }
  }, [e, s == null ? undefined : s.count]);
  if (!s) {
    if (a) {
      return <div className="py-10 text-center text-sub"><LoaderCircleIcon className="animate-spin inline" size={16} /> Loading…</div>;
    } else {
      return <React.Fragment><Je title="Saved list" /><div className="card"><Cr icon={TriangleAlertIcon} title="List not found" action={<Link to="/icp/lists" className="btn">Back to Saved Lists</Link>}>It may have been deleted.</Cr></div></React.Fragment>;
    }
  }
  const p = un.existingIndex();
  const h = (o ?? []).filter(w => E1(w).some(k => p.has(k))).length;
  const v = o ? Ip(o).dropped : 0;
  const m = (o ?? []).map((w, k) => ({
    ...w,
    id: String(k)
  }));
  const y = [{
    key: "name",
    label: "Name",
    sort: w => w.name,
    render: w => <div className="min-w-[150px] max-w-[240px]"><div className="font-medium truncate" title={w.name}>{w.name}</div><div className="text-xs text-sub truncate" title={w.title}>{w.title}</div></div>
  }, {
    key: "company",
    label: "Company",
    sort: w => w.company,
    render: w => <span className="whitespace-nowrap">{w.company}</span>
  }, {
    key: "city",
    label: "Location",
    sort: w => w.city,
    render: w => w.city
  }, {
    key: "email",
    label: "Email",
    render: w => w.email ? <span className="text-xs whitespace-nowrap">{w.email} {w.emailStatus === "verified" && <CircleCheckIcon size={12} className="inline text-success" />}</span> : <span className="text-xs text-sub">—</span>
  }, {
    key: "li",
    label: "LinkedIn",
    render: w => <span className="text-xs text-sub whitespace-nowrap">{w.linkedin ? w.linkedin.replace("linkedin.com/in/", "in/") : "—"}</span>
  }, {
    key: "src",
    label: "Collected from",
    sort: w => w.sourceLabel,
    render: w => <div className="text-xs whitespace-nowrap">{w.sourceLabel}<div className="text-sub">{zt(w.collectedAt)}</div></div>
  }];
  const sources = s.sources ?? [];
  const history = [...(s.history ?? [])].reverse();
  return <React.Fragment>
    <Je title={s.name} sub={<span className="flex flex-wrap gap-1.5 items-center">{Object.entries(s.tags ?? {}).filter(([, w]) => w).map(([w, k]) => <span className="chip border-line" key={w}>{w}: {k}</span>)}<span className="text-xs">Created {dn(s.createdAt)} by {s.createdBy}</span>{s.sample && <_Component3 prov="sample" />}</span>} actions={<React.Fragment>
      <Link to="/icp/lists" className="btn"><ArrowLeftIcon size={14} />Saved Lists</Link>
      <button className="btn" onClick={() => u("delete")}><Trash2Icon size={14} />Delete</button>
      <button className="btn" onClick={() => u("dedupe")} disabled={!v} title={v ? undefined : "No duplicates on this list"}><CopyIcon size={14} />Remove duplicates{v ? ` (${v})` : ""}</button>
      <button className="btn" onClick={() => o && ime(s.name, o)} disabled={o == null || !o.length} id="export-list"><DownloadIcon size={14} />Export CSV</button>
      <button className="btn-primary" onClick={() => t(`/outreach/assistant?list=${s.id}`)}><SparklesIcon size={14} />Use in campaign</button>
    </React.Fragment>} />

    <Ft items={[{
      label: "Contacts",
      value: s.count.toLocaleString()
    }, {
      label: "With email",
      value: `${Bt(((x = s.coverage) == null ? undefined : x.email) ?? 0, s.count)}%`,
      hint: `${((b = s.coverage) == null ? undefined : b.verified) ?? 0} verified`
    }, {
      label: "With LinkedIn",
      value: `${Bt(((g = s.coverage) == null ? undefined : g.linkedin) ?? 0, s.count)}%`
    }, {
      label: "Duplicates on list",
      value: v,
      tone: v ? "warn" : "good"
    }, {
      label: "Also in database",
      value: h,
      hint: "already known contacts"
    }]} />

    {d && <p className="mb-4 inline-flex items-center gap-1.5 rounded-[10px] bg-success-soft text-success px-3 py-2 text-sm" role="status"><CircleCheckIcon size={14} />{d}</p>}

    <div className="grid gap-4 lg:grid-cols-[1fr_300px] items-start">
      <_Component48 rows={m} cols={y} loading={!o} search={w => `${w.name} ${w.company} ${w.email}`} searchPlaceholder="Search contacts…" initialSort={{
        key: "name",
        dir: "asc"
      }} empty={<Cr title="No contacts on this list">Add leads from Lead Discovery.</Cr>} />
      <div className="space-y-4">
        <Panel title="Collected from" flush>
          {sources.length ? <ul className="divide-y divide-line">{sources.map(w => <li className="flex justify-between gap-3 text-sm px-5 py-2.5" key={w.label}><span className="truncate" title={w.label}>{w.label}</span><span className="num text-sub">{w.count}</span></li>)}</ul> : <p className="px-5 pb-4 text-sm text-sub">No sources recorded.</p>}
        </Panel>
        <Panel title="History" flush>
          {history.length ? <ol className="divide-y divide-line">{history.map((w, k) => <li className="text-sm px-5 py-2.5" key={k}>{w.text}<div className="text-xs text-sub mt-0.5">{w.by} · {dn(w.at)}</div></li>)}</ol> : <p className="px-5 pb-4 text-sm text-sub">No changes yet.</p>}
        </Panel>
      </div>
    </div>
    {c === "dedupe" && <Br title={`Remove ${v} duplicates?`} body="Keeps the first record for each email or LinkedIn profile." confirm="Remove duplicates" onCancel={() => u("")} onConfirm={async () => {
      const {
        kept: w,
        dropped: k
      } = Ip(o ?? []);
      await ame(s, w, n, `Removed ${k} duplicates`);
      u("");
      f(`Removed ${k} duplicates.`);
    }} />}{c === "delete" && <Br title="Delete this list?" body="The list and its contacts are removed for everyone. This cannot be undone." confirm="Delete" danger={true} onCancel={() => u("")} onConfirm={async () => {
      await sme(s.id);
      t("/icp/lists");
    }} />}</React.Fragment>;
}

export { IcpListDetailPage };
export default IcpListDetailPage;
