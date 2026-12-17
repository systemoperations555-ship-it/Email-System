/*
  Workflow model for the visual builder.

  A workflow is a tree:
    { id, name, description, status: "draft" | "published", settings, triggers: Trigger[], steps: Step[] }
    Trigger = { id, type, config }
    Step    = { id, type, config }                       most nodes
            | { id, type: "if_else", config, branches }   branches = [{ id, name, match, conditions, steps }]
                                                          the last branch is the "None" (else) branch
  Branching nodes (if_else), "goto" and "end" end their list: nothing can follow them in the same column.

  The catalog below describes every trigger and action: its label, icon, category, the fields of its
  settings form, the data it outputs (usable later as {{variables}}), and a one-line summary.
  Saved in the "workflows" store (team database, or this browser in local preview).
*/
import React from "react";
import { ArrowLeftRight, Ban, Bell, Bot, BrainCircuit, CalendarCheck, CalendarClock, CircleStop, Clock, CornerDownRight, FileText, GitBranch, Globe, Hand, Inbox, ListTodo, Mail, MailPlus, MailX, MessageSquare, Repeat, Reply, Send, ShieldCheck, Sheet, Sparkles, Tag, ThumbsUp, Timer, UserMinus, UserPlus, Webhook } from "lucide-react";
import AGENTS from "../data/agents.json";
import { EMAIL_CAMPAIGNS, LUMA_EVENTS } from "./eventMap.js";
import { fn, mt, qu } from "./core.js";

export const STORE = "workflows";

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

