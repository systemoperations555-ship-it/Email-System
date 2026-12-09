/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: token("bg"),
        panel: token("panel"),
        side: token("side"),
        muted: token("muted"),
        line: token("line"),
        ink: token("ink"),
        sub: token("sub"),
        brand: token("brand"),
        "brand-ink": token("brand-ink"),
        accent: token("accent"),
        "accent-ink": token("accent-ink"),
        head: token("head"),
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", '"SF Pro Text"', '"SF Pro"', "Inter", "system-ui", '"Segoe UI"', "sans-serif"],
        display: ["-apple-system", "BlinkMacSystemFont", '"SF Pro Display"', '"SF Pro"', "Inter", "system-ui", '"Segoe UI"', "sans-serif"],
      },
      transitionTimingFunction: {
        // Critically damped spring approximation (Apple default: damping 1.0, response ~0.35s)
        spring: "cubic-bezier(.2, .9, .25, 1)",
      },
    },
  },
  plugins: [],
};
