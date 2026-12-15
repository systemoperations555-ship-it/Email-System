import { Bell as BellIcon, BookOpen as BookOpenIcon, Bot as BotIcon, BrainCircuit as BrainCircuitIcon, CalendarDays as CalendarDaysIcon, ChartLine as ChartLineIcon, Coins as CoinsIcon, Mail as MailIcon, Network as NetworkIcon, Plug as PlugIcon, Puzzle as PuzzleIcon, SlidersHorizontal as SlidersHorizontalIcon } from "lucide-react";

const cP = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

const Cv = new Date().toISOString().slice(0, 10);

const Ad = [];

const si = [];

const Js = [];

const He = { sent: 0, contacted: 0, replies: 0, autoReplies: 0, bounces: 0, interested: 0, meetings: 0 };

const _v = [];

const fB = [];

const Mj = {};

const lC = {
  VCRP: "VC Reverse Pitch: 6 to 8 VCs pitch their thesis, check size, stage and what gets them to a yes, to a curated room of 100+ founders raising Seed to Series A. Networking before and after. Free to attend, by approval.",
  "E-com Brunch": "Private eCommerce Founders Brunch run by F&F Ventures: small-group conversations and a short panel for founders of e-commerce brands, platforms and tools, plus investors with consumer deal flow.",
  "Series A+ Dinner": "Private Series A+ founders and VC dinner, kept intentionally small. Seated conversation between growth-stage founders and active investors.",
  "VIP Dinner": "Private Founders & VC dinner, kept intentionally small: seated conversation between vetted founders and active investors.",
  "Ski With a VC": "Ski With a VC: an invite-only ski day with founders and investors at Solitude Mountain Resort.",
  "First Tracks": "First Tracks Friday: early-morning ski laps with founders and investors in Salt Lake City.",
  "Happy Hour": "Founder and investor happy hour.",
  Other: "Founders & Funders event."
};

const Kf = 86400000;

const Aa = [];

const xn = [];

const wa = [];

const Qa = [];

const Vo = [];

const Bj = Vo;

Object.fromEntries(Aa.map(e => [e.id, e.name]));

const pP = [{
  group: "Workspace",
  items: [{
    to: "/settings",
    label: "General",
    icon: SlidersHorizontalIcon,
    desc: "Theme and where data is saved"
  }, {
    to: "/settings/notifications",
    label: "Notifications",
    icon: BellIcon,
    desc: "What alerts you"
  }]
}, {
  group: "AI & knowledge",
  items: [{
    to: "/settings/skills",
    label: "Skills",
    icon: PuzzleIcon,
    desc: "The SKILL.md files agents work from"
  }, {
    to: "/settings/memory",
    label: "Memory",
    icon: BookOpenIcon,
    desc: "What the Brain remembers"
  }, {
    to: "/settings/usage",
    label: "Usage & cost",
    icon: CoinsIcon,
    desc: "Claude tokens and dollars"
  }, {
    to: "/settings/graph",
    label: "Business Graph",
    icon: NetworkIcon,
    desc: "Campaigns, events, agents and skills"
  }]
}, {
  group: "Connections",
  items: [{
    to: "/settings/integrations",
    label: "Integrations",
    icon: PlugIcon,
    desc: "Connected systems"
  }]
}];

const TB = {
  event: CalendarDaysIcon,
  agent: BotIcon,
  metric: ChartLineIcon,
  memory: BrainCircuitIcon,
  campaign: MailIcon
};

const vP = "fnf-store:";

const kP = "fnf-notif-prefs";

const gC = {
  followups: true,
  followback: true,
  inbox: true,
  approvals: true,
  toast: true,
  dueWindowHours: 24
};

const Qx = {
  Working: {
    dot: "bg-emerald-500",
    tone: "good"
  },
  Idle: {
    dot: "bg-sky-500",
    tone: "brand"
  },
  Paused: {
    dot: "bg-orange-500",
    tone: "warn"
  },
  "Not deployed": {
    dot: "bg-zinc-400",
    tone: "neutral"
  }
};

export { Ad, Bj, Cv, He, Js, Kf, Mj, Qa, Qx, TB, Vo, _v, cP, fB, gC, kP, lC, pP, si, vP, wa, xn };
