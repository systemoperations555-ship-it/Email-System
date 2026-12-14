import React from "react";
import { Activity as ActivityIcon, Settings2 as Settings2Icon, Bot as BotIcon, Brain as BrainIcon, CalendarDays as CalendarDaysIcon, ChartColumn as ChartColumnIcon, ClipboardCheck as ClipboardCheckIcon, FileChartColumnIncreasing as FileChartColumnIncreasingIcon, Gauge as GaugeIcon, Inbox as InboxIcon, LayoutDashboard as LayoutDashboardIcon, ListOrdered as ListOrderedIcon, Mail as MailIcon, Network as NetworkIcon, Repeat as RepeatIcon, Settings as SettingsIcon, Workflow as WorkflowIcon } from "lucide-react";
import { supabaseDb } from "./supabaseStore.js";
import AGENT_REGISTRY from "../data/agents.json";
import { Ad, Cv, Js, Kf, Mj, Vo, fB, gC, kP, lC, pP, si, vP } from "../data/seed.js";

const ir = Object.fromEntries(Ad.map(e => [e.id, e]));

const js = Object.fromEntries(si.map(e => [e.id, e]));

const Vu = Object.fromEntries(Js.map(e => [e.id, e]));

const Tb = new Date(Cv + "T12:00:00Z").getTime();

const an = fB.map(e => {
  const t = si.find(a => a.id === Mj[e.id]);
  const n = new Date(e.start).getTime();
  const r = n < Tb ? "Completed" : n - Tb <= Kf * 14 ? "Upcoming" : "Future";
  return {
    ...e,
    bucket: r,
    description: lC[e.type] ?? lC.Other,
    venue: t == null ? undefined : t.venue,
    sponsors: ((t == null ? undefined : t.sponsors) ?? []).map(a => {
      var s;
      return {
        id: a,
        name: ((s = Vu[a]) == null ? undefined : s.name) ?? a
      };
    }),
    regTarget: t == null ? undefined : t.regTarget,
    approvedTarget: t == null ? undefined : t.approvedTarget,
    presenters: t != null && t.presentersTarget ? {
      confirmed: t.presentersConfirmed ?? 0,
      target: t.presentersTarget
    } : undefined,
    notes: t == null ? undefined : t.notes,
    approved: e.statuses.approved ?? 0,
    pending: e.statuses.pending_approval ?? 0,
    waitlist: e.statuses.waitlist ?? 0,
    declined: e.statuses.declined ?? 0
  };
});

/*
  The team is the real agent registry (backend/agents/registry.py; snapshot in data/agents.json).
  Status, counts and activity stay empty until the agents run against live data.
*/
const POD_BY_KIND = { head: "Head", specialist: "Specialists", assistant: "Assistants" };

for (const a of AGENT_REGISTRY) {
  const head = a.kind === "head";
  Vo.push({
    id: a.key,
    name: a.name,
    role: head ? "Coordinator" : a.kind === "assistant" ? "Assistant" : "Specialist",
    kind: head ? "coordinator" : "specialist",
    // Only specialists take work from the Orchestrator; assistants answer people directly.
    parentId: a.kind === "specialist" ? "orchestrator" : undefined,
    pod: POD_BY_KIND[a.kind] ?? "Specialists",
    department: undefined,
    description: a.role,
    responsibilities: a.tasks ?? [],
    objectives: [],
    status: a.status === "live" ? "Idle" : "Not deployed",
    statusReason: a.status === "live" ? "Deployed; no runs recorded yet." : `Planned for ${a.milestone ?? "a later milestone"}.`,
    model: a.limits?.model ?? "",
    tools: (a.tools ?? []).map(t => t.name),
    skills: (a.skills ?? []).map(t => t.name),
    knowledge: [],
    systemPrompt: a.prompt ?? "",
    behavior: { interpret: "", process: "", decide: "", respond: "", collaborate: "", unknowns: "", style: "", restrictions: [], situations: [], escalation: "", reporting: "" },
    autonomy: [],
    completed: 0,
    active: 0,
    lastActive: "—",
    children: []
  });
}

for (const e of Vo) {
  if (e.parentId) Vo.find(t => t.id === e.parentId)?.children.push(e.id);
}

const Tn = Object.fromEntries(Vo.map(e => [e.id, e]));

const Yl = Tn.orchestrator;

const va = Vo.filter(e => e.kind === "specialist");

const Ev = Array.from(new Set(va.map(e => e.pod)));

const fP = React.createContext({
  current: null,
  open: () => {},
  close: () => {}
});

