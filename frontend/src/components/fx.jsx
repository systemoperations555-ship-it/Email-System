import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowUp, ChevronRight, Sparkles } from "lucide-react";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ */
/* Wallpaper: the colour field the glass sits on.                       */
/* Soft light blobs in the product's own pod hues, drifting slowly.    */
/* ------------------------------------------------------------------ */
export function Wallpaper() {
  return (
    <div className="wallpaper" aria-hidden="true">
      <span className="wp-blob wp-a" />
      <span className="wp-blob wp-b" />
      <span className="wp-blob wp-c" />
      <span className="wp-blob wp-d" />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Moving light. One listener for the whole app: the card under the    */
/* pointer gets --mx/--my, which drive a soft highlight that follows    */
/* the cursor (a light source, not a static gradient).                 */
/* ------------------------------------------------------------------ */
export function useCardLight() {
  React.useEffect(() => {
    if (prefersReducedMotion() || !window.matchMedia?.("(pointer: fine)").matches) return undefined;
    let last = null;
    let frame = 0;
    const onMove = (e) => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const el = e.target instanceof Element ? e.target.closest(".card, .org-card") : null;
        if (last && last !== el) last.classList.remove("is-lit");
        if (!el) { last = null; return; }
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
        el.classList.add("is-lit");
        last = el;
      });
    };
    const onLeave = () => { if (last) last.classList.remove("is-lit"); last = null; };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(frame);
    };
  }, []);
}

/* ------------------------------------------------------------------ */
/* Ticker: numbers roll up to their value the first time they appear. */
/* Works on formatted strings ("$19.28", "264 / 670", "64–68%").       */
/* ------------------------------------------------------------------ */
const NUM = /\d[\d,]*(?:\.\d+)?/g;

function formatLike(sample, n) {
  const decimals = (sample.split(".")[1] || "").length;
  const fixed = n.toFixed(decimals);
  if (!sample.includes(",")) return fixed;
  const [int, frac] = fixed.split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
}

export function Ticker({ value, duration = 900 }) {
  const text = typeof value === "number" ? String(value) : value;
  const animatable = typeof text === "string" && NUM.test(text);
  NUM.lastIndex = 0;
  const ref = React.useRef(null);
  const [progress, setProgress] = React.useState(() => (animatable && !prefersReducedMotion() ? 0 : 1));

  React.useEffect(() => {
    if (!animatable || progress === 1) return undefined;
    const el = ref.current;
    let raf = 0;
    let start = 0;
    const run = (t) => {
      if (!start) start = t;
      const p = Math.min(1, (t - start) / duration);
      setProgress(1 - Math.pow(2, -10 * p)); // exponential ease-out
      if (p < 1) raf = requestAnimationFrame(run);
      else setProgress(1);
    };
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { raf = requestAnimationFrame(run); io.disconnect(); }
    });
    if (el) io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animatable]);

  if (!animatable) return value;
  const shown = progress >= 1 ? text : text.replace(NUM, (m) => formatLike(m, parseFloat(m.replace(/,/g, "")) * progress));
  return (
    <span ref={ref} className="num" aria-label={text}>
      <span aria-hidden="true">{shown}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Brain orb: the Brain's presence. A slowly turning colour field     */
/* inside a glass sphere.                                              */
/* ------------------------------------------------------------------ */
export function BrainOrb({ size = 56 }) {
  return (
    <span className="brain-orb" style={{ width: size, height: size }} aria-hidden="true">
      <span className="brain-orb-core" />
      <span className="brain-orb-glass" />
    </span>
  );
}

/** Time-of-day greeting ("Good morning"). */
export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 5) return "Working late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/* ------------------------------------------------------------------ */
/* Ask field: the glowing composer (Apple Intelligence edge glow).     */
/* Controlled: value / onChange / onSubmit(text).                      */
/* ------------------------------------------------------------------ */
export function AskField({
  value,
  onChange,
  onSubmit,
  placeholder = "Ask the Brain anything about F&F",
  id = "ask-brain",
  label = "Ask the Brain",
  autoFocus = false,
  inputRef,
  busy = false,
  className = "",
}) {
  const submit = (e) => {
    e.preventDefault();
    onSubmit?.(value);
  };
  return (
    <form onSubmit={submit} className={`ask-field ${className}`} role="search">
      <Sparkles size={18} className="shrink-0 text-accent" aria-hidden="true" />
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        id={id}
        ref={inputRef}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-ink placeholder:text-sub/80"
        autoComplete="off"
        autoFocus={autoFocus}
        aria-busy={busy || undefined}
      />
      <button type="submit" className="ask-send disabled:opacity-40" aria-label="Ask" disabled={!String(value ?? "").trim()}>
        <ArrowUp size={16} strokeWidth={2.5} />
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */
/* Needs-you chips: glass links with a status dot and a count.         */
/* items: { count, label, to, tone: warn|bad|info }                    */
/* ------------------------------------------------------------------ */
export function NeedChips({ needs = [], title = "Needs you today", className = "" }) {
  const list = needs.filter((n) => n.count > 0);
  if (!list.length) return null;
  return (
    <div className={className}>
      {title && <h2 className="text-[13px] font-semibold text-sub mb-2">{title}</h2>}
      <ul className="flex flex-wrap gap-2">
        {list.map((n) => (
          <li key={n.label}>
            <Link to={n.to} className="need-chip">
              <span className={`need-dot need-${n.tone ?? "info"}`} aria-hidden="true" />
              <b className="num">{n.count}</b>
              <span>{n.label}</span>
              <ChevronRight size={14} className="text-sub" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Brain hero: greeting, ask the Brain, and what needs you right now.  */
/* Without onAsk it routes the question to /brain?q=.                   */
/* ------------------------------------------------------------------ */
export function BrainHero({ name = "Ian", snapshot, needs = [], actions, onAsk, sub, placeholder, className = "mb-8" }) {
  const navigate = useNavigate();
  const [q, setQ] = React.useState("");
  const submit = (text) => {
    const query = String(text ?? "").trim();
    if (onAsk) {
      if (query) { onAsk(query); setQ(""); }
      return;
    }
    navigate(query ? `/brain?q=${encodeURIComponent(query)}` : "/brain");
  };
  return (
    <section className={`hero-glass ${className}`} aria-labelledby="hero-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <BrainOrb size={60} />
          <div className="min-w-0">
            <h1 id="hero-title" className="hero-title">
              {greeting()}, {name}.
            </h1>
            <p className="text-[15px] text-sub mt-1">
              {sub ?? <>Here is where F&amp;F stands. Snapshot {snapshot}.</>}
            </p>
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <AskField
        className="mt-6"
        value={q}
        onChange={setQ}
        onSubmit={submit}
        placeholder={placeholder ?? "Ask the Brain: which December event needs the most help?"}
      />
      <NeedChips needs={needs} className="mt-5" />
    </section>
  );
}
