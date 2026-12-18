/*
  Ask the Brain, a floating chat widget in the bottom-right corner of every page (except the full Ask the Brain page).

  - A round button opens a chat window above the page; it can be made larger, minimised again (button, Esc or
    Ctrl+J), and is full screen on phones. Whether it is open is remembered.
  - Context-aware: a page tells the panel what it shows and what the person has selected
    (useBrainContext({ page, summary, focus })). That text goes to the backend with each question
    (POST /api/ai/ask, field `context`), so the Brain answers about the exact integration or graph node on screen.
  - Actions: a page can attach actions to the selected item (test a connection, reconnect, open a setting…).
    The panel never runs one without a confirmation step in the conversation.
  - A chatbot: every question goes with the conversation so far (POST /api/ai/ask, field `history`), and the
    conversation is kept in this browser (localStorage) until "New chat".
  - For an admin the Brain can also propose setup changes (skills, an agent's instructions or model); each shows an
    Approve button and applies only when the admin clicks it. Open pages then reload their agents.
  - Conversation state lives in the provider, so it survives moving between pages.
*/
import React from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowUp as ArrowUpIcon, Check as CheckIcon, Copy as CopyIcon, Crosshair as CrosshairIcon, Loader2 as LoaderIcon, Maximize2 as MaximizeIcon,
  Minimize2 as MinimizeIcon, ChevronDown as ChevronDownIcon, Minus as MinusIcon, RotateCcw as RotateCcwIcon,
  Settings2 as SettingsIcon, Sparkles as SparklesIcon, TriangleAlert as AlertIcon, Wrench as WrenchIcon, X as XIcon, Zap as ZapIcon,
} from "lucide-react";
import { BrainOrb } from "../fx.jsx";
import { BrandLogo } from "../BrandLogo.jsx";
import { applySetupChange, askBrain, providerIntegration, refreshAiStatus, useAiStatus } from "../../lib/ai.js";
import { refreshAgents } from "../../lib/agentSetup.js";
import { useAuth } from "../AuthGate.jsx";

const STORE = "fnf.brainDock.v1";
const CHAT_STORE = "fnf.brainDock.chat.v1";
const MAX_SAVED = 60;
/* Labels for the fields of a setup change the Brain proposes (shown under "Show details"). */
const PROPOSAL_FIELDS = { name: "Skill", agent: "Agent", agents: "Agents", provider: "Provider", model: "Model", description: "Description", body: "Instructions", text: "New instructions" };
/* The chat is saved per signed-in person, so a shared browser never sends one person's chat in another's session. */
const chatKey = (userId) => `${CHAT_STORE}:${userId ?? "local"}`;
try { localStorage.removeItem(CHAT_STORE); } catch { /* the old unkeyed chat, from before it was per person */ }
const readChat = (key) => {
  try {
    const rows = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows
      .filter((m) => m && (m.role === "user" || (m.role === "brain" && !m.error)) && typeof m.text === "string")
      /* A change still "applying" when the page closed may not have gone through: offer Approve again. */
      .map((m) => (m.proposals ? { ...m, proposals: m.proposals.map((p) => (p.state === "applying" ? { ...p, state: "pending" } : p)) } : m));
  } catch { return []; }
};
const MIN_W = 320;
const MAX_W = 760;
const DEFAULT_W = 392;
const clampW = (w) => Math.round(Math.min(Math.max(w, MIN_W), Math.min(MAX_W, Math.max(MIN_W, window.innerWidth * 0.5))));
const readStore = () => { try { return JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {}; } catch { return {}; } };

const DockContext = React.createContext(null);

