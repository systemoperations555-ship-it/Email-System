import React from "react";
import { useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  AlarmClock as AlarmClockIcon,
  CircleCheck as CircleCheckIcon,
  Columns3 as Columns3Icon,
  Copy as CopyIcon,
  Inbox as InboxIcon,
  Info as InfoIcon,
  List as ListIcon,
  LoaderCircle as LoaderCircleIcon,
  Mail as MailIcon,
  MessageSquare as MessageSquareIcon,
  Pencil as PencilIcon,
  RefreshCw as RefreshCwIcon,
  TriangleAlert as TriangleAlertIcon,
} from "lucide-react";
import { Badge, Drawer, EmptyState, Field, FilterBar, KeyValues, PageHeader, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { lc } from "../../data/seed.js";
import { Eg, Hj, Iv, Pg, Vj, Xl, mt, pt, q0, qc } from "../../lib/core.js";
import { FollowUpsBoard, GROUPS, GroupBadge, ORDER, channelOf, fmt, setFollowUpStatus, sortByUrgency, statusColumns, statusLabel } from "./FollowUpsBoard.jsx";

const VIEW_KEY = "fnf.followups.view";
const readView = () => {
  try {
    return localStorage.getItem(VIEW_KEY) === "board" ? "board" : "list";
  } catch {
    return "list";
  }
};

const initials = (name = "") => name.split(/[\s.@_-]+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase();

function Avatar({ name }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[12px] font-semibold text-accent" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/** Inline editor for the recommended next action (list rows and the drawer). */
function ActionEditor({ f, className }) {
  const [editing, setEditing] = React.useState(false);
  if (editing) {
    return (
      <input
        autoFocus
        defaultValue={f.action}
        onClick={(e) => e.stopPropagation()}
        onBlur={async (e) => {
          const v = e.target.value.trim();
          if (v && v !== f.action) await pt("followups", f.id, { action: v });
          setEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.target.blur();
          if (e.key === "Escape") setEditing(false);
        }}
        className="input !py-1 text-[13px]"
        aria-label="Recommended action"
      />
    );
  }
  return (
    <button
      type="button"
      className={clsx("group inline-flex max-w-full items-center gap-1.5 text-left font-medium text-ink hover:text-accent", className)}
      title={`${f.action} (click to change)`}
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
    >
      <span className="truncate">{f.action}</span>
      <PencilIcon size={11} className="shrink-0 text-sub opacity-0 group-hover:opacity-100 motion-safe:transition-opacity" aria-hidden="true" />
    </button>
  );
}

/* ---------------------------------------------------------------- */
/* List view: the original table layout                              */
/* ---------------------------------------------------------------- */

function FollowUpsTable({ rows, now, openId, onOpen }) {
  const stop = (fn) => (e) => {
    e.stopPropagation();
    fn();
  };
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full min-w-[1080px] table-fixed text-sm">
          <colgroup>
            <col className="w-[17%]" />
            <col className="w-[12%]" />
            <col className="w-[16%]" />
            <col className="w-[15%]" />
            <col className="w-[12%]" />
            <col className="w-[18%]" />
            <col className="w-[130px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-line text-left">
              <th className="px-4 py-2.5">Lead</th>
              <th className="px-3 py-2.5">Campaign</th>
              <th className="px-3 py-2.5">Previous email</th>
              <th className="px-3 py-2.5">Last interaction</th>
              <th className="px-3 py-2.5">Next follow-up</th>
              <th className="px-3 py-2.5">Recommended action</th>
              <th className="px-4 py-2.5 text-right"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((f) => {
              const g = qc(f, now);
              const G = GROUPS[g];
              return (
                <tr
                  key={f.id}
                  onClick={() => onOpen(f.id)}
                  className={clsx("cursor-pointer", openId === f.id && "bg-accent/5")}
                >
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {f.priority === "high" && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--danger)]" title="High priority" aria-label="High priority" />}
                      <button type="button" className="truncate text-left font-medium text-ink hover:text-accent" title={f.lead} onClick={stop(() => onOpen(f.id))}>{f.lead}</button>
                    </div>
                    <div className="truncate text-xs text-sub" title={[f.company, f.email].filter(Boolean).join(" · ")}>{f.company || f.email}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="truncate text-sub" title={f.campaign}>{f.campaign}</div>
                    <div className="truncate text-xs text-sub" title={statusLabel(f.status)}>{statusLabel(f.status)}{channelOf(f) ? ` · ${channelOf(f)}` : ""}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="truncate text-ink" title={f.prevSubject}>“{f.prevSubject}”</div>
                    <div className="text-xs text-sub num">{fmt(f.prevSentAt)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="truncate text-ink" title={f.lastInteraction}>{f.lastInteraction}</div>
                    <div className="text-xs text-sub num">{Iv(f.lastInteractionAt, now)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className={clsx("flex items-center gap-1 text-xs font-medium", G.text)}>
                      <G.icon size={13} aria-hidden="true" />
                      {g}
                    </div>
                    <div className="text-xs text-sub num" title={Iv(f.nextAt, now)}>{fmt(f.nextAt)}</div>
                  </td>
                  <td className="px-3 py-3">
                    <ActionEditor f={f} />
                    <div className="truncate text-xs text-sub" title={f.reason}>{f.reason}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" className="icon-btn" onClick={stop(() => onOpen(f.id))} aria-label="Open conversation" title="Open conversation"><MessageSquareIcon size={15} /></button>
                      {f.status !== "completed" ? (
                        <>
                          <button type="button" className="icon-btn" onClick={stop(() => Vj(f))} aria-label="Mark done" title="Mark done"><CircleCheckIcon size={15} /></button>
                          <button type="button" className="icon-btn" onClick={stop(() => Hj(f))} aria-label="Snooze 1 day" title="Snooze 1 day"><AlarmClockIcon size={15} /></button>
                        </>
                      ) : (
                        <span className="inline-flex h-8 items-center"><Badge tone="good">Done</Badge></span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <EmptyState title="Nothing in this group">Try another group or campaign.</EmptyState>}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function OutreachFollowUpsPage() {
  const { items, loading, error, mode } = Pg();
  const [params, setParams] = useSearchParams();
  const [view, setViewState] = React.useState(() => (params.get("view") === "board" || params.get("view") === "list" ? params.get("view") : readView()));
  const [group, setGroup] = React.useState("All open");
  const [campaign, setCampaign] = React.useState("All");
  const [openId, setOpenId] = React.useState(null);
  const [syncing, setSyncing] = React.useState(false);
  const [syncNote, setSyncNote] = React.useState(null);
  const [canSync, setCanSync] = React.useState(false);

  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {}
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (v === "board") next.set("view", "board");
        else next.delete("view");
        return next;
      },
      { replace: true },
    );
  };

  React.useEffect(() => {
    Eg(lc, "list_emails").then(setCanSync);
  }, []);
  // Deep link ?open=<id> (from notifications) opens the drawer; keep ?view.
  React.useEffect(() => {
    const id = params.get("open");
    if (id && items.length) {
      const found = items.find((f) => f.id === id);
      if (found) {
        setOpenId(found.id);
        setParams(
          (p) => {
            const next = new URLSearchParams(p);
            next.delete("open");
            return next;
          },
          { replace: true },
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, items]);
  // Back/forward between ?view values.
  React.useEffect(() => {
    const v = params.get("view");
    if ((v === "board" || v === "list") && v !== view) setViewState(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const now = Date.now();
  const counts = React.useMemo(() => Object.fromEntries(ORDER.map((g) => [g, items.filter((f) => qc(f, now) === g).length])), [items]);
  const campaigns = ["All", ...Array.from(new Set(items.map((f) => f.campaign).filter(Boolean)))];
  const shown = items
    .filter((f) => (group === "All open" ? f.status !== "completed" : qc(f, now) === group) && (campaign === "All" || f.campaign === campaign))
    .sort(sortByUrgency(now));
  // On the board, "All open" still fills the Completed column so finished work stays visible.
  const boardItems = group === "All open"
    ? items.filter((f) => campaign === "All" || f.campaign === campaign).sort(sortByUrgency(now))
    : shown;

  const sync = async () => {
    setSyncing(true);
    setSyncNote(null);
    try {
      const res = await Xl(lc, "list_emails", { email_type: "received", is_unread: true, limit: 50 });
      const emails = Array.isArray(res) ? res : res?.items ?? res?.data ?? [];
      let added = 0;
      for (const m of emails) {
        const id = "ins_" + String(m.id ?? "").replace(/[^A-Za-z0-9_-]/g, "");
        if (!m.id || items.some((f) => f.id === id)) continue;
        const from = String(m.from_address_email ?? m.lead ?? "");
        const at = String(m.timestamp_email ?? m.timestamp_created ?? new Date().toISOString());
        const text = String(m.body?.text ?? m.content_preview ?? m.subject ?? "").slice(0, 400);
        await mt("followups", id, {
          id,
          lead: from.split("@")[0] || "Lead",
          company: from.split("@")[1] ?? "",
          email: from,
          campaign: String(m.campaign_name ?? m.campaign_id ?? "Instantly"),
          prevSubject: String(m.subject ?? ""),
          prevSentAt: at,
          lastInteraction: "Replied (unread in Instantly)",
          lastInteractionAt: at,
          nextAt: new Date(Date.now() + 7200000).toISOString(),
          status: "needs_attention",
          action: "Read and reply in Instantly",
          reason: "New unread reply",
          priority: "high",
          source: "instantly",
          ...(m.eaccount ? { mailbox: String(m.eaccount) } : {}),
          thread: [{ from: "them", at, text }],
        });
        added++;
      }
      setSyncNote(added ? `Added ${added} new replies from Instantly.` : "No new unread replies in Instantly.");
    } catch (err) {
      setSyncNote(q0(err, "Instantly"));
    }
    setSyncing(false);
  };

  const current = items.find((f) => f.id === openId) ?? null;
  const prov = items.some((f) => f.source === "instantly") ? "live" : "sample";

  return (
    <React.Fragment>
      <PageHeader
        title="Follow-Ups"
        sub="Every lead that needs a next step, grouped by urgency. You also get a notification (bell, top right) when one is due, so you don't have to check this page."
        actions={
          <button className="btn" onClick={sync} disabled={!canSync || syncing} title={canSync ? "Pull unread replies from Instantly" : "Instantly is not connected here"}>
            {syncing ? <LoaderCircleIcon size={14} className="animate-spin" /> : <RefreshCwIcon size={14} />}Sync from Instantly
          </button>
        }
      />
      {syncNote && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-muted px-4 py-2.5 text-sm" role="status">
          <InfoIcon size={15} className="mt-0.5 shrink-0 text-sub" />
          {syncNote}
        </div>
      )}
      <StatStrip
        prov={prov}
        items={ORDER.map((g) => ({
          label: g,
          value: counts[g] ?? 0,
          hint: GROUPS[g].hint,
          tone: g === "Overdue" && counts[g] ? "bad" : g === "Completed" ? "good" : (g === "Due today" || g === "Needs attention") && counts[g] ? "warn" : undefined,
          onClick: () => setGroup((cur) => (cur === g ? "All open" : g)),
          active: group === g,
        }))}
      />
      <FilterBar
        onClear={() => {
          setGroup("All open");
          setCampaign("All");
        }}
        active={group !== "All open" || campaign !== "All"}
        right={
          <>
            <span className="inline-flex h-9 items-center text-sm text-sub num">{shown.length} shown</span>
            <Segmented
              label="View"
              value={view}
              onChange={setView}
              options={[
                { value: "list", label: <><ListIcon size={14} aria-hidden="true" />List</> },
                { value: "board", label: <><Columns3Icon size={14} aria-hidden="true" />Board</> },
              ]}
            />
          </>
        }
      >
        <Field label="Group">
          <Select label="Group" value={group} onChange={setGroup} options={["All open", ...ORDER]} />
        </Field>
        <Field label="Campaign">
          <select id="fu-campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)} className="ctl pr-8" aria-label="Campaign">
            {campaigns.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
      </FilterBar>

      {loading ? (
        <div className="card flex justify-center gap-2 py-10 text-sm text-sub"><LoaderCircleIcon size={16} className="animate-spin" />Loading follow-ups…</div>
      ) : error ? (
        <div className="card"><EmptyState icon={TriangleAlertIcon} title="Could not load follow-ups">{error}</EmptyState></div>
      ) : !items.length ? (
        <div className="card">
          <EmptyState icon={InboxIcon} title="No follow-ups yet">
            {mode === "db" ? "Sync from Instantly to pull in new replies that need an answer." : "They appear here as replies come in."}
          </EmptyState>
        </div>
      ) : (
        <div key={view} className="motion-safe:animate-[fade_0.2s_ease-out]">
          {view === "board" ? (
            <FollowUpsBoard items={boardItems} all={items} now={now} onOpen={setOpenId} openId={openId} />
          ) : (
            <FollowUpsTable rows={shown} now={now} openId={openId} onOpen={setOpenId} />
          )}
        </div>
      )}

      <FollowUpDrawer followUp={current} columns={statusColumns(items)} onClose={() => setOpenId(null)} />
      <p className="mt-4 text-[11px] text-sub">{mode === "db" ? "Saved for your team in this workspace." : "Local preview: changes are saved in this browser."}</p>
    </React.Fragment>
  );
}

/* ---------------------------------------------------------------- */
/* Detail drawer (shared by both views)                              */
/* ---------------------------------------------------------------- */

function FollowUpDrawer({ followUp: current, columns, onClose }) {
  const last = React.useRef(current);
  if (current) last.current = current;
  const f = current ?? last.current;
  const [reply, setReply] = React.useState("");
  const [date, setDate] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const id = current?.id;

  React.useEffect(() => {
    if (!current) return;
    setReply(`Hi ${current.lead.split(" ")[0]},\n\n`);
    setDate(String(current.nextAt).slice(0, 10));
    setCopied(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const firstName = f?.lead.split(" ")[0];
  const SMALL_BTN = "btn h-8 !py-0 !px-2.5 !text-[13px]";

  return (
    <Drawer
      open={!!current}
      onClose={onClose}
      width={560}
      header={
        f && (
          <div className="flex items-start gap-3">
            <Avatar name={f.lead} />
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold leading-snug text-ink">{f.lead}</h2>
              <div className="truncate text-[13px] text-sub">{[f.company, f.email].filter(Boolean).join(" · ")}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <GroupBadge group={qc(f)} />
                {f.priority === "high" && <Badge tone="bad">High priority</Badge>}
                <Badge>{f.campaign}</Badge>
              </div>
            </div>
          </div>
        )
      }
      footer={(close) =>
        f && (
          <React.Fragment>
            <div className="mr-auto flex items-center gap-2">
              <label className="text-xs font-medium text-sub" htmlFor="fu-reschedule">Reschedule</label>
              <input id="fu-reschedule" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="ctl !h-8 w-[150px]" />
              <button
                className={SMALL_BTN}
                disabled={!date}
                onClick={async () => {
                  await pt("followups", f.id, {
                    nextAt: new Date(date + "T15:00:00Z").toISOString(),
                    status: f.status === "needs_attention" ? "scheduled" : f.status,
                  });
                  close();
                }}
              >
                Set
              </button>
            </div>
            {f.status !== "completed" && <button className="btn" onClick={async () => { await Hj(f, 1); close(); }}><AlarmClockIcon size={14} />Snooze 1 day</button>}
            <button
              className="btn"
              onClick={() => {
                navigator.clipboard?.writeText(reply).then(() => setCopied(true)).catch(() => {});
              }}
            >
              <CopyIcon size={14} />{copied ? "Copied" : "Copy reply"}
            </button>
            {f.status !== "completed" && <button className="btn-primary" onClick={async () => { await Vj(f); close(); }}><CircleCheckIcon size={14} />Mark done</button>}
          </React.Fragment>
        )
      }
    >
      {f && (
        <div className="space-y-6">
          <div className="rounded-xl bg-accent/[0.07] px-4 py-3">
            <div className="flex items-start gap-1.5 text-[13.5px] font-semibold text-ink">
              <span className="shrink-0">Next action:</span>
              <span className="min-w-0 flex-1"><ActionEditor f={f} className="!font-semibold" /></span>
            </div>
            <div className="mt-0.5 text-xs text-sub">{f.reason} · due {fmt(f.nextAt)} ({Iv(f.nextAt)})</div>
          </div>

          <section>
            <h3 className="mb-3 text-[13px] font-semibold text-ink">Details</h3>
            <KeyValues
              items={[
                [
                  "Status",
                  <select
                    key="status"
                    aria-label="Status"
                    value={f.status || "scheduled"}
                    onChange={(e) => setFollowUpStatus(f, e.target.value)}
                    className="ctl !h-8 pr-8"
                  >
                    {columns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>,
                ],
                ["Campaign", [f.campaign, f.sequence].filter(Boolean).join(" · ")],
                f.step != null && ["Step", f.step],
                ["Previous email", <span key="pe">“{f.prevSubject}” · {fmt(f.prevSentAt)}</span>],
                ["Last interaction", `${f.lastInteraction} · ${Iv(f.lastInteractionAt)}`],
                ["Next follow-up", `${fmt(f.nextAt)} (${Iv(f.nextAt)})`],
                f.completedAt && f.status === "completed" && ["Completed", fmt(f.completedAt)],
                ["Priority", f.priority === "high" ? "High" : "Normal"],
                f.owner && ["Owner", f.owner],
                channelOf(f) && ["Channel", channelOf(f)],
              ]}
            />
          </section>

          <section>
            <h3 className="mb-3 text-[13px] font-semibold text-ink">Conversation</h3>
            {f.thread?.length ? (
              <div className="space-y-2.5">
                {f.thread.map((m, i) => (
                  <div className={clsx("flex", m.from === "us" && "justify-end")} key={i}>
                    <div className={clsx("max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed", m.from === "us" ? "rounded-br-md bg-accent/10" : "rounded-tl-md bg-muted")}>
                      <div className="mb-0.5 text-[11px] text-sub">{m.from === "us" ? "F&F" : firstName} · {fmt(m.at)}</div>
                      <div className="whitespace-pre-wrap break-words text-ink">{m.text}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-line/70 px-4 py-3 text-[13px] text-sub">
                <div className="flex items-center gap-2 font-semibold text-ink"><MailIcon size={13} className="text-sub" />{f.prevSubject || "(no subject)"}</div>
                <div className="mt-1 pl-[21px]">Sent {fmt(f.prevSentAt)}. No reply yet.</div>
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 text-[13px] font-semibold text-ink">Reply</h3>
            <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={6} className="input text-[13.5px] leading-relaxed" aria-label="Reply" />
            <p className="mt-2 text-xs text-sub">Replies are sent from the Instantly inbox. Copy this, then mark the follow-up done.</p>
          </section>
        </div>
      )}
    </Drawer>
  );
}

export { OutreachFollowUpsPage };
export default OutreachFollowUpsPage;
