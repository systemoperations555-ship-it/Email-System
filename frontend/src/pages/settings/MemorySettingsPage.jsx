/*
  Memory: what the Brain remembers (facts it was told or saved itself) and its recent chats.
  Shared by the whole team and live: kept in Supabase (see lib/brain.js useShared), so a fact anyone adds shows
  for everyone at once. The Brain reads these before answering.
*/
import React from "react";
import { Link } from "react-router-dom";
import { Brain as BrainIcon, MessagesSquare as ChatIcon, Plus as PlusIcon, Trash2 as TrashIcon } from "lucide-react";
import { Badge, ConfirmDialog, EmptyState, PageHeader, Panel } from "../../components/ui.jsx";
import { TOOL_LABELS, addMemory, ago, clearChats, deleteMemory, useShared } from "../../lib/brain.js";

const SOURCE = { you: { label: "You added", tone: "brand" }, brain: { label: "Brain saved", tone: "good" } };

function MemorySettingsPage() {
  const memory = useShared("memory");
  const chats = useShared("chats", 30);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const [confirmClear, setConfirmClear] = React.useState(false);
  const offline = memory.state === "offline";

  const run = async (fn, done) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
      done?.();
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  };

  const add = (e) => {
    e.preventDefault();
    if (text.trim().length < 3) return;
    run(() => addMemory(text.trim()), () => { setText(""); memory.reload(); });
  };

  return (
    <React.Fragment>
      <PageHeader
        title="Memory"
        sub="What the Brain remembers: facts you tell it or it saves while answering, and your recent chats. It checks these before answering."
        actions={<Badge tone={offline ? "warn" : memory.cloud ? "good" : "neutral"}>{offline ? (memory.cloud ? "Can't reach Supabase" : "Backend offline") : `${memory.data.length} memories${memory.cloud ? " · shared live" : ""}`}</Badge>}
      />

      {offline && (
        <div className="card p-4 mb-4 text-[13.5px] text-sub">
          {memory.cloud ? `The shared memory in Supabase could not be loaded: ${memory.error}` : "Memory lives on the backend. Start it to see and change what the Brain remembers."}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <Panel title="Facts" sub="Newest first. Remove anything that is wrong or out of date." flush>
          <form onSubmit={add} className="flex gap-2 px-4 py-3 border-b border-line">
            <input
              className="input flex-1 min-w-0"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              disabled={offline || busy}
              placeholder="Teach it something, e.g. “Our best audience is seed-stage fintech founders in NYC.”"
              aria-label="New memory"
            />
            <button type="submit" className="btn-primary shrink-0" disabled={offline || busy || text.trim().length < 3}>
              <PlusIcon size={14} />Add
            </button>
          </form>
          {note && <p className="px-4 pt-3 text-[13px] text-red-600" role="alert">{note}</p>}
          {memory.data.length === 0 ? (
            <EmptyState icon={BrainIcon} title="Nothing remembered yet">
              Tell the Brain a fact in <Link to="/brain" className="text-accent">Ask the Brain</Link> (“remember that…”), or add one above.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {memory.data.map((m) => (
                <li key={m.id} className="group flex items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] text-ink leading-relaxed">{m.text}</p>
                    <div className="mt-1 flex items-center gap-2 text-[12px] text-sub">
                      <Badge tone={SOURCE[m.source]?.tone ?? "neutral"}>{SOURCE[m.source]?.label ?? m.source}</Badge>
                      {m.by && <span className="truncate max-w-[180px]">{m.by}</span>}
                      <span>{ago(m.created)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn !p-1.5 opacity-60 group-hover:opacity-100 focus-visible:opacity-100"
                    aria-label="Forget this"
                    title="Forget this"
                    disabled={busy}
                    onClick={() => run(() => deleteMemory(m.id), memory.reload)}
                  >
                    <TrashIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Recent chats"
          sub="Questions asked in Ask the Brain."
          action={chats.data.length > 0 && <button type="button" className="btn !py-1 !text-xs" onClick={() => setConfirmClear(true)}>Clear</button>}
          flush
        >
          {chats.data.length === 0 ? (
            <EmptyState icon={ChatIcon} title="No chats yet">Questions you ask the Brain show here.</EmptyState>
          ) : (
            <ul className="divide-y divide-line max-h-[620px] overflow-y-auto scroll-thin">
              {chats.data.map((c) => (
                <li key={c.id} className="px-4 py-3">
                  <div className="text-[13.5px] font-medium text-ink">{c.question}</div>
                  <p className="text-[12.5px] text-sub mt-0.5 line-clamp-3">{c.answer}</p>
                  <div className="mt-1 text-[11.5px] text-sub">
                    {ago(c.created)}
                    {c.tools?.length > 0 && ` · looked at ${[...new Set(c.tools.map((t) => TOOL_LABELS[t] ?? t))].join(", ")}`}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {confirmClear && (
        <ConfirmDialog
          danger={true}
          title="Clear chat history?"
          body={<p>The Brain forgets these conversations. Saved facts stay.</p>}
          confirm="Clear chats"
          onConfirm={() => { setConfirmClear(false); run(clearChats, chats.reload); }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </React.Fragment>
  );
}

export { MemorySettingsPage };
export default MemorySettingsPage;
