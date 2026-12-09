const fs = require('fs'), path = require('path');
const [, , SRC, TOOLS, ICONS, OUT] = process.argv;
const T = TOOLS + '/node_modules/';
const parser = require(T + '@babel/parser'), traverse = require(T + '@babel/traverse').default, generate = require(T + '@babel/generator').default, t = require(T + '@babel/types');
const src = fs.readFileSync(SRC, 'utf8');
const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
const APP = [[15541, 26965], [57348, 59059], [62118, 63353], [90812, 96297]];
const isApp = l => APP.some(([a, b]) => l >= a && l <= b);

// library binding -> [newName, module, importedName | 'default']
const LIB = {
  C: ['React', 'react', 'default'], W: ['React', 'react', 'default'], i: ['React', 'react', 'default'], _2: ['ReactDOM', 'react-dom/client', 'default'],
  Pa: ['useLocation', 'react-router-dom', 'useLocation'], pn: ['useNavigate', 'react-router-dom', 'useNavigate'], Qp: ['useParams', 'react-router-dom', 'useParams'], s9: ['HashRouter', 'react-router-dom', 'HashRouter'],
  _Component101: ['Navigate', 'react-router-dom', 'Navigate'], Pe: ['Route', 'react-router-dom', 'Route'], _Component116: ['Routes', 'react-router-dom', 'Routes'], Ae: ['Link', 'react-router-dom', 'Link'], Nb: ['NavLink', 'react-router-dom', 'NavLink'], os: ['useSearchParams', 'react-router-dom', 'useSearchParams'],
  ne: ['clsx', 'clsx', 'default'],
  _Component23: ['Legend', 'recharts', 'Legend'], Yt: ['Tooltip', 'recharts', 'Tooltip'], _Component26: ['ResponsiveContainer', 'recharts', 'ResponsiveContainer'], _Component52: ['Cell', 'recharts', 'Cell'], _Component53: ['Pie', 'recharts', 'Pie'], Jt: ['Bar', 'recharts', 'Bar'], _Component21: ['CartesianGrid', 'recharts', 'CartesianGrid'], _Component37: ['Line', 'recharts', 'Line'], _Component24: ['Area', 'recharts', 'Area'], Mn: ['XAxis', 'recharts', 'XAxis'], _Component22: ['YAxis', 'recharts', 'YAxis'],
  Qhe: ['LineChart', 'recharts', 'LineChart'], _Component38: ['BarChart', 'recharts', 'BarChart'], _Component54: ['PieChart', 'recharts', 'PieChart'], _Component25: ['AreaChart', 'recharts', 'AreaChart'], _Component49: ['ComposedChart', 'recharts', 'ComposedChart'],
  DD: ['useSensor', '@dnd-kit/core', 'useSensor'], MD: ['useSensors', '@dnd-kit/core', 'useSensors'], I1: ['PointerSensor', '@dnd-kit/core', 'PointerSensor'], YD: ['DndContext', '@dnd-kit/core', 'DndContext'], XD: ['useDraggable', '@dnd-kit/core', 'useDraggable'], ZD: ['useDroppable', '@dnd-kit/core', 'useDroppable'],
  Tk: ['readWorkbook', 'xlsx', 'read'], ESe: ['XLSXUtils', 'xlsx', 'utils'],
  fi: ['defineField', '@/lib/defineField.js', 'defineField'],
};
for (const l of fs.readFileSync(ICONS, 'utf8').trim().split('\n')) { const [b, n] = l.trim().split('='); LIB[b] = [n + 'Icon', 'lucide-react', n]; }
LIB._Component6 = ['XIcon', 'lucide-react', 'X'];