const Xi = () => React.useContext(fP);

const zj = [{
  to: "/dashboard",
  label: "Dashboard",
  icon: LayoutDashboardIcon,
  desc: "Email overview, approvals and analytics",
  children: [{
    to: "/",
    label: "Overview",
    icon: GaugeIcon,
    desc: "Email performance, campaigns, drafts and what needs you today"
  }, {
    to: "/dashboard/approvals",
    label: "Approval Center",
    icon: ClipboardCheckIcon,
    desc: "Email drafts and replies waiting for a person"
  }, {
    to: "/analytics",
    label: "Analytics",
    icon: ChartColumnIcon,
    desc: "Email funnels, trends and campaigns"
  }]
}, {
  to: "/outreach/follow-ups",
  label: "Email Outreach",
  icon: MailIcon,
  desc: "Follow-ups, inbox, sequences",
  children: [{
    to: "/outreach/follow-ups",
    label: "Follow-Ups",
    icon: RepeatIcon,
    desc: "Next steps by urgency"
  }, {
    to: "/outreach/inbox",
    label: "Inbox",
    icon: InboxIcon,
    desc: "Classified replies with drafts"
  }, {
    to: "/outreach/sequences",
    label: "Sequences & A/B",
    icon: ListOrderedIcon,
    desc: "Steps, subject lines, experiments"
  }, {
    to: "/outreach/event-map",
    label: "Event Map",
    icon: CalendarDaysIcon,
    desc: "Campaign → Luma invite link"
  }]
}, {
  to: "/agents",
  label: "AI Agents",
  icon: BotIcon,
  desc: "Email agents and what each one is doing",
  children: [{
    to: "/agents",
    label: "Team Overview",
    icon: NetworkIcon,
    desc: "Every email agent, its role, status and performance"
  }, {
    to: "/agents/setup",
    label: "Agent Setup",
    icon: Settings2Icon,
    desc: "Each agent's role, tasks, skills and tool access"
  }, {
    to: "/agents/activity",
    label: "Agent Activity",
    icon: ActivityIcon,
    desc: "Each agent's current status, recent actions, tasks and run history"
  }]
}, {
  to: "/brain",
  label: "Ask the Brain",
  icon: BrainIcon,
  desc: "Ask anything about your cold email, with sources"
}, {
  to: "/workflows",
  label: "Workflows",
  icon: WorkflowIcon,
  desc: "Build automations; see how email work moves"
}, {
  to: "/reports",
  label: "Reports",
  icon: FileChartColumnIncreasingIcon,
  desc: "Email morning brief, weekly reports"
}, {
  to: "/settings",
  label: "Settings",
  icon: SettingsIcon,
  desc: "Integrations, skills, memory, access"
}];

const Ov = [...zj.flatMap(e => e.children ? e.children.map(t => ({
  ...t,
  parent: e.label,
  parentIcon: e.icon
})) : [{
  ...e,
  parent: undefined,
  parentIcon: undefined
}]), ...pP.flatMap(e => e.items.map(t => ({
  ...t,
  parent: "Settings",
  parentIcon: SettingsIcon
})))].filter(e => e.to !== "/settings" || e.parent === "Settings");

function H0(e, t, n = false) {
  if (e === t) {
    return true;
  } else if (n && t === "/settings") {
    return e.startsWith("/settings/");
  } else if (t === "/") {
    return e.startsWith("/outreach/campaigns/");
  } else if (t === "/agents") {
    return /^\/agents\/(?!approvals|activity|setup)/.test(e);
  } else {
    return false;
  }
}

function yr(e) {
  if (/done|completed|active|running|confirmed|good|approved|auto-executed|live/i.test(e)) {
    return "good";
  } else if (/blocked|risk|rejected|stopped|declined/i.test(e)) {
    return "bad";
  } else if (/waiting|needs|paused|watch|shadow|pending|building/i.test(e)) {
    return "warn";
  } else if (/progress|scheduled/i.test(e)) {
    return "brand";
  } else {
    return "neutral";
  }
}

/* Shared database: Supabase when configured (frontend/.env.local), else this browser only. */
const EB = !!supabaseDb;

const Sc = () => Promise.resolve(supabaseDb);

const Nc = e => {
  try {
    return JSON.parse(localStorage.getItem(vP + e) ?? "{}");
  } catch {
    return {};
  }
};

const Uj = (e, t) => {
  try {
    localStorage.setItem(vP + e, JSON.stringify(t));
  } catch {}
};

const Cf = new Map();

