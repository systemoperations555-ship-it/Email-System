/*
  Marketing System design system: the components every section is built from.
  See DESIGN.md for when to use each one. Legacy components (compiled names)
  are re-exported here under readable names so pages can import one module.
*/
import React from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, ChevronRight, X } from "lucide-react";
import { Ticker } from "./fx.jsx";
import {
  _Component19 as LegacyPanel,
  _Component20 as LegacyStatCard,
  _Component9 as Badge,
  _Component3 as ProvBadge,
  Je as PageHeader,
  _Component35 as Tabs,
  Ft as StatStrip,
  Td as ScoreBadge,
  _Component48 as DataTable,
  Tr as FilterBar,
  Ve as Field,
  _a as Segmented,
  Cc as SearchInput,
  Zt as Select,
  Cr as EmptyState,
  Br as ConfirmDialog,
  _Component43 as FormField,
  _Component45 as SettingRow,
  _Component47 as Switch,
  Pv as HealthRing,
  _Component15 as ProgressBar,
  Ss as SimpleTable,
  Fs as SlideOver,
  Mv as DateInput,
} from "./shared.jsx";

export {
  Badge, ProvBadge, PageHeader, Tabs, StatStrip, ScoreBadge, DataTable, FilterBar, Field, Segmented,
  SearchInput, Select, EmptyState, ConfirmDialog, FormField, SettingRow, Switch, HealthRing, ProgressBar,
  SimpleTable, SlideOver, LegacyPanel, LegacyStatCard, DateInput,
};

/* ---------------------------------------------------------------- */
/* Layout                                                            */
/* ---------------------------------------------------------------- */