function useMedia(query) {
  const [match, setMatch] = React.useState(() => window.matchMedia?.(query).matches ?? true);
  React.useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return undefined;
    const on = () => setMatch(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}

/* ---------------------------------------------------------------- provider */

export function BrainDockProvider({ children }) {
  const saved = React.useMemo(readStore, []);
  const [open, setOpenState] = React.useState(saved.open ?? null); // null: the person hasn't chosen yet
  const [width, setWidthState] = React.useState(() => clampW(saved.width ?? DEFAULT_W));
  const [wide, setWide] = React.useState(false);
  const [page, setPage] = React.useState(null);
  const [focus, setFocusState] = React.useState(null);
  const [detached, setDetached] = React.useState(false);
  const { user } = useAuth();
  const storeKey = chatKey(user?.id);
  const [messages, setMessages] = React.useState(() => readChat(storeKey));
  const [loadedKey, setLoadedKey] = React.useState(storeKey);
  if (loadedKey !== storeKey) { setLoadedKey(storeKey); setMessages(readChat(storeKey)); } // someone else signed in
  const [busy, setBusy] = React.useState(false);
  const ai = useAiStatus();

  React.useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify({ open, width })); } catch { /* not remembered */ }
  }, [open, width]);
  /* Keep the chat (not the one-off confirmation cards, which hold functions) across reloads. */
  React.useEffect(() => {
    try {
      const keep = messages.filter((m) => m.role === "user" || (m.role === "brain" && !m.error)).slice(-MAX_SAVED); // errors are for now only
      if (loadedKey === storeKey) localStorage.setItem(storeKey, JSON.stringify(keep));
    } catch { /* not remembered */ }
  }, [messages, storeKey, loadedKey]);

  const setOpen = React.useCallback((v) => setOpenState((o) => (typeof v === "function" ? v(!!o) : v)), []);
  const setWidth = React.useCallback((w) => setWidthState(clampW(w)), []);
  const setFocus = React.useCallback((f) => {
    setFocusState((prev) => {
      if ((prev?.id ?? null) !== (f?.id ?? null)) setDetached(false);
      return f;
    });
  }, []);
  /* Pages may ask for the Brain to be at hand; the floating widget never opens over a page by itself. */
  const suggestOpen = React.useCallback(() => {}, []);

  const activeFocus = detached ? null : focus;

  const context = React.useCallback(() => {
    const parts = [];
    if (page?.name) parts.push(`The person is on the ${page.name} page of the cold email platform.`);
    if (page?.summary) parts.push(`What the page shows:\n${page.summary}`);
    if (activeFocus) {
      parts.push(`They have selected ${activeFocus.kindLabel ?? activeFocus.kind} "${activeFocus.label}"${activeFocus.sub ? ` (${activeFocus.sub})` : ""}.${activeFocus.context ? `\n${activeFocus.context}` : ""}`);
      if (activeFocus.actions?.length) parts.push(`Buttons the page offers for it: ${activeFocus.actions.map((a) => a.label).join(", ")}. You can't press them yourself: tell the person which one to use.`);
    }
    return parts.join("\n\n");
  }, [page, activeFocus]);

  const ask = React.useCallback(async (raw) => {
    const text = String(raw ?? "").trim();
    if (!text || busy) return;
    /* The conversation so far, as the model sees it: earlier questions and the Brain's own answers. */
    const history = messages
      .filter((m) => (m.role === "user" || (m.role === "brain" && !m.error)) && m.text)
      .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.text }));
    setMessages((m) => [...m, { role: "user", text, about: activeFocus?.label ?? null }]);
    setBusy(true);
    let reply;
    /* Always ask the server: it knows whether the model is connected. The status line above can still be
       loading, or have missed the server once while it started, and must never stop a question. */
    try {
      const r = await askBrain(text, history.length > 0, context(), history);
      reply = {
        role: "brain", text: r.text, model: r.model, tools: r.tools ?? [], queued: (r.actions ?? []).length,
        /* Setup changes wait here for the admin's Approve; nothing has changed yet. */
        proposals: (r.proposals ?? []).map((p) => ({ ...p, state: "pending" })),
      };
      if (ai.state !== "ready") refreshAiStatus(); // it answered, so the status line was wrong: check again
    } catch (e) {
      const facts = activeFocus?.facts?.length ? `\n\nHere's what the page shows about ${activeFocus.label}:\n${activeFocus.facts.map((f) => `- ${f}`).join("\n")}` : "";
      const notConnected = /not connected/i.test(e.message);
      reply = {
        role: "brain", error: true, text: `${e.message}${facts}`,
        link: notConnected ? { to: `/settings/integrations?focus=${providerIntegration(ai)}`, label: `Connect ${ai.providerName ?? "a model"}` } : null,
      };
    }
    setMessages((m) => [...m, reply]);
    setBusy(false);
  }, [ai, activeFocus, busy, context, messages]);

  /* Approve (apply now) or dismiss a setup change the Brain proposed in message `index`. */
  const decideProposal = React.useCallback(async (index, id, approve) => {
    const patch = (p) => setMessages((all) => all.map((x, i) => (i !== index ? x : { ...x, proposals: (x.proposals ?? []).map((q) => (q.id === id ? { ...q, ...p } : q)) })));
    const prop = messages[index]?.proposals?.find((q) => q.id === id);
    if (!prop || prop.state !== "pending") return;
    if (!approve) { patch({ state: "dismissed" }); return; }
    patch({ state: "applying" });
    try {
      await applySetupChange(prop.tool, prop.args);
      patch({ state: "applied" });
      refreshAgents();
    } catch (e) {
      patch({ state: "failed", error: e.message });
    }
  }, [messages]);

  const requestAction = React.useCallback((action) => {
    setMessages((m) => [...m, { role: "confirm", action, about: activeFocus?.label ?? null, state: "pending" }]);
  }, [activeFocus]);

  const resolveAction = React.useCallback(async (index, go) => {
    const msg = messages[index];
    if (!msg || msg.state !== "pending") return;
    const patch = (p) => setMessages((m) => m.map((x, i) => (i === index ? { ...x, ...p } : x)));
    if (!go) { patch({ state: "cancelled" }); return; }
    patch({ state: "running" });
    try {
      const result = await msg.action.run();
      patch({ state: "done", result: typeof result === "string" ? result : msg.action.done ?? "Done." });
    } catch (e) {
      patch({ state: "failed", result: e.message });
    }
  }, [messages]);

  const reset = React.useCallback(() => setMessages([]), []);

  const value = React.useMemo(() => ({
    open: !!open, setOpen, width, setWidth, wide, setWide, page, setPage, focus: activeFocus, rawFocus: focus, setFocus,
    detached, setDetached, messages, busy, ask, reset, requestAction, resolveAction, decideProposal, ai, suggestOpen,
  }), [open, setOpen, width, setWidth, wide, page, activeFocus, focus, setFocus, detached, messages, busy, ask, reset, requestAction, resolveAction, decideProposal, ai, suggestOpen]);

  return <DockContext.Provider value={value}>{children}</DockContext.Provider>;
}