export const CATEGORIES = {
  trigger: { label: "Triggers", tile: "bg-success-soft text-success" },
  flow: { label: "Flow & timing", tile: "bg-warning-soft text-warning" },
  email: { label: "Email & Instantly", tile: "bg-accent/10 text-accent" },
  ai: { label: "AI agents", tile: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  people: { label: "People & approvals", tile: "bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  apps: { label: "Integrations", tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  dev: { label: "Webhooks, APIs & data", tile: "bg-muted text-ink" },
};

/* ------------------------------------------------------------------ */
/* Shared option lists                                                 */
/* ------------------------------------------------------------------ */

const campaignOptions = [{ value: "", label: "Any campaign" }, ...EMAIL_CAMPAIGNS.map((c) => ({ value: c.id, label: c.name }))];
const campaignPick = EMAIL_CAMPAIGNS.map((c) => ({ value: c.id, label: c.name }));
const eventOptions = [{ value: "", label: "Any event" }, ...LUMA_EVENTS.map((e) => ({ value: e.id, label: `${e.name} · ${e.date}` }))];
const agentOptions = AGENTS.filter((a) => a.kind !== "assistant").map((a) => ({ value: a.key, label: a.name }));
const INTENTS = ["Interested", "Question", "Not now", "Not interested", "Out of office", "Unsubscribe", "Wrong person", "Bounce"].map((v) => ({ value: v, label: v }));
const UNITS = [{ value: "minutes", label: "Minutes" }, { value: "hours", label: "Hours" }, { value: "days", label: "Days" }, { value: "weeks", label: "Weeks" }];
const ROLES = ["Outbound team", "Lead owner", "Exec", "Ops"].map((v) => ({ value: v, label: v }));
const label = (opts, v) => opts.find((o) => o.value === v)?.label ?? v;
const nameOf = (id) => EMAIL_CAMPAIGNS.find((c) => c.id === id)?.name;

/* Fields every contact-based trigger provides. */
const CONTACT_VARS = [
  ["contact.email", "Email"], ["contact.first_name", "First name"], ["contact.last_name", "Last name"],
  ["contact.company", "Company"], ["contact.title", "Job title"], ["contact.city", "City"], ["contact.linkedin", "LinkedIn URL"],
];
const CAMPAIGN_VARS = [["campaign.name", "Campaign name"], ["campaign.id", "Campaign ID"], ["event.name", "Event name"], ["event.date", "Event date"], ["event.link", "Event link (from Event Map)"]];
const REPLY_VARS = [["reply.text", "Reply text"], ["reply.subject", "Reply subject"], ["reply.intent", "Reply intent"], ["reply.received_at", "Received at"], ["reply.link", "Open in Instantly (link)"]];

/* ------------------------------------------------------------------ */
/* Triggers                                                            */
/* ------------------------------------------------------------------ */

export const TRIGGERS = {
  reply_received: {
    label: "Reply received", icon: Reply, desc: "A lead replies to an Instantly campaign.",
    fields: [
      { key: "campaign", label: "Campaign", type: "select", options: campaignOptions },
      { key: "intents", label: "Only these intents", type: "multi", options: INTENTS, help: "Leave empty for every reply." },
    ],
    vars: [...CONTACT_VARS, ...CAMPAIGN_VARS, ...REPLY_VARS],
    summary: (c) => [c.campaign ? nameOf(c.campaign) : "Any campaign", c.intents?.length ? c.intents.join(", ") : null].filter(Boolean).join(" · "),
  },
  lead_interested: {
    label: "Lead marked interested", icon: ThumbsUp, desc: "A lead's interest status changes to Interested.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: campaignOptions }],
    vars: [...CONTACT_VARS, ...CAMPAIGN_VARS],
    summary: (c) => (c.campaign ? nameOf(c.campaign) : "Any campaign"),
  },
  no_reply: {
    label: "No reply after a while", icon: Timer, desc: "A lead finished the sequence without replying.",
    fields: [
      { key: "campaign", label: "Campaign", type: "select", options: campaignOptions },
      { key: "days", label: "Days after the last step", type: "number", required: true, min: 1, placeholder: "3" },
    ],
    vars: [...CONTACT_VARS, ...CAMPAIGN_VARS],
    summary: (c) => `${c.days || "?"} days · ${c.campaign ? nameOf(c.campaign) : "any campaign"}`,
  },
  email_bounced: {
    label: "Email bounced", icon: MailX, desc: "An email to a lead bounces.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: campaignOptions }, { key: "kind", label: "Bounce type", type: "select", options: [{ value: "", label: "Any" }, { value: "hard", label: "Hard" }, { value: "soft", label: "Soft" }] }],
    vars: [...CONTACT_VARS, ...CAMPAIGN_VARS, ["bounce.reason", "Bounce reason"]],
    summary: (c) => [c.kind ? `${c.kind} bounce` : "Any bounce", c.campaign ? nameOf(c.campaign) : null].filter(Boolean).join(" · "),
  },
  unsubscribed: {
    label: "Lead unsubscribed", icon: UserMinus, desc: "A lead asks to stop or clicks unsubscribe.",
    fields: [], vars: [...CONTACT_VARS, ...CAMPAIGN_VARS], summary: () => "Any campaign",
  },
  lead_added: {
    label: "Lead added to campaign", icon: UserPlus, desc: "A lead is loaded into a campaign.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: campaignOptions }],
    vars: [...CONTACT_VARS, ...CAMPAIGN_VARS], summary: (c) => (c.campaign ? nameOf(c.campaign) : "Any campaign"),
  },
  luma_registered: {
    label: "Registered on Luma", icon: CalendarCheck, desc: "Someone registers for a Luma event.",
    fields: [{ key: "event", label: "Event", type: "select", options: eventOptions }, { key: "status", label: "Status", type: "select", options: [{ value: "", label: "Any" }, { value: "approved", label: "Approved" }, { value: "pending", label: "Pending" }, { value: "waitlist", label: "Waitlist" }] }],
    vars: [...CONTACT_VARS, ["event.name", "Event name"], ["event.date", "Event date"], ["registration.status", "Registration status"]],
    summary: (c) => [c.event ? label(eventOptions, c.event) : "Any event", c.status || null].filter(Boolean).join(" · "),
  },
  event_link_confirmed: {
    label: "Event Map link confirmed", icon: CalendarClock, desc: "A person confirms a campaign's event link.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: campaignOptions }],
    vars: CAMPAIGN_VARS, summary: (c) => (c.campaign ? nameOf(c.campaign) : "Any campaign"),
  },
  webhook: {
    label: "Inbound webhook", icon: Webhook, desc: "Another app sends data to a unique URL.",
    fields: [
      { key: "url", label: "Webhook URL", type: "webhook_url", help: "Send a POST with a JSON body to this URL." },
      { key: "fields", label: "Fields in the payload", type: "list", placeholder: "email", help: "Name the fields you expect. Each becomes a variable." },
    ],
    vars: (c) => (c.fields ?? []).filter(Boolean).map((f) => [`trigger.body.${f}`, `Payload: ${f}`]),
    summary: (c) => ((c.fields ?? []).filter(Boolean).length ? `${c.fields.filter(Boolean).length} fields mapped` : "Waiting for fields"),
  },
  schedule: {
    label: "Schedule", icon: Clock, desc: "Runs on a fixed schedule.",
    fields: [
      { key: "every", label: "Repeat", type: "select", options: [{ value: "hour", label: "Every hour" }, { value: "day", label: "Every day" }, { value: "weekday", label: "Every weekday" }, { value: "week", label: "Every week" }], required: true },
      { key: "time", label: "At (MT)", type: "time" },
    ],
    vars: [["run.date", "Run date"]],
    summary: (c) => `${label([{ value: "hour", label: "Hourly" }, { value: "day", label: "Daily" }, { value: "weekday", label: "Weekdays" }, { value: "week", label: "Weekly" }], c.every) ?? "Not set"}${c.time && c.every !== "hour" ? ` at ${c.time}` : ""}`,
  },
  manual: {
    label: "Manual start", icon: Hand, desc: "A person starts it for a contact.",
    fields: [], vars: CONTACT_VARS, summary: () => "Started by a person",
  },
};

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

const sendNote = "Sends only after a person approves it, and only with the campaign's confirmed Event Map link.";

export const ACTIONS = {
  /* Flow */
  wait: {
    label: "Wait", icon: Clock, cat: "flow", desc: "Pause before the next step.",
    fields: [
      { key: "mode", label: "Wait", type: "segmented", options: [{ value: "duration", label: "For a time" }, { value: "until", label: "Until a time" }, { value: "reply", label: "For a reply" }] },
      { key: "amount", label: "Amount", type: "number", min: 1, show: (c) => c.mode !== "until", required: true, placeholder: "2" },
      { key: "unit", label: "Unit", type: "select", options: UNITS, show: (c) => c.mode !== "until" },
      { key: "weekday", label: "Day", type: "select", options: ["Next business day", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"].map((v) => ({ value: v, label: v })), show: (c) => c.mode === "until" },
      { key: "time", label: "Time (MT)", type: "time", show: (c) => c.mode === "until" },
    ],
    defaults: { mode: "duration", amount: 2, unit: "days", weekday: "Next business day", time: "09:00" },
    out: (c) => (c.mode === "reply" ? [["replied", "Replied (yes/no)"]] : []),
    summary: (c) => (c.mode === "until" ? `Until ${c.weekday} ${c.time ?? ""}` : c.mode === "reply" ? `Up to ${c.amount || "?"} ${c.unit} for a reply` : `${c.amount || "?"} ${c.unit}`),
  },
  if_else: {
    label: "If / Else", icon: GitBranch, cat: "flow", desc: "Split the path by conditions.", branching: true,
    fields: [], summary: (c, s) => `${(s?.branches?.length ?? 1) - 1} condition branch${(s?.branches?.length ?? 1) - 1 === 1 ? "" : "es"} + None`,
  },
  sequence: {
    label: "Follow-up sequence", icon: Repeat, cat: "flow", desc: "A series of timed follow-up emails.",
    fields: [
      { key: "emails", label: "Emails", type: "sequence", help: "Each email waits for its delay after the one before." },
      { key: "stopOnReply", label: "Stop when the lead replies", type: "switch" },
      { key: "approval", label: "Each email needs approval", type: "switch", help: sendNote },
    ],
    defaults: { emails: [{ delay: 2, unit: "days", subject: "", body: "" }, { delay: 4, unit: "days", subject: "", body: "" }], stopOnReply: true, approval: true },
    out: () => [["sequence.replied", "Lead replied (yes/no)"]],
    summary: (c) => `${c.emails?.length ?? 0} emails${c.stopOnReply ? " · stops on reply" : ""}`,
  },
  goto: {
    label: "Go to step", icon: CornerDownRight, cat: "flow", desc: "Jump to another step.", terminal: true,
    fields: [{ key: "target", label: "Step", type: "step", required: true }],
    summary: (c, _s, wf) => (c.target ? `→ ${stepTitle(findStep(wf, c.target)) ?? "missing step"}` : "Pick a step"),
  },
  end: { label: "End workflow", icon: CircleStop, cat: "flow", desc: "Stop here.", terminal: true, fields: [], summary: () => "The contact leaves the workflow" },

  /* Email & Instantly */
  send_reply: {
    label: "Send reply", icon: Send, cat: "email", desc: "Reply in the same email thread.", approval: true,
    fields: [
      { key: "body", label: "Message", type: "textarea", vars: true, required: true, placeholder: "Hi {{contact.first_name}}, …" },
      { key: "useDraft", label: "Use the AI draft from an earlier step", type: "switch" },
    ],
    note: sendNote, summary: (c) => (c.useDraft ? "AI draft · needs approval" : snippet(c.body) || "Write the message"),
  },
  add_to_campaign: {
    label: "Add to campaign", icon: MailPlus, cat: "email", desc: "Load the lead into an Instantly campaign.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: campaignPick, required: true, placeholder: "Pick a campaign" }, { key: "skipIfActive", label: "Skip if already in another campaign", type: "switch" }],
    defaults: { skipIfActive: true }, summary: (c) => nameOf(c.campaign) ?? "Pick a campaign",
  },
  remove_from_campaign: {
    label: "Remove from campaign", icon: Inbox, cat: "email", desc: "Stop sending this lead a campaign.",
    fields: [{ key: "campaign", label: "Campaign", type: "select", options: [{ value: "", label: "Every campaign" }, ...campaignPick] }],
    summary: (c) => nameOf(c.campaign) ?? "Every campaign",
  },
  set_interest: {
    label: "Set interest status", icon: Tag, cat: "email", desc: "Update the lead's status in Instantly.",
    fields: [{ key: "status", label: "Status", type: "select", options: INTENTS, required: true, placeholder: "Pick a status" }],
    summary: (c) => c.status || "Pick a status",
  },
  blocklist: {
    label: "Add to blocklist", icon: Ban, cat: "email", desc: "Never email this address or domain again.",
    fields: [{ key: "scope", label: "Block", type: "segmented", options: [{ value: "email", label: "This email" }, { value: "domain", label: "Whole domain" }] }],
    defaults: { scope: "email" }, summary: (c) => (c.scope === "domain" ? "Whole domain" : "This email"),
  },
  send_email: {
    label: "Send email (team inbox)", icon: Mail, cat: "email", desc: "A new email from a team Gmail inbox.", approval: true,
    fields: [
      { key: "from", label: "From", type: "select", options: ["ian@", "kiran@", "wilmer@", "racquel@"].map((v) => ({ value: v, label: v })), required: true, placeholder: "Pick an inbox" },
      { key: "subject", label: "Subject", type: "text", vars: true, required: true },
      { key: "body", label: "Message", type: "textarea", vars: true, required: true },
    ],
    note: sendNote, summary: (c) => c.subject || "Write the email",
  },

  /* AI agents */
  classify_reply: {
    label: "Classify reply", icon: Sparkles, cat: "ai", desc: "The Inbox Manager tags the reply's intent.",
    fields: [{ key: "text", label: "Text to classify", type: "text", vars: true, placeholder: "{{reply.text}}" }],
    defaults: { text: "{{reply.text}}" },
    out: () => [["ai.intent", "Intent"], ["ai.confidence", "Confidence (0–1)"], ["ai.summary", "One-line summary"]],
    summary: () => "Intent, confidence and summary",
  },
  draft_reply: {
    label: "Draft reply with AI", icon: Bot, cat: "ai", desc: "The Reply Agent writes a draft for review.",
    fields: [{ key: "guidance", label: "Extra guidance", type: "textarea", vars: true, placeholder: "Keep it under 80 words. Offer the next event if they can't make this one." }],
    out: () => [["ai.draft", "Draft text"]], summary: (c) => snippet(c.guidance) || "Uses the Reply Agent's behavior",
  },
  run_agent: {
    label: "Run an agent", icon: BrainCircuit, cat: "ai", desc: "Hand a task to one of your agents.",
    fields: [
      { key: "agent", label: "Agent", type: "select", options: agentOptions, required: true, placeholder: "Pick an agent" },
      { key: "task", label: "Task", type: "textarea", vars: true, required: true, placeholder: "Review {{campaign.name}} and say what to change." },
    ],
    out: () => [["agent.result", "Agent result"]], summary: (c) => label(agentOptions, c.agent) ?? "Pick an agent",
  },

  /* People & approvals */
  approval: {
    label: "Request approval", icon: ShieldCheck, cat: "people", desc: "Wait for a person to approve.",
    fields: [
      { key: "who", label: "Who approves", type: "select", options: ROLES },
      { key: "message", label: "What to check", type: "textarea", vars: true, placeholder: "Approve the reply to {{contact.first_name}}?" },
      { key: "timeout", label: "If nobody answers in (hours)", type: "number", min: 1 },
    ],
    defaults: { who: "Outbound team", timeout: 24 }, out: () => [["approval.approved", "Approved (yes/no)"], ["approval.by", "Approved by"]],
    summary: (c) => `${c.who} · times out after ${c.timeout || "?"} h`,
  },
  notify: {
    label: "Notify the team", icon: Bell, cat: "people", desc: "An in-app alert in the bell.",
    fields: [{ key: "who", label: "Who", type: "select", options: ROLES }, { key: "message", label: "Message", type: "textarea", vars: true, required: true }],
    defaults: { who: "Lead owner" }, summary: (c) => snippet(c.message) || "Write the message",
  },
  task: {
    label: "Create task", icon: ListTodo, cat: "people", desc: "A to-do for a person.",
    fields: [{ key: "title", label: "Task", type: "text", vars: true, required: true }, { key: "who", label: "Assign to", type: "select", options: ROLES }, { key: "dueDays", label: "Due in (days)", type: "number", min: 0 }],
    defaults: { who: "Lead owner", dueDays: 1 }, summary: (c) => c.title || "Name the task",
  },

  /* Apps */
  slack: {
    label: "Slack: post message", icon: MessageSquare, cat: "apps", desc: "Post in a Slack channel.",
    fields: [{ key: "channel", label: "Channel", type: "text", required: true, placeholder: "#outbound" }, { key: "message", label: "Message", type: "textarea", vars: true, required: true }],
    summary: (c) => c.channel || "Pick a channel",
  },
  sheets_row: {
    label: "Google Sheets: add row", icon: Sheet, cat: "apps", desc: "Append a row to a sheet.",
    fields: [
      { key: "sheet", label: "Spreadsheet URL", type: "text", required: true, placeholder: "https://docs.google.com/spreadsheets/d/…" },
      { key: "tab", label: "Tab", type: "text", placeholder: "Sheet1" },
      { key: "columns", label: "Columns", type: "mapping", help: "Column name on the left, value on the right." },
    ],
    out: () => [["sheets.row", "Row number"]], summary: (c) => `${(c.columns ?? []).filter((r) => r.key).length} columns${c.tab ? ` · ${c.tab}` : ""}`,
  },
  notion_page: {
    label: "Notion: create page", icon: FileText, cat: "apps", desc: "Add a page to a Notion database.",
    fields: [{ key: "database", label: "Database", type: "text", required: true, placeholder: "Outbound HQ" }, { key: "title", label: "Title", type: "text", vars: true, required: true }, { key: "props", label: "Properties", type: "mapping" }],
    out: () => [["notion.url", "Page URL"]], summary: (c) => c.database || "Pick a database",
  },
  luma_lookup: {
    label: "Luma: check registration", icon: CalendarCheck, cat: "apps", desc: "Is this person registered for an event?",
    fields: [{ key: "event", label: "Event", type: "select", options: eventOptions }, { key: "email", label: "Email", type: "text", vars: true }],
    defaults: { email: "{{contact.email}}" }, out: () => [["luma.registered", "Registered (yes/no)"], ["luma.status", "Registration status"]],
    summary: (c) => (c.event ? label(eventOptions, c.event) : "Any event"),
  },

  /* Webhooks, APIs & data */
  http: {
    label: "HTTP request", icon: Globe, cat: "dev", desc: "Call any API.",
    fields: [
      { key: "method", label: "Method", type: "segmented", options: ["GET", "POST", "PUT", "PATCH", "DELETE"].map((v) => ({ value: v, label: v })) },
      { key: "url", label: "URL", type: "text", vars: true, required: true, placeholder: "https://api.example.com/leads" },
      { key: "auth", label: "Authentication", type: "select", options: [{ value: "none", label: "None" }, { value: "bearer", label: "Bearer token (from a saved secret)" }, { value: "header", label: "API key header (from a saved secret)" }] },
      { key: "secret", label: "Secret name", type: "text", show: (c) => c.auth && c.auth !== "none", placeholder: "CRM_API_KEY", help: "The name of a secret stored on the server. Never paste the key itself." },
      { key: "headers", label: "Headers", type: "mapping" },
      { key: "query", label: "Query parameters", type: "mapping" },
      { key: "body", label: "JSON body", type: "code", vars: true, show: (c) => !["GET", "DELETE"].includes(c.method), placeholder: '{\n  "email": "{{contact.email}}"\n}' },
      { key: "saveAs", label: "Save response as", type: "text", placeholder: "crm" },
    ],
    defaults: { method: "POST", auth: "none", saveAs: "response" },
    out: (c) => [[`${c.saveAs || "response"}.status`, "Response status"], [`${c.saveAs || "response"}.body`, "Response body"]],
    summary: (c) => `${c.method} ${shortUrl(c.url) || "…"}`,
  },
  webhook_out: {
    label: "Send webhook", icon: Webhook, cat: "dev", desc: "POST this contact's data to a URL.",
    fields: [{ key: "url", label: "URL", type: "text", required: true, placeholder: "https://hooks.example.com/…" }, { key: "payload", label: "Payload", type: "mapping", help: "Field name on the left, value on the right." }],
    summary: (c) => shortUrl(c.url) || "Add a URL",
  },
  map_data: {
    label: "Map data", icon: ArrowLeftRight, cat: "dev", desc: "Reshape data between apps.",
    fields: [{ key: "rows", label: "Mappings", type: "mapping", transform: true, help: "Each new field gets a value from a variable, optionally transformed." }],
    out: (c) => (c.rows ?? []).filter((r) => r.key).map((r) => [`data.${r.key}`, `Mapped: ${r.key}`]),
    summary: (c) => `${(c.rows ?? []).filter((r) => r.key).length} fields`,
  },
};

export const TERMINAL = (type) => !!(ACTIONS[type]?.terminal || ACTIONS[type]?.branching);

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const uid = (p = "n") => p + Math.random().toString(36).slice(2, 8);
const snippet = (t, n = 48) => (t ? (t.length > n ? `${t.slice(0, n).trim()}…` : t) : "");
const shortUrl = (u) => (u ? u.replace(/^https?:\/\//, "").slice(0, 36) : "");
const clone = (x) => JSON.parse(JSON.stringify(x));

export function newTrigger(type) {
  return { id: uid("t"), type, config: {} };
}

export function newStep(type) {
  const def = ACTIONS[type];
  const step = { id: uid("s"), type, config: clone(def.defaults ?? {}) };
  if (type === "if_else") {
    step.branches = [
      { id: uid("b"), name: "Branch 1", match: "all", conditions: [{ field: "", op: "is", value: "" }], steps: [] },
      { id: uid("b"), name: "None", else: true, steps: [] },
    ];
  }
  return step;
}

export function stepTitle(step) {
  if (!step) return null;
  return step.config?.title || ACTIONS[step.type]?.label || step.type;
}

/** Calls fn(step, list, index) for every step, depth first, top to bottom. */
export function walk(steps, fnc) {
  steps.forEach((s, i) => {
    fnc(s, steps, i);
    s.branches?.forEach((b) => walk(b.steps, fnc));
  });
}

export function findStep(wf, id) {
  let hit = null;
  if (wf) walk(wf.steps, (s) => { if (s.id === id) hit = s; });
  return hit;
}

export function allSteps(wf) {
  const out = [];
  walk(wf.steps, (s) => out.push(s));
  return out;
}

/** The list a step is inserted into: the root list, or a branch's list. */
function listFor(wf, branchId) {
  if (!branchId) return wf.steps;
  let list = null;
  walk(wf.steps, (s) => s.branches?.forEach((b) => { if (b.id === branchId) list = b.steps; }));
  return list;
}

/** True when a step inserted at this position would be the last in its list. */
export function isAtEnd(wf, branchId, index) {
  const list = listFor(wf, branchId);
  return !list || index >= list.length;
}

export function insertStep(wf, branchId, index, step) {
  const list0 = listFor(wf, branchId);
  if (!list0) return wf;
  // "Go to" and "End" can only be last: inserting one mid-list would delete the steps after it.
  if (TERMINAL(step.type) && !step.branches && index < list0.length) return wf;
  const next = clone(wf);
  const list = listFor(next, branchId);
  list.splice(index, 0, step);
  // Nothing may follow a branching step: move the rest into its first branch.
  if (step.branches && list.length > index + 1) {
    const tail = list.splice(index + 1);
    step.branches[0].steps.push(...tail);
  }
  return next;
}

export function updateStep(wf, id, patch) {
  const next = clone(wf);
  walk(next.steps, (s) => { if (s.id === id) Object.assign(s, typeof patch === "function" ? patch(s) : patch); });
  return next;
}

export function removeStep(wf, id) {
  const next = clone(wf);
  let removed = null;
  walk(next.steps, (s, list, i) => { if (!removed && s.id === id) { removed = s; list.splice(i, 1); } });
  if (!removed) return wf;
  // Clear "go to" targets that pointed at it or at any step inside its branches.
  const gone = new Set([removed.id]);
  removed.branches?.forEach((b) => walk(b.steps, (s) => gone.add(s.id)));
  walk(next.steps, (s) => { if (s.type === "goto" && gone.has(s.config?.target)) s.config.target = ""; });
  return next;
}

export function duplicateStep(wf, id) {
  const next = clone(wf);
  let done = false;
  walk(next.steps, (s, list, i) => {
    if (done || s.id !== id || TERMINAL(s.type)) return;
    const copy = clone(s);
    copy.id = uid("s");
    list.splice(i + 1, 0, copy);
    done = true;
  });
  return next;
}

/* ------------------------------------------------------------------ */
/* Variables                                                           */
/* ------------------------------------------------------------------ */

function triggerVars(t) {
  const v = TRIGGERS[t.type]?.vars;
  return typeof v === "function" ? v(t.config) : v ?? [];
}

/** Variables available to a step: every trigger's data, plus outputs of the steps that run before it. */
export function varsFor(wf, stepId) {
  const groups = [];
  const seen = new Set();
  const trig = [];
  wf.triggers.forEach((t) => triggerVars(t).forEach(([k, l]) => { if (!seen.has(k)) { seen.add(k); trig.push([k, l]); } }));
  if (trig.length) groups.push({ label: "Trigger", vars: trig });

  // Find the path of steps that runs before stepId.
  const before = [];
  const find = (steps, acc) => {
    for (const s of steps) {
      if (s.id === stepId) { before.push(...acc); return true; }
      if (s.branches) for (const b of s.branches) if (find(b.steps, [...acc, s])) return true;
      acc = [...acc, s];
    }
    return false;
  };
  if (stepId) find(wf.steps, []); else before.push(...allSteps(wf));
  for (const s of before) {
    const out = ACTIONS[s.type]?.out?.(s.config ?? {}) ?? [];
    if (out.length) groups.push({ label: stepTitle(s), vars: out });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const empty = (v) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

export function stepIssues(step) {
  const def = ACTIONS[step.type] ?? TRIGGERS[step.type];
  if (!def) return ["Unknown step"];
  const c = step.config ?? {};
  const out = [];
  for (const f of def.fields ?? []) {
    if (f.show && !f.show(c)) continue;
    if (f.required && empty(c[f.key])) out.push(`${f.label} is required`);
  }
  if (step.type === "if_else") {
    step.branches.filter((b) => !b.else).forEach((b) => {
      if (!b.conditions?.length || b.conditions.some((x) => !x.field || (!["empty", "not_empty"].includes(x.op) && x.value === ""))) out.push(`${b.name}: finish its conditions`);
    });
  }
  if (step.type === "sequence") {
    (c.emails ?? []).forEach((e, i) => { if (!e.subject?.trim() || !e.body?.trim()) out.push(`Email ${i + 1} needs a subject and message`); });
    if (!(c.emails ?? []).length) out.push("Add at least one email");
  }
  if (step.type === "webhook" && empty((c.fields ?? []).filter(Boolean))) out.push("Name at least one payload field");
  return out;
}

export function workflowIssues(wf) {
  const issues = [];
  if (!wf.triggers.length) issues.push({ id: null, text: "Add at least one trigger" });
  wf.triggers.forEach((t) => stepIssues(t).forEach((text) => issues.push({ id: t.id, text: `${TRIGGERS[t.type].label}: ${text}` })));
  if (!wf.steps.length) issues.push({ id: null, text: "Add at least one action" });
  walk(wf.steps, (s) => stepIssues(s).forEach((text) => issues.push({ id: s.id, text: `${stepTitle(s)}: ${text}` })));
  // A "go to" must point at a step that still exists.
  walk(wf.steps, (s) => {
    const target = s.type === "goto" ? s.config?.target : "";
    if (target && !findStep(wf, target)) issues.push({ id: s.id, text: `${stepTitle(s)}: the step it goes to no longer exists` });
  });
  return issues;
}

/* ------------------------------------------------------------------ */
/* Test run with sample data                                           */
/* ------------------------------------------------------------------ */

/* Placeholder values for a dry run. Nothing is sent; no real contact is used. */
export const SAMPLE = {
  "contact.email": "test.contact@example.com", "contact.first_name": "Test", "contact.last_name": "Contact", "contact.company": "Example Co",
  "contact.title": "Founder", "contact.city": "Example City", "campaign.name": EMAIL_CAMPAIGNS[0]?.name ?? "Example campaign",
  "event.name": "Example event", "reply.text": "Sounds interesting, is there still room?", "reply.intent": "Interested",
  "ai.intent": "Interested", "ai.confidence": "0.92", "approval.approved": "yes", "luma.registered": "no", "replied": "no",
};

function check(cond, data) {
  const v = String(data[cond.field] ?? "").toLowerCase();
  const x = String(cond.value ?? "").toLowerCase();
  switch (cond.op) {
    case "is": return v === x;
    case "is_not": return v !== x;
    case "contains": return v.includes(x);
    case "not_contains": return !v.includes(x);
    case "empty": return !v;
    case "not_empty": return !!v;
    case "gt": return Number(v) > Number(x);
    case "lt": return Number(v) < Number(x);
    default: return false;
  }
}

/** Walks the workflow with sample data and returns the steps it would take. */
export function simulate(wf, data = SAMPLE) {
  const log = [];
  const t = wf.triggers[0];
  if (!t) return [{ kind: "error", text: "No trigger to start from." }];
  log.push({ kind: "trigger", text: `Started by “${TRIGGERS[t.type].label}” for ${data["contact.first_name"]} (${data["contact.email"]})` });
  let guard = 0;
  const run = (steps) => {
    for (const s of steps) {
      if (++guard > 60) { log.push({ kind: "error", text: "Stopped after 60 steps (a Go to loop?)" }); return "stop"; }
      const def = ACTIONS[s.type];
      if (s.type === "if_else") {
        const hit = s.branches.find((b) => b.else || (b.match === "any" ? b.conditions.some((c) => check(c, data)) : b.conditions.every((c) => check(c, data))));
        log.push({ kind: "branch", id: s.id, text: `If / Else → took “${hit.name}”` });
        return run(hit.steps);
      }
      if (s.type === "end") { log.push({ kind: "end", id: s.id, text: "Workflow ended" }); return "stop"; }
      if (s.type === "goto") {
        const target = findStep(wf, s.config.target);
        log.push({ kind: "step", id: s.id, text: `Go to “${stepTitle(target) ?? "?"}”` });
        if (!target) return "stop";
        const tail = [];
        let found = false;
        walk(wf.steps, (x, list, i) => { if (!found && x.id === target.id) { tail.push(...list.slice(i)); found = true; } });
        return run(tail);
      }
      log.push({ kind: def?.approval || (s.type === "sequence" && s.config.approval) ? "approval" : "step", id: s.id, text: `${stepTitle(s)}: ${def?.summary?.(s.config ?? {}, s, wf) ?? ""}` });
    }
    return "done";
  };
  if (run(wf.steps) === "done") log.push({ kind: "end", text: "Reached the end of the path" });
  return log;
}

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

function build(name, description, triggers, steps) {
  return { name, description, triggers, steps };
}

export const TEMPLATES = [
  {
    id: "blank", label: "Start from scratch", desc: "An empty canvas. Add triggers and actions yourself.",
    make: () => build("Untitled workflow", "", [], []),
  },
  {
    id: "reply_slack", label: "Reply → Slack message", desc: "Post every lead reply in a Slack channel the moment it arrives.",
    make: () => build("Reply → Slack message", "Tells the team in Slack about every reply a person writes (out-of-office replies are left out).", [{ ...newTrigger("reply_received") }], [
      { ...newStep("slack"), config: { channel: "#outbound", message: "New reply from {{contact.first_name}} {{contact.last_name}} ({{contact.email}}) at {{contact.company}}\nCampaign: {{campaign.name}}\nSubject: {{reply.subject}}\n\n{{reply.text}}\n\nOpen in Instantly: {{reply.link}}" } },
    ]),
  },
  {
    id: "interested", label: "Interested reply → approved answer", desc: "Classify the reply, draft an answer, get approval, send, tell Slack.",
    make: () => {
      const branch = newStep("if_else");
      branch.branches[0].name = "Interested";
      branch.branches[0].conditions = [{ field: "ai.intent", op: "is", value: "Interested" }];
      branch.branches[0].steps = [
        newStep("draft_reply"),
        { ...newStep("send_reply"), config: { useDraft: true, body: "{{ai.draft}}" } },
        { ...newStep("slack"), config: { channel: "#outbound", message: "{{contact.first_name}} at {{contact.company}} is interested in {{event.name}}." } },
      ];
      branch.branches[1].steps = [{ ...newStep("set_interest"), config: { status: "Not now" } }];
      return build("Interested reply → approved answer", "Answers interested leads the same day, with a person approving every reply.", [{ ...newTrigger("reply_received") }], [newStep("classify_reply"), branch]);
    },
  },
  {
    id: "followup", label: "No reply → follow-up sequence", desc: "Two timed follow-ups, stop on reply, then hand to a person.",
    make: () => build("No reply → follow-up sequence", "Follows up twice with leads who never replied.", [{ ...newTrigger("no_reply"), config: { days: 3 } }], [
      { ...newStep("luma_lookup") },
      newStep("sequence"),
      { ...newStep("task"), config: { title: "Call {{contact.first_name}} at {{contact.company}}", who: "Lead owner", dueDays: 1 } },
    ]),
  },
  {
    id: "bounce", label: "Bounce → clean up", desc: "Block hard bounces, remove from campaigns, log to a sheet.",
    make: () => build("Bounce → clean up", "Keeps lists clean and protects deliverability.", [{ ...newTrigger("email_bounced"), config: { kind: "hard" } }], [
      newStep("blocklist"),
      newStep("remove_from_campaign"),
      { ...newStep("sheets_row"), config: { tab: "Bounces", columns: [{ key: "Email", value: "{{contact.email}}" }, { key: "Reason", value: "{{bounce.reason}}" }] } },
    ]),
  },
  {
    id: "webhook", label: "Webhook → CRM sync", desc: "Receive leads from any app, map the fields, push them to your CRM API.",
    make: () => build("Webhook → CRM sync", "Takes leads from a form or another tool and syncs them.", [{ ...newTrigger("webhook"), config: { fields: ["email", "name", "company"] } }], [
      { ...newStep("map_data"), config: { rows: [{ key: "email", value: "{{trigger.body.email}}", transform: "lowercase" }, { key: "full_name", value: "{{trigger.body.name}}", transform: "" }] } },
      { ...newStep("http"), config: { method: "POST", auth: "bearer", secret: "CRM_API_KEY", url: "https://api.example.com/contacts", body: '{\n  "email": "{{data.email}}",\n  "name": "{{data.full_name}}"\n}', saveAs: "crm" } },
    ]),
  },
];

export function createFromTemplate(tplId) {
  const tpl = TEMPLATES.find((t) => t.id === tplId) ?? TEMPLATES[0];
  const base = tpl.make();
  const now = new Date().toISOString();
  return {
    id: uid("wf_"), status: "draft", createdAt: now,
    settings: { reentry: false, stopOnReply: true, window: "business", timezone: "America/Denver" },
    ...base,
  };
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

export function useWorkflows() {
  const { docs, loading } = fn(STORE);
  const list = React.useMemo(() => [...docs].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "")), [docs]);
  return { workflows: list, loading };
}

export const saveWorkflow = (wf) => mt(STORE, wf.id, wf);
export const deleteWorkflow = (id) => qu(STORE, id);