const PAGES = {
  _Component95: ['home', 'HomePage'], _Component96: ['analytics', 'AnalyticsPage'],
  BSe: ['outreach', 'OutreachPage'], _Component97: ['outreach', 'CampaignDetailPage'], HSe: ['outreach', 'OutreachAssistantPage'], LB: ['outreach', 'OutreachFollowUpsPage'], _Component98: ['outreach', 'OutreachInboxPage'], _Component99: ['outreach', 'SequencesPage'], _Component100: ['outreach', 'DeliverabilityPage'],
  _Component102: ['luma', 'LumaApprovalPage'], CNe: ['luma', 'LumaInboxPage'], _Component104: ['luma', 'LumaBlastsPage'], _Component105: ['luma', 'LumaEventsPage'], _Component106: ['luma', 'EventDetailPage'], _Component107: ['luma', 'LumaFollowBackPage'],
  MNe: ['linkedin', 'LinkedInPage'], RNe: ['linkedin', 'LinkedInRepliesPage'], $Ne: ['linkedin', 'LinkedInFollowUpsPage'], UNe: ['linkedin', 'LinkedInPipelinePage'], WNe: ['linkedin', 'LinkedInLeadsPage'],
  GNe: ['ads', 'AdsPage'], _Component103: ['ads', 'AdsCampaignsPage'], YNe: ['ads', 'AdsPixelPage'], XNe: ['ads', 'AdsMonitoringPage'],
  TNe: ['icp', 'IcpPage'], ENe: ['icp', 'IcpUpcomingPage'], ONe: ['icp', 'IcpHistoricalPage'], PNe: ['icp', 'IcpDatabasePage'], INe: ['icp', 'IcpLeadsPage'], FNe: ['icp', 'IcpListsPage'], DNe: ['icp', 'IcpListDetailPage'],
  QD: ['events', 'EventsPage'], YSe: ['agents', 'AgentsPage'], _Component108: ['agents', 'AgentQueuePage'], QSe: ['agents', 'AgentDetailPage'],
  Ime: ['departments', 'DepartmentsPage'], Dme: ['departments', 'DepartmentDetailPage'],
  Rme: ['insights', 'InsightsPage'], Lme: ['workflows', 'WorkflowsPage'], $me: ['reports', 'ReportsPage'], Nme: ['brain', 'BrainPage'],
  _Component109: ['settings', 'SettingsPage'], _Component110: ['settings', 'BusinessSettingsPage'], _Component111: ['settings', 'DepartmentSettingsPage'], _Component112: ['settings', 'AgentSettingsPage'], _Component113: ['settings', 'SkillsSettingsPage'], Cme: ['settings', 'MemorySettingsPage'], Tme: ['settings', 'GraphSettingsPage'], Ome: ['settings', 'IntegrationsSettingsPage'], _Component114: ['settings', 'NotificationSettingsPage'], _Component115: ['settings', 'AccessSettingsPage'],
};
const EXTRA_RENAME = { $s: 'SettingsLayout', ZNe: 'Router' };

let prog;
traverse(ast, { Program(p) { prog = p; p.stop(); } });
const scope = prog.scope;
const libBindingNew = {};
for (const [b, [nn, mod, imp]] of Object.entries(LIB)) {
  if (!scope.bindings[b]) { console.error('missing lib binding', b); continue; }
  libBindingNew[nn] = [mod, imp];
}
const libOrigToNew = Object.fromEntries(Object.entries(LIB).map(([b, [nn]]) => [b, nn]));
for (const [b, [, nn]] of Object.entries(PAGES)) { if (!scope.bindings[b]) { console.error('missing page', b); continue; } scope.rename(b, nn); }
for (const [b, nn] of Object.entries(EXTRA_RENAME)) scope.rename(b, nn);
const pageNames = new Map(Object.values(PAGES).map(([d, n]) => [n, d]));

const body = prog.get('body');
const stmts = [];
const declOwner = {};
body.forEach(sp => {
  const line = sp.node.loc.start.line; if (!isApp(line)) return;
  let decl = [];
  if (sp.isVariableDeclaration()) decl = sp.node.declarations.flatMap(d => Object.keys(t.getBindingIdentifiers(d.id)));
  else if ((sp.isFunctionDeclaration() || sp.isClassDeclaration()) && sp.node.id) decl = [sp.node.id.name];
  const s = { i: stmts.length, node: sp.node, path: sp, line, decl, refs: new Set(), lib: new Set(), jsx: false };
  stmts.push(s); for (const d of decl) declOwner[d] = s.i;
});
const byNode = new Map(stmts.map(s => [s.node, s]));
const topOf = p => p.find(q => q.parentPath && q.parentPath.isProgram());
for (const [name, b] of Object.entries(scope.bindings)) {
  for (const r of b.referencePaths.concat(b.constantViolations || [])) {
    const top = topOf(r); if (!top) continue; const s = byNode.get(top.node); if (!s) continue;
    if (libOrigToNew[name] && scope.bindings[name] && !isApp(b.path.node.loc.start.line)) s.lib.add(libOrigToNew[name]);
    else if (declOwner[name] !== undefined) { if (declOwner[name] !== s.i) s.refs.add(name); }
    else console.error('UNMAPPED lib ref', name, 'in stmt line', s.line);
  }
}
for (const s of stmts) { let j = false; s.path.traverse({ JSXElement() { j = true; }, JSXFragment() { j = true; } }); s.jsx = j; }
for (const b of Object.keys(LIB)) if (scope.bindings[b]) scope.rename(b, LIB[b][0]);
const deps = s => [...s.refs].map(n => declOwner[n]);

