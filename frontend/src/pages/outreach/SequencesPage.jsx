import React from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import clsx from "clsx";
import { Plus as PlusIcon, Sparkles } from "lucide-react";
import { Badge, PageHeader, Panel, ProvBadge, Section } from "../../components/ui.jsx";
import { Ds, yr } from "../../lib/core.js";
import { CopyAnalysisDrawer } from "./CopyAnalysisDrawer.jsx";
import { DeliverabilityPage } from "./DeliverabilityPage.jsx";
import { SectionTabs, useTabParam } from "../sectionTabs.jsx";

const X6 = [{
  step: 1,
  subject: "Private Invite for {{firstName}}",
  frame: "Raising question + private room",
  delay: "Day 0",
  sent: 6120,
  reply: 1.9,
  positive: 0.9
}, {
  step: 2,
  subject: "Private Founder Event",
  frame: "Investor scarcity bump",
  delay: "+4 days",
  sent: 4980,
  reply: 1.4,
  positive: 0.6
}, {
  step: 3,
  subject: "VC Introduction {{firstName}}",
  frame: "“Finalising who we’ll meet”",
  delay: "+1 day",
  sent: 4110,
  reply: 1.7,
  positive: 0.8
}, {
  step: 4,
  subject: "Dec 7 in NYC / {{companyName}}",
  frame: "Date + company personalisation",
  delay: "+3 days",
  sent: 2650,
  reply: 1.2,
  positive: 0.4
}, {
  step: 5,
  subject: "Tonight in New York, {{firstName}}",
  frame: "Day-of urgency",
  delay: "Event day",
  sent: 0,
  reply: 0,
  positive: 0
}];

