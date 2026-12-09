import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ListChecks, ListPlus } from "lucide-react";
import { DataTable, EmptyState, PageHeader, Section, Segmented, StatStrip } from "../../components/ui.jsx";
import { Bt, Hd, zt } from "../../lib/core.js";

const GROUP_OPTIONS = [
  { value: "none", label: "No grouping" },
  { value: "event", label: "Event" },
  { value: "location", label: "Location" },
  { value: "industry", label: "Industry" },
  { value: "campaign", label: "Campaign" }
];

function IcpListsPage() {
  const navigate = useNavigate();
  const { items, loading, error } = Hd();
  const [groupBy, setGroupBy] = React.useState("none");

  const cols = [{
    key: "name",
    label: "List",
    sort: l => l.name,
    render: l => <div className="min-w-[180px] max-w-[360px]">
      <div className="font-medium truncate" title={l.name}>{l.name}</div>
      <div className="flex flex-wrap gap-1 mt-1">{Object.entries(l.tags ?? {}).filter(([, v]) => v).map(([k, v]) => <span className="chip border-line text-sub" key={k}>{k}: {v}</span>)}</div>
    </div>
  }, {
    key: "count", label: "Contacts", align: "right", sort: l => l.count, render: l => l.count.toLocaleString()
  }, {
    key: "email", label: "Email", align: "right", sort: l => l.coverage?.email ?? 0, render: l => `${Bt(l.coverage?.email ?? 0, l.count)}%`
  }, {
    key: "li", label: "LinkedIn", align: "right", sort: l => l.coverage?.linkedin ?? 0, render: l => `${Bt(l.coverage?.linkedin ?? 0, l.count)}%`
  }, {
    key: "src",
    label: "Collected from",
    render: l => <span className="text-xs text-sub">{(l.sources ?? []).slice(0, 2).map(s => s.label).join(", ")}{(l.sources ?? []).length > 2 ? ` +${l.sources.length - 2}` : ""}</span>
  }, {
    key: "by",
    label: "Created",
    sort: l => l.createdAt,
    render: l => <div className="text-xs whitespace-nowrap">{zt(l.createdAt)}<div className="text-sub">{l.createdBy}</div></div>
  }];

  const groups = groupBy === "none"
    ? [{ key: "", items }]
    : Array.from(new Set(items.map(l => l.tags?.[groupBy] ?? "Untagged"))).map(key => ({
      key,
      items: items.filter(l => (l.tags?.[groupBy] ?? "Untagged") === key)
    }));

  const table = rows => <DataTable
    id="lists-table"
    rows={rows}
    cols={cols}
    loading={loading}
    error={error}
    onRow={l => navigate(`/icp/lists/${l.id}`)}
    search={l => `${l.name} ${Object.values(l.tags ?? {}).join(" ")}`}
    searchPlaceholder="Search lists…"
    initialSort={{ key: "by", dir: "desc" }}
    empty={<EmptyState icon={ListChecks} title="No saved lists yet" action={<Link to="/icp" className="btn-primary"><ListPlus size={15} />Build your first list</Link>}>Find leads in Lead Discovery, select them, and save them to a list.</EmptyState>}
  />;

  return <React.Fragment>
    <PageHeader title="Saved Lists" sub="Lists the team has built. Each keeps where its contacts came from, and can be exported or used in a campaign." actions={<Link to="/icp" className="btn-primary"><ListPlus size={15} />Build a list</Link>} />

    <StatStrip items={[
      { label: "Saved lists", value: items.length },
      { label: "Contacts on lists", value: items.reduce((s, l) => s + l.count, 0).toLocaleString() },
      { label: "With email", value: items.reduce((s, l) => s + (l.coverage?.email ?? 0), 0).toLocaleString() },
      { label: "With LinkedIn", value: items.reduce((s, l) => s + (l.coverage?.linkedin ?? 0), 0).toLocaleString() }
    ]} />

    <Section title="Lists" sub="Click a list to review, dedupe and export it." action={<Segmented label="Organise by" value={groupBy} onChange={setGroupBy} options={GROUP_OPTIONS} />}>
      {groupBy === "none" || !items.length ? table(items) : (
        <div className="space-y-6">
          {groups.map(g => (
            <div key={g.key}>
              <h3 className="panel-title mb-2">{g.key} <span className="text-sub font-normal num">{g.items.length}</span></h3>
              {table(g.items)}
            </div>
          ))}
        </div>
      )}
    </Section>
  </React.Fragment>;
}

export { IcpListsPage };
export default IcpListsPage;
