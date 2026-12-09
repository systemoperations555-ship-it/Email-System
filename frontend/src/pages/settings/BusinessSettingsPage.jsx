import React from "react";
import { CircleCheck as CircleCheckIcon, Save as SaveIcon } from "lucide-react";
import { Badge as _Component9, FormField as _Component43, PageHeader as Je, Panel as _Component19, Section, SettingRow as _Component45, Switch as _Component47 } from "../../components/ui.jsx";
import { mt, wP } from "../../lib/core.js";

const nz = e => mt("appSettings", "business", e);

const Hc = e => `$${e >= 1000000 ? `${e / 1000000}M` : e >= 1000 ? `${e / 1000}k` : e}`;

function BusinessSettingsPage() {
  const {
    settings: e,
    saved: t
  } = wP();
  const [n, r] = React.useState(null);
  const [a, s] = React.useState(false);
  const o = n ?? e;
  const l = (d, f) => {
    r({
      ...o,
      [d]: f
    });
    s(false);
  };
  const c = (d, f, p) => <_Component43 label={f} hint={p}><input type="number" className="input" value={o[d]} onChange={h => l(d, Number(h.target.value))} /></_Component43>;
  const u = (d, f, p) => <_Component43 label={f} hint={p}><textarea className="input min-h-[70px]" value={o[d].join(", ")} onChange={h => l(d, h.target.value.split(",").map(v => v.trim()).filter(Boolean))} /></_Component43>;
  return <React.Fragment><Je title="Business Settings" sub="The business profile and the rules every email agent follows: who to target, how often to contact them, and compliance." actions={<button className="btn-primary" disabled={!n} onClick={async () => {
      await nz(o);
      r(null);
      s(true);
    }} id="save-business">{a ? <CircleCheckIcon size={15} /> : <SaveIcon size={15} />}{a ? "Saved" : "Save changes"}</button>} /><Section title="Profile and approvals"><div className="grid gap-4 xl:grid-cols-2 items-start"><_Component19 title="Business profile" sub={t ? "Saved for the team" : "Defaults (not changed yet)"}><div className="space-y-3"><_Component43 label="Business name"><input className="input" value={o.name} onChange={d => l("name", d.target.value)} /></_Component43>{u("cities", "Cities", "Comma separated")}<div className="grid grid-cols-2 gap-3">{c("defaultRegTarget", "Registration target per VCRP")}{c("defaultApprovedTarget", "Approved founders target")}</div><_Component43 label="Time zone"><input className="input" value={o.timezone} onChange={d => l("timezone", d.target.value)} /></_Component43></div></_Component19><_Component19 title="Approval criteria (tier model)" sub="Used to explain each guest decision. Change them and every breakdown updates."><div className="grid grid-cols-2 gap-3">{c("bullseyeRevenueMin", "Bullseye revenue from", Hc(o.bullseyeRevenueMin))}{c("bullseyeRevenueMax", "Bullseye revenue to", Hc(o.bullseyeRevenueMax))}{c("bullseyeRaisedMin", "Bullseye raised from", Hc(o.bullseyeRaisedMin))}{c("bullseyeRaisedMax", "Bullseye raised to", Hc(o.bullseyeRaisedMax))}{c("minRevenue", "Minimum revenue", `Below ${Hc(o.minRevenue)} and below the minimum raised is too early`)}{c("minRaised", "Minimum raised", Hc(o.minRaised))}</div><div className="mt-3"><_Component45 label="Allow service businesses" hint="Agencies and consultancies are not product companies."><_Component47 label="Allow service businesses" on={o.allowServiceBusinesses} onChange={d => l("allowServiceBusinesses", d)} /></_Component45><_Component45 label="Require a LinkedIn profile"><_Component47 label="Require LinkedIn" on={o.requireLinkedIn} onChange={d => l("requireLinkedIn", d)} /></_Component45><_Component45 label="Require a company website"><_Component47 label="Require website" on={o.requireWebsite} onChange={d => l("requireWebsite", d)} /></_Component45></div></_Component19></div></Section><Section title="Rules"><div className="grid gap-4 xl:grid-cols-2 items-start"><_Component19 title="Sponsor and blacklist rules"><div className="space-y-3">{u("competitorsOfPartners", "Competitors of annual partners", "Their staff are waitlisted or declined (e.g. TriNet vs Listo).")}{u("blacklist", "Blacklist (company or email domain)", "Always declined.")}</div></_Component19><_Component19 title="Contact caps"><div className="grid grid-cols-2 gap-3">{c("touchesPerDay", "Max touches per person / day")}{c("touchesPerWeek", "Max touches per person / week")}</div><div className="mt-2"><_Component45 label="Never contact registrants (any Luma status)"><_Component9 tone="good">On</_Component9></_Component45></div></_Component19><_Component19 title="Playbook rules (versioned)" flush><ul className="divide-y divide-line">{["Approval Q1–Q6 · v7", "Tier model · now set above", "Never touch approved guests · v2 (4 Nov)", "Competitor rule · v1 (25 Nov)", "E-com: exclude past e-com attendees", "Warm registrants re-invited on every VCRP, never on e-com"].map(d => <li className="px-5 py-2.5 text-sm" key={d}>{d}</li>)}</ul></_Component19><_Component19 title="Compliance"><_Component45 label="Unsubscribe header on cold campaigns"><_Component9 tone="bad">Off on 8/8</_Component9></_Component45><_Component45 label="Physical address in footer"><_Component9 tone="warn">Check</_Component9></_Component45><_Component45 label="Secret scanner at ingestion"><_Component9 tone="good">On</_Component9></_Component45><_Component45 label="Audit log for agent actions"><_Component9 tone="good">On</_Component9></_Component45></_Component19></div></Section></React.Fragment>;
}

export { BusinessSettingsPage };
export default BusinessSettingsPage;
