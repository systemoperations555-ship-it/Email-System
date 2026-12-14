import React from "react";
import { Database as DatabaseIcon, LogOut as LogOutIcon, Moon as MoonIcon, Sun as SunIcon } from "lucide-react";
import { useAuth } from "../../components/AuthGate.jsx";
import { Badge as _Component9, PageHeader as Je, Panel as _Component19, Segmented, SettingRow as _Component45 } from "../../components/ui.jsx";
import { Ac, Yj } from "../../lib/core.js";

function IB() {
  const [e, t] = React.useState(null);
  React.useEffect(() => {
    Ac().then(t);
  }, []);
  return e;
}

function SettingsPage() {
  const {
    theme: e,
    toggle: t
  } = Yj();
  const n = IB();
  const { user, signOut } = useAuth();
  return <React.Fragment><Je title="General" sub="How the workspace looks and where your work is saved." /><div className="space-y-5 max-w-3xl"><_Component19 title="Appearance"><_Component45 label="Theme" hint="White by default; dark is available for low light."><Segmented label="Theme" value={e} onChange={r => e !== r && t()} options={[{ value: "light", label: <><SunIcon size={14} />Light</> }, { value: "dark", label: <><MoonIcon size={14} />Dark</> }]} /></_Component45></_Component19><_Component19 title="Data"><_Component45 label="Where your work is saved" hint="Drafts, approvals, pipeline, lists and settings."><span className="inline-flex items-center gap-1.5 text-sm"><DatabaseIcon size={14} className="text-sub" />{n === "db" ? "Shared team database" : n === "local" ? "This browser (local preview)" : "Checking…"}</span></_Component45><_Component45 label="Sending" hint="Nothing is ever sent automatically. Blasts, replies and campaigns need a person."><_Component9 tone="good">Human approval on</_Component9></_Component45></_Component19>{user && <_Component19 title="Account"><_Component45 label="Signed in as" hint="Team accounts are managed in Supabase (Authentication and the app_members list)."><span className="inline-flex flex-wrap items-center gap-2 text-sm"><span className="break-all">{user.email}</span><button type="button" className="btn !py-1 !text-xs" onClick={() => signOut()}><LogOutIcon size={12} />Sign out</button></span></_Component45></_Component19>}</div></React.Fragment>;
}

export { SettingsPage };
export default SettingsPage;