/*
  A/B experiments. `variants` holds the copy for each arm (step 1 email unless
  noted) so the Copy analysis drawer can score it; `metrics` holds the numeric
  reply rates behind the display strings. Copy is representative of what was
  sent; replace with the Instantly step bodies once they sync.
*/
const experiments = [{
  id: "subject-step1",
  name: "Step 1 subject: “Private Invite” vs “Are you raising right now?”",
  status: "Running",
  a: "1.9%",
  b: "2.4%",
  n: "1,840 / 1,812",
  lift: "+26%",
  conf: "81%",
  metrics: { label: "reply rate", A: { rate: 1.9, sent: 1840 }, B: { rate: 2.4, sent: 1812 }, confidence: 81 },
  context: { audience: "founders", city: "New York", date: "Monday, Dec 7" },
  variants: {
    A: {
      sender: "Jeff, Founders & Funders",
      subject: "Private Invite for {{firstName}}",
      body: `Hi {{firstName}},

I hope this email finds you well. My name is Jeff and I'm with Founders & Funders, where we host exclusive events that connect startup founders with top investors.

We'd like to personally invite you to our private VC Reverse Pitch in New York on Monday, Dec 7. At the event, 6 to 8 VCs pitch to a curated room of founders, which makes it a unique opportunity to build relationships with investors who are actively writing checks. It's free to attend, but seats are limited and every application is reviewed.

You can learn more and apply here: {{lumaLink}}. If you'd rather talk it through first, feel free to book a quick call with our team.

Best,
Jeff`,
    },
    B: {
      sender: "Jeff, Founders & Funders",
      subject: "Are you raising right now?",
      body: `Hi {{firstName}},

Are you raising right now? I ask because we're hosting a private VC Reverse Pitch in New York on Monday, Dec 7, and I think {{companyName}} could be a fit.

The format flips the usual pitch: 6 to 8 VCs pitch themselves to about 40 founders, then you get time with the ones that fit your round.

Seats are approved one by one. If you're raising in the next 6 months, reply "yes" and I'll send the application link.

Jeff`,
    },
  },
}, {
  id: "sender-nyc",
  name: "Sender identity: Jeff vs Ian on NYC",
  status: "Running",
  a: "2.1%",
  b: "1.8%",
  n: "2,200 / 2,180",
  lift: "−14%",
  conf: "64%",
  metrics: { label: "reply rate", A: { rate: 2.1, sent: 2200 }, B: { rate: 1.8, sent: 2180 }, confidence: 64 },
  context: { audience: "founders", city: "New York", date: "Monday, Dec 7" },
  variants: {
    A: {
      sender: "Jeff, partnerships at Founders & Funders",
      subject: "Are you raising right now?",
      body: `Hi {{firstName}},

Are you raising right now? I ask because we're hosting a private VC Reverse Pitch in New York on Monday, Dec 7.

6 to 8 VCs pitch themselves to a room of founders, then you meet the ones that fit your stage. Past rooms have included partners from seed and Series A funds.

If you're raising in the next 6 months, reply "yes" and I'll send the application link.

Jeff
Partnerships, Founders & Funders`,
    },
    B: {
      sender: "Ian, founder of Founders & Funders",
      subject: "Are you raising right now?",
      body: `Hi {{firstName}},

Are you raising right now? I run Founders & Funders, and we're hosting a private VC Reverse Pitch in New York on Monday, Dec 7.

I started these events because I was tired of founders chasing investors who were never going to write the check. So we flip it: 6 to 8 VCs pitch themselves to a room of founders, and you decide who is worth a follow-up.

If you're raising in the next 6 months, reply "yes" and I'll personally send you the application link.

Ian`,
    },
  },
}, {
  id: "investor-cta",
  name: "Investor CTA: “funding Seed or Series A?” vs thesis-first",
  status: "Planned",
  a: "—",
  b: "—",
  n: "—",
  lift: "—",
  conf: "—",
  metrics: null,
  context: { audience: "investors", city: "New York", date: "Monday, Dec 7" },
  variants: {
    A: {
      sender: "Ian, founder of Founders & Funders",
      subject: "Funding Seed or Series A right now?",
      body: `Hi {{firstName}},

Are you funding Seed or Series A right now? We're hosting a VC Reverse Pitch in New York on Monday, Dec 7, where 6 to 8 investors each get five minutes to pitch their fund to about 40 founders who are actively raising.

Founders are screened before they're approved, so the room is mostly B2B software and AI at pre-seed to Series A.

If you're writing checks this quarter, reply "yes" and I'll send the founder list and run of show.

Ian`,
    },
    B: {
      sender: "Ian, founder of Founders & Funders",
      subject: "{{fundName}} in front of 40 raising founders",
      body: `Hi {{firstName}},

We're putting together the investor lineup for our VC Reverse Pitch in New York on Monday, Dec 7, and {{fundName}}'s thesis on {{thesis}} stood out to us.

The way it works is that each investor gets five minutes to pitch their fund to a room of about 40 screened founders, followed by open conversations, and we keep the investor side small so every fund gets real time with the founders who match its focus.

You can see the event page and request a pitching slot here: {{lumaLink}}. Or grab 15 minutes on my calendar if it's easier to talk it through.

Ian`,
    },
  },
}, {
  id: "new-vs-old-copy",
  name: "New copy (10%+ reply) vs old copy",
  status: "Concluded",
  a: "2.0%",
  b: "10.4%",
  n: "900 / 100",
  lift: "+420%",
  conf: "99%",
  metrics: { label: "reply rate", A: { rate: 2.0, sent: 900 }, B: { rate: 10.4, sent: 100 }, confidence: 99 },
  context: { audience: "founders", city: "New York", date: "Monday, Dec 7" },
  variants: {
    A: {
      sender: "Jeff, Founders & Funders",
      subject: "Private Founder Event",
      body: `Hi {{firstName}},

I hope you're having a great week! I wanted to reach out because Founders & Funders is hosting an exclusive, invite-only event for startup founders in New York on December 7th.

Our VC Reverse Pitch is a once in a lifetime chance to hear directly from top investors about what they're looking for, network with other high-growth founders, and potentially find the right partner for your next round. Past attendees have gone on to raise from some of the best funds in the country, and we'd love for you to be part of it.

The event is completely free but space is limited, so don't miss out! Click here to register: {{lumaLink}}

Let me know if you have any questions, or book a call with our team to learn more.

Cheers,
Jeff`,
    },
    B: {
      sender: "Ian, founder of Founders & Funders",
      subject: "Quick question, {{firstName}}",
      body: `Hi {{firstName}},

Are you raising right now? I ask because we're finalising who we'll meet at our VC Reverse Pitch in New York on Monday, Dec 7.

6 to 8 VCs pitch to the founders, not the other way round. I thought {{companyName}} could be a good fit for the room.

If you're raising in the next 6 months, reply "yes" and I'll send the details.

Ian`,
    },
  },
}];

