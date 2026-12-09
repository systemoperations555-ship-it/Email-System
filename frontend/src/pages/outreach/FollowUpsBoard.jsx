/*
  Email Follow-Ups: shared helpers plus the Kanban board view.
  The board groups follow-ups by their stored `status`. Dragging a card, or
  using its menu, calls the same `setFollowUpStatus` the list view uses.
*/
import React from "react";
import clsx from "clsx";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import {
  AlarmClock as AlarmClockIcon,
  CalendarClock as CalendarClockIcon,
  CircleCheck as CircleCheckIcon,
  Clock as ClockIcon,
  Inbox as InboxIcon,
  Mail as MailIcon,
  MessageSquare as MessageSquareIcon,
  MoreHorizontal as MoreHorizontalIcon,
  TriangleAlert as TriangleAlertIcon,
  User as UserIcon,
} from "lucide-react";
import { Badge } from "../../components/ui.jsx";
import { Hj, Iv, Vj, pt, qc } from "../../lib/core.js";

export const fmt = (iso) =>
  iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";

/* Urgency groups (derived from status + nextAt by qc), most urgent first. */
export const GROUPS = {
  Overdue: { icon: TriangleAlertIcon, tone: "bad", text: "text-danger", hint: "Past the follow-up date" },
  "Due today": { icon: ClockIcon, tone: "warn", text: "text-warning", hint: "Due before end of day" },
  "Needs attention": { icon: AlarmClockIcon, tone: "warn", text: "text-warning", hint: "A person must decide or reply" },
  Pending: { icon: InboxIcon, tone: "brand", text: "text-accent", hint: "Waiting on our reply or their action" },
  Scheduled: { icon: CalendarClockIcon, tone: "neutral", text: "text-sub", hint: "Planned for later" },
  Completed: { icon: CircleCheckIcon, tone: "good", text: "text-success", hint: "Done" },
};
export const ORDER = ["Overdue", "Due today", "Needs attention", "Pending", "Scheduled", "Completed"];

/* Stored statuses: the board columns, in workflow order. */
export const STATUSES = [
  { id: "needs_attention", label: "Needs attention", hint: "A person must decide or reply", dot: "var(--warning)" },
  { id: "pending", label: "Pending", hint: "Waiting on our reply or their action", dot: "rgb(var(--accent))" },
  { id: "scheduled", label: "Scheduled", hint: "Planned for later", dot: "rgb(var(--sub))" },
  { id: "completed", label: "Completed", hint: "Done", dot: "var(--success)" },
];
const titleCase = (s) => String(s).replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label ?? titleCase(id || "scheduled");

/** Every status in the data, known ones first in workflow order, unknown ones after. */
export function statusColumns(items) {
  const extra = Array.from(new Set(items.map((f) => f.status).filter((s) => s && !STATUSES.some((k) => k.id === s))));
  return [...STATUSES, ...extra.map((id) => ({ id, label: titleCase(id), hint: "", dot: "rgb(var(--sub) / 0.5)" }))];
}

/** The one status update both views use. Completing goes through Vj so completedAt is stamped. */
export async function setFollowUpStatus(f, status) {
  if (!f || f.status === status) return;
  if (status === "completed") return Vj(f);
  return pt("followups", f.id, { status, completedAt: null });
}

export const sortByUrgency = (now) => (a, b) =>
  ORDER.indexOf(qc(a, now)) - ORDER.indexOf(qc(b, now)) || String(a.nextAt).localeCompare(String(b.nextAt));

export function GroupBadge({ group }) {
  const g = GROUPS[group] ?? GROUPS.Scheduled;
  return (
    <Badge tone={g.tone}>
      <span className="inline-flex items-center gap-1">
        <g.icon size={11} aria-hidden="true" />
        {group}
      </span>
    </Badge>
  );
}

export const channelOf = (f) => f.mailbox ?? f.channel ?? (f.source === "instantly" ? "Instantly" : f.source === "sample" ? "Sample" : f.source) ?? null;

/* ---------------------------------------------------------------- */
/* Card menu                                                         */
/* ---------------------------------------------------------------- */

