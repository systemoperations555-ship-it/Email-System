import React from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CalendarCheck, Database, Linkedin, MailCheck, UserCheck } from "lucide-react";
import { Mh } from "../../components/shared.jsx";
import { MetricCard, MetricGrid, PageHeader as Zd, Panel as _Component19, Section } from "../../components/ui.jsx";
import { Bt, Ds, un } from "../../lib/core.js";

function IcpDatabasePage() {
  const e = Ds();
  const t = un.databaseStats();
  return <React.Fragment><Zd title="Database Overview" sub="The contacts we already have: how many, how reachable, and where they came from." /><MetricGrid cols={5}>
    <MetricCard icon={Database} label="Total contacts" value={t.total.toLocaleString()} prov="sample" />
    <MetricCard icon={MailCheck} label="Verified emails" value={t.verified.toLocaleString()} hint={`${Bt(t.verified, t.total)}% of contacts`} />
    <MetricCard icon={Linkedin} label="LinkedIn profiles" value={t.linkedin.toLocaleString()} hint={`${Bt(t.linkedin, t.total)}% of contacts`} />
    <MetricCard icon={CalendarCheck} label="From past events" value={t.fromEvents.toLocaleString()} hint={`${Bt(t.fromEvents, t.total)}% of contacts`} />
    <MetricCard icon={UserCheck} label="Available for outreach" value={t.available.toLocaleString()} tone="good" hint="Excludes DNC and F&F registrants" />
  </MetricGrid><Section title="Breakdown"><div className="grid gap-4 lg:grid-cols-2"><_Component19 title="Contacts by location" sub="Total and verified email"><div className="h-72"><ResponsiveContainer><BarChart data={t.byLocation.map(n => ({
              name: n.name.replace("Salt Lake City", "SLC").replace("San Francisco", "SF").replace("Los Angeles", "LA"),
              Contacts: n.count,
              Verified: n.verified
            }))} margin={{
              left: -10,
              right: 8,
              top: 8
            }}><CartesianGrid stroke={e.grid} vertical={false} /><XAxis dataKey="name" {...e.axis} /><YAxis {...e.axis} /><Tooltip {...e.tooltip} /><Legend wrapperStyle={{
                fontSize: 12
              }} /><Bar isAnimationActive={false} dataKey="Contacts" fill={e.s1} radius={[3, 3, 0, 0]} /><Bar isAnimationActive={false} dataKey="Verified" fill={e.s3} radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></_Component19><_Component19 title="Contacts by industry"><div className="h-72"><ResponsiveContainer><BarChart data={t.byIndustry} layout="vertical" margin={{
              left: 40,
              right: 16
            }}><CartesianGrid stroke={e.grid} horizontal={false} /><XAxis type="number" {...e.axis} /><YAxis type="category" dataKey="name" {...e.axis} width={100} /><Tooltip {...e.tooltip} /><Bar isAnimationActive={false} dataKey="count" name="Contacts" fill={e.s1} radius={[0, 4, 4, 0]} barSize={14} /></BarChart></ResponsiveContainer></div></_Component19><_Component19 title="Where contacts came from" flush><ul className="divide-y divide-line">{t.bySource.map(n => <li className="px-5 py-2.5 flex items-center gap-3 text-sm" key={n.name}><span className="flex-1 min-w-0 truncate" title={n.name}>{n.name}</span><div className="w-32 sm:w-40 h-1.5 rounded-full bg-muted overflow-hidden shrink-0"><div className="h-full rounded-full bg-accent" style={{
                width: `${Bt(n.count, t.total)}%`
              }} /></div><span className="num w-14 text-right">{n.count.toLocaleString()}</span></li>)}</ul></_Component19><_Component19 title="Reachability by location" sub="Share with a verified email or LinkedIn" flush><div className="overflow-x-auto scroll-thin"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-sub border-y border-line bg-muted/60"><th className="h-9 px-5 font-medium">Location</th><th className="h-9 px-5 font-medium text-right">Contacts</th><th className="h-9 px-5 font-medium text-right">Verified</th><th className="h-9 px-5 font-medium text-right">Rate</th></tr></thead><tbody className="divide-y divide-line">{t.byLocation.map(n => <tr key={n.name}><td className="py-2.5 px-5">{n.name}</td><td className="py-2.5 px-5 text-right num">{n.count.toLocaleString()}</td><td className="py-2.5 px-5 text-right num">{n.verified.toLocaleString()}</td><td className="py-2.5 px-5 text-right num font-medium">{Bt(n.verified, n.count)}%</td></tr>)}</tbody></table></div></_Component19></div></Section><Mh /></React.Fragment>;
}

export { IcpDatabasePage };
export default IcpDatabasePage;
