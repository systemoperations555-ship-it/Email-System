import React from "react";
import { PageHeader as Je, Panel, Section } from "../../components/ui.jsx";
import { Aa, Cg, Hu, Js, Qa, lh, xn, yn } from "../../data/seed.js";
import { Vu, Xi, _o, ir, js } from "../../lib/core.js";

function _me(e) {
  var r;
  const t = [];
  const n = (a, s) => {
    if (!t.find(o => o.ref.kind === a.kind && o.ref.id === a.id)) {
      t.push({
        ref: a,
        group: s
      });
    }
  };
  if (e.kind === "sponsor") {
    const a = Vu[e.id];
    if (a != null) {
      a.events.forEach(s => {
        var o;
        var l;
        return n({
          kind: "event",
          id: s,
          label: ((o = js[s]) == null ? undefined : o.name.replace(" VC Reverse Pitch", " VCRP")) + " " + ((l = js[s]) == null ? undefined : l.date.slice(5))
        }, "Events");
      });
    }
    if (a) {
      n({
        kind: "person",
        id: a.owner,
        label: (r = ir[a.owner]) == null ? undefined : r.name
      }, "People");
    }
    Qa.filter(s => s.entity === e.id).forEach(s => n({
      kind: "memory",
      id: s.id,
      label: s.type + " memory"
    }, "Memory"));
    yn.filter(s => s.refs.some(o => o.id === e.id)).forEach(s => n({
      kind: "task",
      id: s.id,
      label: s.title.slice(0, 34)
    }, "Tasks"));
    lh.filter(s => s.summary.includes((a == null ? undefined : a.name.split(" ")[0]) ?? "§")).forEach(s => n({
      kind: "conversation",
      id: s.id,
      label: s.where
    }, "Conversations"));
  } else if (e.kind === "event") {
    const a = js[e.id];
    if (a != null) {
      a.sponsors.forEach(s => {
        var o;
        return n({
          kind: "sponsor",
          id: s,
          label: (o = Vu[s]) == null ? undefined : o.name
        }, "Sponsors");
      });
    }
    yn.filter(s => s.event === e.id || s.refs.some(o => o.id === e.id)).forEach(s => {
      var o;
      var l;
      n({
        kind: "task",
        id: s.id,
        label: s.title.slice(0, 34)
      }, "Tasks");
      n({
        kind: "person",
        id: s.assignee,
        label: ((o = ir[s.assignee]) == null ? undefined : o.name) ?? ((l = xn.find(c => c.id === s.assignee)) == null ? undefined : l.name) ?? s.assignee
      }, "People");
    });
    Qa.filter(s => s.entity === e.id).forEach(s => n({
      kind: "memory",
      id: s.id,
      label: s.type + " memory"
    }, "Memory"));
    n({
      kind: "department",
      id: "acquisition",
      label: "Founder Acquisition"
    }, "Departments");
    n({
      kind: "department",
      id: "event-ops",
      label: "Event Operations"
    }, "Departments");
  } else if (e.kind === "person") {
    const a = ir[e.id];
    if (a != null) {
      a.departments.forEach(s => {
        var o;
        return n({
          kind: "department",
          id: s,
          label: ((o = Aa.find(l => l.id === s)) == null ? undefined : o.name) ?? s
        }, "Departments");
      });
    }
    yn.filter(s => s.assignee === e.id || s.reviewer === e.id).forEach(s => n({
      kind: "task",
      id: s.id,
      label: s.title.slice(0, 34)
    }, "Tasks"));
    Js.filter(s => s.owner === e.id).forEach(s => n({
      kind: "sponsor",
      id: s.id,
      label: s.name
    }, "Sponsors"));
  } else if (e.kind === "department") {
    const a = Aa.find(s => s.id === e.id);
    if (a != null) {
      a.owners.forEach(s => {
        var o;
        return n({
          kind: "person",
          id: s,
          label: (o = ir[s]) == null ? undefined : o.name
        }, "People");
      });
    }
    xn.filter(s => _o(s.department) === e.id).forEach(s => n({
      kind: "agent",
      id: s.id,
      label: s.name
    }, "Agents"));
    yn.filter(s => _o(s.department) === e.id).forEach(s => n({
      kind: "task",
      id: s.id,
      label: s.title.slice(0, 34)
    }, "Tasks"));
    if (a != null) {
      a.knowledge.forEach(s => {
        var o;
        return n({
          kind: "doc",
          id: s,
          label: ((o = Cg.find(l => l.id === s)) == null ? undefined : o.title.slice(0, 30)) ?? s
        }, "Docs");
      });
    }
    Hu.filter(s => _o(s.department) === e.id).forEach(s => n({
      kind: "recommendation",
      id: s.id,
      label: s.title.slice(0, 30)
    }, "Recommendations"));
  }
  return t.slice(0, 16);
}

