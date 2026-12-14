/*
  Skills: the SKILL.md playbooks agents work from.
  Source of truth is the agent registry (GET /api/agents, or the saved snapshot), so this page lists
  exactly the skills agents use.
  - Upload: a SKILL.md file (or one written here) is added to the agents you pick
    (POST /api/agents/{key}/skills, once per agent).
  - Edit: any skill's description and instructions (PUT /api/skills/{name}). A built-in skill keeps its
    Git copy and can be reset to it (DELETE /api/skills/{name}/edit); an uploaded one is rewritten for
    every agent that uses it.
  Both need the backend; with only the saved copy the page is read-only.
*/
import React from "react";
import clsx from "clsx";
import {
  Bot as BotIcon, FileUp as FileUpIcon, LoaderCircle as LoaderIcon, Pencil as PencilIcon, Puzzle as PuzzleIcon,
  RotateCcw as RotateCcwIcon, Search as SearchIcon, TriangleAlert as AlertIcon, Upload as UploadIcon,
} from "lucide-react";
import { Badge, Drawer, EmptyState, KeyValues, PageHeader } from "../../components/ui.jsx";
import { editSkill, resetSkillEdit, uploadSkill, useAgentSetup } from "../../lib/agentSetup.js";

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const RISKY = /https?:\/\/|www\.|\$\s?\d/i; // the backend checks fully; this is an early hint
const TEMPLATE = `---
name: my-skill
description: What this skill is for and when the agent should use it.
---

# My skill

- Write the instructions here, one rule per line.
- Use placeholders such as {{EVENT_LINK}} instead of real links, dates or prices.
`;

function useSkills(agents) {
  return React.useMemo(() => {
    const byName = new Map();
    for (const a of agents) {
      for (const s of a.skills) {
        const cur = byName.get(s.name) ?? { ...s, agents: [] };
        cur.agents.push({ key: a.key, name: a.name });
        byName.set(s.name, cur);
      }
    }
    return [...byName.values()].sort((x, y) => x.name.localeCompare(y.name));
  }, [agents]);
}

/** Frontmatter name/description, for the upload preview. Null if the text has no frontmatter. */
function parseFront(text) {
  const m = text.replace(/\r\n/g, "\n").replace(/^﻿/, "").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return { name: meta.name ?? "", description: meta.description ?? "", body: m[2].trim() };
}

/* ---------------------------------------------------------------- upload drawer */

