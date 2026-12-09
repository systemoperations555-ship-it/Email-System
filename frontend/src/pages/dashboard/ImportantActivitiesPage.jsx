/*
  Important Activities: the ranked list of what needs attention (moved here from the Overview).
  Each item explains why, the recommended action and its impact. Items can be acted on,
  snoozed or dismissed; handled items stay visible under "Handled" and can be restored.
*/
import React from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Check as CheckIcon, Clock as ClockIcon, RotateCcw as RotateCcwIcon, UserPlus as UserPlusIcon, X as XIcon } from "lucide-react";
import { G0 as PriorityChip, _Component14 as RefChip, _Component17 as PersonChip } from "../../components/shared.jsx";
import { Badge, EmptyState, PageHeader, Panel, ProvBadge, Section, Segmented, StatStrip } from "../../components/ui.jsx";
import { Ob as activities } from "../../data/seed.js";
import { Zr as departments } from "../../lib/core.js";

const STORE = "fnf.importantActivities.handled";
const loadHandled = () => { try { return JSON.parse(localStorage.getItem(STORE) || "{}"); } catch { return {}; } };

/** Where "Do it" takes you for each department's items. */
const actionRoute = (a) =>
  a.department === "approvals" ? "/dashboard/approvals#event-approval" : "/dashboard/approvals#agent-approval";

function ActivityRow({ a, handled, onHandle, onRestore }) {
  const navigate = useNavigate();
  return (
    <li className={clsx("px-5 py-4 flex flex-col md:flex-row md:items-start gap-3", handled && "opacity-70")}>
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <span className="pt-0.5 shrink-0"><PriorityChip p={a.priority} /></span>
        <div className="min-w-0">
          <div className="font-semibold text-[14.5px] text-ink flex items-center gap-2 flex-wrap">
            {a.title}
            <ProvBadge prov={a.prov} compact />
            {handled && <Badge tone={handled === "done" ? "good" : "neutral"}>{handled === "done" ? "Done" : handled === "snoozed" ? "Snoozed" : "Dismissed"}</Badge>}
          </div>
          <p className="text-[13.5px] text-sub mt-1"><b className="text-ink font-medium">Why:</b> {a.why}</p>
          <p className="text-[13.5px] mt-0.5"><b className="font-medium">Recommended:</b> {a.action} <span className="text-sub">({a.impact})</span></p>
          <div className="flex flex-wrap gap-1.5 mt-2 items-center">
            <PersonChip id={a.owner} />
            {departments[a.department] && <span className="chip border-line bg-muted text-sub">{departments[a.department].name}</span>}
            {a.refs.map((r, i) => <RefChip r={r} key={i} />)}
          </div>
        </div>
      </div>
      <div className="flex gap-1.5 shrink-0 md:pt-0.5">
        {handled ? (
          <button type="button" className="btn" onClick={() => onRestore(a.id)}><RotateCcwIcon size={14} />Restore</button>
        ) : (
          <>
            <button type="button" className="btn-primary" onClick={() => { onHandle(a.id, "done"); navigate(actionRoute(a)); }}><CheckIcon size={14} />Do it</button>
            <button type="button" className="icon-btn" title="Delegate" aria-label="Delegate"><UserPlusIcon size={14} /></button>
            <button type="button" className="icon-btn" title="Snooze 1 day" aria-label="Snooze 1 day" onClick={() => onHandle(a.id, "snoozed")}><ClockIcon size={14} /></button>
            <button type="button" className="icon-btn" title="Dismiss" aria-label="Dismiss" onClick={() => onHandle(a.id, "dismissed")}><XIcon size={14} /></button>
          </>
        )}
      </div>
    </li>
  );
}

function ImportantActivitiesPage() {
  const [handled, setHandled] = React.useState(loadHandled);
  const [priority, setPriority] = React.useState("all");
  const [show, setShow] = React.useState("open");

  React.useEffect(() => { try { localStorage.setItem(STORE, JSON.stringify(handled)); } catch { /* storage full or blocked */ } }, [handled]);

  const handle = (id, state) => setHandled((h) => ({ ...h, [id]: state }));
  const restore = (id) => setHandled(({ [id]: _, ...rest }) => rest);

  const open = activities.filter((a) => !handled[a.id]);
  const done = activities.filter((a) => handled[a.id]);
  const priorities = Array.from(new Set(activities.map((a) => a.priority))).sort();
  const list = (show === "open" ? open : done).filter((a) => priority === "all" || a.priority === priority);

  return (
    <React.Fragment>
      <PageHeader
        title="Important Activities"
        sub="What needs attention, ranked by revenue, event and brand risk. Every item shows why, the evidence and the recommended action."
      />
      <StatStrip
        items={[
          { label: "Open", value: open.length, tone: open.length ? "bad" : "good" },
          ...priorities.map((p) => ({ label: p, value: open.filter((a) => a.priority === p).length, tone: p === "P0" ? "bad" : p === "P1" ? "warn" : undefined })),
          { label: "Handled", value: done.length, tone: "good" },
        ]}
      />
      <Section
        title={show === "open" ? "Needs attention" : "Handled"}
        sub={show === "open" ? "Highest priority first" : "Done, snoozed or dismissed. Restore an item to put it back on the list."}
        action={<>
          <Segmented value={priority} onChange={setPriority} label="Priority" options={[{ value: "all", label: "All" }, ...priorities.map((p) => ({ value: p, label: p }))]} />
          <Segmented value={show} onChange={setShow} label="Show" options={[{ value: "open", label: "Open", count: open.length }, { value: "handled", label: "Handled", count: done.length }]} />
        </>}
      >
        <Panel flush>
          {list.length ? (
            <ul className="divide-y divide-line">
              {list.map((a) => <ActivityRow a={a} handled={handled[a.id]} onHandle={handle} onRestore={restore} key={a.id} />)}
            </ul>
          ) : show === "open" ? (
            <EmptyState icon={CheckIcon} title="All clear">Every important activity has been handled, snoozed or dismissed.</EmptyState>
          ) : (
            <EmptyState icon={ClockIcon} title="Nothing handled yet">Items you complete, snooze or dismiss show up here.</EmptyState>
          )}
        </Panel>
      </Section>
    </React.Fragment>
  );
}

export { ImportantActivitiesPage };
export default ImportantActivitiesPage;