const Wj = e => {
  var n;
  const t = Object.values(Nc(e));
  if ((n = Cf.get(e)) != null) {
    n.forEach(r => r(t));
  }
};

let wy = null;

function Ac() {
  wy ||= EB ? Sc().then(e => e ? "db" : "local") : Promise.resolve("local");
  return wy;
}

const Ca = (e = "") => e + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

async function mt(e, t, n) {
  const r = JSON.parse(JSON.stringify({
    ...n,
    id: t,
    updatedAt: new Date().toISOString()
  }));
  if ((await Ac()) === "db") {
    await (await Sc()).collection(e).doc(t).set(r);
    return;
  }
  const a = Nc(e);
  a[t] = r;
  Uj(e, a);
  Wj(e);
}

async function pt(e, t, n) {
  const r = JSON.parse(JSON.stringify({
    ...n,
    updatedAt: new Date().toISOString()
  }));
  if ((await Ac()) === "db") {
    await (await Sc()).collection(e).doc(t).update(r);
    return;
  }
  const a = Nc(e);
  a[t] = {
    ...(a[t] ?? {
      id: t
    }),
    ...r
  };
  Uj(e, a);
  Wj(e);
}

async function qu(e, t) {
  if ((await Ac()) === "db") {
    await (await Sc()).collection(e).doc(t).delete();
    return;
  }
  const n = Nc(e);
  delete n[t];
  Uj(e, n);
  Wj(e);
}

async function el(e, t) {
  if ((await Ac()) === "db") {
    const r = await (await Sc()).collection(e).doc(t).get();
    if (r.exists) {
      return {
        ...r.data(),
        id: r.id
      };
    } else {
      return null;
    }
  }
  return Nc(e)[t] ?? null;
}

function fn(e) {
  const [t, n] = React.useState({
    docs: [],
    loading: true,
    error: null,
    stale: false,
    mode: null
  });
  React.useEffect(() => {
    let r;
    let a = false;
    const s = setTimeout(() => !a && n(o => o.loading ? {
      ...o,
      loading: false,
      stale: true
    } : o), 10000);
    Ac().then(async o => {
      if (a) {
        return;
      }
      if (o === "local") {
        clearTimeout(s);
        const c = u => n({
          docs: u,
          loading: false,
          error: null,
          stale: false,
          mode: o
        });
        if (!Cf.has(e)) {
          Cf.set(e, new Set());
        }
        Cf.get(e).add(c);
        c(Object.values(Nc(e)));
        r = () => Cf.get(e).delete(c);
        return;
      }
      r = (await Sc()).collection(e).onSnapshot(c => {
        if (!c.metadata.fromCache) {
          clearTimeout(s);
        }
        n({
          docs: c.docs.map(u => ({
            ...u.data(),
            id: u.id
          })),
          loading: false,
          error: null,
          stale: false,
          mode: o
        });
      }, c => {
        clearTimeout(s);
        n(u => ({
          ...u,
          loading: false,
          error: (c == null ? undefined : c.code) === "quota_exceeded" ? "The workspace database is full. Delete old drafts to save new ones." : "Saved data could not be loaded right now."
        }));
      });
    });
    return () => {
      a = true;
      clearTimeout(s);
      if (r != null) {
        r();
      }
    };
  }, [e]);
  return t;
}

async function Og(e, t, n) {
  if ((await Ac()) === "db") {
    return (await (await Sc()).collection(e).where(t, "==", n).get()).docs.map(s => ({
      ...s.data(),
      id: s.id
    }));
  } else {
    return Object.values(Nc(e)).filter(r => r[t] === n);
  }
}

async function K0(e, t, n) {
  return (await Og(e, t, n)).sort((a, s) => a.chunk - s.chunk).flatMap(a => a.rows ?? []);
}

const DB = () => {
  const e = new Date();
  e.setHours(23, 59, 59, 999);
  return e.getTime();
};

function qc(e, t = Date.now()) {
  if (e.status === "completed") {
    return "Completed";
  }
  const n = new Date(e.nextAt).getTime();
  if (n < t) {
    return "Overdue";
  } else if (e.status === "needs_attention") {
    return "Needs attention";
  } else if (n <= DB()) {
    return "Due today";
  } else if (e.status === "pending") {
    return "Pending";
  } else {
    return "Scheduled";
  }
}

function Iv(e, t = Date.now()) {
  const n = Math.round((new Date(e).getTime() - t) / 60000);
  const r = Math.abs(n);
  const a = r < 60 ? `${r} min` : r < 1440 ? `${Math.round(r / 60)} h` : `${Math.round(r / 1440)} d`;
  if (n < 0) {
    return `${a} ago`;
  } else {
    return `in ${a}`;
  }
}