export const useBrainDock = () => React.useContext(DockContext);

/**
 * For pages: tell the Brain panel what is on screen.
 * page: page name. summary: plain text of what it shows. suggestions: questions to offer.
 * focus: the selected item ({ id, kind, kindLabel, label, sub, logo|mono|hue|icon, context, facts, suggestions, actions })
 *        or null. Memoize it: a new object on every render re-publishes it.
 */
export function useBrainContext({ page, summary, suggestions, focus, preferOpen = false }) {
  const dock = useBrainDock();
  const setPage = dock?.setPage;
  const setFocus = dock?.setFocus;
  React.useEffect(() => {
    setPage?.({ name: page, summary, suggestions });
  }, [setPage, page, summary, suggestions]);
  React.useEffect(() => () => setPage?.(null), [setPage]);
  React.useEffect(() => { setFocus?.(focus ?? null); }, [setFocus, focus]);
  React.useEffect(() => () => setFocus?.(null), [setFocus]);
  const suggestOpen = dock?.suggestOpen;
  React.useEffect(() => { if (preferOpen) suggestOpen?.(); }, [preferOpen, suggestOpen]);
}

/* ---------------------------------------------------------------- pieces */

function FocusMark({ focus, size = 32 }) {
  if (focus.logo || focus.mono) return <BrandLogo logo={focus.logo} mono={focus.mono} hue={focus.hue} size={size} />;
  const Icon = focus.icon ?? CrosshairIcon;
  return (
    <span className="shrink-0 inline-flex items-center justify-center rounded-[9px]" style={{ width: size, height: size, background: `color-mix(in srgb, ${focus.hue ?? "rgb(var(--accent))"} 15%, transparent)`, color: focus.hue ?? "rgb(var(--accent))" }}>
      <Icon size={size * 0.5} />
    </span>
  );
}

