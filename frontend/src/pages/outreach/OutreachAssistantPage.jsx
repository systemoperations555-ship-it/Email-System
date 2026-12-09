import React from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import { ArrowRight as ArrowRightIcon, Check as CheckIcon, CircleCheck as CircleCheckIcon, FileSpreadsheet as FileSpreadsheetIcon, LoaderCircle as LoaderCircleIcon, Plus as PlusIcon, RotateCcw as RotateCcwIcon, Send as SendIcon, Sparkles as SparklesIcon, Trash2 as Trash2Icon, TriangleAlert as TriangleAlertIcon, Upload as UploadIcon, WandSparkles as WandSparklesIcon } from "lucide-react";
import { read as readWorkbook, utils as XLSXUtils } from "xlsx";
import { Badge, FormField, KeyValues, PageHeader, Panel, ProvBadge } from "../../components/ui.jsx";
import { lc } from "../../data/seed.js";
import { Ca, DL, Eg, Gu, Ho, K0, Ku, LL, ML, an, b0, el, fn, mt, q0 } from "../../lib/core.js";

const iE = {
  email: /^(e-?mail|email address|work email|company email|business email)$/i,
  firstName: /^(first ?name|first|given name|fname)$/i,
  lastName: /^(last ?name|last|surname|family name|lname)$/i,
  fullName: /^(name|full ?name|contact name|person)$/i,
  companyName: /^(company|company ?name|organization|organisation|account|business)$/i,
  title: /^(title|job ?title|position|role|headline)$/i,
  website: /^(website|domain|url|company website|site)$/i,
  linkedin: /linkedin/i,
  city: /^(city|location|metro|town)$/i,
  phone: /^(phone|mobile|phone number|cell)$/i
};

const Ok = {
  email: "Email",
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name",
  companyName: "Company",
  title: "Title",
  website: "Website",
  linkedin: "LinkedIn",
  city: "City",
  phone: "Phone"
};

const oE = {
  firstName: "{{firstName}}",
  lastName: "{{lastName}}",
  companyName: "{{companyName}}",
  website: "{{website}}",
  title: "{{title}}",
  city: "{{city}}",
  linkedin: "{{linkedIn}}"
};

const FL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function OSe(e) {
  const t = await e.arrayBuffer();
  const n = readWorkbook(t, {
    type: "array",
    raw: false
  });
  const r = n.Sheets[n.SheetNames[0]];
  const s = XLSXUtils.sheet_to_json(r, {
    defval: "",
    raw: false
  }).map(l => Object.fromEntries(Object.entries(l).map(([c, u]) => [String(c).trim(), String(u ?? "").trim()])));
  return {
    columns: s.length ? Object.keys(s[0]) : [],
    rows: s.filter(l => Object.values(l).some(c => c))
  };
}

function lE(e) {
  const t = {};
  for (const n of Object.keys(iE)) {
    const r = e.find(a => iE[n].test(a.trim()));
    if (r) {
      t[n] = r;
    }
  }
  if (!t.email) {
    const n = e.find(r => /mail/i.test(r));
    if (n) {
      t.email = n;
    }
  }
  return t;
}

function PSe(e, t) {
  return e.map(n => {
    const r = {};
    for (const [s, o] of Object.entries(t)) {
      if (o) {
        r[s] = n[o] ?? "";
      }
    }
    if (!r.firstName && r.fullName) {
      const s = r.fullName.split(/\s+/);
      r.firstName = s[0] ?? "";
      r.lastName = r.lastName || s.slice(1).join(" ");
    }
    const a = new Set(Object.values(t));
    for (const [s, o] of Object.entries(n)) {
      if (!a.has(s) && o) {
        r["custom:" + s] = o;
      }
    }
    r.email = (r.email ?? "").toLowerCase();
    return r;
  });
}

function C2(e, t, n, r) {
  const a = PSe(n, r);
  const s = new Set();
  let o = 0;
  let l = 0;
  let c = 0;
  for (const h of a) {
    if (FL.test(h.email)) {
      l++;
      if (s.has(h.email)) {
        o++;
      }
      s.add(h.email);
    } else {
      c++;
    }
  }
  const u = ["email", "firstName", "lastName", "companyName", "title", "website", "linkedin", "city"];
  const d = u.filter(h => h === "email" || r[h] || h === "firstName" && r.fullName).map(h => {
    const v = a.filter(m => !m[h]).length;
    return {
      field: Ok[h],
      count: v,
      pct: a.length ? Math.round(v / a.length * 100) : 0
    };
  }).concat(u.filter(h => !r[h] && (h !== "firstName" || !r.fullName) && (h !== "lastName" || !r.fullName)).map(h => ({
    field: `${Ok[h]}(no column)`,
    count: a.length,
    pct: 100
  })));
  const f = Object.keys(oE).map(h => ({
    tag: oE[h],
    field: h,
    coverage: a.length ? Math.round(a.filter(v => v[h]).length / a.length * 100) : 0
  })).filter(h => h.coverage > 0);
  const p = new Set(Object.values(r));
  return {
    fileName: e,
    columns: t,
    mapping: r,
    rows: a,
    total: a.length,
    validEmails: l,
    invalidEmails: c,
    duplicates: o,
    missing: d,
    variables: f,
    sample: a.slice(0, 8),
    customColumns: t.filter(h => !p.has(h))
  };
}

