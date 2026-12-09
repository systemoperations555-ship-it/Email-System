import React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  CircleCheck as CircleCheckIcon,
  CircleX as CircleXIcon,
  Copy as CopyIcon,
  ExternalLink as ExternalLinkIcon,
  Info as InfoIcon,
  LoaderCircle as LoaderCircleIcon,
  Megaphone as MegaphoneIcon,
  Pencil as PencilIcon,
  Plus as PlusIcon,
  Send as SendIcon,
  Sparkles as SparklesIcon,
  Trash2 as Trash2Icon,
} from "lucide-react";
import {
  Badge,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  FilterBar,
  Field,
  FormField,
  KeyValues,
  PageHeader,
  ScoreBadge,
  Select,
  StatStrip,
} from "../../components/ui.jsx";
import { Fv, Gj, To } from "../../data/seed.js";
import { BL, Ca, Dh, Lj, an, dn, fl, kn, mt, ot, pt, qu, yt, zt } from "../../lib/core.js";
import { DrawerBlock, History, MessagePreview, ScoreSummary, fillMerge } from "./LumaApprovalPage.jsx";

function vC(e, t, n = 0) {
  if (e) {
    return {
      all: e.registered,
      approved: e.approved,
      pending: e.pending,
      waitlist: e.waitlist,
      checked_in: e.checkedIn,
      past: e.past,
      custom: n,
    }[t];
  } else {
    return 0;
  }
}

const pNe = ["all", "draft", "pending_approval", "approved_ready", "sent", "failed", "rejected"];

const Zm = an
  .filter((e) => e.bucket !== "Completed" || new Date(e.start).getTime() > Date.now() - 2592000000)
  .sort((e, t) => e.start.localeCompare(t.start));

/* ---------------------------------------------------------------- */
/* Editor: new blast or edit a draft                                 */
/* ---------------------------------------------------------------- */

