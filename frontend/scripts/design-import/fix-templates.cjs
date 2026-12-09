// Repairs template literals that the deminifier corrupted (it injected spaces, e.g. `/agents/${id}`
// became ` / agents / ${id} `). Each template literal in src/ is compared with the original bundle;
// a corrupted one is restored from the original that matches it once whitespace is ignored.
// usage: node fix-templates.cjs <babelNodeModulesDir> <originalBundle.js> <srcDir>
const fs = require('fs');
const path = require('path');
const [, , NM, BUNDLE, SRC] = process.argv;
const parser = require(path.join(NM, '@babel/parser'));
const traverse = require(path.join(NM, '@babel/traverse')).default;

const key = (quasis) => quasis.map((q) => q.replace(/\s+/g, '')).join('\u0000');
const sig = (node) => node.quasis.map((q) => q.value.raw);

const orig = new Map(); // whitespace-free key -> Set of raw-quasi JSON
const origExact = new Set();
const bundleAst = parser.parse(fs.readFileSync(BUNDLE, 'utf8'), { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
traverse(bundleAst, {
  TemplateLiteral(p) {
    const q = sig(p.node);
    const k = key(q);
    if (!orig.has(k)) orig.set(k, new Set());
    orig.get(k).add(JSON.stringify(q));
    origExact.add(JSON.stringify(q));
  },
});

const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|cjs)$/.test(f)) files.push(p); } })(SRC);

let fixed = 0, unresolved = 0;
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const ast = parser.parse(src, { sourceType: 'module', plugins: ['jsx'] });
  const edits = [];
  traverse(ast, {
    TemplateLiteral(p) {
      const q = sig(p.node);
      if (origExact.has(JSON.stringify(q))) return;
      const cands = orig.get(key(q));
      if (!cands || cands.size !== 1) {
        if (q.join('').match(/^\s|\s$| \/ | = |< \w/)) { unresolved++; console.error('UNRESOLVED', path.relative(SRC, file), JSON.stringify(q).slice(0, 120)); }
        return;
      }
      const good = JSON.parse([...cands][0]);
      p.node.quasis.forEach((qn, i) => {
        if (qn.value.raw !== good[i]) edits.push({ start: qn.start, end: qn.end, text: good[i] });
      });
    },
  });
  if (!edits.length) continue;
  let out = src;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  fs.writeFileSync(file, out);
  fixed += edits.length;
  console.log(path.relative(SRC, file), edits.length);
}
console.log('fixed quasis:', fixed, 'unresolved:', unresolved);