export function ActionMenu({ f, columns, onOpen, label = "Follow-up actions" }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const run = (fn) => async (e) => { e.stopPropagation(); setOpen(false); await fn(); };
  const item = "flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-[13px] text-ink hover:bg-muted";
  return (
    <div ref={ref} className="relative" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="icon-btn !h-7 !w-7" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontalIcon size={15} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-8 z-30 w-52 rounded-[12px] border border-line bg-panel p-1 shadow-xl motion-safe:animate-[fade_0.15s_ease-out]">
          <button role="menuitem" type="button" className={item} onClick={run(onOpen)}><MessageSquareIcon size={14} className="text-sub" />Open conversation</button>
          {f.status !== "completed" && (
            <>
              <button role="menuitem" type="button" className={item} onClick={run(() => Vj(f))}><CircleCheckIcon size={14} className="text-sub" />Mark done</button>
              <button role="menuitem" type="button" className={item} onClick={run(() => Hj(f, 1))}><AlarmClockIcon size={14} className="text-sub" />Snooze 1 day</button>
            </>
          )}
          <div className="my-1 border-t border-line/70" />
          <div className="px-2.5 pb-1 pt-0.5 text-[11.5px] font-medium text-sub">Move to</div>
          {columns.filter((c) => c.id !== f.status).map((c) => (
            <button role="menuitem" type="button" className={item} key={c.id} onClick={run(() => setFollowUpStatus(f, c.id))}>
              <span className="h-2 w-2 rounded-full" style={{ background: c.dot }} aria-hidden="true" />
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Board                                                             */
/* ---------------------------------------------------------------- */

function CardBody({ f, now, columns, onOpen, menu = true }) {
  const g = qc(f, now);
  const channel = channelOf(f);
  return (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {f.priority === "high" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--danger)]" title="High priority" aria-label="High priority" />}
            <span className="truncate text-[13.5px] font-semibold text-ink" title={f.lead}>{f.lead}</span>
          </div>
          <div className="truncate text-[12px] text-sub" title={[f.company, f.email].filter(Boolean).join(" · ")}>{f.company || f.email}</div>
        </div>
        {menu && <ActionMenu f={f} columns={columns} onOpen={onOpen} label={`Actions for ${f.lead}`} />}
      </div>
      <div className="mt-2 truncate text-[12px] text-sub" title={[f.campaign, f.sequence, f.step && `Step ${f.step}`].filter(Boolean).join(" · ")}>
        {[f.campaign, f.sequence].filter(Boolean).join(" · ")}
        {f.step != null && <span> · Step {f.step}</span>}
      </div>
      <div className="mt-1 flex items-center gap-1.5 truncate text-[12px] text-sub" title={f.prevSubject}>
        <MailIcon size={11} className="shrink-0" aria-hidden="true" />
        <span className="truncate">{f.prevSubject || "(no subject)"}</span>
      </div>
      <div className="mt-2 line-clamp-2 text-[12.5px] font-medium text-ink" title={`${f.action}${f.reason ? ` · ${f.reason}` : ""}`}>{f.action}</div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <GroupBadge group={g} />
        {f.priority === "high" && <Badge tone="bad">High</Badge>}
        <span className="ml-auto text-[11.5px] text-sub num" title={fmt(f.nextAt)}>
          {f.status === "completed" ? `Done ${f.completedAt ? Iv(f.completedAt, now) : ""}` : Iv(f.nextAt, now)}
        </span>
      </div>
      {(f.owner || channel) && (
        <div className="mt-2 flex items-center gap-3 border-t border-line/60 pt-2 text-[11.5px] text-sub">
          {f.owner && <span className="inline-flex min-w-0 items-center gap-1 truncate" title={`Owner: ${f.owner}`}><UserIcon size={11} aria-hidden="true" />{f.owner}</span>}
          {channel && <span className="inline-flex min-w-0 items-center gap-1 truncate" title={`Channel: ${channel}`}><InboxIcon size={11} aria-hidden="true" />{channel}</span>}
        </div>
      )}
    </>
  );
}

function BoardCard({ f, now, columns, onOpen, selected }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: f.id, data: { f } });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      aria-roledescription="Draggable follow-up"
      aria-label={`${f.lead}, ${statusLabel(f.status)}. Press Enter to open.`}
      onClick={onOpen}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onOpen(); } }}
      className={clsx(
        "card cursor-grab select-none p-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:cursor-grabbing",
        "motion-safe:transition-[box-shadow,opacity] motion-safe:duration-200",
        isDragging ? "opacity-40" : "hover:shadow-md",
        selected && "ring-2 ring-accent/40",
      )}
    >
      <CardBody f={f} now={now} columns={columns} onOpen={onOpen} />
    </div>
  );
}

