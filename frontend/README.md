# F&F Cold Email System

Email-only version of the F&F Marketing System (`C:\Users\Kiran\FNF System`): same design system and UI, cut down to cold email.

- Pages: Dashboard (Overview, Approval Center, Analytics), Email Outreach (Overview, AI Campaign Assistant, Follow-Ups, Inbox, Sequences & A/B, Deliverability), AI Agents (Team Overview, Agent Activity), Ask the Brain, Workflows, Reports, and the full Settings menu (General, Business, Departments, Agent Settings, Internal Skills, Memory, Business Graph, Integrations, Notifications, Access).
- AI Agents, Agent Settings and Internal Skills show only the email agents (`EMAIL_AGENT_IDS` in `src/lib/core.js`). Ask the Brain answers email questions from email data and falls back to the general Brain for anything else.
- Removed from the nav and routes: LinkedIn, Luma, Ads, ICP Finder, Events, Departments pages, Insights, Important Activities. Their page files are still in `src/pages/` but are not loaded.
- The dev server runs on port 5174, so it can run next to the original on 5173.

## Original README

React rebuild of the F&F Marketing System (originally "Business Brain") (`design-reference/fnf-business-brain-standalone.html`), restyled with Apple's design language.

## Run it

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the build
```

## Stack

React 18, React Router 6 (hash routing, so deep links like `#/luma/approval` work from any static host), Tailwind CSS 3, lucide-react icons, Recharts, dnd-kit (drag and drop boards) and SheetJS (CSV/XLSX import and export). There is no backend yet: data is seeded from `src/data/seed.js` and changes are saved to the browser's localStorage. (`src/lib/core.js` also supports the Claude artifact database when the page runs inside a Claude artifact; outside one, it falls back to localStorage.)

## Structure

```
src/
  main.jsx               routes (every page of the original design, plus its redirects)
  index.css              design system: tokens, components, materials, motion
  app/shell.jsx          app frame: sidebar nav, toolbar, search, notifications, theme
  components/shared.jsx  UI pieces used by more than one page
  components/agents/     AgentAvatar (per-agent icon + pod gradient + status) and
                         TeamOrgChart (the animated vertical team view)
  lib/core.js            data access, scoring, formatting, import/export helpers
  data/seed.js           seed data (events, agents, sequences, skills, contacts…)
  pages/<area>/*.jsx     one file per screen: home, analytics, outreach, luma,
                         linkedin, ads, icp, events, agents, departments,
                         insights, workflows, reports, brain, settings
```

## Design system (Apple style)

All pages are written against semantic tokens (`bg`, `panel`, `side`, `muted`, `line`, `ink`, `sub`, `accent`, `head`) and a handful of component classes (`card`, `btn`, `btn-primary`, `chip`, `ctl`, `input`, `h-title`, `eyebrow`, `label`). Change the look in `src/index.css`, not in the pages.

- System font stack (SF Pro on Apple devices, Inter elsewhere), size-specific tracking: titles tighten, body stays near zero.
- Apple system palette: grouped backgrounds, label and secondary-label greys, systemBlue as the only accent, system orange and green for chart series. Full light and dark themes.
- Liquid Glass: the app sits on a slowly drifting colour wallpaper (`Wallpaper` in `src/components/fx.jsx`). The sidebar and toolbar float above it as blurred glass panes (`glass-chrome`, `material-side`, `material-bar`), and cards are frosted panes with a lit top edge. Floating cards (toasts, popovers) get a heavier material so text never stacks on text.
- A light follows the pointer across cards (`useCardLight`), numbers count up the first time they appear (`Ticker`), and the home page opens on the Brain hero: greeting, Brain orb, an ask field with an Apple Intelligence-style edge glow, and live "Needs you today" counts.
- Press feedback on pointer-down (`scale(.97)`), critically damped spring curve for sheets and drawers.
- Respects `prefers-reduced-motion` (cross-fades instead of slides), `prefers-reduced-transparency` (solid chrome) and `prefers-contrast: more`.

## About the code

The original design shipped only as a compiled single-file bundle with no source. This project was recovered from that bundle: the libraries were swapped for their npm packages, the app code was split into the files above, and page components were named after their routes. Inside each file, local variable names are still the short compiled ones (`e`, `t`, `n`). Rename them as you work on a page.

`scripts/design-import/` holds the scripts used for the recovery, in case a newer export of the design needs to be imported the same way.

## Design system

`DESIGN.md` is the rulebook for every screen: tokens, the components in `src/components/ui.jsx` (PageHeader, Section, Panel, MetricCard, AlertStrip, Drawer, ScoreRing, DataTable…), layout rules and motion. Read it before changing a page.