/** A page section: heading, optional one-line description, optional action on the right. */
export function Section({ title, sub, action, children, className, id }) {
  return (
    <section className={clsx("section", className)} aria-labelledby={id ? `${id}-title` : undefined} id={id}>
      {(title || action) && (
        <div className="section-head">
          <div className="min-w-0">
            {title && <h2 id={id ? `${id}-title` : undefined} className="section-title">{title}</h2>}
            {sub && <p className="section-sub">{sub}</p>}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

/** A content panel with a header row. Use for charts, lists and tables. */
export function Panel({ title, sub, action, children, className, bodyClassName, flush = false }) {
  return (
    <section className={clsx("card panel", className)}>
      {(title || action) && (
        <header className="panel-head">
          <div className="min-w-0">
            {title && <h3 className="panel-title">{title}</h3>}
            {sub && <p className="panel-sub">{sub}</p>}
          </div>
          {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={clsx(flush ? "" : "panel-body", bodyClassName)}>{children}</div>
    </section>
  );
}

/* ---------------------------------------------------------------- */
/* Metrics                                                           */
/* ---------------------------------------------------------------- */

const TONE_TEXT = {
  good: "text-success",
  warn: "text-warning",
  bad: "text-danger",
  info: "text-accent",
};

/**
 * Rectangular metric card: label, big value, then one line of context.
 * `delta` is a short change string ("+12%"); `deltaTone` good|bad colours it.
 * Pass `to` (route) or `onClick` to make the whole card interactive.
 */
export function MetricCard({ icon: Icon, label, value, hint, delta, deltaTone, tone, prov, to, onClick, footer, className }) {
  const body = (
    <>
      <div className="metric-top">
        <span className="metric-label">
          {Icon && (
            <span className="metric-icon" aria-hidden="true">
              <Icon size={14} strokeWidth={2.2} />
            </span>
          )}
          <span className="line-clamp-2">{label}</span>
        </span>
        {prov && <ProvBadge prov={prov} compact />}
      </div>
      <div className={clsx("metric-value", tone && TONE_TEXT[tone])}>
        <Ticker value={value} />
      </div>
      {(hint || delta) && (
        <div className="metric-foot">
          {delta && (
            <span className={clsx("metric-delta", deltaTone === "bad" ? "is-bad" : deltaTone === "good" ? "is-good" : "")}>
              {deltaTone === "bad" ? <ArrowDownRight size={12} /> : deltaTone === "good" ? <ArrowUpRight size={12} /> : null}
              {delta}
            </span>
          )}
          {hint && <span className="truncate">{hint}</span>}
        </div>
      )}
      {footer}
    </>
  );
  const cls = clsx("card metric", (to || onClick) && "is-interactive", className);
  if (to) return <Link to={to} className={cls}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={clsx(cls, "text-left w-full")}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

/** Even grid for MetricCards. `cols` is the count at the widest breakpoint (2–6). */
export function MetricGrid({ cols = 4, children, className }) {
  const map = {
    2: "sm:grid-cols-2",
    3: "sm:grid-cols-2 lg:grid-cols-3",
    4: "sm:grid-cols-2 lg:grid-cols-4",
    5: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5",
    6: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6",
  };
  return <div className={clsx("grid grid-cols-1 gap-3", map[cols] ?? map[4], className)}>{children}</div>;
}

/** Circular score out of `max` (default 10). Colour follows the score. */
export function ScoreRing({ score, max = 10, size = 64, label = "Score", stroke = 6 }) {
  if (score == null) {
    return (
      <span className="inline-flex flex-col items-center justify-center rounded-full bg-muted text-sub text-[11px]" style={{ width: size, height: size }}>
        Not scored
      </span>
    );
  }
  const pct = Math.max(0, Math.min(1, score / max));
  const r = size / 2 - stroke / 2 - 1;
  const c = 2 * Math.PI * r;
  const color = pct >= 0.8 ? "var(--success)" : pct >= 0.6 ? "var(--warning)" : "var(--danger)";
  return (
    <span className="score-ring" style={{ width: size, height: size }} role="img" aria-label={`${label} ${score} out of ${max}`}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--muted))" strokeWidth={stroke} />
        <circle
          className="score-ring-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ "--c": c }}
        />
      </svg>
      <span className="score-ring-value" aria-hidden="true">
        <b style={{ fontSize: size * 0.3 }}>{Number.isInteger(score) ? score : score.toFixed(1)}</b>
        <span style={{ fontSize: Math.max(9, size * 0.15) }}>/{max}</span>
      </span>
    </span>
  );
}

/** Convert a 0–100 score to 0–10 with one decimal. */
export const toTen = (score100) => (score100 == null ? null : Math.round(score100) / 10);

/* ---------------------------------------------------------------- */
/* Alerts                                                            */
/* ---------------------------------------------------------------- */

/**
 * Compact row of things that need attention. Each item: { count, label, to, tone: warn|bad|info }.
 * Renders nothing when empty.
 */
export function AlertStrip({ items, title = "Needs you", className }) {
  const list = items.filter((i) => i.count > 0);
  if (!list.length) return null;
  return (
    <nav className={clsx("alert-strip", className)} aria-label={title}>
      <span className="alert-strip-title">{title}</span>
      <ul className="flex flex-wrap gap-1.5">
        {list.map((n) => (
          <li key={n.label}>
            {React.createElement(n.to ? Link : "button", { ...(n.to ? { to: n.to } : { type: "button", onClick: n.onClick }), className: "alert-item" },
              <span className={clsx("alert-dot", `is-${n.tone ?? "info"}`)} aria-hidden="true" />,
              <b className="num">{n.count}</b>,
              <span>{n.label}</span>,
              <ChevronRight size={13} className="text-sub" aria-hidden="true" />)}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ---------------------------------------------------------------- */
/* Lists                                                             */
/* ---------------------------------------------------------------- */

/** Label / value rows, for detail panels. items: [[label, value], ...] */
export function KeyValues({ items, className }) {
  return (
    <dl className={clsx("kv", className)}>
      {items.filter(Boolean).map(([k, v]) => (
        <React.Fragment key={k}>
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/* ---------------------------------------------------------------- */
/* Drawer                                                            */
/* ---------------------------------------------------------------- */

/**
 * Right-side drawer with enter and exit animation. Unlike the legacy SlideOver,
 * it stays mounted while it closes: render it with `open` instead of conditionally.
 *   <Drawer open={!!item} onClose={() => setItem(null)} title=… >…</Drawer>
 * Children may be a function receiving `close` so inner buttons animate out too.
 */
export function Drawer({ open, onClose, title, sub, header, children, footer, width = 560 }) {
  const [mounted, setMounted] = React.useState(open);
  const [closing, setClosing] = React.useState(false);
  const panelRef = React.useRef(null);
  const lastContent = React.useRef(null);
  const lastFooter = React.useRef(null);

  React.useEffect(() => {
    if (open) { setMounted(true); setClosing(false); }
    else if (mounted) {
      setClosing(true);
      const t = setTimeout(() => { setMounted(false); setClosing(false); }, 260);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = React.useCallback(() => onClose?.(), [onClose]);

  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    const prev = document.activeElement;
    requestAnimationFrame(() => panelRef.current?.focus());
    return () => { window.removeEventListener("keydown", onKey); if (prev instanceof HTMLElement) prev.focus?.(); };
  }, [open, close]);

  if (!mounted) return null;
  const content = open ? (typeof children === "function" ? children(close) : children) : lastContent.current;
  if (open) lastContent.current = content;
  const foot = open ? (typeof footer === "function" ? footer(close) : footer) : lastFooter.current;
  if (open) lastFooter.current = foot;

  return createPortal(
    <div className={clsx("drawer-root", closing && "is-closing")} role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}>
      <div className="drawer-scrim" onClick={close} />
      <aside ref={panelRef} tabIndex={-1} className="drawer-panel" style={{ width }}>
        <header className="drawer-head">
          <div className="min-w-0 flex-1">
            {header ?? (
              <>
                <h2 className="text-[17px] font-semibold leading-snug text-ink">{title}</h2>
                {sub && <div className="text-[13px] text-sub mt-0.5">{sub}</div>}
              </>
            )}
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="drawer-body scroll-thin">{content}</div>
        {foot && <footer className="drawer-foot">{foot}</footer>}
      </aside>
    </div>,
    document.body,
  );
}
