import React from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowLeft as ArrowLeftIcon, CircleCheck as CircleCheckIcon, Info as InfoIcon, LoaderCircle as LoaderCircleIcon, Plus as PlusIcon, Save as SaveIcon, Trash2 as Trash2Icon, TriangleAlert as TriangleAlertIcon } from "lucide-react";
import { Badge, ConfirmDialog, EmptyState, FormField, KeyValues, Panel, Tabs } from "../../components/ui.jsx";
import { Jx, K0, Og, b0, el, qu } from "../../lib/core.js";

const $Se = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function CampaignDetailPage() {
  var O;
  var L;
  var K;
  var I;
  var X;
  var J;
  var z;
  var H;
  var re;
  const {
    id: e
  } = useParams();
  const t = useNavigate();
  const [n, r] = React.useState(null);
  const [a, s] = React.useState([]);
  const [o, l] = React.useState(true);
  const [c, u] = React.useState("overview");
  const [d, f] = React.useState(false);
  const [p, h] = React.useState(null);
  const [v, m] = React.useState(null);
  const [y, x] = React.useState(null);
  const [w, k] = React.useState(null);
  React.useEffect(() => {
    let P = true;
    (async () => {
      const Y = await el("campaigns", e ?? "");
      if (P) {
        r(Y);
        l(false);
        if (Y) {
          s(await K0("campaignContacts", "campaignId", Y.id));
        }
      }
    })();
    return () => {
      P = false;
    };
  }, [e]);
  const N = React.useMemo(() => Array.from(new Set(a.flatMap(P => Object.keys(P)))).slice(0, 10), [a]);
  if (o) {
    return <div className="card flex justify-center gap-2 py-10 text-sm text-sub"><LoaderCircleIcon size={16} className="animate-spin" />Loading campaign…</div>;
  }
  if (!n) {
    return <div className="card"><EmptyState icon={TriangleAlertIcon} title="Campaign not found" action={<Link to="/" className="btn">Back to campaigns</Link>} /></div>;
  }
  const S = P => {
    r({
      ...n,
      ...P
    });
    f(true);
  };
  const _ = (P, Y) => S({
    steps: n.steps.map((B, Z) => Z === P ? {
      ...B,
      ...Y
    } : B)
  });
  const j = async () => {
    h("Saving…");
    try {
      await b0(n);
      f(false);
      m({
        tone: "good",
        text: "Saved."
      });
    } catch {
      m({
        tone: "bad",
        text: "Could not save. Try again."
      });
    }
    h(null);
  };
  const A = async () => {
    x(null);
    h("Deleting draft…");
    const P = await Og("campaignContacts", "campaignId", n.id);
    for (const Y of P) {
      await qu("campaignContacts", Y.id);
    }
    await qu("campaigns", n.id);
    t("/");
  };
  const setSchedule = (patch) => S({ schedule: { ...n.schedule, ...patch } });
  const setSettings = (patch) => S({ settings: { ...n.settings, ...patch } });
  const subHead = "text-[13px] font-semibold text-ink";
  return <React.Fragment>
    <Link to="/" className="mb-3 inline-flex items-center gap-1 text-sm text-sub hover:text-ink"><ArrowLeftIcon size={14} />Campaigns</Link>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 flex-1">
        <input aria-label="Campaign name" value={n.name} onChange={P => S({
          name: P.target.value
        })} className="h-title w-full max-w-2xl rounded-lg border border-transparent bg-transparent px-1 -mx-1 outline-none hover:border-line focus:border-accent/60" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge tone="warn">{Jx(n)}</Badge>
          <span className="text-[13px] text-sub">{n.contactCount} contacts · {n.steps.length} emails · {n.source === "assistant" ? "made with the AI assistant" : "manual"}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="icon-btn !h-9 !w-9" aria-label="Delete draft" title="Delete draft" onClick={() => x("delete")}><Trash2Icon size={15} /></button>
        <button className="btn" onClick={j} disabled={!d || !!p}><SaveIcon size={14} />{d ? "Save changes" : "Saved"}</button>
      </div>
    </div>
    <div className="mb-5 space-y-2">
      {p && <div className="flex items-center gap-2 rounded-xl bg-muted px-4 py-2.5 text-sm text-sub" role="status"><LoaderCircleIcon size={15} className="animate-spin" />{p}</div>}
      {v && <div className={clsx("flex gap-2 rounded-xl px-4 py-2.5 text-sm", v.tone === "good" ? "bg-success-soft" : "bg-danger-soft")} role="status">{v.tone === "good" ? <CircleCheckIcon size={15} className="mt-0.5 shrink-0 text-success" /> : <TriangleAlertIcon size={15} className="mt-0.5 shrink-0 text-danger" />}{v.text}</div>}
      <p className="flex items-center gap-1.5 text-xs text-sub"><InfoIcon size={12} className="shrink-0" />Drafts are saved for your team. Sending them to Instantly is not connected yet.</p>
    </div>
    <Tabs tabs={[{
      id: "overview",
      label: "Overview"
    }, {
      id: "contacts",
      label: "Contacts",
      count: a.length
    }, {
      id: "sequence",
      label: "Sequence",
      count: n.steps.length
    }, {
      id: "schedule",
      label: "Schedule"
    }, {
      id: "settings",
      label: "Settings"
    }]} value={c} onChange={u} />

    {c === "overview" && <div className="grid items-start gap-4 md:grid-cols-2">
      <Panel title="Brief" sub="What the campaign is for and how it should sound">
        <div className="space-y-3">{["objective", "audience", "offer", "valueProp", "tone", "messaging", "extra"].map(P => <FormField label={P.replace(/([A-Z])/g, " $1").replace(/^./, Y => Y.toUpperCase())} key={P}><input value={n[P] ?? ""} onChange={Y => S({
          [P]: Y.target.value
        })} className="input" /></FormField>)}</div>
      </Panel>
      <div className="space-y-4">
        <Panel title="Instantly">
          <KeyValues items={[["Status", Jx(n)], ["Instantly ID", <span className="font-mono text-xs break-all" key="id">{((X = n.instantly) == null ? undefined : X.id) ?? "Not pushed yet"}</span>], ["Contacts added", <span className="num" key="n">{((J = n.instantly) == null ? undefined : J.leadsAdded) ?? 0}</span>], ((z = n.instantly) == null ? undefined : z.error) ? ["Last error", <span className="text-danger" key="e">{n.instantly.error}</span>] : null]} />
          <p className="mt-4 text-xs text-sub">The dashboard never starts a campaign. Launch opens Instantly's own page, where you press Launch.</p>
        </Panel>
        <Panel title="Contacts">
          {n.contactSummary ? <p className="text-sm">{n.contactCount} contacts from {n.contactSummary.fileName}. {n.contactSummary.invalid} invalid and {n.contactSummary.duplicates} duplicate emails were in the original file.</p> : <p className="text-sm text-sub">{n.contactCount} contacts.</p>}
          {n.variables.length > 0 && <div className="mt-3"><div className="mb-1.5 text-xs font-medium text-sub">Personalization variables</div><div className="flex flex-wrap gap-1.5">{n.variables.map(P => <Badge key={P}>{P}</Badge>)}</div></div>}
        </Panel>
      </div>
    </div>}

    {c === "contacts" && <Panel flush title="Contacts" sub={a.length > 200 ? `Showing 200 of ${a.length}` : `${a.length} contacts`}>{a.length ? <div className="overflow-x-auto scroll-thin border-t border-line/60"><table className="w-full text-sm"><thead><tr className="border-b border-line text-left text-xs text-sub">{N.map(P => <th className="h-10 whitespace-nowrap px-4 font-medium" key={P}>{P.replace("custom:", "")}</th>)}</tr></thead><tbody className="divide-y divide-line">{a.slice(0, 200).map((P, Y) => <tr key={Y}>{N.map(B => <td className="whitespace-nowrap px-4 py-2.5" key={B}>{P[B]}</td>)}</tr>)}</tbody></table></div> : <EmptyState title="No contacts yet">Use the <Link to="/outreach/assistant" className="text-accent">AI Campaign Assistant</Link> to upload a list.</EmptyState>}</Panel>}

    {c === "sequence" && <div className="space-y-3">
      {n.steps.map((P, Y) => <section className="card overflow-hidden" key={Y}>
        <header className="flex flex-wrap items-center gap-2 border-b border-line/60 px-5 py-3">
          <h3 className="panel-title">Email {Y + 1}</h3>
          {Y === 0 ? <span className="text-xs text-sub">Sends first</span> : <label className="inline-flex items-center gap-1.5 text-xs text-sub">Wait<input type="number" min={1} max={30} value={P.delay} onChange={B => _(Y, {
            delay: Number(B.target.value)
          })} className="ctl !h-7 w-14 !px-2 num" />days</label>}
          {n.steps.length > 1 && <button className="icon-btn !h-7 !w-7 ml-auto" aria-label={`Remove email ${Y + 1}`} onClick={() => S({
            steps: n.steps.filter((B, Z) => Z !== Y)
          })}><Trash2Icon size={13} /></button>}
        </header>
        <div className="flex items-center gap-2 border-b border-line/60 px-5"><span className="shrink-0 text-xs text-sub">Subject</span><input aria-label={`Subject ${Y + 1}`} value={P.subject} onChange={B => _(Y, {
          subject: B.target.value
        })} className="min-w-0 flex-1 bg-transparent py-3 text-[14px] font-semibold text-ink outline-none" /></div>
        <textarea aria-label={`Body ${Y + 1}`} value={P.body} onChange={B => _(Y, {
          body: B.target.value
        })} rows={8} className="block w-full resize-y bg-transparent px-5 py-3.5 text-[14px] leading-relaxed text-ink outline-none" />
        <footer className="flex flex-wrap items-center gap-1.5 border-t border-line/60 bg-muted/40 px-5 py-2.5"><span className="mr-1 text-xs text-sub">Insert</span>{[...n.variables, "{{sendingAccountFirstName}}"].map(B => <button className="chip border-line bg-panel text-ink hover:bg-muted" onClick={() => _(Y, {
          body: P.body + B
        })} key={B}>{B}</button>)}</footer>
      </section>)}
      <button className="btn" onClick={() => {
        var P;
        return S({
          steps: [...n.steps, {
            subject: `Re: ${((P = n.steps[0]) == null ? undefined : P.subject) ?? ""}`,
            body: "Hi {{firstName}},\n\n",
            delay: 3
          }]
        });
      }}><PlusIcon size={14} />Add follow-up email</button>
    </div>}

    {c === "schedule" && <Panel title="Sending schedule" sub="Days, hours and time zone Instantly sends in">
      <div className="mb-1.5 text-xs font-medium text-sub">Days</div>
      <div className="flex flex-wrap gap-1.5">{$Se.map((P, Y) => <button onClick={() => setSchedule({
        days: {
          ...n.schedule.days,
          [String(Y)]: !n.schedule.days[String(Y)]
        }
      })} aria-pressed={!!n.schedule.days[String(Y)]} className={clsx("btn h-8 w-12 justify-center !px-0 !py-0", n.schedule.days[String(Y)] && "!border-accent/50 !bg-accent/10 !text-accent")} key={P}>{P}</button>)}</div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label="From"><input type="time" value={n.schedule.from} onChange={P => setSchedule({ from: P.target.value })} className="input" /></FormField>
        <FormField label="To"><input type="time" value={n.schedule.to} onChange={P => setSchedule({ to: P.target.value })} className="input" /></FormField>
        <FormField label="Start date"><input type="date" value={n.schedule.startDate} onChange={P => setSchedule({ startDate: P.target.value })} className="input" /></FormField>
        <FormField label="End date"><input type="date" value={n.schedule.endDate} onChange={P => setSchedule({ endDate: P.target.value })} className="input" /></FormField>
      </div>
      <div className="mt-3 max-w-sm"><FormField label="Time zone"><select value={n.schedule.timezone} onChange={P => setSchedule({ timezone: P.target.value })} className="input">{["America/Detroit", "America/Chicago", "America/Boise", "America/Dawson"].map(P => <option value={P} key={P}>{P === "America/Detroit" ? "Eastern (America/Detroit)" : P === "America/Boise" ? "Mountain (America/Boise)" : P === "America/Chicago" ? "Central" : "Pacific (America/Dawson)"}</option>)}</select></FormField></div>
    </Panel>}

    {c === "settings" && <Panel title="Campaign settings">
      <ul className="divide-y divide-line text-sm">
        {[["stopOnReply", "Stop sending to a contact after they reply"], ["openTracking", "Open tracking (off is better for deliverability)"], ["linkTracking", "Link tracking"]].map(([key, label]) => <li key={key} className="py-2.5 first:pt-0"><label className="flex items-center gap-2.5"><input type="checkbox" checked={n.settings[key]} onChange={P => setSettings({ [key]: P.target.checked })} />{label}</label></li>)}
        <li className="flex items-center justify-between gap-3 py-2.5"><label htmlFor="daily-limit">Daily limit per inbox</label><input id="daily-limit" type="number" min={1} max={200} value={n.settings.dailyLimit} onChange={P => setSettings({ dailyLimit: Number(P.target.value) })} className="ctl w-24 num" /></li>
      </ul>
      <div className="mt-4 border-t border-line/60 pt-4"><FormField label="Sending inboxes" hint="Comma separated. Leave empty to choose in Instantly."><input value={n.senders.join(", ")} onChange={P => S({
        senders: P.target.value.split(/[\s,;]+/).filter(Boolean)
      })} className="input" /></FormField></div>
    </Panel>}

    {y === "delete" && <ConfirmDialog danger={true} title="Delete this draft?" body={<p>The draft and its {a.length} contacts are removed from the dashboard.</p>} confirm="Delete draft" onConfirm={A} onCancel={() => x(null)} />}
  </React.Fragment>;
}

export { CampaignDetailPage };
export default CampaignDetailPage;