function ConfirmCard({ msg, onResolve }) {
  const { action, state, result } = msg;
  return (
    <div className={clsx("rounded-[14px] border px-3.5 py-3 text-[13px] dock-pop", state === "failed" ? "border-rose-500/30 bg-rose-500/5" : state === "done" ? "border-emerald-500/30 bg-emerald-500/5" : "border-amber-500/30 bg-amber-500/[0.07]")}>
      <div className="flex items-center gap-1.5 font-semibold text-ink">
        {state === "done" ? <CheckIcon size={14} className="text-emerald-600" /> : state === "failed" ? <AlertIcon size={14} className="text-danger" /> : <ZapIcon size={14} className="text-warning" />}
        {action.label}{msg.about ? <span className="font-normal text-sub"> · {msg.about}</span> : null}
      </div>
      {state === "pending" && (
        <>
          <p className="mt-1 text-sub leading-relaxed">{action.confirm ?? "Do this now?"}</p>
          <div className="mt-2.5 flex gap-2">
            <button type="button" className={clsx(action.danger ? "btn-danger-soft" : "btn-primary", "!py-1 !px-3 !text-xs")} onClick={() => onResolve(true)} autoFocus>
              {action.confirmLabel ?? "Confirm"}
            </button>
            <button type="button" className="btn !py-1 !px-3 !text-xs" onClick={() => onResolve(false)}>Cancel</button>
          </div>
        </>
      )}
      {state === "running" && <p className="mt-1 flex items-center gap-1.5 text-sub"><LoaderIcon size={13} className="animate-spin" />Working on it…</p>}
      {state === "cancelled" && <p className="mt-1 text-sub">Cancelled. Nothing changed.</p>}
      {(state === "done" || state === "failed") && <p className={clsx("mt-1 leading-relaxed", state === "failed" ? "text-danger" : "text-sub")} role="status">{result}</p>}
    </div>
  );
}

function Composer({ onSubmit, busy, placeholder, inputRef }) {
  const [value, setValue] = React.useState("");
  React.useLayoutEffect(() => {
    const t = inputRef.current;
    if (!t) return;
    t.style.height = "0px";
    t.style.height = `${Math.min(t.scrollHeight, 160)}px`;
  }, [value, inputRef]);
  const submit = (e) => {
    e?.preventDefault();
    if (!value.trim() || busy) return;
    onSubmit(value);
    setValue("");
  };
  return (
    <form onSubmit={submit} className="dock-composer">
      <label htmlFor="dock-input" className="sr-only">Ask the Brain</label>
      <textarea
        id="dock-input"
        ref={inputRef}
        rows={1}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }}
        placeholder={placeholder}
        className="flex-1 min-w-0 resize-none bg-transparent outline-none text-[14px] leading-[1.45] text-ink placeholder:text-sub/80 py-1.5"
      />
      <button type="submit" className="ask-send shrink-0 disabled:opacity-40" aria-label="Send" disabled={!value.trim() || busy}>
        {busy ? <LoaderIcon size={15} className="animate-spin" /> : <ArrowUpIcon size={16} strokeWidth={2.5} />}
      </button>
    </form>
  );
}

const STATUS_LINE = {
  ready: (ai) => `${ai.providerName} · ${ai.model}`,
  unconfigured: (ai) => `${ai.providerName} not connected`,
  offline: () => "Backend unreachable",
  loading: () => "Checking the Brain…",
};

/* ---------------------------------------------------------------- chat text */

