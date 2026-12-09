import React from "react";
import { PageHeader as Je, Panel as _Component19, SettingRow as _Component45, Switch as _Component47 } from "../../components/ui.jsx";
import { jP } from "../../lib/core.js";

function NotificationSettingsPage() {
  const [e, t] = jP();
  const n = (r, a) => t({
    ...e,
    [r]: a
  });
  return <React.Fragment><Je title="Notifications" sub="What appears in the bell at the top right. Saved for you in this browser." /><div className="space-y-5 max-w-3xl"><_Component19 title="Show in the bell"><_Component45 label="Email follow-ups" hint="Overdue or due soon in Email Outreach → Follow-Ups"><_Component47 label="Email follow-ups" on={e.followups} onChange={r => n("followups", r)} /></_Component45><_Component45 label="Approvals" hint="Reply drafts and campaign drafts waiting for review"><_Component47 label="Approvals" on={e.approvals} onChange={r => n("approvals", r)} /></_Component45></_Component19><_Component19 title="Timing"><_Component45 label="Treat as due within" hint="Follow-ups due inside this window count as needing you."><select className="ctl" value={e.dueWindowHours} onChange={r => n("dueWindowHours", Number(r.target.value))} aria-label="Due window">{[4, 12, 24, 48].map(r => <option value={r} key={r}>{r} hours</option>)}</select></_Component45><_Component45 label="Pop-up on load" hint="A small toast once per session when something new is due."><_Component47 label="Pop-up" on={e.toast} onChange={r => n("toast", r)} /></_Component45></_Component19><p className="text-xs text-sub">A daily Slack or email digest needs a scheduled task; ask Claude to set one up.</p></div></React.Fragment>;
}

export { NotificationSettingsPage };
export default NotificationSettingsPage;
