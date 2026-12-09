import React from "react";
import { RefreshCw as RefreshCwIcon } from "lucide-react";
import { Badge as _Component9, DataTable, PageHeader as Je, ProvBadge as _Component3, StatStrip } from "../../components/ui.jsx";

const Eme = [{
  name: "Luma",
  what: "Registrations from email links (attribution)",
  sync: "Poll 5 min",
  last: "4 min ago",
  status: "Connected",
  items: "65 events"
}, {
  name: "Instantly",
  what: "Campaigns, replies, accounts",
  sync: "Webhooks",
  last: "live",
  status: "Connected",
  items: "8 campaigns · 111 inboxes"
}, {
  name: "Notion",
  what: "Outbound HQ, tasks, plays, objectives",
  sync: "Poll 15 min",
  last: "12 min ago",
  status: "Connected",
  items: "6 databases"
}, {
  name: "Slack",
  what: "Decisions, requests, handoffs",
  sync: "Events API",
  last: "live",
  status: "Connected",
  items: "10 channels"
}, {
  name: "Google Drive / Docs / Sheets",
  what: "Lead lists, ICP docs, copy docs",
  sync: "Poll 30 min",
  last: "20 min ago",
  status: "Connected",
  items: "14 key docs"
}, {
  name: "Gmail",
  what: "Team email and lead replies",
  sync: "Push",
  last: "live",
  status: "Connected",
  items: "team inboxes"
}, {
  name: "Data Moon",
  what: "Founder & VC-intent lead lists",
  sync: "Recurring export",
  last: "—",
  status: "Blocked · no API",
  items: "—"
}];

const statusTone = status => status === "Connected" ? "good" : status === "Planned" ? "neutral" : "bad";

const COLS = [{
  key: "name", label: "Source", sort: e => e.name, render: e => <span className="font-medium whitespace-nowrap">{e.name}</span>
}, {
  key: "what", label: "What it provides", render: e => <span className="text-sub">{e.what}</span>
}, {
  key: "sync", label: "Sync", sort: e => e.sync, render: e => <span className="whitespace-nowrap">{e.sync}</span>
}, {
  key: "last", label: "Last sync", render: e => <span className="whitespace-nowrap">{e.last}</span>
}, {
  key: "items", label: "Volume", render: e => <span className="whitespace-nowrap">{e.items}</span>
}, {
  key: "status", label: "Status", sort: e => ["Connected", "Planned"].indexOf(e.status) === -1 ? 0 : ["Connected", "Planned"].indexOf(e.status) + 1, render: e => <_Component9 tone={statusTone(e.status)}>{e.status}</_Component9>
}];

function IntegrationsSettingsPage() {
  const rows = Eme.map(e => ({ ...e, id: e.name }));
  const connected = Eme.filter(e => e.status === "Connected").length;
  const planned = Eme.filter(e => e.status === "Planned").length;
  return <React.Fragment>
    <Je title="Integrations" sub="Every connected system and data source. Everything the Brain learns from. Raw items keep a link to their source; entities are extracted into the graph; low-confidence facts go to a verification queue." actions={<button className="btn"><RefreshCwIcon size={14} />Reconcile now</button>} />
    <StatStrip prov="sample" items={[
      { label: "Sources", value: Eme.length },
      { label: "Connected", value: connected, tone: "good" },
      { label: "Planned", value: planned },
      { label: "Blocked or needs access", value: Eme.length - connected - planned, tone: Eme.length - connected - planned ? "bad" : undefined }
    ]} />
    <DataTable id="integrations" rows={rows} cols={COLS} search={e => `${e.name} ${e.what}`} searchPlaceholder="Search sources…" />
    <p className="text-xs text-sub mt-3 flex items-center gap-1.5">Sync status is illustrative in the prototype <_Component3 prov="sample" compact={true} />. Excluded from ingestion: “F&F Training” (contains credentials) — secret scanner active.</p>
  </React.Fragment>;
}

export { IntegrationsSettingsPage };
export default IntegrationsSettingsPage;