/* Inline markdown: **bold**, *italic*, `code` and [links](https://…). React escapes everything else. */
function inline(text, keyBase) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^\s)]+|#\/[^\s)]*)\)|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const k = `${keyBase}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k} className="font-semibold text-ink">{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded-[5px] bg-muted px-1 py-px font-mono text-[12px]">{t.slice(1, -1)}</code>);
    else if (t.startsWith("[")) {
      const label = t.slice(1, t.indexOf("]("));
      const href = m[2];
      out.push(href.startsWith("#/")
        ? <a key={k} href={href} className="text-accent underline underline-offset-2">{label}</a>
        : <a key={k} href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">{label}</a>);
    } else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** The Brain's reply as light markdown: paragraphs, headings, bullet and numbered lists, code blocks, tables as text. */
export function ChatText({ text }) {
  const blocks = [];
  const lines = String(text ?? "").replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      i++;
      blocks.push(<pre key={blocks.length} className="overflow-x-auto scroll-thin rounded-[10px] bg-muted px-3 py-2 font-mono text-[12px] leading-relaxed">{code.join("\n")}</pre>);
      continue;
    }
    const list = line.match(/^\s*([-*•]|\d+[.)])\s+/);
    if (list) {
      const ordered = /\d/.test(list[1]);
      const items = [];
      while (i < lines.length && /^\s*([-*•]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const Tag = ordered ? "ol" : "ul";
      blocks.push(
        <Tag key={blocks.length} className={clsx("space-y-1 pl-5", ordered ? "list-decimal" : "list-disc")}>
          {items.map((t, j) => <li key={j} className="pl-0.5">{inline(t, `${blocks.length}-${j}`)}</li>)}
        </Tag>,
      );
      continue;
    }
    const heading = line.match(/^#{1,4}\s+(.*)/);
    if (heading) {
      blocks.push(<p key={blocks.length} className="pt-1 font-semibold text-ink">{inline(heading[1], `h${blocks.length}`)}</p>);
      i++;
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^\s*([-*•]|\d+[.)])\s+/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i]) && !lines[i].trim().startsWith("```")) para.push(lines[i++]);
    blocks.push(<p key={blocks.length} className="whitespace-pre-wrap">{inline(para.join("\n"), `p${blocks.length}`)}</p>);
  }
  return <div className="space-y-2 text-[13.5px] leading-relaxed text-ink/90">{blocks}</div>;
}

const TOOL_LABEL = (t) => t.replace(/_/g, " ");

/* Proposals with their own Approve/Dismiss state, for the full Ask the Brain page. */
export function ProposalList({ proposals }) {
  const [items, setItems] = React.useState(() => (proposals ?? []).map((p) => ({ ...p, state: "pending" })));
  const decide = async (id, approve) => {
    const patch = (p) => setItems((all) => all.map((q) => (q.id === id ? { ...q, ...p } : q)));
    const prop = items.find((q) => q.id === id);
    if (!prop || prop.state !== "pending") return;
    if (!approve) { patch({ state: "dismissed" }); return; }
    patch({ state: "applying" });
    try { await applySetupChange(prop.tool, prop.args); patch({ state: "applied" }); refreshAgents(); } catch (e) { patch({ state: "failed", error: e.message }); }
  };
  return items.map((p) => <ProposalCard key={p.id} p={p} onDecide={(approve) => decide(p.id, approve)} />);
}

function ProposalCard({ p, onDecide }) {
  const [open, setOpen] = React.useState(false);
  const details = Object.entries(p.args ?? {}).filter(([k, v]) => PROPOSAL_FIELDS[k] && v !== "" && v != null);
  const shown = (v) => (Array.isArray(v) ? v.join(", ") : String(v));
  return (
    <div className="mt-1.5 rounded-[12px] bg-accent/[0.05] px-3 py-2.5 text-[12px] ring-1 ring-accent/25">
      <div className="flex items-start gap-2">
        <SettingsIcon size={13} className="mt-0.5 shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="font-medium leading-snug text-ink">{p.summary}</div>
          <div className="text-[11px] text-sub">Setup change · needs your approval</div>
        </div>
      </div>
      {details.length > 0 && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="mt-1 text-[11px] text-accent underline underline-offset-2" aria-expanded={open}>
          {open ? "Hide details" : "Show details"}
        </button>
      )}
      {open && (
        <dl className="mt-1.5 space-y-1.5">
          {details.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[10.5px] uppercase tracking-wide text-sub">{PROPOSAL_FIELDS[k]}</dt>
              <dd className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-panel/80 px-2 py-1 font-mono text-[11px] text-ink scroll-thin">{shown(v)}</dd>
            </div>
          ))}
        </dl>
      )}
      {p.state === "pending" && (
        <div className="mt-2 flex gap-2">
          <button type="button" className="btn-primary !h-7 !px-3 !text-xs" onClick={() => onDecide(true)}><CheckIcon size={12} />Approve</button>
          <button type="button" className="btn !h-7 !px-3 !text-xs" onClick={() => onDecide(false)}>Dismiss</button>
        </div>
      )}
      {p.state === "applying" && <div className="mt-2 inline-flex items-center gap-1.5 text-sub"><LoaderIcon size={12} className="animate-spin" />Applying…</div>}
      {p.state === "applied" && (
        <div className="mt-2 flex items-center gap-1.5 text-emerald-600">
          <CheckIcon size={12} />Approved and applied.
          <Link to="/agents/setup" className="ml-auto underline underline-offset-2">Review</Link>
        </div>
      )}
      {p.state === "failed" && <div className="mt-2 text-warning">Couldn't apply it: {p.error}</div>}
      {p.state === "dismissed" && <div className="mt-2 text-sub">Dismissed. Nothing changed.</div>}
    </div>
  );
}

