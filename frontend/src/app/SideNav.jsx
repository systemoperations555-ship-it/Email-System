/*
  Main sidebar navigation, in two modes:
  - expanded: icon + label, groups open as an accordion
  - collapsed: an icon rail (GoHighLevel style), reached by one smooth width change. Hovering or focusing an icon shows a flyout
    with the section name and its pages; clicking a group icon opens its first page.
  The sidebar sits flush against the window edge. Logo, icons and labels share one left edge.
*/
import React from "react";
import { createPortal } from "react-dom";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import clsx from "clsx";
import { ChevronDown as ChevronDownIcon, PanelLeftClose as PanelLeftCloseIcon, PanelLeftOpen as PanelLeftOpenIcon } from "lucide-react";
import { H0, zj as NAV } from "../lib/core.js";

/** Groups that start a new block in the nav (a divider above them). */
const DIVIDER_BEFORE = new Set(["Email Outreach", "AI Agents", "Settings"]);
const OPEN_KEY = "fnf-nav2";

const groupActive = (path, item) =>
  path === item.to || path.startsWith(item.to + "/") || !!item.children?.some((c) => H0(path, c.to));

function Count({ n, tone = "accent", className }) {
  if (!n) return null;
  return (
    <span className={clsx("num text-[10px] leading-none rounded-full px-1.5 py-1 min-w-[20px] text-center", tone === "accent" ? "bg-accent/15 text-accent font-semibold" : "bg-muted text-sub", className)}>
      {n}
    </span>
  );
}