const $6 = {
  Events: "#0ea5e9",
  Sponsors: "#10b981",
  People: "#a855f7",
  Tasks: "#f59e0b",
  Memory: "#ec4899",
  Conversations: "#64748b",
  Departments: "#6366f1",
  Agents: "#14b8a6",
  Docs: "#78716c",
  Recommendations: "#eab308"
};

function GraphSettingsPage() {
  const {
    open: e
  } = Xi();
  const [t, n] = React.useState({
    kind: "sponsor",
    id: "ramp",
    label: "Ramp"
  });
  const r = React.useMemo(() => _me(t), [t]);
  const a = 760;
  const s = 520;
  const o = a / 2;
  const l = s / 2;
  const c = 200;
  const u = [{
    kind: "sponsor",
    id: "ramp",
    label: "Ramp"
  }, {
    kind: "sponsor",
    id: "listo",
    label: "Listo Global"
  }, {
    kind: "event",
    id: "slc-vcrp-1203",
    label: "SLC VCRP Dec 3"
  }, {
    kind: "event",
    id: "bos-vcrp-1210",
    label: "Boston VCRP Dec 10"
  }, {
    kind: "person",
    id: "patty",
    label: "Patty Hernando"
  }, {
    kind: "department",
    id: "sponsor-success",
    label: "Sponsor Success"
  }];
  return <React.Fragment><Je title="Business Graph" sub="Every entity is a node and every relationship an edge. Click a node to re-centre; double-click to open its record." /><Section title="Centre on" sub="Pick a starting point, or click any sponsor, event, person or department node."><div className="overflow-x-auto scroll-thin"><div className="seg seg-lg flex-nowrap" role="radiogroup" aria-label="Centre on">{u.map(d => <button type="button" role="radio" aria-checked={t.id === d.id} aria-pressed={t.id === d.id} onClick={() => n(d)} className="seg-item whitespace-nowrap" key={d.id}>{d.label}</button>)}</div></div></Section><Section><Panel title={`Connections of ${t.label}`} sub={`${r.length} linked record${r.length === 1 ? "" : "s"} · double-click to open`} flush><div className="overflow-x-auto scroll-thin px-2"><svg viewBox={`0 0 ${a} ${s}`} className="w-full min-w-[620px] max-h-[600px]" role="img" aria-label={`Graph centred on ${t.label}`}>{r.map((d, f) => {
          const p = f / r.length * Math.PI * 2 - Math.PI / 2;
          const h = o + c * Math.cos(p);
          const v = l + c * 0.82 * Math.sin(p);
          return <line x1={o} y1={l} x2={h} y2={v} stroke="rgb(var(--line))" strokeWidth={1.5} key={"l" + f} />;
        })}<g onDoubleClick={() => e(t)} className="cursor-pointer"><circle cx={o} cy={l} r={46} fill="rgb(var(--accent))" /><text x={o} y={l} textAnchor="middle" dominantBaseline="middle" fill="white" fontSize={12} fontWeight={600}>{t.label.slice(0, 18)}</text></g>{r.map((d, f) => {
          const p = f / r.length * Math.PI * 2 - Math.PI / 2;
          const h = o + c * Math.cos(p);
          const v = l + c * 0.82 * Math.sin(p);
          const m = ["sponsor", "event", "person", "department"].includes(d.ref.kind) && (d.ref.kind !== "person" || ir[d.ref.id]);
          return <g className="cursor-pointer" onClick={() => m ? n(d.ref) : e(d.ref)} onDoubleClick={() => e(d.ref)} key={f}><circle cx={h} cy={v} r={9} fill={$6[d.group] ?? "#888"} /><text x={h} y={v + 22} textAnchor="middle" fontSize={11} className="fill-current text-ink">{(d.ref.label ?? "").slice(0, 26)}</text><text x={h} y={v + 35} textAnchor="middle" fontSize={9} fill="rgb(var(--sub))">{d.group}</text></g>;
        })}</svg></div><div className="flex flex-wrap gap-x-4 gap-y-2 px-5 py-3 border-t border-line text-xs text-sub">{Object.entries($6).map(([d, f]) => <span className="inline-flex items-center gap-1.5" key={d}><span className="h-2.5 w-2.5 rounded-full" style={{
          background: f
        }} />{d}</span>)}</div></Panel></Section></React.Fragment>;
}

export { GraphSettingsPage };
export default GraphSettingsPage;
