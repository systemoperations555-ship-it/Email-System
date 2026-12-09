# Marketing System: design system

The F&F Marketing System is an internal marketing operations app (events on Luma, email via Instantly, LinkedIn, Meta ads, AI agents). It should feel like a premium, modern SaaS product built on Apple's design language: calm, precise, glass materials over a soft colour wallpaper, one blue accent.

**Visual reference inside the app: Luma Approval** (`/luma/approval`): one clear page header, a compact stat strip, a filter panel, then the main content in one glass panel. Clean alignment, generous spacing, nothing decorative.

## Where things live

- `src/index.css`, `src/styles/system.css`: tokens and component classes. Pages do not add global CSS.
- `src/components/ui.jsx`: **import UI components from here.** Readable names for everything below.
- `src/components/fx.jsx`: Wallpaper, `Ticker` (count-up numbers), `BrainOrb`, `BrainHero`, `AskField` (glowing composer), `NeedChips`, `greeting()`.
- `src/components/agents/`: `AgentAvatar`, `TeamOrgChart`.

## Tokens (Tailwind classes)

| Role | Use |
|---|---|
| Text | `text-ink` (primary), `text-sub` (secondary). Never grey-on-grey below `text-sub`. |
| Accent | `text-accent`, `bg-accent`, `bg-accent/10`. Only for primary actions, selection, links, focus. |
| Status | `text-success`, `text-warning`, `text-danger`; soft backgrounds `bg-success-soft`, `bg-warning-soft`, `bg-danger-soft`. Use these instead of raw `emerald/orange/rose` for new work. |
| Surfaces | `card` (glass panel). `bg-muted` for wells, inline chips, inactive controls. `border-line` for dividers. |
| Chart series | CSS vars `--s1` blue, `--s2` orange, `--s3` green, `--grid`. Read them via the existing chart theme hooks in each page. |

Type scale: page title 28 (PageHeader), section 19 (`Section`), panel 15 (`Panel`), body 14, caption 12. Weights: 700 titles, 600 panel titles and emphasis, 500 labels. Numbers use `num` (tabular).

Radius: panels 16 (`card`), controls 10, chips 7, pills only for small status. Spacing: sections 32px apart (`Section` handles it), panel padding 20px, grids `gap-3` (metrics) or `gap-4` (panels).

## Components (`import { … } from "../../components/ui.jsx"`)

- `PageHeader({ title, sub, actions })`: every page starts with it (icon tile comes from the nav). Keep `sub` to one or two lines.
- `Section({ title, sub, action, children })`: a titled block of the page. Use instead of ad-hoc `<h2>` + `<p>`.
- `Panel({ title, sub, action, flush, children })`: glass panel with header. `flush` removes body padding (use for tables and lists that run edge to edge).
- `MetricCard({ icon, label, value, hint, delta, deltaTone, tone, prov, to, onClick })` inside `MetricGrid({ cols })`: the **only** way to show KPIs. Rectangular, equal height, label top, big value, one line of context. `tone` good|warn|bad colours the value only when it matters. Values count up automatically.
- `StatStrip({ items })`: the compact one-row strip of counts (as in Luma Approval). Use for queue counts at the top of work pages.
- `AlertStrip({ items, title })`: compact "needs you" row. items `{ count, label, to, tone }`.
- `Drawer({ open, onClose, title, sub, header, footer, width, children })`: right-side panel with spring slide in and out. Render it always with `open` (do not mount conditionally) so the close animation plays. `children` and `footer` may be functions `(close) => …` so inner buttons animate the close.
- `SlideOver`: legacy drawer (mounted conditionally, no exit animation). Prefer `Drawer` for new work.
- `ScoreRing({ score, max = 10, size })`, `ScoreBadge({ score })`, `toTen(score100)`: scores are always shown **out of 10**.
- `KeyValues({ items: [[label, value]] })`: label/value rows in drawers and detail panels.
- `Badge({ tone: neutral|good|bad|warn|brand })`, `ProvBadge({ prov: live|sample|estimate, compact })`.
- `Tabs({ tabs, value, onChange })` (segmented, for switching views), `Segmented({ value, onChange, options })`.
- `FilterBar`, `Field`, `Select`, `SearchInput`, `DateInput`, `FormField`, `Switch`, `SettingRow`.
- `DataTable({ rows, cols, search, onRow, … })`: sortable, searchable table inside a panel. Use for any list longer than ~8 rows.
- `EmptyState({ icon, title, children, action })`, `ConfirmDialog`.
- Buttons: `btn` (secondary), `btn-primary` (one per view), `icon-btn` (icon only, needs `aria-label`).

## Layout rules

1. Page = `PageHeader` → optional `StatStrip` or `AlertStrip` → `Section`s. Nothing above the page header.
2. One primary action per view. Secondary actions are `btn`.
3. KPIs in `MetricGrid` with 3–5 columns at desktop; never more than 2 rows of metrics before real content.
4. Do not nest cards inside cards. Inside a panel use dividers (`divide-y divide-line`), `bg-muted` wells, or `KeyValues`.
5. Left-align text and numbers in cards; right-align numbers in table columns.
6. Truncate long labels with `truncate`/`line-clamp-2` and a `title` attribute; never let text overflow a card.
7. Every list has an empty state, every async thing has a loading state.
8. Channel pages show only their channel's data.

## Motion

- Spring curve `var(--spring)`; 150–250 ms for state changes, ~400 ms for drawers.
- Motion answers an action (open, close, select, confirm). No decorative loops on work pages.
- Press feedback is built into `btn`, `seg-item`, `metric.is-interactive`, `icon-btn`.
- Respect `prefers-reduced-motion` (the shared classes already do).

## Don'ts

- No small uppercase "eyebrow" labels above headings. No coloured bar down one side of a box.
- No gradient text, no emoji as icons (use `lucide-react`), no new fonts.
- No raw hex colours in pages, except chart series that already use the chart theme.
- Don't remove features, data, filters, actions or routes. Redesign how they look and are organised.