/** Flyout shown next to a collapsed-rail icon. */
function Flyout({ item, anchor, count, onEnter, onLeave, onNavigate, path }) {
  if (!anchor) return null;
  const top = Math.min(anchor.top, window.innerHeight - 64 - (item.children?.length ?? 0) * 36);
  return createPortal(
    <div
      className="sidenav-flyout"
      style={{ top: Math.max(8, top), left: anchor.right + 8 }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      role="menu"
      aria-label={item.label}
    >
      <div className="flex items-center justify-between gap-3 px-3 pt-2.5 pb-1.5">
        <span className="text-[13px] font-semibold text-ink">{item.label}</span>
        <Count n={count} />
      </div>
      {item.children ? (
        <ul className="px-1.5 pb-1.5">
          {item.children.map((c) => (
            <li key={c.to + c.label}>
              <NavLink
                to={c.to}
                end
                onClick={onNavigate}
                role="menuitem"
                className={clsx("flex items-center gap-2.5 rounded-[8px] px-2 py-1.5 text-[13px] transition-colors", H0(path, c.to) ? "bg-accent/10 text-accent font-medium" : "text-sub hover:text-ink hover:bg-muted")}
              >
                <c.icon size={15} className="shrink-0" />
                <span className="flex-1 truncate">{c.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      ) : null}
    </div>,
    document.body,
  );
}

export function SideNav({ collapsed = false, onToggle, onNavigate, useCounts, showToggle = true }) {
  const counts = useCounts ? useCounts() : {};
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const countFor = (item) => (item.live ? counts[item.live] : item.badge);

  const [open, setOpen] = React.useState(() => {
    try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? "{}"); } catch { return {}; }
  });
  React.useEffect(() => {
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(open)); } catch { /* ignore */ }
  }, [open]);

  // Collapsed-rail flyout state, with a short delay so the pointer can travel to the flyout.
  const [fly, setFly] = React.useState(null);
  const closeTimer = React.useRef(null);
  const showFly = (item, el) => { clearTimeout(closeTimer.current); setFly({ item, anchor: el.getBoundingClientRect() }); };
  const hideFly = () => { clearTimeout(closeTimer.current); closeTimer.current = setTimeout(() => setFly(null), 140); };
  const keepFly = () => clearTimeout(closeTimer.current);
  React.useEffect(() => setFly(null), [pathname, collapsed]);
  React.useEffect(() => () => clearTimeout(closeTimer.current), []);

  // One layout for both states, so collapsing is a single smooth motion: icons stay on the same
  // line, labels fade and are clipped, sub-pages fold away. Hover/focus flyouts only when collapsed.
  const railProps = (item) =>
    collapsed
      ? {
          "aria-label": item.label,
          onMouseEnter: (e) => showFly(item, e.currentTarget),
          onMouseLeave: hideFly,
          onFocus: (e) => showFly(item, e.currentTarget),
          onBlur: hideFly,
        }
      : {};

  return (
    <div className={clsx("sidenav flex h-full flex-col", collapsed && "is-collapsed")}>
      {/* Logo */}
      <div className="sidenav-brand">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 min-w-0" aria-label="F&F Cold Email System home">
          <span className="sidenav-logo">F&amp;F</span>
          <span className="sidenav-label font-display font-semibold text-[15px] truncate" aria-hidden={collapsed || undefined}>Cold Email System</span>
        </Link>
      </div>

      <nav className="sidenav-scroll scroll-thin" aria-label="Main">
        <ul className="space-y-0.5">
          {NAV.map((item) => {
            const active = item.children ? groupActive(pathname, item) : H0(pathname, item.to, true);
            const count = countFor(item);
            const divider = DIVIDER_BEFORE.has(item.label) && <li className="sidenav-divider" role="separator" aria-hidden="true" />;
            const expanded = !!item.children && (open[item.label] ?? active);
            const showChildren = expanded && !collapsed;
            const dot = count ? <span className="sidenav-rail-dot num" aria-hidden="true">{count > 99 ? "99+" : count}</span> : null;

            return (
              <React.Fragment key={item.label}>
                {divider}
                <li>
                  {item.children ? (
                    <button
                      type="button"
                      aria-expanded={collapsed ? undefined : expanded}
                      {...railProps(item)}
                      onClick={() => {
                        if (collapsed) { navigate(item.children[0].to); onNavigate?.(); return; }
                        if (active) setOpen((o) => ({ ...o, [item.label]: !(o[item.label] ?? true) }));
                        else { setOpen((o) => ({ ...o, [item.label]: true })); navigate(item.children[0].to); onNavigate?.(); }
                      }}
                      className={clsx("sidenav-item", active && "is-group-active")}
                    >
                      <item.icon size={18} className="sidenav-icon" />
                      <span className="sidenav-label flex-1 text-left truncate">{item.label}</span>
                      {!expanded && <Count n={count} className="sidenav-label" />}
                      <ChevronDownIcon size={15} className={clsx("sidenav-label text-sub transition-transform duration-200", !expanded && "-rotate-90")} />
                      {dot}
                    </button>
                  ) : (
                    <NavLink to={item.to} onClick={onNavigate} {...railProps(item)} className={clsx("sidenav-item", active && "is-active")}>
                      <item.icon size={18} className="sidenav-icon" />
                      <span className="sidenav-label flex-1 truncate">{item.label}</span>
                      <Count n={count} className="sidenav-label" />
                      {dot}
                    </NavLink>
                  )}
                  {item.children && (
                    <div className={clsx("sidenav-fold", showChildren && "is-open")} {...(showChildren ? {} : { inert: "" })}>
                      <ul className="sidenav-children">
                        {item.children.map((c) => {
                          const on = H0(pathname, c.to);
                          return (
                            <li key={c.to + c.label}>
                              <NavLink to={c.to} end onClick={onNavigate} className={clsx("sidenav-child", on && "is-active")}>
                                <c.icon size={15} className="shrink-0" />
                                <span className="flex-1 truncate">{c.label}</span>
                                <Count n={countFor(c)} tone={c.live ? "accent" : "muted"} />
                              </NavLink>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </li>
              </React.Fragment>
            );
          })}
        </ul>
      </nav>

      {showToggle && (
        <div className="sidenav-foot">
          <button type="button" onClick={onToggle} className="sidenav-toggle" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl+B)`}>
            {collapsed ? <PanelLeftOpenIcon size={18} className="shrink-0" /> : <PanelLeftCloseIcon size={18} className="shrink-0" />}
            <span className="sidenav-label">Collapse</span>
          </button>
        </div>
      )}

      {collapsed && fly && (
        <Flyout item={fly.item} anchor={fly.anchor} count={countFor(fly.item)} path={pathname} onEnter={keepFly} onLeave={hideFly} onNavigate={() => { setFly(null); onNavigate?.(); }} />
      )}
    </div>
  );
}

export default SideNav;