function ISe(e, t) {
  const n = new Set();
  return e.rows.filter(r => {
    const a = FL.test(r.email);
    if (t.dropInvalid && !a) {
      return false;
    }
    if (t.dropDuplicates && a) {
      if (n.has(r.email)) {
        return false;
      }
      n.add(r.email);
    }
    return true;
  });
}

async function FSe(e, t) {
  await Ku("campaignContacts", "campaignId", e, t);
}

function RSe(e) {
  const t = e.hasFirst ? "Hi {{firstName}}," : "Hi there,";
  const n = e.hasCompany ? " at {{companyName}}" : "";
  const r = [{
    subject: e.hasFirst ? "Quick question, {{firstName}}" : "Quick question",
    body: `${t}

I'm reaching out because ${e.audience || "founders like you"}${n} are a fit for ${e.offer || "what we are building"}.

${e.valueProp || "It saves time and opens doors to the right people."}

Worth a short conversation this week?

Best,
{{sendingAccountFirstName}}`,
    delay: 0
  }];
  const a = ["Following up on my note below. Is this on your radar right now?", `One more thought: ${e.valueProp || "happy to share how others are using it"}. Open to a quick call ? `, "Should I close the loop on this? Reply \"later\" and I will check back next quarter."];
  for (let s = 0; s < e.followups; s++) {
    r.push({
      subject: s === e.followups - 1 ? "Closing the loop" : `Re: ${r[0].subject} `,
      body: `${t}

${a[Math.min(s, a.length - 1)]}

Best,
{{sendingAccountFirstName}}`,
      delay: e.interval
    });
  }
  return r;
}

const USe = an.filter(e => e.bucket !== "Completed").slice(0, 4).map(e => `${e.name.replace(/^Founders & Funders:?\s*/, "").replace(/^F&F Ventures \|\s*/, "")} (${e.start.slice(5, 10)})`);

const WSe = [{
  key: "name",
  ask: () => "What should we call this campaign?",
  chips: (e, t) => [`${(t == null ? undefined : t.fileName.replace(/\.[^.]+$/, "")) ?? "New"} outreach`, "NYC Jan12 Cold", "Boston Jan14 Cold"]
}, {
  key: "objective",
  ask: () => "What is the goal of the campaign?",
  chips: () => ["Get registrations for an event", "Book intro calls", "Recruit presenting VCs", "Re-engage past registrants"]
}, {
  key: "audience",
  ask: (e, t) => `Who are these ${(t == null ? undefined : t.total) ?? ""} contacts ? `,
  chips: (e, t) => {
    const n = (t == null ? undefined : t.rows.filter(r => /founder|ceo/i.test(r.title ?? "")).length) ?? 0;
    return [n ? `Founders and CEOs(${n} have founder titles)` : "Founders raising Seed to Series A", "Active investors (VCs and angels)", "E-commerce brand founders", "Past F&F registrants"];
  }
}, {
  key: "noFirstName",
  when: e => !!e && !e.mapping.firstName && !e.mapping.fullName,
  ask: () => "This file has no first names. How should emails open?",
  chips: () => ["“Hi there,”", "Use the company name", "I will add a first-name column"]
}, {
  key: "offer",
  ask: () => "What are you promoting?",
  chips: () => [...USe, "F&F Connect", "Sponsorship package"]
}, {
  key: "valueProp",
  ask: e => `What is the main reason they should say yes to ${e.offer || "this"}?`,
  chips: () => ["6 to 8 active VCs pitch to a curated room of founders", "Free, by approval, Seed to Series A founders raising now", "Meet investors who are actively deploying"]
}, {
  key: "tone",
  ask: () => "What tone of voice?",
  chips: () => ["Warm and direct", "Casual founder-to-founder", "Short and punchy", "Formal"]
}, {
  key: "messaging",
  ask: () => "Any messaging preferences?",
  chips: () => ["Lead with \"Are you raising right now?\"", "Mention which VCs attend", "No links in email 1", "Keep under 90 words"],
  optional: true
}, {
  key: "followups",
  ask: () => "How many follow-up emails after the first one?",
  chips: () => ["2", "3", "1", "4", "0"]
}, {
  key: "interval",
  ask: e => e.followups === "0" ? "Skip" : "How many days between emails?",
  chips: () => ["3 days", "2 days", "4 days", "1 day"],
  when: () => true
}, {
  key: "schedule",
  ask: () => "When should it send?",
  chips: () => ["Weekdays 9–5 ET", "Tue–Thu 9–5 ET", "Mon/Wed/Fri 9–5 MT", "Weekdays 8–5 MT"]
}, {
  key: "startDate",
  ask: () => "What date should sending start? (YYYY-MM-DD)",
  chips: () => [new Date(Date.now() + 86400000).toISOString().slice(0, 10), "Next Monday"]
}, {
  key: "senders",
  ask: () => "Which sending inboxes should it use? Paste addresses, or skip to choose later in Instantly.",
  chips: () => ["Skip for now"],
  optional: true
}, {
  key: "extra",
  ask: () => "Anything else I should know?",
  chips: () => ["No, generate it", "Mention the event date and city", "Add a P.S. about the sponsors"],
  optional: true
}];

