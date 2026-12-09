import React from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { Archive as ArchiveIcon, CircleCheck as CircleCheckIcon, Copy as CopyIcon, Info as InfoIcon, LoaderCircle as LoaderCircleIcon, MessageSquareReply as ReplyIcon, Send as SendIcon, Sparkles as SparklesIcon, Trash2 as Trash2Icon } from "lucide-react";
import { Lh } from "../../components/shared.jsx";
import { Badge, Drawer, EmptyState, Field, FilterBar, KeyValues, PageHeader, Panel, ProvBadge, ScoreBadge, SearchInput, Segmented, Select, StatStrip } from "../../components/ui.jsx";
import { Ei } from "../../data/seed.js";
import { Ca, Dh, Fu, _P, dn, fh, kn, mt, pl, pt, yt, zL } from "../../lib/core.js";

/* ---------------------------------------------------------------- */
/* Local building blocks                                             */
/* ---------------------------------------------------------------- */

const SMALL_BTN = "btn h-8 !py-0 !px-2.5 !text-[13px]";

const STATUS = {
  new: { label: "Needs reply", tone: "warn" },
  waiting_approval: { label: "In approval", tone: "brand" },
  ready: { label: "Ready to send", tone: "good" },
  answered: { label: "Answered", tone: "neutral" },
  archived: { label: "Archived", tone: "neutral" },
};

const initials = (name = "") => name.split(/\s+/).map((w) => w[0]).filter(Boolean).join("").slice(0, 2).toUpperCase();