const root = stmts[stmts.length - 1];
const owners = stmts.map(() => new Set());
const pageStmt = new Map(); for (const s of stmts) for (const d of s.decl) if (pageNames.has(d)) pageStmt.set(s.i, d);
const seeds = [...pageStmt.entries()].concat([[root.i, '__root']]);
for (const [si, owner] of seeds) {
  const stack = [si]; const seen = new Set([si]);
  while (stack.length) { const x = stack.pop(); owners[x].add(owner); for (const d of deps(stmts[x])) { if (seen.has(d)) continue; seen.add(d); if (pageStmt.has(d)) continue; stack.push(d); } }
}
// side-effect statements (no declarations): they belong with whatever they mutate.
const sideEffects = stmts.filter(s => s.decl.length === 0 && s !== root);
const usersOf = stmts.map(() => new Set());
for (const s of stmts) for (const d of deps(s)) usersOf[d].add(s.i);
let grew = true;
while (grew) {
  grew = false;
  for (const s of sideEffects) {
    const ds = deps(s);
    const add = new Set();
    for (const d of ds) for (const o of owners[d]) add.add(o);
    for (const o of add) {
      if (owners[s.i].has(o)) continue;
      // propagate o to s and its dependency closure
      const stack = [s.i]; const seen = new Set([s.i]);
      while (stack.length) { const x = stack.pop(); if (!owners[x].has(o)) { owners[x].add(o); grew = true; } for (const d of deps(stmts[x])) { if (seen.has(d) || pageStmt.has(d)) continue; seen.add(d); stack.push(d); } }
    }
  }
}
for (const s of sideEffects) { const ds = deps(s).filter(d => owners[d].size); if (ds.length) s.attach = Math.max(...ds); }

