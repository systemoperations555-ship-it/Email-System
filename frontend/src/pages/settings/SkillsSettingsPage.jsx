import React from "react";
import { Bot as BotIcon, Play as PlayIcon, Puzzle as PuzzleIcon, Search as SearchIcon } from "lucide-react";
import { Badge as _Component9, EmptyState, Field, FilterBar, KeyValues, PageHeader as Je, ProvBadge as _Component3, Select } from "../../components/ui.jsx";

const ALL_SKILLS = [{
  name: "ff-luma-approvals",
  area: "Approvals",
  desc: "Screens pending Luma guests into Approve, Waitlist, Patty review, Blacklist or Investor flag. Never touches approved guests.",
  agent: "Registration & Approval",
  trigger: "New registration",
  mode: "Agent playbook",
  last: "Today 08:20"
}, {
  name: "ff-luma-do-not-contact",
  area: "Founder Acquisition",
  desc: "Tags master-list rows for anyone already registered on Luma as do-not-contact, then posts the count to Slack.",
  agent: "Contact Governor",
  trigger: "Daily",
  mode: "Agent playbook",
  last: "Today 06:00"
}, {
  name: "ff-city-master-clean",
  area: "Data",
  desc: "Cleans a city master: merges NeverBounce, dedupes, removes invalids and registrants, marks campaigns, reports counts.",
  agent: "Data Hygiene",
  trigger: "Weekly or after new leads",
  mode: "Agent playbook",
  last: "Nov 24"
}, {
  name: "datamoon-founder-pull",
  area: "Founder Acquisition",
  desc: "Builds a city founder list from Data Moon founder-title and VC-intent audiences, cleaned and tiered.",
  agent: "List Builder",
  trigger: "Event created",
  mode: "Needs a person (Data Moon has no API)",
  last: "Nov 20"
}, {
  name: "crunchbase-datamoon-founder-enrich",
  area: "Founder Acquisition",
  desc: "Turns a Crunchbase export into a founder list via Data Moon, confirms founders, flags Luma guests.",
  agent: "List Builder",
  trigger: "On demand",
  mode: "Agent playbook",
  last: "Nov 11"
}, {
  name: "ecom-founder-list",
  area: "Founder Acquisition",
  desc: "Screens Store Leads exports, tiers stores, enriches with Data Moon and researches misses with Apify.",
  agent: "List Builder",
  trigger: "E-com event created",
  mode: "Paused (e-com deprioritised)",
  last: "Nov 17"
}, {
  name: "salesnav-one-list",
  area: "Founder Acquisition",
  desc: "Merges every Sales Nav scrape into one list per city with outreach status from Ulinc.",
  agent: "List Builder",
  trigger: "Weekly",
  mode: "Agent playbook",
  last: "Nov 22"
}, {
  name: "patty-sync",
  area: "Sponsor Success",
  desc: "Syncs registrations into the Airtable sponsor base with QC gates and a sponsor report.",
  agent: "Sponsor Success",
  trigger: "Every 2 hours in event window",
  mode: "Agent playbook",
  last: "Today 08:00"
}, {
  name: "patty-dashboards",
  area: "Sponsor Success",
  desc: "Builds the general and per-sponsor dashboards with a QC gate before publishing.",
  agent: "Sponsor Success",
  trigger: "After sync",
  mode: "Agent playbook",
  last: "Today 08:05"
}, {
  name: "patty-refresh",
  area: "Sponsor Success",
  desc: "Refreshes dashboards every 2 hours from 14 days before to 7 days after each event, with drift alerts.",
  agent: "Sponsor Success",
  trigger: "Schedule",
  mode: "Agent playbook",
  last: "Today 08:00"
}, {
  name: "patty-postevent",
  area: "Sponsor Success",
  desc: "Marks attendees from the check-in export and refreshes confirmed founders on sponsor dashboards.",
  agent: "Sponsor Success",
  trigger: "After each event",
  mode: "Agent playbook",
  last: "Nov 18"
}, {
  name: "ff-team-sync-tasks",
  area: "Team Ops",
  desc: "Turns the latest acquisition team sync in Fathom into per-person tasks in Notion and Slack.",
  agent: "Team Ops",
  trigger: "After the team sync",
  mode: "Agent playbook",
  last: "Yesterday 18:20"
}, {
  name: "morning-brief",
  area: "Reporting",
  desc: "Renders the morning brief: what is on the plate today and what the team owes.",
  agent: "Reporting",
  trigger: "Weekdays 7:30 MT",
  mode: "Agent playbook",
  last: "Today 07:30"
}, {
  name: "weekly-tasks-updater",
  area: "Team Ops",
  desc: "Refreshes the weekly task board across owners.",
  agent: "Team Ops",
  trigger: "Mondays",
  mode: "Agent playbook",
  last: "Nov 24"
}, {
  name: "post-writer",
  area: "Marketing",
  desc: "Writes LinkedIn posts in the house voice (shared Marketing Nerdy skill).",
  agent: "Marketing",
  trigger: "Content calendar",
  mode: "Human-triggered",
  last: "Nov 25"
}, {
  name: "hook-generator",
  area: "Marketing",
  desc: "Generates scroll-stopping LinkedIn hooks from the hook database.",
  agent: "Marketing",
  trigger: "Content calendar",
  mode: "Human-triggered",
  last: "Nov 25"
}];