function Avatar({ name }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[12px] font-semibold text-accent" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

/** A LinkedIn message bubble. `mine` puts it on the right in our colour. */
function Bubble({ mine, children, meta, clamp }) {
  return (
    <div className={clsx("flex", mine && "justify-end")}>
      <div className={clsx("max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed", mine ? "rounded-br-md bg-accent/10 text-ink" : "rounded-tl-md bg-muted text-ink")}>
        <div className={clsx("whitespace-pre-wrap break-words", clamp && "line-clamp-3")}>{children}</div>
        {meta && <div className="mt-1 text-[11px] text-sub">{meta}</div>}
      </div>
    </div>
  );
}

const copyText = (text) => navigator.clipboard?.writeText(text)?.catch?.(() => {});

/* ---------------------------------------------------------------- */
/* Reply composer: AI draft → approval → mark sent                   */
/* ---------------------------------------------------------------- */

function useReplyComposer(reply, messages) {
  const me = kn();
  const [draft, setDraft] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [note, setNote] = React.useState("");
  const replyId = reply?.id;

  React.useEffect(() => {
    setDraft(null);
    setBusy("");
    setNote("");
  }, [replyId]);

  const ready = reply ? messages.filter((m) => m.liReplyId === reply.id && m.status === "approved_ready").slice(-1)[0] : undefined;
  const lastTheirs = reply ? reply.thread.filter((m) => m.from === "them").slice(-1)[0]?.text ?? "" : "";

  const generate = async () => {
    if (!reply) return;
    const ev = yt[reply.eventId];
    setBusy("ai");
    const out = await zL({
      name: reply.name,
      eventName: Fu(reply.eventId),
      intent: reply.intent,
      hint: "Reply on LinkedIn: short and personal, under 60 words.",
      message: lastTheirs,
      url: ev?.url,
      city: ev?.city,
    });
    setDraft({
      subject: `LinkedIn reply to ${reply.name}`,
      body: out.body.replace(/\n\nBest,\n\{\{sendingAccountFirstName\}\}$/, ""),
    });
    setNote(out.note ?? "");
    setBusy("");
  };

  const submit = async () => {
    if (!reply || !draft) return;
    setBusy("submit");
    const { score, note: scoreNote } = await Dh({
      kind: "Follow-up",
      subject: draft.subject,
      body: draft.body,
      eventName: Fu(reply.eventId),
      audience: "1:1 LinkedIn reply",
      recipient: `${reply.name}, ${reply.title} at ${reply.company}. They wrote: ${lastTheirs}`,
    });
    const id = Ca("fm_");
    const at = new Date().toISOString();
    await mt("followMessages", id, {
      id,
      contactId: reply.contactId ?? "",
      contactName: reply.name,
      company: reply.company,
      eventId: reply.eventId,
      subject: draft.subject,
      body: draft.body,
      status: "pending_approval",
      createdBy: me,
      submittedAt: at,
      score,
      kind: "linkedin",
      liReplyId: reply.id,
      log: [{ at, by: me, action: "submitted", note: `AI score ${score.overall}/10${scoreNote ? ` · ${scoreNote}` : ""}` }],
    });
    await pt("liReplies", reply.id, { status: "waiting_approval" });
    setDraft(null);
    setBusy("");
    setNote("Sent to Approval. Send it from LinkedIn once approved.");
  };

  const markSent = async () => {
    if (!reply || !ready) return;
    const at = new Date().toISOString();
    await pt("liReplies", reply.id, {
      status: "answered",
      thread: [...reply.thread, { from: "us", at, by: me, text: ready.body }],
    });
    await pt("followMessages", ready.id, { status: "sent" });
  };

  return { draft, setDraft, busy, note, ready, generate, submit, markSent };
}

/* ---------------------------------------------------------------- */
/* Page                                                              */
/* ---------------------------------------------------------------- */

function LinkedInRepliesPage() {
  const { items } = _P();
  const messages = pl();
  const [show, setShow] = React.useState("open");
  const [account, setAccount] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [openId, setOpenId] = React.useState(null);

  const isOpen = (status) => ["new", "waiting_approval", "ready"].includes(status);
  const shown = items.filter(
    (r) =>
      (show === "all" || isOpen(r.status)) &&
      (account === "all" || r.account === account) &&
      (!query || `${r.name} ${r.company} ${r.thread.map((m) => m.text).join(" ")}`.toLowerCase().includes(query.toLowerCase())),
  );
  const count = (status) => items.filter((r) => r.status === status).length;
  const selected = items.find((r) => r.id === openId) ?? null;
  const composer = useReplyComposer(selected, messages.items);

  const archive = (r) => pt("liReplies", r.id, { status: "archived" });
  const markAnswered = (r) => pt("liReplies", r.id, { status: "answered" });

  return (
    <React.Fragment>
      <PageHeader
        title="Replies"
        sub="Replies to LinkedIn connection and event messages from every team account. AI drafts a reply; a person approves it and sends it from LinkedIn."
      />
      <StatStrip
        prov="sample"
        items={[
          { label: "Need a reply", value: count("new"), tone: count("new") ? "warn" : "good" },
          { label: "In approval", value: count("waiting_approval") },
          { label: "Ready to send", value: count("ready") },
          { label: "Answered", value: count("answered"), tone: "good" },
          { label: "Interested", value: items.filter((r) => r.intent === "Interested").length },
        ]}
      />
      <FilterBar
        onClear={() => {
          setAccount("all");
          setQuery("");
        }}
        active={account !== "all" || !!query}
      >
        <Field label="Show">
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "open", label: "Open", count: items.filter((r) => isOpen(r.status)).length },
              { value: "all", label: "All", count: items.length },
            ]}
          />
        </Field>
        <Field label="Account">
          <Select label="Account" value={account} onChange={setAccount} options={[{ value: "all", label: "All accounts" }, ...Ei.map((a) => ({ value: a.id, label: a.name }))]} />
        </Field>
        <Field label="Search">
          <SearchInput value={query} onChange={setQuery} placeholder="Name, company or text" />
        </Field>
      </FilterBar>

      <Panel flush title="Conversations" sub={`${shown.length} ${shown.length === 1 ? "conversation" : "conversations"}`}>
        {shown.length ? (
          <ul className="divide-y divide-line border-t border-line/60" id="li-list">
            {shown.map((r) => {
              const last = r.thread.slice(-1)[0];
              const st = STATUS[r.status] ?? { label: r.status, tone: "neutral" };
              return (
                <li key={r.id} className={clsx("px-5 py-4 transition-colors", openId === r.id ? "bg-accent/5" : "hover:bg-accent/[0.03]")}>
                  <div className="flex items-start gap-3">
                    <Avatar name={r.name} />
                    <button type="button" onClick={() => setOpenId(r.id)} className="min-w-0 flex-1 text-left">
                      <div className="flex items-center gap-2">
                        {r.status === "new" && <span className="h-2 w-2 shrink-0 rounded-full bg-accent" aria-label="Unread" />}
                        <span className={clsx("truncate text-[14px] text-ink", r.status === "new" ? "font-semibold" : "font-medium")} title={r.name}>{r.name}</span>
                      </div>
                      <div className="truncate text-xs text-sub" title={`${r.title}, ${r.company}`}>{r.title}, {r.company}</div>
                    </button>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <Badge tone="brand">{r.intent}</Badge>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                  </div>
                  {last && (
                    <button type="button" onClick={() => setOpenId(r.id)} className="mt-3 block w-full pl-12 text-left">
                      <Bubble mine={last.from === "us"} clamp>{last.text}</Bubble>
                    </button>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 pl-12">
                    <div className="min-w-0 flex-1 truncate text-xs text-sub">
                      {dn(r.receivedAt)} · via {fh[r.account]?.name ?? r.account} · {Fu(r.eventId)}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {r.sample && <ProvBadge prov="sample" compact />}
                      {r.status !== "archived" && (
                        <button className={SMALL_BTN} onClick={() => archive(r)}><ArchiveIcon size={13} />Archive</button>
                      )}
                      {r.status !== "answered" && (
                        <button className={SMALL_BTN} onClick={() => markAnswered(r)}><CircleCheckIcon size={13} />Mark answered</button>
                      )}
                      <button className={SMALL_BTN} onClick={() => setOpenId(r.id)}><ReplyIcon size={13} />{r.status === "new" ? "Reply" : "Open"}</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title={items.length ? "Nothing here" : "No replies"}>{items.length ? "No conversations match these filters." : undefined}</EmptyState>
        )}
      </Panel>

      <ReplyDrawer reply={selected} composer={composer} onClose={() => setOpenId(null)} onArchive={archive} onAnswered={markAnswered} />
      <Lh what="Replies" />
    </React.Fragment>
  );
}

function ReplyDrawer({ reply: current, composer, onClose, onArchive, onAnswered }) {
  // Keep the last reply while the drawer animates closed.
  const last = React.useRef(current);
  if (current) last.current = current;
  const reply = current ?? last.current;
  const { draft, setDraft, busy, note, ready, generate, submit, markSent } = composer;
  const st = reply ? STATUS[reply.status] ?? { label: reply.status, tone: "neutral" } : null;

  const footer = () => {
    if (!reply) return null;
    if (draft) {
      return (
        <React.Fragment>
          <button className="btn" onClick={() => setDraft(null)}><Trash2Icon size={14} />Discard</button>
          <button className="btn-primary" onClick={submit} disabled={!!busy} id="li-send-approval">
            {busy === "submit" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SendIcon size={14} />}Send for approval
          </button>
        </React.Fragment>
      );
    }
    return (
      <React.Fragment>
        {reply.status !== "archived" && <button className="btn" onClick={() => onArchive(reply)}><ArchiveIcon size={14} />Archive</button>}
        {reply.status !== "answered" && <button className="btn" onClick={() => onAnswered(reply)}><CircleCheckIcon size={14} />Mark answered</button>}
        {reply.status === "ready" && ready && (
          <React.Fragment>
            <button className="btn" onClick={() => copyText(ready.body)}><CopyIcon size={14} />Copy</button>
            <button className="btn-primary" onClick={markSent} id="li-mark-sent"><CircleCheckIcon size={14} />Mark sent</button>
          </React.Fragment>
        )}
        {reply.status === "new" && (
          <button className="btn-primary" onClick={generate} disabled={!!busy} id="li-ai">
            {busy === "ai" ? <LoaderCircleIcon size={14} className="animate-spin" /> : <SparklesIcon size={14} />}Draft with AI
          </button>
        )}
      </React.Fragment>
    );
  };

  return (
    <Drawer
      open={!!current}
      onClose={onClose}
      width={600}
      header={
        reply && (
          <div className="flex items-start gap-3">
            <Avatar name={reply.name} />
            <div className="min-w-0">
              <h2 className="truncate text-[17px] font-semibold leading-snug text-ink">{reply.name}</h2>
              <div className="truncate text-[13px] text-sub">{reply.title}, {reply.company}</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge tone="brand">{reply.intent}</Badge>
                <Badge tone={st.tone}>{st.label}</Badge>
                {reply.sample && <ProvBadge prov="sample" />}
              </div>
            </div>
          </div>
        )
      }
      footer={footer}
    >
      {reply && (
        <div className="space-y-6" data-li-thread={reply.id}>
          <KeyValues
            items={[
              ["Account", fh[reply.account]?.name ?? reply.account],
              ["Event", Fu(reply.eventId)],
              ["Received", dn(reply.receivedAt)],
            ]}
          />

          <section>
            <h3 className="mb-3 text-[13px] font-semibold text-ink">Conversation</h3>
            <div className="space-y-2.5">
              {reply.thread.map((m, i) => (
                <Bubble key={i} mine={m.from !== "them"} meta={`${m.from === "them" ? reply.name : m.by} · ${dn(m.at)}`}>{m.text}</Bubble>
              ))}
            </div>
          </section>

          <section>
            <div className="mb-3 flex items-center gap-2">
              <SparklesIcon size={14} className="text-accent" />
              <h3 className="text-[13px] font-semibold text-ink">Your reply</h3>
              {reply.status === "ready" && ready?.score?.overall != null && <span className="ml-auto"><ScoreBadge score={ready.score.overall} /></span>}
            </div>
            {draft ? (
              <textarea className="input min-h-[140px] text-[13.5px] leading-relaxed" value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-label="Reply" />
            ) : reply.status === "waiting_approval" ? (
              <p className="rounded-xl bg-muted px-4 py-3 text-sm">
                Waiting in <Link to="/luma/approval?queue=messages" className="font-medium text-accent">Approval</Link>.
              </p>
            ) : reply.status === "ready" && ready ? (
              <Bubble mine>{ready.body}</Bubble>
            ) : reply.status === "answered" ? (
              <p className="rounded-xl bg-muted px-4 py-3 text-sm text-sub">Answered.</p>
            ) : (
              <p className="rounded-xl bg-muted px-4 py-3 text-[13px] text-sub">AI drafts a short LinkedIn reply. It goes to Approval before anyone sends it from LinkedIn.</p>
            )}
            {note && (
              <p className="mt-2 flex gap-1.5 text-xs text-sub"><InfoIcon size={12} className="mt-0.5 shrink-0" />{note}</p>
            )}
          </section>
        </div>
      )}
    </Drawer>
  );
}

export { LinkedInRepliesPage };
export default LinkedInRepliesPage;