function isPureData(n) {
  let ok = true;
  (function walk(x) {
    if (!ok || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (x.type && /Function|Call|New|Class/.test(x.type)) { ok = false; return; }
    for (const k in x) { if (['loc', 'start', 'end', 'leadingComments', 'trailingComments', 'innerComments', 'extra'].includes(k)) continue; walk(x[k]); }
  })(n);
  return ok;
}
const kind = stmts.map(s => { if (s.jsx) return 'ui'; const n = s.node; if (t.isVariableDeclaration(n) && n.declarations.every(d => d.init && isPureData(d.init))) return 'data'; return 'lib'; });
const rank = { data: 0, lib: 1, ui: 2 };
let changed = true;
while (changed) { changed = false; for (const s of stmts) for (const d of deps(s)) if (rank[kind[d]] > rank[kind[s.i]]) { kind[s.i] = kind[d]; changed = true; } }

const fileOf = new Array(stmts.length);
for (const s of stmts) {
  if (s === root) { fileOf[s.i] = 'src/main.jsx'; continue; }
  if (pageStmt.has(s.i)) { const n = pageStmt.get(s.i); fileOf[s.i] = `src/pages/${pageNames.get(n)}/${n}.jsx`; }
}
function resolveFile(s) {
  if (fileOf[s.i] !== undefined) return fileOf[s.i];
  if (s.attach !== undefined && s.decl.length === 0) return (fileOf[s.i] = resolveFile(stmts[s.attach]));
  const o = owners[s.i];
  if (o.size === 1) { const [own] = o; return (fileOf[s.i] = own === '__root' ? 'src/app/shell.jsx' : `src/pages/${pageNames.get(own)}/${own}.jsx`); }
  if (o.size === 0) return (fileOf[s.i] = null);
  return (fileOf[s.i] = kind[s.i] === 'ui' ? 'src/components/shared.jsx' : kind[s.i] === 'data' ? 'src/data/seed.js' : 'src/lib/core.js');
}
for (const s of stmts) resolveFile(s);
// A module-level binding that is reassigned must live in the same file as the code that reassigns it
// (ES imports are read-only). Move the declaring statement next to its writers.
for (const [name, b] of Object.entries(scope.bindings)) {
  if (declOwner[name] === undefined) continue;
  const declI = declOwner[name];
  const writers = new Set();
  for (const cv of b.constantViolations || []) { const top = topOf(cv); const s = top && byNode.get(top.node); if (s && s.i !== declI) writers.add(fileOf[s.i]); }
  writers.delete(fileOf[declI]);
  if (writers.size === 0) continue;
  if (writers.size > 1) { console.error('MULTI-FILE WRITERS for', name, [...writers]); continue; }
  const [target] = writers;
  if (stmts[declI].decl.length > 1) console.error('moving multi-decl stmt', stmts[declI].decl.join(','));
  console.error('move', name, fileOf[declI], '->', target);
  fileOf[declI] = target;
}
const dead = stmts.filter(s => fileOf[s.i] === null);
console.error('dead statements:', dead.length, dead.map(s => (s.decl.join(',') || s.node.type) + '@' + s.line).join(' '));

const files = {};
for (const s of stmts) { const f = fileOf[s.i]; if (!f) continue; (files[f] = files[f] || { stmts: [], decl: new Set(), imports: {}, lib: new Set() }).stmts.push(s); s.decl.forEach(d => files[f].decl.add(d)); }
const exportsOf = {};
for (const [f, F] of Object.entries(files)) for (const s of F.stmts) {
  s.lib.forEach(l => F.lib.add(l));
  for (const r of s.refs) {
    const of = fileOf[declOwner[r]];
    if (!of) { console.error('ref to dead', r, 'from', f); continue; }
    if (of === f) continue;
    (F.imports[of] = F.imports[of] || new Set()).add(r);
    (exportsOf[of] = exportsOf[of] || new Set()).add(r);
  }
}
const rel = (from, to) => { let r = path.posix.relative(path.posix.dirname(from), to); if (!r.startsWith('.')) r = './' + r; return r; };
const order = ['react', 'react-dom/client', 'react-router-dom', 'clsx', 'lucide-react', 'recharts', '@dnd-kit/core', 'xlsx'];
const report = [];
for (const [f, F] of Object.entries(files)) {
  const lines = []; const libByMod = {};
  for (const l of F.lib) { const [mod, imp] = libBindingNew[l]; (libByMod[mod] = libByMod[mod] || []).push([l, imp]); }
  for (const mod of Object.keys(libByMod).sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))) {
    const items = libByMod[mod];
    const def = [...new Set(items.filter(([, i]) => i === 'default').map(([l]) => l))];
    const named = [...new Set(items.filter(([, i]) => i !== 'default').map(([l, i]) => (i === l ? l : `${i} as ${l}`)))].sort();
    const parts = []; if (def.length) parts.push(def[0]); if (named.length) parts.push(`{ ${named.join(', ')} }`);
    const m = mod.startsWith('@/') ? rel(f, 'src/' + mod.slice(2)) : mod;
    lines.push(`import ${parts.join(', ')} from "${m}";`);
  }
  for (const [of, names] of Object.entries(F.imports).sort()) lines.push(`import { ${[...names].sort().join(', ')} } from "${rel(f, of)}";`);
  lines.push('');
  for (const s of F.stmts) { lines.push(generate(s.node, { jsescOption: { minimal: true }, comments: false }).code); lines.push(''); }
  if (exportsOf[f]) lines.push(`export { ${[...exportsOf[f]].sort().join(', ')} };`);
  if (f.includes('/pages/')) lines.push(`export default ${path.posix.basename(f, '.jsx')};`);
  const outp = path.join(OUT, f); fs.mkdirSync(path.dirname(outp), { recursive: true }); fs.writeFileSync(outp, lines.join('\n') + '\n');
  report.push(f + ' stmts=' + F.stmts.length);
}
console.error(report.sort().join('\n'));