function UploadDrawer({ open, onClose, agents, onDone }) {
  const [text, setText] = React.useState("");
  const [fileName, setFileName] = React.useState(null);
  const [picked, setPicked] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const [drag, setDrag] = React.useState(false);
  const input = React.useRef(null);
  React.useEffect(() => { if (open) { setText(""); setFileName(null); setPicked([]); setError(null); } }, [open]);

  const load = async (file) => {
    if (!file) return;
    if (file.size > 20_000) { setError("The file is too large. Keep a skill under 20 KB."); return; }
    setText(await file.text());
    setFileName(file.name);
    setError(null);
  };
  const front = text.trim() ? parseFront(text) : null;
  const problem = !text.trim() ? null
    : !front ? "Start the file with a --- block holding name: and description:."
      : !NAME.test(front.name) ? "The name must be lowercase words joined by hyphens, like my-skill."
        : !front.description ? "Add a description: line to the frontmatter."
          : front.body.length < 20 ? "Write the instructions below the frontmatter."
            : null;
  const toggle = (key) => setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));

  const submit = async () => {
    setBusy(true);
    setError(null);
    const failed = [];
    for (const key of picked) {
      try { await uploadSkill(key, text); } catch (e) { failed.push(`${agents.find((a) => a.key === key)?.name ?? key}: ${e.message}`); }
    }
    setBusy(false);
    const ok = picked.length - failed.length;
    if (ok) onDone(`Uploaded ${front.name} to ${ok} agent${ok === 1 ? "" : "s"}.`);
    if (failed.length) setError(failed.join("\n"));
    else onClose();
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Upload a skill"
      sub="A SKILL.md file: a --- frontmatter block with name and description, then the instructions."
      width={620}
      footer={
        <div className="flex items-center justify-end gap-2">
          {picked.length > 0 && !problem && text.trim() && <span className="mr-auto text-xs text-sub">Adds to {picked.length} agent{picked.length === 1 ? "" : "s"}</span>}
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={busy || !text.trim() || !!problem || !picked.length} onClick={submit}>
            {busy ? <LoaderIcon size={14} className="animate-spin" /> : <UploadIcon size={14} />}Upload
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-sub">1 · The skill</span>
            {!text && <button type="button" className="text-xs text-accent hover:underline" onClick={() => { setText(TEMPLATE); setFileName(null); }}>Start from a template</button>}
          </div>
          {!text ? (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files?.[0]); }}
              className={clsx("w-full rounded-[14px] border-2 border-dashed p-8 text-center transition-colors", drag ? "border-accent bg-accent/10" : "border-line hover:border-accent/50 hover:bg-accent/5")}
            >
              <FileUpIcon size={22} className="mx-auto text-accent" />
              <span className="mt-2 block text-sm font-medium">Drop a SKILL.md here, or click to choose</span>
              <span className="mt-1 block text-xs text-sub">.md or .txt, up to 20 KB</span>
            </button>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 text-xs text-sub">
                <span className="truncate">{fileName ? <>From <b className="text-ink">{fileName}</b>. You can still edit it below.</> : "Edit the text below."}</span>
                <button type="button" className="ml-auto shrink-0 text-accent hover:underline" onClick={() => { setText(""); setFileName(null); }}>Start over</button>
              </div>
              <textarea className="input w-full font-mono text-[12.5px] leading-relaxed" rows={12} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} aria-label="SKILL.md text" />
              {problem ? (
                <p className="text-xs text-danger flex items-center gap-1.5"><AlertIcon size={13} className="shrink-0" />{problem}</p>
              ) : front && (
                <div className="rounded-[10px] bg-muted px-3 py-2 text-xs">
                  <div className="flex items-center gap-2"><PuzzleIcon size={13} className="text-accent" /><code className="font-semibold text-ink">{front.name}</code></div>
                  <p className="mt-1 text-sub">{front.description}</p>
                  {RISKY.test(front.body) && <p className="mt-1.5 text-amber-600 dark:text-amber-400">This looks like it has a link or price. Skills can't contain them; use placeholders.</p>}
                </div>
              )}
            </div>
          )}
          <input ref={input} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ""; }} />
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-sub">2 · Which agents use it</span>
            <button type="button" className="text-xs text-accent hover:underline" onClick={() => setPicked(picked.length === agents.length ? [] : agents.map((a) => a.key))}>{picked.length === agents.length ? "Clear" : "Select all"}</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {agents.map((a) => {
              const on = picked.includes(a.key);
              return (
                <label key={a.key} className={clsx("flex cursor-pointer items-center gap-2.5 rounded-[10px] border px-3 py-2 text-sm transition-colors", on ? "border-accent bg-accent/10" : "border-line hover:bg-muted")}>
                  <input type="checkbox" className="accent-[rgb(var(--accent))]" checked={on} onChange={() => toggle(a.key)} />
                  <BotIcon size={14} className={on ? "text-accent" : "text-sub"} />
                  <span className="truncate">{a.name}</span>
                </label>
              );
            })}
          </div>
        </section>
        {error && <p className="whitespace-pre-line text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Drawer>
  );
}

/* ---------------------------------------------------------------- skill drawer (read / edit) */