function VSe(e) {
  const t = DL();
  const n = e.schedule ?? "";
  const r = a => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(s => [String(s), a.includes(s)]));
  if (/Tue–Thu/.test(n)) {
    t.days = r([2, 3, 4]);
  } else if (/Mon\/Wed\/Fri/.test(n)) {
    t.days = r([1, 3, 5]);
  } else {
    t.days = r([1, 2, 3, 4, 5]);
  }
  if (/MT/.test(n)) {
    t.timezone = "America/Boise";
  }
  if (/8–5/.test(n)) {
    t.from = "08:00";
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(e.startDate ?? "")) {
    t.startDate = e.startDate;
  } else if (/Next Monday/i.test(e.startDate ?? "")) {
    const a = new Date();
    a.setDate(a.getDate() + ((8 - a.getDay()) % 7 || 7));
    t.startDate = a.toISOString().slice(0, 10);
  }
  return t;
}

function OutreachAssistantPage() {
  const e = useNavigate();
  const [t, n] = React.useState(() => Ca("as_"));
  const [r, a] = React.useState("upload");
  const [s, o] = React.useState([{
    from: "ai",
    text: "Hi! I will build an outreach campaign with you. Start by uploading your contact list (CSV or Excel). I will check it, then ask a few questions one at a time."
  }]);
  const [l, c] = React.useState(null);
  const [u, d] = React.useState({});
  const [f, p] = React.useState({
    dropInvalid: true,
    dropDuplicates: true
  });
  const [h, v] = React.useState({});
  const [m, y] = React.useState(0);
  const [x, b] = React.useState("");
  const [g, w] = React.useState(null);
  const [k, N] = React.useState(null);
  const [S, _] = React.useState(null);
  const [j, T] = React.useState(null);
  const [E, A] = React.useState(true);
  const [O, L] = React.useState(false);
  const [K, I] = React.useState(true);
  const [X, J] = React.useState(null);
  const [z, H] = React.useState(null);
  const re = fn("assistantSessions");
  const P = React.useRef(null);
  const Y = React.useRef(null);
  const B = React.useMemo(() => l ? C2(l.fileName, l.columns, l.rows, u) : null, [l, u]);
  const Z = React.useMemo(() => B ? ISe(B, f) : [], [B, f]);
  const q = React.useMemo(() => WSe.filter(Q => !Q.when || Q.when(B)).filter(Q => Q.key !== "interval" || h.followups !== "0"), [B, h.followups]);
  React.useEffect(() => {
    Ho().then(Q => T(!!Q));
    Eg(lc, "create_campaign").then(L);
  }, []);
  React.useEffect(() => {
    var Q;
    if ((Q = P.current) != null) {
      Q.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
      });
    }
  }, [s, r]);
  React.useEffect(() => {
    if (re.loading || z || r !== "upload" || l) {
      return;
    }
    const Q = re.docs.filter(be => be.stage !== "created" && be.stage !== "upload").sort((be, Te) => String(Te.updatedAt).localeCompare(String(be.updatedAt)))[0];
    if (Q) {
      H(Q);
    }
  }, [re.loading, re.docs]);
  const le = (Q, be = "ai") => o(Te => [...Te, {
    from: be,
    text: Q
  }]);
  const pe = async (Q = {}) => {
    try {
      await mt("assistantSessions", t, {
        stage: r,
        answers: h,
        mapping: u,
        opts: f,
        fileName: (l == null ? undefined : l.fileName) ?? "",
        columns: (l == null ? undefined : l.columns) ?? [],
        qi: m,
        msgs: s.slice(-60),
        draftId: (g == null ? undefined : g.id) ?? null,
        ...Q
      });
    } catch {}
  };
  const ee = async Q => {
    N("Restoring your session…");
    const be = await K0("assistantRows", "sessionId", String(Q.id));
    n(String(Q.id));
    c({
      fileName: String(Q.fileName),
      columns: Q.columns ?? [],
      rows: be
    });
    d(Q.mapping ?? {});
    p(Q.opts ?? f);
    v(Q.answers ?? {});
    y(Number(Q.qi ?? 0));
    o(Q.msgs ?? s);
    const Te = Q.stage === "generating" ? "questions" : Q.stage;
    if (Q.draftId) {
      const De = await el("campaigns", String(Q.draftId));
      if (De) {
        w(De);
      }
    }
    a(Te);
    H(null);
    N(null);
  };
  const [te] = useSearchParams();
  const ke = te.get("list");
  React.useEffect(() => {
    if (!!ke && !l) {
      (async () => {
        N("Loading your saved list…");
        H(null);
        const [Q, be] = await Promise.all([el("lists", ke), K0("listContacts", "listId", ke)]);
        if (!be.length) {
          _("That list has no contacts.");
          N(null);
          return;
        }
        const Te = Object.keys(be[0]);
        const De = `${String((Q == null ? undefined : Q.name) ?? "Saved list")} (ICP Finder)`;
        const Xe = lE(Te);
        c({
          fileName: De,
          columns: Te,
          rows: be
        });
        d(Xe);
        le(`📋 ${De} `, "me");
        const Wt = C2(De, Te, be, Xe);
        le(`I loaded ${Wt.total} contacts from your saved list.${Wt.validEmails} have a valid email${Wt.invalidEmails ? `, ${Wt.invalidEmails} don't` : ""}. Check the mapping on the right, then press Continue.`);
        a("review");
        N(null);
        await Ku("assistantRows", "sessionId", t, be);
      })();
    }
  }, [ke]);
  const D = async Q => {
    if (Q) {
      N("Reading your file…");
      _(null);
      try {
        const {
          columns: be,
          rows: Te
        } = await OSe(Q);
        if (!Te.length) {
          _("That file has no rows. Check it has a header row and at least one contact.");
          N(null);
          return;
        }
        const De = lE(be);
        c({
          fileName: Q.name,
          columns: be,
          rows: Te
        });
        d(De);
        le(`📎 ${Q.name} `, "me");
        const Xe = C2(Q.name, be, Te, De);
        le(`I found ${Xe.total} contacts and ${be.length} columns.${Xe.validEmails} have a valid email${Xe.invalidEmails ? `, ${Xe.invalidEmails} don't` : ""}${Xe.duplicates ? `, and ${Xe.duplicates} are duplicates` : ""}. ${Xe.variables.length ? `You can personalise with ${Xe.variables.map(Wt => Wt.tag).join(", ")}.` : "There are no personalisation fields besides email."} Check the mapping on the right, then press Continue.`);
        a("review");
        await Ku("assistantRows", "sessionId", t, Te);
      } catch {
        _("I could not read that file. Upload a .csv, .xlsx, .xls or .tsv file with a header row.");
      }
      N(null);
    }
  };
  const Be = (Q, be) => {
    const Te = q[Q];
    if (!Te) {
      return Ce(be);
    }
    le(Te.ask(be, B));
  };
  const Se = () => {
    if (B == null || !B.mapping.email) {
      _("Pick which column holds the email address first.");
      return;
    }
    a("questions");
    y(0);
    le(`Great, ${Z.length} contacts are ready.Now a few questions, one at a time.`);
    Be(0, h);
    pe({
      stage: "questions"
    });
  };
  const Me = Q => {
    var Wt;
    var Mt;
    const be = q[m];
    if (!be || !Q.trim()) {
      return;
    }
    const Te = /^skip( for now)?$/i.test(Q.trim()) ? "" : Q.trim();
    le(Q.trim(), "me");
    const De = {
      ...h,
      [be.key]: be.key === "followups" ? ((Wt = Te.match(/\d+/)) == null ? undefined : Wt[0]) ?? "2" : be.key === "interval" ? ((Mt = Te.match(/\d+/)) == null ? undefined : Mt[0]) ?? "3" : Te
    };
    v(De);
    b("");
    const Xe = m + 1;
    y(Xe);
    if (Xe >= q.length) {
      Ce(De);
    } else {
      setTimeout(() => Be(Xe, De), 150);
    }
    pe({
      answers: De,
      qi: Xe
    });
  };
  const Ce = async Q => {
    a("generating");
    le("Thanks, that is everything I need. Writing the emails now…");
    const be = Math.max(0, Math.min(6, Number(Q.followups ?? 2)));
    const Te = Number(Q.interval ?? 3);
    const De = B != null && !!B.mapping.firstName || B != null && !!B.mapping.fullName;
    const Xe = B != null && !!B.mapping.companyName;
    const Wt = ((B == null ? undefined : B.variables) ?? []).filter(Le => Le.coverage >= 60).map(Le => Le.tag);
    let Mt = null;
    const _t = await Ho();
    if (_t) {
      try {
        const Le = `Write a cold outreach email sequence for Founders & Funders(F & F), a US startup - events company.
Return ONLY JSON: { "steps": [{ "subject": string, "body": string, "delay": number }] } with exactly ${be + 1} steps.delay = days after the previous email(0 for the first).Body is plain text with \\n line breaks, signed "{{sendingAccountFirstName}}".No em dashes.No links unless asked.
You may ONLY use these merge tags(they exist for most contacts): ${[...Wt, "{{sendingAccountFirstName}}"].join(", ")}.${De ? "" : " There are no first names: open with \"Hi there,\"."}
    Campaign: ${Q.name}.Objective: ${Q.objective}.Audience: ${Q.audience}.Promoting: ${Q.offer}. Main reason to say yes: ${Q.valueProp}.Tone: ${Q.tone}.Preferences: ${Q.messaging || "none"}.Extra: ${Q.extra || "none"}.Follow - up interval: ${Te} days.
Sample contacts(fields only): ${JSON.stringify(((B == null ? undefined : B.sample) ?? []).slice(0, 3).map(Vt => ({
          title: Vt.title,
          company: Vt.companyName ? "yes" : "no",
          city: Vt.city
        })))} `;
        const Ze = await _t.json(Le, {
          modelTier: "default"
        });
        if (Array.isArray(Ze == null ? undefined : Ze.steps) && Ze.steps.length) {
          Mt = Ze.steps.map((Vt, Ht) => ({
            subject: String(Vt.subject ?? ""),
            body: String(Vt.body ?? ""),
            delay: Ht === 0 ? 0 : Number(Vt.delay ?? Te)
          }));
        }
      } catch (Le) {
        const Ze = Gu(Le);
        if (Ze) {
          _(Ze);
        }
      }
    }
    Mt ||= RSe({
      offer: Q.offer,
      valueProp: Q.valueProp,
      audience: Q.audience,
      followups: be,
      interval: Te,
      tone: Q.tone,
      hasCompany: Xe,
      hasFirst: De
    });
    const Rn = ML({
      name: Q.name || "New campaign",
      source: "assistant",
      objective: Q.objective ?? "",
      audience: Q.audience ?? "",
      offer: Q.offer ?? "",
      valueProp: Q.valueProp ?? "",
      tone: Q.tone ?? "",
      messaging: Q.messaging ?? "",
      extra: Q.extra ?? "",
      steps: Mt,
      schedule: VSe(Q),
      senders: (Q.senders ?? "").split(/[\s,;]+/).filter(Le => /@/.test(Le)),
      variables: Wt,
      contactCount: Z.length,
      contactSummary: B ? {
        valid: B.validEmails,
        invalid: B.invalidEmails,
        duplicates: B.duplicates,
        fileName: B.fileName
      } : undefined
    });
    w(Rn);
    a("campaign");
    le(`Here is your campaign: ${Mt.length} email${Mt.length === 1 ? "" : "s"}${Mt.length > 1 ? ` over about ${Mt.slice(1).reduce((Le, Ze) => Le + Ze.delay, 0)} days` : ""}, ${Z.length} contacts.Edit anything on the right, then press Create Draft.Nothing is sent.`);
    pe({
      stage: "campaign",
      answers: Q
    });
  };
  const me = async Q => {
    if (!g) {
      return;
    }
    const be = await Ho();
    if (!be) {
      _("Claude is not available here, so steps can be edited by hand.");
      return;
    }
    N(`Rewriting email ${Q + 1}…`);
    try {
      const Te = await be.json(`Rewrite this outreach email for F & F.Keep the same goal and merge tags(${g.variables.join(", ")}, {{sendingAccountFirstName}}). Tone: ${g.tone}. No em dashes.Return ONLY { "subject": string, "body": string }.

    Subject: ${g.steps[Q].subject}
    Body:
${g.steps[Q].body} `, {
        modelTier: "default",
        cache: false
      });
      if (Te != null && Te.subject && Te != null && Te.body) {
        w({
          ...g,
          steps: g.steps.map((De, Xe) => Xe === Q ? {
            ...De,
            subject: String(Te.subject),
            body: String(Te.body)
          } : De)
        });
      }
    } catch (Te) {
      const De = Gu(Te);
      if (De) {
        _(De);
      }
    }
    N(null);
  };
  const et = async () => {
    if (g) {
      N("Saving the draft…");
      _(null);
      try {
        await b0(g);
        await FSe(g.id, Z);
        let Q;
        let be;
        if (E && O) {
          try {
            Q = (await LL(g, Z, {
              skipIfInWorkspace: K
            }, De => N(De))).id;
          } catch (Te) {
            be = q0(Te, "Instantly");
          }
        }
        J({
          id: g.id,
          instantly: Q,
          error: be
        });
        a("created");
        le(be ? `The draft is saved in Email Outreach.Instantly did not accept it yet: ${be} ` : Q ? "Done. The draft is saved in Email Outreach and created as a Draft campaign in Instantly with its contacts. It will not send until you launch it." : "Done. The draft is saved in Email Outreach. You can push it to Instantly from the campaign page.");
        await pe({
          stage: "created",
          draftId: g.id
        });
      } catch {
        _("The draft could not be saved. Check your connection and try again; nothing was created in Instantly.");
      }
      N(null);
    }
  };
  const Dt = () => {
    n(Ca("as_"));
    a("upload");
    c(null);
    d({});
    v({});
    y(0);
    w(null);
    J(null);
    _(null);
    o([{
      from: "ai",
      text: "Starting fresh. Upload a contact list to begin."
    }]);
  };
  const ut = r === "questions" ? q[m] : undefined;
  const STEPS = [["upload", "Upload contacts"], ["review", "Review contacts"], ["questions", "Answer questions"], ["campaign", "Review campaign"], ["created", "Draft created"]];
  const stepIndex = STEPS.findIndex(([key]) => key === (r === "generating" ? "campaign" : r));
  const updateStep = (index, patch) => w({
    ...g,
    steps: g.steps.map((step, i) => i === index ? { ...step, ...patch } : step)
  });
  const subHead = "text-[13px] font-semibold text-ink";
  const divider = "mt-5 pt-5 border-t border-line/60";
  return <React.Fragment>
    <PageHeader title="AI Campaign Assistant" sub="Upload contacts → answer a few questions → review the generated campaign → Create Draft. Drafts are saved to Email Outreach and never sent automatically." actions={<React.Fragment><button className="btn" onClick={Dt}><RotateCcwIcon size={14} />Start over</button><Link to="/outreach" className="btn">All campaigns</Link></React.Fragment>} />
    {z && <div className="card mb-4 flex flex-wrap items-center gap-3 px-4 py-3 text-sm" role="status"><span className="metric-icon"><SparklesIcon size={14} /></span><span className="min-w-0 flex-1">You have an unfinished campaign from <b className="font-medium">{String(z.fileName || "an earlier upload")}</b>.</span><div className="flex gap-2"><button className="btn h-8 !py-0" onClick={() => H(null)}>Dismiss</button><button className="btn-primary h-8 !py-0" onClick={() => ee(z)}>Resume</button></div></div>}
    <ol className="card mb-6 flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2.5" aria-label="Progress">{STEPS.map(([key, label], i) => {
      const done = i < stepIndex;
      const now = i === stepIndex;
      return <li key={key} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
        {i > 0 && <span className={clsx("hidden h-px w-6 sm:block", done || now ? "bg-accent/50" : "bg-line")} aria-hidden="true" />}
        <span className={clsx("inline-flex h-7 items-center gap-2 rounded-full pl-1 pr-3 text-[13px]", now ? "bg-accent/10 font-semibold text-accent" : done ? "text-ink" : "text-sub")}>
          <span className={clsx("inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold num", now ? "bg-accent text-[rgb(var(--accent-ink))]" : done ? "bg-accent/15 text-accent" : "bg-muted text-sub")}>{done ? <CheckIcon size={12} strokeWidth={3} /> : i + 1}</span>
          {label}
        </span>
      </li>;
    })}</ol>
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section className="card flex min-h-[560px] max-h-[78vh] flex-col overflow-hidden lg:sticky lg:top-4">
        <header className="flex items-center gap-3 border-b border-line/60 px-5 py-3.5">
          <span className="metric-icon"><SparklesIcon size={14} /></span>
          <div className="min-w-0 flex-1"><h3 className="panel-title">Campaign assistant</h3>{j !== null && <p className="panel-sub">{j ? "Writing with Claude" : "Built-in questions (Claude unavailable here)"}</p>}</div>
        </header>
        <div className="flex-1 space-y-3 overflow-y-auto scroll-thin px-5 py-4">
          {s.map((Q, be) => <div className={clsx("flex", Q.from === "me" && "justify-end")} key={be}><div className={clsx("max-w-[86%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed", Q.from === "me" ? "rounded-br-md bg-accent text-[rgb(var(--accent-ink))]" : "rounded-tl-md bg-muted text-ink")}>{Q.text}</div></div>)}
          {r === "upload" && <div onDragOver={Q => Q.preventDefault()} onDrop={Q => {
            var be;
            Q.preventDefault();
            D((be = Q.dataTransfer.files) == null ? undefined : be[0]);
          }} className="rounded-2xl border-2 border-dashed border-line px-6 py-8 text-center">
            <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-accent/10 text-accent"><FileSpreadsheetIcon size={20} /></span>
            <p className="mt-3 text-sm font-medium text-ink">Drop a contact file here</p>
            <p className="mt-0.5 text-xs text-sub">CSV, XLSX, XLS or TSV · first row is the header</p>
            <button className="btn-primary mt-4" onClick={() => Y.current?.click()}><UploadIcon size={14} />Choose file</button>
            <input ref={Y} id="contact-file" type="file" accept=".csv,.xlsx,.xls,.tsv,.txt" className="hidden" onChange={Q => {
              var be;
              return D((be = Q.target.files) == null ? undefined : be[0]);
            }} />
          </div>}
          {r === "review" && <div className="flex justify-end"><button className="btn-primary" onClick={Se}>Continue with {Z.length} contacts<ArrowRightIcon size={14} /></button></div>}
          {k && <div className="flex items-center gap-2 text-sm text-sub"><LoaderCircleIcon size={15} className="animate-spin" />{k}</div>}
          {r === "generating" && !k && <div className="flex items-center gap-2 text-sm text-sub"><LoaderCircleIcon size={15} className="animate-spin" />Writing your sequence…</div>}
          {S && <div className="flex gap-2 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm" role="alert"><TriangleAlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />{S}</div>}
          <div ref={P} />
        </div>
        {ut && <div className="space-y-3 border-t border-line/60 px-5 py-4">
          <div className="flex flex-wrap gap-1.5">{ut.chips(h, B).map(Q => <button onClick={() => Me(Q)} className="btn h-8 !py-0 !px-3 !text-[13px]" key={Q}>{Q}</button>)}{ut.optional && <button onClick={() => Me("skip")} className="btn h-8 !py-0 !px-3 !text-[13px] !text-sub">Skip</button>}</div>
          <form className="flex gap-2" onSubmit={Q => {
            Q.preventDefault();
            Me(x);
          }}><input id="assistant-input" value={x} onChange={Q => b(Q.target.value)} placeholder="Type your answer…" className="input flex-1" autoFocus={true} /><button className="btn-primary shrink-0 !px-3" type="submit" aria-label="Send answer"><SendIcon size={15} /></button></form>
          <div className="flex items-center gap-3"><div className="h-1 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(m / Math.max(1, q.length) * 100)}%` }} /></div><span className="text-[11px] text-sub num">Question {m + 1} of {q.length}</span></div>
        </div>}
      </section>

      <div className="min-w-0 space-y-4">
        {B && r !== "created" && <Panel title="Contacts" sub={B.fileName} action={<Badge tone="good">{Z.length} ready</Badge>}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[["Uploaded", B.total], ["Valid emails", B.validEmails], ["Invalid", B.invalidEmails], ["Duplicates", B.duplicates]].map(([Q, be]) => <div className="rounded-xl bg-muted px-3 py-2.5" key={Q}><div className="text-xs text-sub">{Q}</div><div className="mt-0.5 text-[17px] font-semibold num text-ink">{be}</div></div>)}</div>
          {r === "review" && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm"><label className="inline-flex items-center gap-2"><input type="checkbox" id="drop-invalid" checked={f.dropInvalid} onChange={Q => p(be => ({
            ...be,
            dropInvalid: Q.target.checked
          }))} />Remove invalid emails</label><label className="inline-flex items-center gap-2"><input type="checkbox" id="drop-dupes" checked={f.dropDuplicates} onChange={Q => p(be => ({
            ...be,
            dropDuplicates: Q.target.checked
          }))} />Remove duplicates</label></div>}
          <div className={divider}><h4 className={subHead}>Column mapping</h4><div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5">{["email", "firstName", "lastName", "fullName", "companyName", "title", "website", "linkedin", "city"].map(Q => <label className="block" key={Q}><span className="mb-1 block text-xs font-medium text-sub">{Ok[Q]}{Q === "email" && " *"}</span><select id={`map-${Q}`} disabled={r !== "review"} value={u[Q] ?? ""} onChange={be => d(Te => ({
            ...Te,
            [Q]: be.target.value || undefined
          }))} className="ctl w-full pr-8 disabled:opacity-70"><option value="">None</option>{B.columns.map(be => <option key={be}>{be}</option>)}</select></label>)}</div></div>
          <div className={divider}><h4 className={subHead}>Personalization variables</h4><div className="mt-2.5 flex flex-wrap gap-1.5">{B.variables.length ? B.variables.map(Q => <Badge tone={Q.coverage >= 80 ? "good" : "warn"} key={Q.tag}>{Q.tag} · {Q.coverage}%</Badge>) : <span className="text-sm text-sub">None besides email.</span>}{B.customColumns.slice(0, 6).map(Q => <Badge key={Q}>{Q} (custom)</Badge>)}</div></div>
          <div className={divider}><h4 className={subHead}>Missing or incomplete</h4><ul className="mt-2 divide-y divide-line text-sm">{B.missing.filter(Q => Q.count > 0).map(Q => <li className="flex justify-between gap-3 py-1.5" key={Q.field}><span className="min-w-0 truncate">{Q.field}</span><span className={clsx("shrink-0 num", Q.pct > 30 ? "text-warning" : "text-sub")}>{Q.count} ({Q.pct}%)</span></li>)}{B.missing.every(Q => !Q.count) && <li className="py-1.5 text-sub">Nothing missing.</li>}</ul></div>
          <div className={divider}><h4 className={subHead}>Preview</h4><div className="-mx-5 mt-2 overflow-x-auto scroll-thin px-5"><table className="w-full text-[13px]"><thead><tr className="border-b border-line text-left text-xs text-sub"><th className="py-2 pr-3 font-medium">Email</th><th className="pr-3 font-medium">Name</th><th className="pr-3 font-medium">Company</th><th className="font-medium">Title</th></tr></thead><tbody className="divide-y divide-line">{B.sample.map((Q, be) => <tr key={be}><td className="py-1.5 pr-3">{Q.email}</td><td className="pr-3">{[Q.firstName, Q.lastName].filter(Boolean).join(" ")}</td><td className="pr-3">{Q.companyName}</td><td>{Q.title}</td></tr>)}</tbody></table></div></div>
        </Panel>}

        {Object.keys(h).length > 0 && r !== "created" && !g && <Panel title="Campaign brief" sub="Filled in as you answer"><KeyValues items={q.filter(Q => h[Q.key] !== undefined).map(Q => [Q.key.replace(/([A-Z])/g, " $1").replace(/^./, c0 => c0.toUpperCase()), h[Q.key] || <span className="text-sub">Skipped</span>])} /></Panel>}

        {g && r === "campaign" && <Panel title="Generated campaign" sub="Edit anything, then create the draft" action={<Badge tone="warn">Draft · not sent</Badge>}>
          <FormField label="Campaign name"><input id="draft-name" value={g.name} onChange={Q => w({
            ...g,
            name: Q.target.value
          })} className="input" /></FormField>
          <div className="mt-4 rounded-xl bg-muted px-4 py-3"><KeyValues items={[["Objective", g.objective || "—"], ["Audience", `${g.audience || "—"} · ${g.contactCount} contacts`], ["Schedule", `${Object.entries(g.schedule.days).filter(([, Q]) => Q).map(([Q]) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][+Q]).join(", ")} · ${g.schedule.from}–${g.schedule.to} ${g.schedule.timezone.replace("America/", "")} · from ${g.schedule.startDate}`], ["Settings", `Stop on reply · tracking off · ${g.settings.dailyLimit}/day per inbox`]]} /></div>

          <div className={divider}>
            <div className="flex items-center justify-between gap-3"><h4 className={subHead}>Email sequence</h4><span className="text-xs text-sub num">{g.steps.length} {g.steps.length === 1 ? "email" : "emails"}</span></div>
            <ol className="mt-3 space-y-3">{g.steps.map((Q, be) => <li className="overflow-hidden rounded-xl border border-line bg-panel" key={be}>
              <div className="flex flex-wrap items-center gap-2 border-b border-line/60 bg-muted/50 px-3.5 py-2">
                <b className="text-[13px] font-semibold text-ink">Email {be + 1}</b>
                {be === 0 ? <span className="text-xs text-sub">Sends first</span> : <label className="inline-flex items-center gap-1.5 text-xs text-sub">Wait<input type="number" min={1} max={30} value={Q.delay} onChange={Te => updateStep(be, { delay: Number(Te.target.value) })} className="ctl !h-7 w-14 !px-2 num" />days</label>}
                <span className="ml-auto flex items-center gap-1.5">
                  {g.steps.length > 1 && <button className="icon-btn !h-7 !w-7" aria-label={`Remove email ${be + 1}`} onClick={() => w({
                    ...g,
                    steps: g.steps.filter((Te, De) => De !== be)
                  })}><Trash2Icon size={13} /></button>}
                  <button className="btn h-7 !py-0 !px-2.5 !text-xs" onClick={() => me(be)} disabled={!!k}><WandSparklesIcon size={12} />Rewrite</button>
                </span>
              </div>
              <div className="flex items-center gap-2 border-b border-line/60 px-3.5"><span className="shrink-0 text-xs text-sub">Subject</span><input aria-label={`Subject ${be + 1}`} value={Q.subject} onChange={Te => updateStep(be, { subject: Te.target.value })} className="min-w-0 flex-1 bg-transparent py-2.5 text-[13.5px] font-semibold text-ink outline-none" /></div>
              <textarea aria-label={`Body ${be + 1}`} value={Q.body} onChange={Te => updateStep(be, { body: Te.target.value })} rows={7} className="block w-full resize-y bg-transparent px-3.5 py-3 text-[13.5px] leading-relaxed text-ink outline-none" />
            </li>)}</ol>
            <button className="btn mt-3" onClick={() => {
              var Q;
              return w({
                ...g,
                steps: [...g.steps, {
                  subject: `Re: ${((Q = g.steps[0]) == null ? undefined : Q.subject) ?? ""}`,
                  body: "Hi {{firstName}},\n\n",
                  delay: 3
                }]
              });
            }}><PlusIcon size={14} />Add follow-up</button>
          </div>

          <div className={clsx(divider, "space-y-2.5 text-sm")}>
            <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" id="push-instantly" checked={E && O} disabled={!O} onChange={Q => A(Q.target.checked)} />Also create it as a Draft campaign in Instantly, with its contacts</label>
            {!O && <p className="pl-6 text-xs text-sub">Instantly isn't connected for you here, so the draft is saved in Email Outreach only. You can push it later from the campaign page.</p>}
            {E && O && <label className="flex items-start gap-2 pl-6 text-xs text-sub"><input type="checkbox" className="mt-0.5" id="skip-workspace" checked={K} onChange={Q => I(Q.target.checked)} />Skip contacts already in another Instantly campaign</label>}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-end gap-3 border-t border-line/60 pt-4">
            <p className="mr-auto flex items-center gap-1.5 text-xs text-sub"><CircleCheckIcon size={13} className="shrink-0 text-success" />Nothing is sent. It stays a Draft until you launch it yourself.</p>
            <button className="btn-primary" disabled={!!k} onClick={et}>{k ? <LoaderCircleIcon size={15} className="animate-spin" /> : <CircleCheckIcon size={15} />}Create Draft</button>
          </div>
        </Panel>}

        {r === "created" && X && <Panel title="Draft created" action={<ProvBadge prov="live" />}>
          <p className="text-sm">“{g == null ? undefined : g.name}” is saved as a Draft in Email Outreach with {Z.length} contacts{X.instantly ? " and created as a Draft campaign in Instantly" : ""}.</p>
          {X.error && <p className="mt-3 flex gap-2 rounded-xl bg-warning-soft px-3.5 py-2.5 text-sm"><TriangleAlertIcon size={15} className="mt-0.5 shrink-0 text-warning" />{X.error}</p>}
          <div className="mt-4 flex flex-wrap justify-end gap-2"><button className="btn" onClick={Dt}>Create another</button><button className="btn-primary" onClick={() => e(`/outreach/campaigns/${X.id}`)}>Open draft</button></div>
        </Panel>}

        {r === "upload" && !B && <Panel title="What happens next"><ol className="space-y-3">{[["Upload contacts.", "I check emails, duplicates, missing fields and which personalization variables you can use."], ["Answer questions.", "Name, goal, audience, offer, tone, follow-ups and schedule. One at a time."], ["Review the campaign.", "Every subject line and email is editable. Rewrite any email with one click."], ["Create Draft.", "Saved to Email Outreach, and created as a Draft in Instantly if it's connected. Never sent automatically."]].map(([t1, t2], i) => <li className="flex gap-3" key={t1}><span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-xs font-semibold text-accent num">{i + 1}</span><p className="text-sm text-sub"><b className="font-semibold text-ink">{t1}</b> {t2}</p></li>)}</ol></Panel>}
      </div>
    </div>
  </React.Fragment>;
}

export { OutreachAssistantPage };
export default OutreachAssistantPage;