/* Email-only app: skills run by the email agents. */
const EMAIL_SKILL_AGENTS = new Set(["Reporting"]);
const Z6 = ALL_SKILLS.filter(o => EMAIL_SKILL_AGENTS.has(o.agent));

function SkillsSettingsPage() {
  const [e, t] = React.useState("");
  const [n, r] = React.useState("All");
  const a = ["All", ...Array.from(new Set(Z6.map(o => o.area)))];
  const s = React.useMemo(() => Z6.filter(o => (n === "All" || o.area === n) && `${o.name} ${o.desc} ${o.agent}`.toLowerCase().includes(e.toLowerCase())), [e, n]);
  return <React.Fragment><Je title="Internal Skills" sub="The written SOPs your team already runs with Claude. Each becomes a versioned playbook an agent executes, so the rules live in one place and every run is logged." /><FilterBar onClear={() => { t(""); r("All"); }} active={!!e || n !== "All"} right={<span className="h-9 inline-flex items-center gap-1.5"><_Component3 prov="live" /><span className="text-xs text-sub">names and purposes · run times are sample</span></span>}><Field label="Search"><span className="relative"><SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" /><input id="skill-search" value={e} onChange={o => t(o.target.value)} placeholder="Find a skill" aria-label="Find a skill" className="ctl pl-8 w-56" /></span></Field><Field label="Area"><Select label="Area" value={n} onChange={r} options={a.map(o => ({ value: o, label: o === "All" ? `All areas (${Z6.length})` : `${o} (${Z6.filter(x => x.area === o).length})` }))} /></Field></FilterBar>{!s.length && <div className="card"><EmptyState icon={PuzzleIcon} title="No skills match">Try another search or area.</EmptyState></div>}<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{s.map(o => <div className="card p-5 flex flex-col min-w-0" key={o.name}><div className="flex items-start justify-between gap-2"><div className="flex items-center gap-2 min-w-0"><PuzzleIcon size={16} className="text-accent shrink-0" /><code className="text-sm font-semibold truncate" title={o.name}>{o.name}</code></div><_Component9>{o.area}</_Component9></div><p className="text-sm text-sub mt-2 flex-1">{o.desc}</p><KeyValues className="mt-4 pt-3 border-t border-line" items={[["Run by", <span className="inline-flex items-center gap-1"><BotIcon size={12} className="text-sub" />{o.agent}</span>], ["Trigger", o.trigger], ["Mode", o.mode], ["Last run", <span className="num">{o.last}</span>]]} /><div className="flex gap-1.5 mt-4"><button className="btn !py-1 !text-xs"><PlayIcon size={12} />Run now</button><button className="btn !py-1 !text-xs">View rules</button></div></div>)}</div></React.Fragment>;
}

export { SkillsSettingsPage };
export default SkillsSettingsPage;
