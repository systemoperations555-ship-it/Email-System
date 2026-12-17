/*
  An integration's logo tile: the brand mark from brandLogos.js on a light tile, or a coloured monogram for
  brands Simple Icons does not carry. Used by the Integrations page, the Business Graph and the Brain panel.
*/
import React from "react";
import { BRAND_LOGOS } from "./brandLogos.js";

/* Near-black marks (Notion) follow the text colour so they stay visible in dark mode. */
const isDark = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 40;
};

export function BrandLogo({ logo, mono, hue = "#6E6E73", size = 40, title, className = "" }) {
  const mark = logo ? BRAND_LOGOS[logo] : null;
  const radius = Math.round(size * 0.27);
  const a11y = title ? { role: "img", "aria-label": title } : { "aria-hidden": "true" };
  if (mark) {
    const dark = isDark(mark.hex);
    return (
      <span {...a11y} className={`brand-tile shrink-0 inline-flex items-center justify-center ${className}`} style={{ width: size, height: size, borderRadius: radius }}>
        <svg viewBox="0 0 24 24" width={size * 0.54} height={size * 0.54} fill={dark ? "currentColor" : mark.hex} className={dark ? "text-ink" : undefined}>
          <path d={mark.path} />
        </svg>
      </span>
    );
  }
  return (
    <span
      {...a11y}
      className={`shrink-0 inline-flex items-center justify-center font-display font-bold text-white ${className}`}
      style={{
        width: size, height: size, borderRadius: radius, fontSize: Math.max(9, size * 0.34), letterSpacing: "-0.02em",
        background: `linear-gradient(150deg, color-mix(in srgb, ${hue} 88%, #fff), color-mix(in srgb, ${hue} 78%, #000))`,
        boxShadow: `inset 0 1px 0 rgb(255 255 255 / 0.22), 0 4px 12px -6px ${hue}`,
      }}
    >
      {mono ?? "?"}
    </span>
  );
}

export default BrandLogo;
