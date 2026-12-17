/*
  Workflows: the team's automations (create, open, duplicate, delete).
*/
import React from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { Copy as CopyIcon, Plus as PlusIcon, Trash2 as TrashIcon, Workflow as WorkflowIcon } from "lucide-react";
import { Badge, ConfirmDialog, Drawer, EmptyState, PageHeader, StatStrip } from "../../components/ui.jsx";
import { ReplyAlertsPanel } from "./ReplyAlertsPanel.jsx";
import { ACTIONS, CATEGORIES, TEMPLATES, TRIGGERS, allSteps, createFromTemplate, deleteWorkflow, saveWorkflow, uid, useWorkflows, workflowIssues } from "../../lib/workflows.js";

const when = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "—");

function WorkflowCard({ wf, onOpen, onDuplicate, onDelete }) {
  const steps = allSteps(wf);
  const issues = workflowIssues(wf).length;
  const first = wf.triggers[0];
  const T = first ? TRIGGERS[first.type] : null;
  const cats = [...new Set(steps.map((s) => ACTIONS[s.type]?.cat).filter(Boolean))];
  return (
    <div className="card p-4 flex flex-col min-w-0">
      <button type="button" onClick={onOpen} className="text-left flex-1 min-w-0 focus-visible:outline-none group">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className={clsx("h-9 w-9 shrink-0 rounded-[10px] inline-flex items-center justify-center", CATEGORIES.trigger.tile)}>{T ? <T.icon size={16} /> : <WorkflowIcon size={16} />}</span>
            <div className="min-w-0">
              <div className="font-semibold truncate group-hover:text-accent transition-colors" title={wf.name}>{wf.name || "Untitled workflow"}</div>
              <div className="text-xs text-sub truncate">{T ? T.label : "No trigger yet"}{wf.triggers.length > 1 ? ` + ${wf.triggers.length - 1} more` : ""}</div>
            </div>
          </div>
          <Badge tone={wf.status === "published" ? "good" : "neutral"}>{wf.status === "published" ? "Published" : "Draft"}</Badge>
        </div>
        {wf.description && <p className="text-sm text-sub mt-2 line-clamp-2">{wf.description}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {cats.map((c) => <span className={clsx("chip !text-[11px]", CATEGORIES[c].tile)} key={c}>{CATEGORIES[c].label}</span>)}
        </div>
      </button>
      <div className="mt-3 pt-3 border-t border-line flex items-center gap-3 text-xs text-sub">
        <span className="num">{steps.length} step{steps.length === 1 ? "" : "s"}</span>
        {issues > 0 && <span className="text-warning">{issues} to finish</span>}
        <span>Edited {when(wf.updatedAt)}</span>
        <span className="ml-auto flex gap-1">
          <button type="button" className="icon-btn !h-7 !w-7" aria-label={`Duplicate ${wf.name}`} onClick={onDuplicate}><CopyIcon size={13} /></button>
          <button type="button" className="icon-btn !h-7 !w-7" aria-label={`Delete ${wf.name}`} onClick={onDelete}><TrashIcon size={13} /></button>
        </span>
      </div>
    </div>
  );
}

function MyWorkflows({ onCreate }) {
  const navigate = useNavigate();
  const { workflows, loading } = useWorkflows();
  const [del, setDel] = React.useState(null);
  const live = workflows.filter((w) => w.status === "published").length;
  if (loading) return <div className="card p-10 text-center text-sm text-sub">Loading workflows…</div>;
  if (!workflows.length) {
    return (
      <div className="card">
        <EmptyState icon={WorkflowIcon} title="No workflows yet" action={<button type="button" className="btn-primary" onClick={onCreate}><PlusIcon size={15} />Create workflow</button>}>
          Automate replies, follow-ups, clean-up and syncs with other apps. Start from a template or a blank canvas.
        </EmptyState>
      </div>
    );
  }
  return (
    <React.Fragment>
      <StatStrip items={[{ label: "Workflows", value: workflows.length }, { label: "Published", value: live, tone: live ? "good" : undefined }, { label: "Drafts", value: workflows.length - live }]} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <button type="button" onClick={onCreate} className="wf-add-trigger !min-h-[148px] !rounded-[16px] flex-col">
          <PlusIcon size={22} />Create workflow
        </button>
        {workflows.map((wf) => (
          <WorkflowCard
            key={wf.id} wf={wf}
            onOpen={() => navigate(`/workflows/${wf.id}`)}
            onDuplicate={async () => { const copy = { ...JSON.parse(JSON.stringify(wf)), id: uid("wf_"), name: `${wf.name} (copy)`, status: "draft" }; await saveWorkflow(copy); }}
            onDelete={() => setDel(wf)}
          />
        ))}
      </div>
      {del && <ConfirmDialog title={`Delete “${del.name}”?`} body={<p>The workflow and its steps are removed for the whole team.</p>} confirm="Delete" danger onConfirm={async () => { await deleteWorkflow(del.id); setDel(null); }} onCancel={() => setDel(null)} />}
    </React.Fragment>
  );
}

function WorkflowsPage() {
  const navigate = useNavigate();
  const [picking, setPicking] = React.useState(false);
  const { workflows } = useWorkflows();
  const hasSlackStep = workflows.some((w) => w.status === "published" && w.triggers?.some((t) => t.type === "reply_received") && allSteps(w).some((s) => s.type === "slack"));
  const create = async (tplId) => {
    const wf = createFromTemplate(tplId);
    await saveWorkflow(wf);
    navigate(`/workflows/${wf.id}`);
  };
  return (
    <React.Fragment>
      <PageHeader
        title="Workflows"
        sub="Build automations visually: triggers, conditions, delays, follow-ups, apps, webhooks and API calls. Turn on reply alerts below so “Reply received” workflows run on their own."
        actions={<button type="button" className="btn-primary" onClick={() => setPicking(true)}><PlusIcon size={15} />Create workflow</button>}
      />
      <ReplyAlertsPanel hasSlackStep={hasSlackStep} />
      <MyWorkflows onCreate={() => setPicking(true)} />
      <Drawer open={picking} onClose={() => setPicking(false)} title="Create a workflow" sub="Start from a template and change anything, or start blank." width={520}>
        <div className="space-y-2">
          {TEMPLATES.map((t) => (
            <button type="button" key={t.id} onClick={() => create(t.id)} className="w-full text-left rounded-[12px] border border-line px-4 py-3 hover:bg-muted hover:border-accent/40 transition-colors flex items-start gap-3">
              <span className={clsx("h-9 w-9 shrink-0 rounded-[10px] inline-flex items-center justify-center", t.id === "blank" ? "bg-muted text-ink" : CATEGORIES.trigger.tile)}>{t.id === "blank" ? <PlusIcon size={16} /> : <WorkflowIcon size={16} />}</span>
              <span className="min-w-0">
                <span className="block font-medium">{t.label}</span>
                <span className="block text-sm text-sub">{t.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </Drawer>
    </React.Fragment>
  );
}

export { WorkflowsPage };
export default WorkflowsPage;