function BrainMessage({ m, index }) {
  const [copied, setCopied] = React.useState(false);
  const dock = useBrainDock();
  const copy = () => {
    navigator.clipboard?.writeText(m.text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); }, () => {});
  };
  return (
    <div className="group flex gap-2.5 dock-pop">
      <span className="pt-0.5"><BrainOrb size={22} /></span>
      <div className="min-w-0 flex-1">
        <div className={clsx("rounded-[18px] rounded-tl-md px-3.5 py-2.5", m.error ? "bg-amber-500/[0.08] ring-1 ring-amber-500/25" : "bg-muted/70")}>
          {m.error && <div className="mb-1 flex items-center gap-1.5 text-[12px] font-semibold text-warning"><AlertIcon size={13} />The Brain couldn't answer</div>}
          <ChatText text={m.text} />
          {m.link && <Link to={m.link.to} className="btn mt-2 !h-8 !text-xs">{m.link.label}</Link>}
        </div>
        {(m.proposals ?? []).map((p) => (
          <ProposalCard key={p.id} p={p} onDecide={(approve) => dock?.decideProposal(index, p.id, approve)} />
        ))}
        {m.queued > 0 && (
          <div className="mt-1.5 flex items-center gap-1.5 rounded-[10px] bg-amber-500/[0.08] px-2.5 py-1.5 text-[11.5px] text-warning">
            <ZapIcon size={12} className="shrink-0" />{m.queued === 1 ? "1 action waits" : `${m.queued} actions wait`} for approval.
            <Link to="/dashboard/approvals" className="ml-auto shrink-0 underline underline-offset-2">Open</Link>
          </div>
        )}
        {!m.error && (
          <div className="mt-1 flex items-center gap-2 px-1 text-[10.5px] text-sub">
            {m.model && <span className="truncate font-mono">{m.model}</span>}
            {m.tools?.length > 0 && <span className="inline-flex items-center gap-1 truncate" title={m.tools.map(TOOL_LABEL).join(", ")}><WrenchIcon size={10} />{m.tools.length} tool{m.tools.length === 1 ? "" : "s"}</span>}
            <button type="button" onClick={copy} className="ml-auto inline-flex items-center gap-1 opacity-0 transition-opacity hover:text-ink focus-visible:opacity-100 group-hover:opacity-100" aria-label="Copy answer">
              {copied ? <CheckIcon size={11} /> : <CopyIcon size={11} />}{copied ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function TypingDots() {
  return (
    <div className="flex items-center gap-2.5" role="status" aria-label="The Brain is typing">
      <BrainOrb size={22} />
      <span className="inline-flex items-center gap-1 rounded-[18px] rounded-tl-md bg-muted/70 px-3.5 py-3">
        {[0, 1, 2].map((n) => <span key={n} className="typing-dot" style={{ animationDelay: `${n * 160}ms` }} />)}
      </span>
    </div>
  );
}

/* ---------------------------------------------------------------- panel */

function DockPanel({ desktop }) {
  const d = useBrainDock();
  const { focus, page, messages, busy, ai } = d;
  const endRef = React.useRef(null);
  const inputRef = React.useRef(null);
  React.useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages.length, busy]);
  React.useEffect(() => { if (!desktop) requestAnimationFrame(() => inputRef.current?.focus()); }, [desktop]);

  const suggestions = (focus?.suggestions ?? page?.suggestions ?? ["What needs my attention?", "How is cold email doing?", "What can you help me with here?"]).slice(0, 4);
  const actions = focus?.actions ?? [];
  const empty = messages.length === 0;
  const subject = focus?.label ?? page?.name ?? "your workspace";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-2.5 px-4 pt-3.5 pb-3">
        <BrainOrb size={26} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[15px] font-semibold leading-tight text-ink">Ask the Brain</h2>
          <Link to="/agents/setup?agent=brain" className="flex items-center gap-1.5 text-[11.5px] text-sub truncate hover:text-ink" title="Change the Brain's model in Agent Setup">
            <span className={clsx("h-1.5 w-1.5 shrink-0 rounded-full", ai.state === "ready" ? "bg-emerald-500" : ai.state === "loading" ? "bg-sub/50 animate-pulse" : "bg-amber-500")} aria-hidden="true" />
            <span className="truncate">{STATUS_LINE[ai.state]?.(ai)}</span>
          </Link>
        </div>
        {!empty && <button type="button" className="icon-btn" onClick={d.reset} aria-label="New chat" title="New chat"><RotateCcwIcon size={15} /></button>}
        {desktop && (
          <button type="button" className="icon-btn" onClick={() => d.setWide((w) => !w)} aria-label={d.wide ? "Make the chat window smaller" : "Make the chat window larger"} title={d.wide ? "Smaller" : "Larger"}>
            {d.wide ? <MinimizeIcon size={15} /> : <MaximizeIcon size={15} />}
          </button>
        )}
        <button type="button" className="icon-btn" onClick={() => d.setOpen(false)} aria-label="Minimise Ask the Brain" title="Minimise (Esc)">
          {desktop ? <MinusIcon size={16} /> : <XIcon size={16} />}
        </button>
      </header>

      {/* What the Brain is looking at */}
      <div className="px-3 pb-2">
        {focus ? (
          <div className="dock-context dock-pop" key={focus.id}>
            <FocusMark focus={focus} size={30} />
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-sub">Looking at · {focus.kindLabel ?? focus.kind}</div>
              <div className="truncate text-[13.5px] font-semibold text-ink" title={focus.label}>{focus.label}</div>
              {focus.sub && <div className="truncate text-[11.5px] text-sub" title={focus.sub}>{focus.sub}</div>}
            </div>
            <button type="button" className="icon-btn !h-7 !w-7" onClick={() => d.setDetached(true)} aria-label={`Stop using ${focus.label} as context`} title="Ask without this context"><XIcon size={13} /></button>
          </div>
        ) : d.rawFocus && d.detached ? (
          <button type="button" className="dock-context w-full text-left !py-2 hover:bg-muted/60" onClick={() => d.setDetached(false)}>
            <CrosshairIcon size={14} className="text-accent" />
            <span className="text-[12.5px] text-sub">Ask about <b className="text-ink">{d.rawFocus.label}</b> again</span>
          </button>
        ) : page?.name ? (
          <div className="flex items-center gap-1.5 px-1 text-[11.5px] text-sub"><CrosshairIcon size={12} />Using what's on the {page.name} page. Select an item to focus.</div>
        ) : null}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin px-4 pb-3" aria-live="polite">
        {empty ? (
          <div className="flex flex-col pt-4 dock-pop">
            <h3 className="font-display text-[19px] font-semibold leading-snug text-ink">How can I help with {subject}?</h3>
            <p className="mt-1 text-[13px] leading-relaxed text-sub">
              Chat with me about anything in the system. {focus ? "I'll answer about the item you selected." : "I can see what this page shows."} I can also add or edit skills, rewrite an agent's instructions or switch its model when you ask.
            </p>
            <ul className="mt-4 flex flex-col gap-1.5">
              {suggestions.map((s) => (
                <li key={s}>
                  <button type="button" onClick={() => d.ask(s)} className="dock-suggestion">
                    <SparklesIcon size={13} className="shrink-0 text-accent" aria-hidden="true" />
                    <span className="min-w-0 flex-1">{s}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="space-y-5 pt-1">
            {messages.map((m, i) => {
              if (m.role === "user") {
                return (
                  <div className="flex flex-col items-end gap-1 dock-pop" key={i}>
                    {m.about && <span className="text-[10.5px] text-sub">about {m.about}</span>}
                    <div className="max-w-[88%] rounded-[18px] rounded-br-md bg-accent px-3.5 py-2 text-[13.5px] leading-relaxed text-white shadow-sm">{m.text}</div>
                  </div>
                );
              }
              if (m.role === "confirm") return <ConfirmCard key={i} msg={m} onResolve={(go) => d.resolveAction(i, go)} />;
              return <BrainMessage key={i} m={m} index={i} />;
            })}
            {busy && <TypingDots />}
            <div ref={endRef} />
          </div>
        )}
      </div>

      <div className="px-3 pb-3 pt-2 border-t border-line/60">
        {actions.length > 0 && (
          <div className="mb-2">
            <div className="mb-1.5 px-1 text-[10.5px] font-semibold uppercase tracking-wide text-sub">Actions for {focus.label}</div>
            <div className="flex gap-1.5 overflow-x-auto scroll-thin pb-0.5">
              {actions.map((a) => (
                <button type="button" key={a.id} onClick={() => d.requestAction(a)} disabled={a.disabled} title={a.disabled ? a.disabledReason : a.confirm}
                  className={clsx("dock-action", a.danger && "is-danger")}>
                  {a.icon ? <a.icon size={13} /> : <ZapIcon size={13} />}{a.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <Composer onSubmit={d.ask} busy={busy} inputRef={inputRef} placeholder={focus ? `Message the Brain about ${focus.label}…` : "Message the Brain…"} />
        <p className="mt-1.5 px-1 text-[10.5px] text-sub">Enter to send · Shift+Enter for a new line · emails and campaign changes wait for approval</p>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- dock */

export function BrainDock() {
  const d = useBrainDock();
  const { pathname } = useLocation();
  const phone = !useMedia("(min-width: 640px)");
  const setOpen = d?.setOpen;

  React.useEffect(() => {
    if (!setOpen) return undefined;
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setOpen]);

  if (!d || pathname === "/brain" || pathname === "/connect-claude") return null;
  /* Setup changes still waiting for Approve, shown on the closed button so they aren't forgotten. */
  const pending = d.messages.reduce((n, m) => n + (m.proposals ?? []).filter((p) => p.state === "pending").length, 0);

  return createPortal(
    <React.Fragment>
      {d.open && (
        <section
          role="dialog" aria-label="Ask the Brain"
          className={clsx("brain-widget", d.wide && "is-wide", phone && "is-phone")}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); d.setOpen(false); } }}
        >
          <DockPanel desktop={!phone} />
        </section>
      )}
      {!(d.open && phone) && (
        <button
          type="button" onClick={() => d.setOpen((o) => !o)} aria-expanded={d.open}
          className={clsx("brain-fab", d.open && "is-open")}
          aria-label={d.open ? "Minimise Ask the Brain (Ctrl+J)" : "Open Ask the Brain (Ctrl+J)"} title="Ask the Brain (Ctrl+J)"
        >
          {d.open ? <ChevronDownIcon size={22} className="text-ink" /> : <BrainOrb size={32} />}
          {!d.open && <span className="brain-fab-label">Ask the Brain</span>}
          {!d.open && pending > 0 && <span className="brain-fab-badge" aria-label={`${pending} change${pending === 1 ? "" : "s"} waiting for approval`}>{pending}</span>}
        </button>
      )}
    </React.Fragment>,
    document.body,
  );
}

/** Header button: opens and closes the panel (the only way in on small screens). */
export function BrainDockToggle() {
  const d = useBrainDock();
  const { pathname } = useLocation();
  if (!d || pathname === "/brain") return null;
  return (
    <button type="button" className={clsx("btn !px-2.5", d.open && "!text-accent")} onClick={() => d.setOpen((o) => !o)} aria-pressed={d.open} aria-label="Ask the Brain (Ctrl+J)" title="Ask the Brain (Ctrl+J)">
      <SparklesIcon size={15} /><span className="hidden xl:inline">Ask</span>
    </button>
  );
}