function BoardColumn({ col, items, now, columns, onOpen, openId, hiddenByFilter }) {
  const { setNodeRef, isOver } = useDroppable({ id: col.id });
  return (
    <section
      ref={setNodeRef}
      aria-label={`${col.label}, ${items.length}`}
      className={clsx(
        "flex max-h-[calc(100vh-300px)] min-h-[280px] w-[288px] shrink-0 flex-col rounded-[16px] bg-muted/45",
        "motion-safe:transition-[background-color,box-shadow] motion-safe:duration-200",
        isOver && "bg-accent/10 ring-2 ring-accent/40",
      )}
    >
      <header className="px-3.5 pb-2.5 pt-3" title={col.hint}>
        <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
          <span className="h-2 w-2 rounded-full" style={{ background: col.dot }} aria-hidden="true" />
          {col.label}
          <span className="ml-auto inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-panel/80 px-1.5 text-[11.5px] font-medium text-sub num">{items.length}</span>
        </div>
        {col.hint && <div className="mt-0.5 truncate pl-4 text-[11.5px] text-sub">{col.hint}</div>}
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2 scroll-thin">
        {items.map((f) => (
          <BoardCard key={f.id} f={f} now={now} columns={columns} onOpen={() => onOpen(f.id)} selected={openId === f.id} />
        ))}
        {!items.length && (
          <div className="mx-1 rounded-[12px] border border-dashed border-line px-3 py-6 text-center text-[12px] text-sub">
            {hiddenByFilter ? "Hidden by the current filter. Drop a card here to move it." : col.id === "completed" ? "Drop a card here to mark it done" : "Nothing here. Drop a card to move it."}
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Kanban of follow-ups by stored status.
 *   items: the filtered follow-ups; all: every follow-up (columns and the "hidden by filter" hint).
 */
export function FollowUpsBoard({ items, all, now, onOpen, openId }) {
  const columns = React.useMemo(() => statusColumns(all), [all]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [dragId, setDragId] = React.useState(null);
  const [error, setError] = React.useState(null);
  const dragging = dragId ? all.find((f) => f.id === dragId) : null;
  const byStatus = (id) => items.filter((f) => (f.status || "scheduled") === id).sort(sortByUrgency(now));

  const onDragEnd = async ({ active, over }) => {
    setDragId(null);
    const f = all.find((x) => x.id === active.id);
    if (!f || !over || over.id === f.status) return;
    setError(null);
    try {
      await setFollowUpStatus(f, over.id);
    } catch {
      setError("Could not move that follow-up. Try again.");
    }
  };

  return (
    <>
      {error && <div className="mb-3 rounded-[12px] bg-danger-soft px-4 py-2.5 text-sm font-medium text-danger" role="alert">{error}</div>}
      <DndContext sensors={sensors} onDragStart={({ active }) => setDragId(active.id)} onDragCancel={() => setDragId(null)} onDragEnd={onDragEnd}>
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-3 scroll-thin" id="fu-board">
          {columns.map((col) => (
            <BoardColumn
              key={col.id}
              col={col}
              items={byStatus(col.id)}
              now={now}
              columns={columns}
              onOpen={onOpen}
              openId={openId}
              hiddenByFilter={all.some((f) => (f.status || "scheduled") === col.id)}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className="card w-[272px] cursor-grabbing p-3.5 shadow-xl motion-safe:rotate-[1.5deg]">
              <CardBody f={dragging} now={now} columns={columns} onOpen={() => {}} menu={false} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      <p className="mt-1 text-[11.5px] text-sub">Drag a card to another column to change its status, or use the card menu.</p>
    </>
  );
}