function BlastEditor({ blast: e, open, onClose, defaultEventId }) {
  const user = kn();
  const [eventId, setEventId] = React.useState(e?.eventId ?? defaultEventId ?? Zm.find((x) => x.bucket === "Upcoming")?.id ?? Zm[0]?.id ?? "");
  const [audience, setAudience] = React.useState(e?.audience ?? "approved");
  const [customCount, setCustomCount] = React.useState(e?.customCount ?? 0);
  const [subject, setSubject] = React.useState(e?.subject ?? "");
  const [body, setBody] = React.useState(e?.body ?? "");
  const [scheduledFor, setScheduledFor] = React.useState(e?.scheduledFor ?? "");
  const [busy, setBusy] = React.useState("");
  const [note, setNote] = React.useState("");
  const event = yt[eventId];
  const recipients = vC(event, audience, customCount);
  const locked = e && ["sent", "failed"].includes(e.status);

  const aiDraft = async () => {
    if (!event) return;
    setBusy("draft");
    setNote("");
    const draft = await BL("blast", { eventName: ot(event.name), city: event.city, date: Lj(event), audience: To[audience], url: event.url });
    setSubject(draft.subject);
    setBody(draft.body);
    setNote(draft.note ?? "Drafted by Claude. Review before submitting.");
    setBusy("");
  };

  const save = async (submit) => {
    if (!event || !subject.trim() || !body.trim()) {
      setNote("Add a subject and a message first.");
      return;
    }
    setBusy(submit ? "submit" : "save");
    setNote("");
    const id = e?.id ?? Ca("bl_");
    const at = new Date().toISOString();
    const doc = {
      id,
      eventId,
      subject,
      body,
      audience,
      customCount: audience === "custom" ? customCount : undefined,
      recipients,
      scheduledFor: scheduledFor || undefined,
      status: submit ? "pending_approval" : e?.status === "rejected" ? "rejected" : "draft",
      createdBy: e?.createdBy ?? user,
      createdAt: e?.createdAt ?? at,
      submittedAt: submit ? at : e?.submittedAt,
      score: e?.score,
      log: [...(e?.log ?? []), ...(e ? [{ at, by: user, action: "edited" }] : [])],
      perf: e?.perf,
    };
    if (submit) {
      const { score, note: scoreNote } = await Dh({
        kind: "Luma blast",
        subject,
        body,
        eventName: ot(event.name),
        audience: `${To[audience]} (${recipients} people)`,
      });
      doc.score = score;
      doc.log.push({ at, by: user, action: "submitted", note: `AI score ${score.overall}/10${scoreNote ? ` · ${scoreNote}` : ""}` });
    }
    await mt("blasts", id, doc);
    setBusy("");
    onClose();
  };

  const lastRejection = e?.status === "rejected" ? e.log.filter((x) => x.action === "rejected").slice(-1)[0] : null;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={640}
      title={e ? "Edit blast" : "New Luma blast"}
      sub="Every blast is scored by AI and needs a person's approval. Nothing is sent from here."
      footer={(close) =>
        locked ? (
          <button className="btn" onClick={close}>Close</button>
        ) : (
          <>
            <button className="btn mr-auto" onClick={close}>Cancel</button>
            <button className="btn" onClick={() => save(false)} disabled={!!busy}>
              {busy === "save" && <LoaderCircleIcon size={14} className="animate-spin" />}
              Save draft
            </button>
            <button className="btn-primary" onClick={() => save(true)} disabled={!!busy} id="submit-approval">
              {busy === "submit" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SendIcon size={14} />}
              {busy === "submit" ? "Scoring…" : "Submit for approval"}
            </button>
          </>
        )
      }
    >
      {locked && <p className="text-[13px] text-sub mb-4 rounded-xl bg-muted/70 px-3.5 py-2.5">This blast was {e.status}. It can no longer be edited.</p>}
      {lastRejection && (
        <div className="rounded-xl bg-danger-soft px-3.5 py-3 text-[13px] mb-4">
          <b className="text-danger">Changes requested by {lastRejection.by}:</b> {lastRejection.note}
        </div>
      )}
      <fieldset disabled={!!locked} className="space-y-5">
        <DrawerBlock title="Event and audience">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Event">
              <select id="blast-event" className="input" value={eventId} onChange={(x) => setEventId(x.target.value)}>
                {Zm.map((x) => (
                  <option value={x.id} key={x.id}>
                    {ot(x.name)} · {x.start.slice(5, 10)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Audience" hint={audience === "custom" ? undefined : `${recipients.toLocaleString()} recipients, from Luma's live counts`}>
              <select id="blast-audience" className="input" value={audience} onChange={(x) => setAudience(x.target.value)}>
                {Object.keys(To).map((k) => (
                  <option value={k} key={k}>
                    {To[k]} ({vC(event, k, customCount).toLocaleString()})
                  </option>
                ))}
              </select>
            </FormField>
            {audience === "custom" && (
              <FormField label="Custom recipients">
                <input type="number" min={0} className="input" value={customCount} onChange={(x) => setCustomCount(Number(x.target.value))} />
              </FormField>
            )}
            <FormField label="Schedule (optional)" hint="A reminder of when to send it in Luma">
              <input type="datetime-local" className="input" value={scheduledFor} onChange={(x) => setScheduledFor(x.target.value)} />
            </FormField>
          </div>
        </DrawerBlock>

        <DrawerBlock
          title="Message"
          action={
            <button className="btn !h-8 !px-2.5 !text-xs" onClick={aiDraft} disabled={!!busy} type="button">
              {busy === "draft" ? <LoaderCircleIcon size={13} className="animate-spin" /> : <SparklesIcon size={13} />}
              AI draft
            </button>
          }
        >
          <div className="space-y-3">
            <FormField label="Subject">
              <input
                id="blast-subject"
                className="input"
                value={subject}
                onChange={(x) => setSubject(x.target.value)}
                placeholder="e.g. 3 days left to apply for SLC VC Reverse Pitch"
              />
            </FormField>
            <FormField label="Body" hint="Merge fields: {{firstName}}. Luma adds the event card and the unsubscribe link.">
              <textarea id="blast-body" className="input min-h-[240px] font-mono text-[13px] leading-relaxed" value={body} onChange={(x) => setBody(x.target.value)} />
            </FormField>
            {note && (
              <p className="text-[12px] text-sub flex gap-1.5">
                <InfoIcon size={13} className="shrink-0 mt-0.5" />
                {note}
              </p>
            )}
          </div>
        </DrawerBlock>
      </fieldset>
    </Drawer>
  );
}

/* ---------------------------------------------------------------- */
/* Detail                                                            */
/* ---------------------------------------------------------------- */

function BlastDrawer({ b: e, open, onClose, onEdit }) {
  const user = kn();
  const navigate = useNavigate();
  const event = yt[e.eventId];
  const [confirm, setConfirm] = React.useState("");
  const [failReason, setFailReason] = React.useState("");
  const [perf, setPerf] = React.useState(e.perf ?? {});
  const [copied, setCopied] = React.useState(false);
  const now = () => new Date().toISOString();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${e.subject}\n\n${e.body}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const header = (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
        <Badge tone={Gj[e.status]}>{Fv[e.status]}</Badge>
        <span className="text-[12px] text-sub truncate">{event ? ot(event.name) : e.eventId}</span>
      </div>
      <h2 className="text-[17px] font-semibold leading-snug text-ink line-clamp-2" title={e.subject}>{e.subject}</h2>
      <div className="text-[13px] text-sub mt-0.5">
        {To[e.audience]} · {e.recipients.toLocaleString()} recipients
      </div>
    </div>
  );

  const footer = (close) => (
    <>
      {["draft", "rejected"].includes(e.status) && (
        <>
          <button className="btn mr-auto" onClick={() => setConfirm("delete")}>
            <Trash2Icon size={14} />
            Delete
          </button>
          <button className="btn-primary" onClick={onEdit}>
            <PencilIcon size={14} />
            Edit and submit
          </button>
        </>
      )}
      {e.status === "pending_approval" && (
        <button className="btn-primary" onClick={() => navigate(`/luma/approval?open=${e.id}`)}>
          Review it in Approval
        </button>
      )}
      {e.status === "approved_ready" && (
        <>
          <button className="btn" onClick={copy}>
            <CopyIcon size={14} />
            {copied ? "Copied" : "Copy content"}
          </button>
          {event && (
            <a className="btn" href={event.url} target="_blank" rel="noreferrer">
              <ExternalLinkIcon size={14} />
              Open event in Luma
            </a>
          )}
          <button className="btn" onClick={() => setConfirm("failed")}>
            <CircleXIcon size={14} />
            Mark failed
          </button>
          <button className="btn-primary" onClick={() => setConfirm("sent")} id="mark-sent">
            <CircleCheckIcon size={14} />
            Mark sent
          </button>
        </>
      )}
      {["sent", "failed"].includes(e.status) && (
        <button className="btn" onClick={close}>Close</button>
      )}
    </>
  );

  return (
    <>
      <Drawer open={open} onClose={onClose} title={e.subject} header={header} width={640} footer={footer}>
        {e.status === "approved_ready" && (
          <div className="rounded-xl bg-accent/10 px-3.5 py-3 text-[13px] mb-4 flex gap-2">
            <InfoIcon size={14} className="text-accent shrink-0 mt-0.5" />
            <span>
              Approved and ready. Send it from Luma (Event → Blasts), then click <b>Mark sent</b>. The dashboard never sends it for you.
            </span>
          </div>
        )}

        <ScoreSummary score={e.score} />

        <DrawerBlock title="Preview">
          <MessagePreview type="Blast" subject={e.subject} body={e.body} sender={user} event={event} to={`${To[e.audience]} (${e.recipients.toLocaleString()})`} />
        </DrawerBlock>

        <DrawerBlock title="Details">
          <KeyValues
            items={[
              [
                "Event",
                event ? (
                  <a href={event.url} target="_blank" rel="noreferrer" className="text-accent inline-flex items-center gap-1">
                    {ot(event.name)} <ExternalLinkIcon size={11} />
                  </a>
                ) : (
                  e.eventId
                ),
              ],
              ["Channel", "Luma blast"],
              ["Audience", To[e.audience]],
              ["Recipients", <span className="num">{e.recipients.toLocaleString()}</span>],
              ["Status", Fv[e.status]],
              ["Created", `${dn(e.createdAt)} by ${e.createdBy}`],
              e.submittedAt ? ["Submitted", dn(e.submittedAt)] : null,
              e.scheduledFor ? ["Planned send", dn(e.scheduledFor)] : null,
              e.sentAt ? ["Sent", dn(e.sentAt)] : null,
              e.failReason ? ["Failure reason", e.failReason] : null,
            ]}
          />
        </DrawerBlock>

        {e.status === "sent" && (
          <DrawerBlock title="Performance">
            <p className="text-[12px] text-sub mb-3">Luma's API does not return blast stats, so enter them from Luma's blast page. Blank means not recorded.</p>
            <div className="grid grid-cols-3 gap-3">
              {["opens", "clicks", "applications48h"].map((k) => (
                <FormField label={k === "applications48h" ? "Applications in 48h" : k[0].toUpperCase() + k.slice(1)} key={k}>
                  <input
                    type="number"
                    min={0}
                    className="input num"
                    value={perf[k] ?? ""}
                    onChange={(x) => setPerf((p) => ({ ...p, [k]: x.target.value === "" ? undefined : Number(x.target.value) }))}
                  />
                </FormField>
              ))}
            </div>
            <div className="flex justify-end mt-3">
              <button className="btn" onClick={() => pt("blasts", e.id, { perf })}>Save performance</button>
            </div>
          </DrawerBlock>
        )}

        <DrawerBlock title="History">
          <History log={[{ at: e.createdAt, by: e.createdBy, action: "created" }, ...e.log]} />
        </DrawerBlock>
      </Drawer>

      {confirm === "sent" && (
        <ConfirmDialog
          title="Mark this blast as sent?"
          body={<>Only do this after you sent it in Luma. It records the send time and counts it in Event Analysis.</>}
          confirm="Mark sent"
          onCancel={() => setConfirm("")}
          onConfirm={async () => {
            await pt("blasts", e.id, { status: "sent", sentAt: now(), log: [...e.log, { at: now(), by: user, action: "sent" }] });
            setConfirm("");
            onClose();
          }}
        />
      )}
      {confirm === "failed" && (
        <ConfirmDialog
          title="Mark as failed"
          body={<input className="input mt-2" autoFocus placeholder="What went wrong?" value={failReason} onChange={(x) => setFailReason(x.target.value)} />}
          confirm="Mark failed"
          danger
          onCancel={() => setConfirm("")}
          onConfirm={async () => {
            await pt("blasts", e.id, {
              status: "failed",
              failReason,
              log: [...e.log, { at: now(), by: user, action: "failed", note: failReason }],
            });
            setConfirm("");
            onClose();
          }}
        />
      )}
      {confirm === "delete" && (
        <ConfirmDialog
          title="Delete this draft?"
          body="This cannot be undone."
          confirm="Delete"
          danger
          onCancel={() => setConfirm("")}
          onConfirm={async () => {
            await qu("blasts", e.id);
            setConfirm("");
            onClose();
          }}
        />
      )}
    </>
  );
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function LumaBlastsPage() {
  const { items, loading, error } = fl();
  const [params, setParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [eventFilter, setEventFilter] = React.useState("all");
  // Editor drawer: `key` remounts it fresh for every open, `open` drives the animation.
  const [editor, setEditor] = React.useState(() => ({ key: 1, blast: undefined, open: !!params.get("new") }));
  const [detailId, setDetailId] = React.useState(null);
  const [detailOpen, setDetailOpen] = React.useState(false);

  const count = (s) => items.filter((b) => b.status === s).length;
  const visible = React.useMemo(
    () => items.filter((b) => (statusFilter === "all" || b.status === statusFilter) && (eventFilter === "all" || b.eventId === eventFilter)),
    [items, statusFilter, eventFilter],
  );
  const detail = items.find((b) => b.id === detailId);
  const toggleStatus = (s) => setStatusFilter((cur) => (cur === s ? "all" : s));
  const openEditor = (blast) => setEditor((cur) => ({ key: cur.key + 1, blast, open: true }));

  const cols = [
    {
      key: "subject",
      label: "Blast",
      sort: (b) => b.subject,
      render: (b) => (
        <div className="min-w-[240px] max-w-[360px]">
          <div className="font-medium text-ink truncate" title={b.subject}>{b.subject}</div>
          <div className="text-[12px] text-sub truncate" title={b.body}>
            {fillMerge(b.body).replace(/\s+/g, " ").slice(0, 140)}
          </div>
          <div className="text-[11.5px] text-sub mt-0.5">by {b.createdBy}</div>
        </div>
      ),
    },
    {
      key: "score",
      label: "Score",
      sort: (b) => b.score?.overall ?? 0,
      render: (b) => (
        <span title={b.score?.summary}>
          <ScoreBadge score={b.score?.overall} />
        </span>
      ),
    },
    { key: "status", label: "Status", sort: (b) => b.status, render: (b) => <Badge tone={Gj[b.status]}>{Fv[b.status]}</Badge> },
    {
      key: "event",
      label: "Event",
      sort: (b) => yt[b.eventId]?.start ?? "",
      render: (b) => (
        <span className="block text-sub whitespace-nowrap truncate max-w-[220px]" title={ot(yt[b.eventId]?.name ?? b.eventId)}>
          {ot(yt[b.eventId]?.name ?? b.eventId)}
        </span>
      ),
    },
    { key: "aud", label: "Audience", render: (b) => <span className="whitespace-nowrap">{To[b.audience]}</span> },
    { key: "rec", label: "Recipients", align: "right", sort: (b) => b.recipients, render: (b) => b.recipients.toLocaleString() },
    {
      key: "when",
      label: "Scheduled / sent",
      sort: (b) => b.sentAt ?? b.scheduledFor ?? "",
      render: (b) => <span className="text-sub whitespace-nowrap">{b.sentAt ? `Sent ${zt(b.sentAt)}` : b.scheduledFor ? dn(b.scheduledFor) : "—"}</span>,
    },
    {
      key: "perf",
      label: "Performance",
      render: (b) =>
        b.perf && (b.perf.opens ?? b.perf.clicks ?? b.perf.applications48h) !== undefined ? (
          <span className="text-[12px] whitespace-nowrap num">
            {b.perf.opens ?? "–"} opens · {b.perf.clicks ?? "–"} clicks · {b.perf.applications48h ?? "–"} apps
          </span>
        ) : (
          <span className="text-[12px] text-sub whitespace-nowrap">Not recorded</span>
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Blasts"
        sub="Draft blasts for an event, get an AI quality score, and send only after a person approves."
        actions={
          <button className="btn-primary" onClick={() => openEditor(undefined)} id="new-blast">
            <PlusIcon size={15} />
            New blast
          </button>
        }
      />
      <StatStrip
        items={[
          { label: "Drafts", value: count("draft") + count("rejected"), onClick: () => toggleStatus("draft"), active: statusFilter === "draft" },
          {
            label: "Awaiting approval",
            value: count("pending_approval"),
            tone: count("pending_approval") ? "warn" : undefined,
            onClick: () => toggleStatus("pending_approval"),
            active: statusFilter === "pending_approval",
          },
          { label: "Ready to send", value: count("approved_ready"), onClick: () => toggleStatus("approved_ready"), active: statusFilter === "approved_ready" },
          { label: "Sent", value: count("sent"), tone: "good", onClick: () => toggleStatus("sent"), active: statusFilter === "sent" },
          {
            label: "Failed",
            value: count("failed"),
            tone: count("failed") ? "bad" : undefined,
            onClick: () => toggleStatus("failed"),
            active: statusFilter === "failed",
          },
        ]}
      />
      <FilterBar
        onClear={() => {
          setStatusFilter("all");
          setEventFilter("all");
        }}
        active={statusFilter !== "all" || eventFilter !== "all"}
      >
        <Field label="Status">
          <Select
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={pNe.map((s) => ({ value: s, label: s === "all" ? "All statuses" : Fv[s] }))}
          />
        </Field>
        <Field label="Event">
          <Select
            label="Event"
            value={eventFilter}
            onChange={setEventFilter}
            options={[{ value: "all", label: "All events" }, ...Zm.map((x) => ({ value: x.id, label: `${ot(x.name)} · ${x.start.slice(5, 10)}` }))]}
          />
        </Field>
      </FilterBar>
      <DataTable
        id="blasts-table"
        rows={visible}
        cols={cols}
        loading={loading}
        error={error}
        onRow={(b) => {
          setDetailId(b.id);
          setDetailOpen(true);
        }}
        rowClass={(b) => (detailOpen && b.id === detailId ? "bg-accent/5" : undefined)}
        initialSort={{ key: "when", dir: "desc" }}
        search={(b) => `${b.subject} ${b.body} ${yt[b.eventId]?.name ?? ""}`}
        searchPlaceholder="Search blasts"
        empty={
          <EmptyState
            icon={MegaphoneIcon}
            title={items.length ? "No blasts match these filters" : "No blasts yet"}
            action={
              <button className="btn-primary" onClick={() => openEditor(undefined)}>
                <PlusIcon size={15} />
                Create the first blast
              </button>
            }
          >
            Blasts you create are saved here for the whole team, scored by AI, and sent to Approval.
          </EmptyState>
        }
      />
      <BlastEditor
        key={editor.key}
        blast={editor.blast}
        open={editor.open}
        defaultEventId={params.get("event") ?? undefined}
        onClose={() => {
          setEditor((cur) => ({ ...cur, open: false }));
          if (params.get("new")) setParams({});
        }}
      />
      {detail && (
        <BlastDrawer
          key={detail.id}
          b={detail}
          open={detailOpen && !editor.open}
          onClose={() => setDetailOpen(false)}
          onEdit={() => {
            setDetailOpen(false);
            openEditor(detail);
          }}
        />
      )}
    </>
  );
}

export { LumaBlastsPage };
export default LumaBlastsPage;
