import React from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight as ArrowUpRightIcon, Save as SaveIcon, X as XIcon } from "lucide-react";
import { _Component17 } from "../../components/shared.jsx";
import { FormField as _Component43, PageHeader as Je, Panel } from "../../components/ui.jsx";
import { Ad } from "../../data/seed.js";
import { Kj, ir, mt } from "../../lib/core.js";

/* Departments that own email work (email = campaigns and replies, leads = lead lists, data = syncs and the Brain). */
const EMAIL_DEPTS = new Set(["email", "leads", "data"]);

const rz = e => mt("deptSettings", e.id, e);

function DepartmentSettingsPage() {
  const e = Kj().filter(d => EMAIL_DEPTS.has(d.id));
  const [t, n] = React.useState(null);
  const [r, a] = React.useState({
    mission: "",
    owners: [],
    workspace: ""
  });
  return <React.Fragment><Je title="Departments" sub="Owners, mission and workspace for the teams that run cold email. Changes are shared with the team." /><div className="space-y-4">{e.map(s => <div data-dept-setting={s.id} key={s.id}><Panel title={s.name} sub={s.genericName} action={<React.Fragment>{t !== s.id && <button className="btn" onClick={() => {
              n(s.id);
              a({
                mission: s.mission,
                owners: s.owners,
                workspace: s.workspace ?? ""
              });
            }}>Edit</button>}</React.Fragment>}>{t === s.id ? <div className="space-y-3 pt-1"><_Component43 label="Mission"><textarea className="input min-h-[70px]" value={r.mission} onChange={o => a({
              ...r,
              mission: o.target.value
            })} /></_Component43><_Component43 label="Owners"><div className="flex flex-wrap gap-1.5">{r.owners.map(o => {
                var l;
                return <span className="chip border-line bg-muted !py-1" key={o}>{((l = ir[o]) == null ? undefined : l.name) ?? o}<button aria-label="Remove" onClick={() => a({
                    ...r,
                    owners: r.owners.filter(c => c !== o)
                  })}><XIcon size={12} /></button></span>;
              })}<select className="ctl !h-7 !text-xs" value="" onChange={o => o.target.value && a({
                ...r,
                owners: [...r.owners, o.target.value]
              })} aria-label="Add owner"><option value="">+ Add owner</option>{Ad.filter(o => !r.owners.includes(o.id)).map(o => <option value={o.id} key={o.id}>{o.name}</option>)}</select></div></_Component43><_Component43 label="Workspace link" hint="The page the department works in, e.g. /luma/approval"><input className="input" value={r.workspace} onChange={o => a({
              ...r,
              workspace: o.target.value
            })} /></_Component43><div className="flex justify-end gap-2 pt-3 border-t border-line"><button className="btn" onClick={() => n(null)}>Cancel</button><button className="btn-primary" onClick={async () => {
              await rz({
                id: s.id,
                ...r
              });
              n(null);
            }}><SaveIcon size={14} />Save</button></div></div> : <div className="grid md:grid-cols-[1fr_260px] gap-4"><p className="text-sm text-sub">{s.mission}</p><div className="space-y-1.5 md:border-l md:border-line md:pl-4"><div className="text-xs font-medium text-sub">Owners</div>{s.owners.slice(0, 4).map(o => <div key={o}><_Component17 id={o} /></div>)}{!s.owners.length && <div className="text-sm text-sub">No owners yet.</div>}{s.workspace && <div className="text-xs text-sub pt-1">Workspace: <code className="bg-muted px-1 rounded">{s.workspace}</code></div>}</div></div>}</Panel></div>)}</div></React.Fragment>;
}

export { DepartmentSettingsPage };
export default DepartmentSettingsPage;
