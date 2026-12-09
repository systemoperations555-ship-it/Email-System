import React from "react";
import clsx from "clsx";
import { Columns3 as Columns3Icon, Rows3 as Rows3Icon } from "lucide-react";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { Cd, Lh } from "../../components/shared.jsx";
import { Badge, DataTable, Field, FilterBar, PageHeader, SearchInput, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { $b, Ei } from "../../data/seed.js";
import { Bb, Bt, Fu, Xj, fh, kn, pt, yi, zt } from "../../lib/core.js";

function PipelineCard({
  c: e
}) {
  const {
    attributes: t,
    listeners: n,
    setNodeRef: r,
    transform: a
  } = useDraggable({
    id: e.id
  });
  return <div ref={r} {...n} {...t} data-li-card={e.id} style={a ? {
    transform: `translate(${a.x}px, ${a.y}px)`
  } : undefined} className={clsx("cursor-grab select-none rounded-xl border border-line/70 bg-panel px-3 py-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-shadow hover:shadow-md active:cursor-grabbing", a && "z-10 shadow-lg")}><div className="flex items-start gap-2"><div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-semibold text-ink" title={e.name}>{e.name}</div><div className="truncate text-xs text-sub" title={`${e.title} · ${e.company}`}>{e.title} · {e.company}</div></div><Cd id={e.account} size={20} /></div><div className="mt-2 flex items-center justify-between gap-2"><span className="min-w-0 truncate text-[11px] text-sub" title={Fu(e.eventId)}>{Fu(e.eventId)}</span>{e.nextAt && <Badge tone={yi(e) === "overdue" ? "bad" : yi(e) === "today" ? "warn" : "neutral"}>{yi(e) === "overdue" ? "Overdue" : yi(e) === "today" ? "Today" : zt(e.nextAt)}</Badge>}</div></div>;
}

function PipelineColumn({
  id: e,
  label: t,
  items: n
}) {
  const {
    setNodeRef: r,
    isOver: a
  } = useDroppable({
    id: e
  });
  return <div ref={r} data-li-col={e} className={clsx("card flex max-h-[calc(100vh-320px)] min-h-[240px] w-[248px] shrink-0 flex-col transition-shadow", a && "ring-2 ring-accent/40")}><div className="flex items-center gap-2 px-3.5 pb-2 pt-3"><span className="text-[13px] font-semibold text-ink">{t}</span><span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-medium text-sub num">{n.length}</span></div><div className="flex-1 space-y-2 overflow-y-auto scroll-thin px-2 pb-2">{n.map(s => <PipelineCard c={s} key={s.id} />)}{!n.length && <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-sub">Drop a card here</div>}</div></div>;
}

function LinkedInPipelinePage() {
  const {
    items: e
  } = Xj();
  const t = kn();
  const [n, r] = React.useState("board");
  const [a, s] = React.useState("all");
  const [o, l] = React.useState("");
  const c = useSensors(useSensor(PointerSensor, {
    activationConstraint: {
      distance: 6
    }
  }));
  const u = e.filter(h => (a === "all" || h.account === a) && (!o || `${h.name} ${h.company}`.toLowerCase().includes(o.toLowerCase())));
  const d = async h => {
    var x;
    const v = e.find(b => b.id === h.active.id);
    const m = (x = h.over) == null ? undefined : x.id;
    if (!v || !m || m === v.stage) {
      return;
    }
    const y = new Date().toISOString();
    await pt("liPipeline", v.id, {
      stage: m,
      lastAt: y,
      nextAt: ["replied", "interested", "registered", "not_interested"].includes(m) ? null : v.nextAt ?? null,
      history: [...v.history, {
        at: y,
        by: t,
        text: `Moved to ${Bb[m]}`
      }]
    });
  };
  const f = h => e.filter(v => v.stage === h).length;
  const p = [{
    key: "name",
    label: "Person",
    sort: h => h.name,
    render: h => <div className="min-w-[180px]"><div className="font-semibold text-ink">{h.name}</div><div className="text-xs text-sub">{h.title} · {h.company}</div></div>
  }, {
    key: "stage",
    label: "Stage",
    sort: h => $b.findIndex(v => v.id === h.stage),
    render: h => Bb[h.stage]
  }, {
    key: "city",
    label: "Location",
    sort: h => h.city,
    render: h => h.city
  }, {
    key: "acct",
    label: "Account",
    render: h => {
      var v;
      if ((v = fh[h.account]) == null) {
        return undefined;
      } else {
        return v.name;
      }
    }
  }, {
    key: "event",
    label: "Event",
    render: h => <span className="text-sub whitespace-nowrap">{Fu(h.eventId)}</span>
  }, {
    key: "last",
    label: "Last activity",
    sort: h => h.lastAt,
    render: h => zt(h.lastAt)
  }];
  return <React.Fragment><PageHeader title="Pipeline" sub="Everyone in LinkedIn outreach, from connection request to registered on Luma. Drag a card to move it." /><StatStrip prov="sample" items={[{
      label: "In pipeline",
      value: e.length
    }, {
      label: "Connected",
      value: f("connected") + f("messaged")
    }, {
      label: "Replied",
      value: f("replied")
    }, {
      label: "Interested",
      value: f("interested"),
      tone: "good"
    }, {
      label: "Registered on Luma",
      value: f("registered"),
      tone: "good"
    }, {
      label: "Connect → register",
      value: `${Bt(f("registered"), e.length)}%`
    }]} /><FilterBar onClear={() => {
      s("all");
      l("");
    }} active={a !== "all" || !!o} right={<Segmented label="View" value={n} onChange={r} options={[{
      value: "board",
      label: <React.Fragment><Columns3Icon size={14} />Board</React.Fragment>
    }, {
      value: "table",
      label: <React.Fragment><Rows3Icon size={14} />Table</React.Fragment>
    }]} />}><Field label="Account"><Select label="Account" value={a} onChange={s} options={[{
          value: "all",
          label: "All accounts"
        }, ...Ei.map(h => ({
          value: h.id,
          label: h.name
        }))]} /></Field><Field label="Search"><SearchInput value={o} onChange={l} placeholder="Name or company" /></Field></FilterBar>{n === "board" ? <DndContext sensors={c} onDragEnd={d}><div className="-mx-1 flex gap-3 overflow-x-auto scroll-thin px-1 pb-3" id="li-board">{$b.map(h => <PipelineColumn id={h.id} label={h.label} items={u.filter(v => v.stage === h.id)} key={h.id} />)}</div></DndContext> : <DataTable id="li-pipeline-table" rows={u} cols={p} initialSort={{
      key: "stage",
      dir: "asc"
    }} />}<Lh what="Pipeline contacts" /></React.Fragment>;
}

export { LinkedInPipelinePage };
export default LinkedInPipelinePage;