function SkillDrawer({ skill, online, onClose, onSaved }) {
  const [editing, setEditing] = React.useState(false);
  const [desc, setDesc] = React.useState("");
  const [body, setBody] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(null);
  const shownName = React.useRef(null);
  React.useEffect(() => {
    if (!skill) { shownName.current = null; return; }
    if (shownName.current !== skill.name) setEditing(false);
    shownName.current = skill.name;
    setDesc(skill.description);
    setBody(skill.body);
    setError(null);
  }, [skill]);
  const dirty = !!skill && (desc.trim() !== skill.description.trim() || body.trim() !== skill.body.trim());
  const close = () => { if (!busy) onClose(); };

  const run = async (fn, message) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setEditing(false);
      onSaved(message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const save = () => run(() => editSkill(skill.name, desc, body), `Saved ${skill.name}. Agents use it from their next run.`);
  const reset = () => run(() => resetSkillEdit(skill.name), `${skill.name} is back to its original text.`);
  const cancel = () => { setEditing(false); setDesc(skill.description); setBody(skill.body); setError(null); };

  return (
    <Drawer
      open={!!skill}
      onClose={close}
      title={skill?.name}
      sub={editing ? "Edit the description and instructions. Agents use the new text from their next run." : skill?.description}
      width={640}
      footer={skill && (
        editing ? (
          <div className="flex items-center justify-end gap-2">
            {dirty && <span className="mr-auto text-xs text-sub">Unsaved changes</span>}
            <button type="button" className="btn" disabled={busy} onClick={cancel}>Cancel</button>
            <button type="button" className="btn-primary" disabled={busy || !dirty || !desc.trim() || body.trim().length < 20} onClick={save}>
              {busy && <LoaderIcon size={14} className="animate-spin" />}Save
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-end gap-2">
            {!online && <span className="mr-auto text-xs text-sub">Start the backend to edit</span>}
            {skill.edited && <button type="button" className="btn" disabled={!online || busy} onClick={reset}><RotateCcwIcon size={14} />Reset to original</button>}
            <button type="button" className="btn-primary" disabled={!online || busy} onClick={() => setEditing(true)}><PencilIcon size={14} />Edit</button>
          </div>
        )
      )}
    >
      {skill && (
        <div>
          <KeyValues items={[
            ["Used by", skill.agents.map((a) => a.name).join(", ")],
            ["Source", skill.uploaded ? "Uploaded" : skill.edited ? "Built-in, edited here" : "Built-in"],
            ["File", <code key="f" className="text-[12px]">{skill.path}</code>],
          ]} />
          {skill.agents.length > 1 && editing && <p className="mt-3 text-xs text-sub">This changes the skill for all {skill.agents.length} agents that use it.</p>}
          {editing ? (
            <div className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">Description</span>
                <textarea className="input w-full" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={500} />
                <span className="text-xs text-sub">What the skill is for and when to use it. {desc.length}/500</span>
              </label>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium">Instructions</span>
                <textarea className="input w-full font-mono text-[12.5px] leading-relaxed" rows={18} value={body} onChange={(e) => setBody(e.target.value)} spellCheck={false} />
                <span className="text-xs text-sub">No links, dates or prices; use placeholders such as {"{{EVENT_LINK}}"}. {body.length.toLocaleString()} characters</span>
              </label>
            </div>
          ) : (
            <pre className="mt-4 whitespace-pre-wrap text-[13px] leading-relaxed font-sans">{skill.body}</pre>
          )}
          {error && <p className="mt-3 text-sm text-danger" role="alert">{error}</p>}
        </div>
      )}
    </Drawer>
  );
}

/* ---------------------------------------------------------------- page */

function SkillsSettingsPage() {
  const { agents, source, reload } = useAgentSetup();
  const skills = useSkills(agents);
  const online = source === "live";
  const [q, setQ] = React.useState("");
  const [openName, setOpenName] = React.useState(null);
  const [uploading, setUploading] = React.useState(false);
  const [note, setNote] = React.useState(null);
  const open = skills.find((s) => s.name === openName) ?? null;
  const shown = skills.filter((s) => `${s.name} ${s.description} ${s.agents.map((a) => a.name).join(" ")}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <React.Fragment>
      <PageHeader
        title="Skills"
        sub={<>The playbooks agents work from, one per <code>SKILL.md</code>. Open a skill to read or edit it, or upload a new one.</>}
        actions={
          <div className="flex items-center gap-2">
            <Badge tone={online ? "good" : "neutral"}>{skills.length} skills · {source === "loading" ? "loading" : online ? "live" : "saved copy"}</Badge>
            <button type="button" className="btn-primary" disabled={!online} onClick={() => setUploading(true)} title={online ? undefined : "Start the backend to upload skills"}>
              <UploadIcon size={14} />Upload skill
            </button>
          </div>
        }
      />
      {source === "snapshot" && (
        <p className="mb-4 flex items-center gap-2 rounded-[10px] bg-muted px-4 py-3 text-sm text-sub">
          <AlertIcon size={15} className="shrink-0" />The backend is offline, so this is the saved copy. Start it to upload or edit skills.
        </p>
      )}
      {note && <p className="mb-4 text-sm text-sub" role="status">{note}</p>}
      <label className="relative block max-w-sm mb-4">
        <SearchIcon size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-sub" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a skill" aria-label="Find a skill" className="ctl w-full !pl-8" />
      </label>
      {!shown.length ? (
        <div className="card"><EmptyState icon={PuzzleIcon} title="No skills match">Try another search.</EmptyState></div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <button type="button" onClick={() => setOpenName(s.name)} className="group card p-4 text-left flex flex-col min-w-0 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40" key={s.name}>
              <div className="flex items-center gap-2 min-w-0">
                <PuzzleIcon size={16} className="text-accent shrink-0" />
                <code className="text-sm font-semibold truncate" title={s.name}>{s.name}</code>
                {s.uploaded && <Badge tone="brand">Uploaded</Badge>}
                {s.edited && <Badge tone="warn">Edited</Badge>}
                {online && <PencilIcon size={13} className="ml-auto shrink-0 text-sub opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />}
              </div>
              <p className="text-sm text-sub mt-2 flex-1 line-clamp-3">{s.description}</p>
              <div className="mt-3 pt-3 border-t border-line flex flex-wrap gap-1.5 items-center text-xs text-sub">
                <BotIcon size={12} />
                {s.agents.map((a) => <span className="chip bg-muted" key={a.key}>{a.name}</span>)}
              </div>
            </button>
          ))}
        </div>
      )}

      <SkillDrawer skill={open} online={online} onClose={() => setOpenName(null)} onSaved={(message) => { setNote(message); reload(); }} />
      <UploadDrawer open={uploading} onClose={() => setUploading(false)} agents={agents} onDone={(m) => { setNote(m); reload(); }} />
    </React.Fragment>
  );
}

export { SkillsSettingsPage };
export default SkillsSettingsPage;