function Pg() {
  const e = fn("followups");
  return {
    ...e,
    items: e.docs
  };
}

async function Vj(e) {
  await pt("followups", e.id, {
    status: "completed",
    completedAt: new Date().toISOString()
  });
}

async function Hj(e, t = 1) {
  await pt("followups", e.id, {
    nextAt: new Date(Math.max(Date.now(), new Date(e.nextAt).getTime()) + t * 86400000).toISOString()
  });
}

const jy = new Set();

const az = () => {
  try {
    return {
      ...gC,
      ...JSON.parse(localStorage.getItem(kP) ?? "{}")
    };
  } catch {
    return gC;
  }
};

function jP() {
  const [e, t] = React.useState(az);
  React.useEffect(() => {
    jy.add(t);
    return () => {
      jy.delete(t);
    };
  }, []);
  return [e, r => {
    try {
      localStorage.setItem(kP, JSON.stringify(r));
    } catch {}
    jy.forEach(a => a(r));
  }];
}

const NP = React.createContext({
  theme: "light",
  toggle: () => {}
});

const Yj = () => React.useContext(NP);

function Ds() {
  const {
    theme: e
  } = Yj();
  const t = e === "dark";
  return {
    s1: t ? "#338ced" : "#257de0",
    s2: t ? "#e76624" : "#f47230",
    s3: t ? "#00a888" : "#00b894",
    grid: t ? "#2a2c31" : "#eef0f2",
    other: t ? "#6b7078" : "#c7cbd1",
    text: t ? "#969ba3" : "#5f6670",
    surface: t ? "#141518" : "#ffffff",
    tooltip: {
      contentStyle: {
        background: t ? "#141518" : "#ffffff",
        border: `1px solid ${t ? "#2a2c31" : "#e7e8ea"}`,
        borderRadius: 8,
        fontSize: 12,
        color: t ? "#edeef0" : "#0f1115"
      },
      cursor: {
        stroke: t ? "#3a3d43" : "#d5d8dc"
      }
    },
    axis: {
      tick: {
        fontSize: 11,
        fill: t ? "#969ba3" : "#5f6670"
      },
      tickLine: false,
      axisLine: false
    }
  };
}

const zb = [];

function _D() {
  return {
    title: "The Brain needs the AI backend",
    blocks: [{ type: "p", text: "Answers come from Claude through the backend. Start the backend and set ANTHROPIC_API_KEY in backend/.env, then ask again." }],
    refs: [],
    followups: []
  };
}

const DL = () => ({
  days: {
    0: false,
    1: true,
    2: true,
    3: true,
    4: true,
    5: false,
    6: false
  },
  from: "09:00",
  to: "17:00",
  timezone: "America/Detroit",
  startDate: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  endDate: ""
});

function ML(e = {}) {
  return {
    id: Ca("cmp_"),
    name: "Untitled campaign",
    status: "draft",
    source: "manual",
    objective: "",
    audience: "",
    offer: "",
    valueProp: "",
    tone: "Warm and direct",
    messaging: "",
    extra: "",
    steps: [{
      subject: "Quick question, {{firstName}}",
      body: `Hi {{ firstName }},

        `,
      delay: 0
    }],
    schedule: DL(),
    senders: [],
    settings: {
      stopOnReply: true,
      openTracking: false,
      linkTracking: false,
      dailyLimit: 30
    },
    variables: ["{{firstName}}", "{{companyName}}"],
    contactCount: 0,
    createdAt: new Date().toISOString(),
    instantly: {
      state: "not_pushed"
    },
    ...e
  };
}

async function b0(e) {
  await mt("campaigns", e.id, e);
}

const Jx = e => {
  var t;
  var n;
  var r;
  if (e.status === "launch_opened") {
    return "Launch opened in Instantly";
  } else if (((t = e.instantly) == null ? undefined : t.state) === "pushed") {
    return "Draft in Instantly";
  } else if (((n = e.instantly) == null ? undefined : n.state) === "push_failed" || ((r = e.instantly) == null ? undefined : r.state) === "leads_partial") {
    return "Needs attention";
  } else {
    return "Draft";
  }
};

export { Ac, Ds, Ev, H0, Hj, Iv, Jx, K0, ML, NP, Og, Ov, Pg, Tn, Vj, Xi, Yj, Yl, _D, an, b0, el, fP, fn, ir, jP, js, mt, pt, qc, qu, va, yr, zb, zj };