/** Edge-to-edge table for a flush Panel. cols: [label, align] */
function FlushTable({ cols, children }) {
  return (
    <div className="overflow-x-auto scroll-thin border-t border-line/60">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs text-sub">
            {cols.map(([label, align], i) => (
              <th key={i} className={clsx("h-10 whitespace-nowrap px-4 font-medium", align === "right" && "text-right")}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

const td = "px-4 py-3";
const tdNum = "px-4 py-3 text-right num whitespace-nowrap";

const TABS = [{ id: "sequences", label: "Sequences & A/B" }, { id: "deliverability", label: "Deliverability" }];

/** Sequences & A/B, with Deliverability as a second tab (?tab=deliverability). */
function SequencesPage() {
  const [tab, setTab] = useTabParam(["sequences", "deliverability"], "sequences");
  const toolbar = (actions) => <SectionTabs tabs={TABS} value={tab} onChange={setTab} actions={actions} />;
  if (tab === "deliverability") {
    return (
      <React.Fragment>
        <PageHeader title="Deliverability" />
        <DeliverabilityPage embedded toolbar={toolbar} />
      </React.Fragment>
    );
  }
  return <SequencesBody toolbar={toolbar} />;
}

function SequencesBody({ toolbar }) {
  const chart = Ds();
  // The experiment shown in the Copy analysis drawer. Kept after closing so the drawer can animate out.
  const [analysisTest, setAnalysisTest] = React.useState(null);
  const [analysisOpen, setAnalysisOpen] = React.useState(false);
  const openAnalysis = (test) => { setAnalysisTest(test); setAnalysisOpen(true); };
  return (
    <React.Fragment>
      <PageHeader
        title="Sequences & A/B tests"
        sub="Which steps, subject lines and messaging frameworks win. Subject lines are the real ones from your Instantly campaigns; per-step rates are sample until reply attribution is wired up."
      />
      {toolbar(<button className="btn-primary"><PlusIcon size={14} />New experiment</button>)}

      <Section title="Step performance" sub="NYC Dec7 Cold">
        <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
          <Panel flush title="Steps" sub="Sent, reply and positive rate per email" action={<ProvBadge prov="sample" />}>
            <FlushTable cols={[["#"], ["Subject line"], ["Framework"], ["Timing"], ["Sent", "right"], ["Reply %", "right"], ["Positive %", "right"]]}>
              {X6.map((t) => (
                <tr key={t.step}>
                  <td className={clsx(td, "num text-sub")}>{t.step}</td>
                  <td className={clsx(td, "min-w-[200px] font-medium text-ink")}>{t.subject}</td>
                  <td className={clsx(td, "min-w-[160px] text-sub")}>{t.frame}</td>
                  <td className={clsx(td, "whitespace-nowrap")}>{t.delay}</td>
                  <td className={tdNum}>{t.sent ? t.sent.toLocaleString() : <span className="text-sub">scheduled</span>}</td>
                  <td className={tdNum}>{t.sent ? `${t.reply}%` : "—"}</td>
                  <td className={tdNum}>{t.sent ? `${t.positive}%` : "—"}</td>
                </tr>
              ))}
            </FlushTable>
          </Panel>
          <Panel title="Reply rate by step" action={<ProvBadge prov="sample" />}>
            <div className="h-60">
              <ResponsiveContainer>
                <BarChart data={X6.filter((t) => t.sent)} margin={{ left: -18 }}>
                  <CartesianGrid stroke={chart.grid} vertical={false} />
                  <XAxis dataKey="step" {...chart.axis} tickFormatter={(t) => `Step ${t}`} />
                  <YAxis {...chart.axis} unit="%" />
                  <Tooltip {...chart.tooltip} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar isAnimationActive={false} name="Reply %" dataKey="reply" fill={chart.s1} radius={[4, 4, 0, 0]} />
                  <Bar isAnimationActive={false} name="Positive %" dataKey="positive" fill={chart.s3} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      </Section>

      <Section title="Experiments" sub="Winners are promoted automatically at 95% confidence. Open Copy analysis to see why a variant wins and what to change.">
        <Panel flush title="All experiments">
          <FlushTable cols={[["Experiment"], ["Status"], ["A", "right"], ["B", "right"], ["Sample", "right"], ["Lift", "right"], ["Confidence", "right"], [""]]}>
            {experiments.map((t) => (
              <tr key={t.name}>
                <td className={clsx(td, "min-w-[260px] text-ink")}>{t.name}</td>
                <td className={td}><Badge tone={yr(t.status === "Concluded" ? "done" : t.status)}>{t.status}</Badge></td>
                <td className={tdNum}>{t.a}</td>
                <td className={tdNum}>{t.b}</td>
                <td className={tdNum}>{t.n}</td>
                <td className={tdNum}>{t.lift}</td>
                <td className={tdNum}>{t.conf}</td>
                <td className={clsx(td, "text-right")}>
                  {t.variants && (
                    <button type="button" className="btn whitespace-nowrap !py-1 !text-xs" onClick={() => openAnalysis(t)} aria-label={`Copy analysis: ${t.name}`}>
                      <Sparkles size={13} />Copy analysis
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </FlushTable>
          <p className="flex flex-wrap items-center gap-1.5 border-t border-line/60 px-5 py-3 text-xs text-sub">
            “New copy vs old copy” reflects the 24–25 Nov result (100-email blast: 81 replies, 19 registrations) <ProvBadge prov="live" compact />. The other rows are sample.
          </p>
        </Panel>
      </Section>

      <CopyAnalysisDrawer test={analysisTest} open={analysisOpen} onClose={() => setAnalysisOpen(false)} />

      <Section title="What's working" action={<ProvBadge prov="estimate" />}>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["Best subject line", "“Are you raising right now?”", "Direct question beats “Private Invite” on reply rate in Boston and NYC."],
            ["Best framework", "Investor scarcity", "“We’re finalising who we’ll meet” lifts step-3 replies."],
            ["Weakest step", "Step 4 (date + company)", "Lowest reply rate. Test cutting it or moving it to LinkedIn."],
          ].map(([label, value, why]) => (
            <section className="card flex flex-col gap-1.5 px-5 py-4" key={label}>
              <div className="text-[12.5px] font-medium text-sub">{label}</div>
              <div className="font-display text-[17px] font-semibold leading-snug text-ink">{value}</div>
              <p className="text-sm text-sub">{why}</p>
            </section>
          ))}
        </div>
      </Section>
    </React.Fragment>
  );
}

export { SequencesPage };
export default SequencesPage;
