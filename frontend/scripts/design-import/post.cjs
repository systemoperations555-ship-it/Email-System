// Post-generation edits applied to the generated src (Apple chrome + CSS entry).
const fs = require('fs');
const path = require('path');
const ROOT = process.argv[2];
let failed = 0;
function edit(file, pairs) {
  const f = path.join(ROOT, file);
  let s = fs.readFileSync(f, 'utf8');
  for (const [a, b, all] of pairs) {
    if (!s.includes(a)) { console.error('MISSING in', file, ':', a.slice(0, 90)); failed++; continue; }
    s = all ? s.split(a).join(b) : s.replace(a, b);
  }
  fs.writeFileSync(f, s);
}
edit('src/main.jsx', [[`import React from "react";`, `import React from "react";\nimport "./index.css";`]]);
edit('src/app/shell.jsx', [
  [`"hidden lg:flex flex-col border-r border-line bg-side shrink-0 transition-all"`, `"hidden lg:flex flex-col border-r border-line/70 material-side shrink-0 transition-[width] duration-300 ease-spring"`],
  [`"h-14 shrink-0 flex items-center gap-2 border-b border-line"`, `"h-14 shrink-0 flex items-center gap-2.5"`],
  [`rounded-md bg-brand text-[11px]`, `rounded-[9px] bg-accent text-[11px] shadow-sm`, true],
  [`color: "rgb(var(--brand-ink))"`, `color: "rgb(var(--accent-ink))"`, true],
  [`"border-t border-line p-3 text-xs text-sub"`, `"border-t border-line/60 p-3 text-xs text-sub"`],
  [`<header className="h-14 shrink-0 border-b border-line bg-panel flex items-center gap-3 px-4">`, `<main className="flex-1 overflow-y-auto scroll-thin relative"><header className="sticky top-0 z-30 h-14 border-b border-line/50 material-bar flex items-center gap-3 px-4">`],
  [`</header><main className="flex-1 overflow-y-auto scroll-thin"><div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-5">`, `</header><div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-6">`],
  [`"relative w-[280px] max-w-[85vw] h-full bg-side border-r border-line flex flex-col"`, `"relative w-[280px] max-w-[85vw] h-full material-side border-r border-line/70 flex flex-col anim-slide-left"`],
  [`"bg-muted border-b border-line text-sub text-[11px] px-4 py-1 text-center"`, `"bg-panel border-b border-line/60 text-sub text-[11px] px-4 py-1 text-center"`],
]);
process.exit(failed ? 1 : 0);
