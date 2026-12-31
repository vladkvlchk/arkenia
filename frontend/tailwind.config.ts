import type { Config } from "tailwindcss";

/**
 * Arkenia design tokens.
 *
 * Color values live as HSL triplets in src/globals.css (light + dark) so both
 * themes share one semantic vocabulary: bg / surface / ink / line / accent /
 * semantic, and paints for pictures and covers. Components never reference raw
 * palette values — only these names.
 * Sizes, corners and shadows are those of the UI kit in Figma.
 */
const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: "hsl(var(--bg) / <alpha-value>)",
        surface: {
          DEFAULT: "hsl(var(--surface) / <alpha-value>)",
          2: "hsl(var(--surface-2) / <alpha-value>)",
        },
        ink: {
          DEFAULT: "hsl(var(--ink) / <alpha-value>)",
          muted: "hsl(var(--ink-muted) / <alpha-value>)",
          subtle: "hsl(var(--ink-subtle) / <alpha-value>)",
          faint: "hsl(var(--ink-faint) / <alpha-value>)",
        },
        line: {
          DEFAULT: "hsl(var(--line) / <alpha-value>)",
          strong: "hsl(var(--line-strong) / <alpha-value>)",
        },
        accent: {
          DEFAULT: "hsl(var(--accent) / <alpha-value>)",
          hover: "hsl(var(--accent-hover) / <alpha-value>)",
          on: "hsl(var(--accent-on) / <alpha-value>)",
        },
        quiet: {
          DEFAULT: "hsl(var(--quiet) / <alpha-value>)",
          hover: "hsl(var(--quiet-hover) / <alpha-value>)",
        },
        // Money that waits in a pool, that is at work, and that is back.
        pool: "hsl(var(--pool) / <alpha-value>)",
        work: "hsl(var(--work) / <alpha-value>)",
        returned: "hsl(var(--returned) / <alpha-value>)",
        // The picture on the landing: its pen and its paints.
        pen: "hsl(var(--pen) / <alpha-value>)",
        paint: {
          sky: "hsl(var(--sky) / <alpha-value>)",
          "sky-low": "hsl(var(--sky-low) / <alpha-value>)",
          wash: "hsl(var(--wash) / <alpha-value>)",
          stone: "hsl(var(--stone) / <alpha-value>)",
          vault: "hsl(var(--vault) / <alpha-value>)",
          land: "hsl(var(--land) / <alpha-value>)",
          name: "hsl(var(--name) / <alpha-value>)",
          "name-low": "hsl(var(--name-low) / <alpha-value>)",
        },
        // Covers: the two paints of a photograph, and the fields for a letter.
        tint: {
          dark: "hsl(var(--tint-dark) / <alpha-value>)",
          light: "hsl(var(--tint-light) / <alpha-value>)",
        },
        field: {
          DEFAULT: "hsl(var(--field) / <alpha-value>)",
          2: "hsl(var(--field-2) / <alpha-value>)",
          3: "hsl(var(--field-3) / <alpha-value>)",
          ink: "hsl(var(--field-ink) / <alpha-value>)",
        },
        success: {
          DEFAULT: "hsl(var(--success) / <alpha-value>)",
          soft: "hsl(var(--success-soft) / <alpha-value>)",
        },
        warning: {
          DEFAULT: "hsl(var(--warning) / <alpha-value>)",
          soft: "hsl(var(--warning-soft) / <alpha-value>)",
        },
        danger: {
          DEFAULT: "hsl(var(--danger) / <alpha-value>)",
          soft: "hsl(var(--danger-soft) / <alpha-value>)",
        },
      },
      borderRadius: {
        xs: "4px", // a checkbox
        sm: "6px", // a part of a switch
        DEFAULT: "8px",
        md: "8px", // a button
        lg: "12px", // a field
        xl: "15px", // a card
      },
      borderColor: {
        DEFAULT: "hsl(var(--line) / 1)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
        // No third face: Tailwind's reset would otherwise set <kbd> and <code> in one.
        mono: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      // The steps of the kit that Tailwind has no name for. cn() has to know these names too.
      fontSize: {
        title: ["49px", { lineHeight: "53px" }],
        section: ["33px", { lineHeight: "36px" }],
        lead: ["24.5px", { lineHeight: "34px" }],
        heading: ["22px", { lineHeight: "27.5px" }],
        large: ["21.6px", { lineHeight: "28px" }],
        tab: ["17px", { lineHeight: "22px" }],
        meta: ["13px", { lineHeight: "19.5px" }],
      },
      boxShadow: {
        card: "0 8px 16px hsl(var(--shadow-color) / 0.08)",
        soft: "0 2px 4px hsl(var(--shadow-color) / 0.07)",
      },
      transitionTimingFunction: {
        out: "cubic-bezier(0.16, 1, 0.3, 1)",
      },
      keyframes: {
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "fade-in-up": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        // Not `transform`: that would replace the one which centres the dialog for as long as it plays.
        "zoom-in": {
          from: { opacity: "0", scale: "0.98", translate: "0 2px" },
          to: { opacity: "1", scale: "1", translate: "0 0" },
        },
        // From left to right, the way a line is drawn. What hangs out of the screen at the left may be there from the start.
        draw: {
          from: { clipPath: "inset(0 var(--undrawn, 100%) 0 0)" },
          to: { clipPath: "inset(0)" },
        },
        // One after another, for as long as somebody else has to act.
        waiting: {
          "0%, 60%, 100%": { opacity: "0.25" },
          "30%": { opacity: "1" },
        },
        "toast-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "toast-out": {
          from: { opacity: "1" },
          to: { opacity: "0", transform: "translateY(4px)" },
        },
        "toast-swipe-out": {
          from: { transform: "translateX(var(--radix-toast-swipe-end-x))" },
          to: { transform: "translateX(calc(100% + 1rem))" },
        },
      },
      animation: {
        "fade-in": "fade-in 200ms cubic-bezier(0.16, 1, 0.3, 1)",
        "fade-in-up": "fade-in-up 200ms cubic-bezier(0.16, 1, 0.3, 1)",
        "zoom-in": "zoom-in 180ms cubic-bezier(0.16, 1, 0.3, 1)",
        draw: "draw 1300ms cubic-bezier(0.3, 0.6, 0.5, 1) both",
        waiting: "waiting 1.2s ease-in-out infinite",
        "toast-in": "toast-in 200ms cubic-bezier(0.16, 1, 0.3, 1)",
        "toast-out": "toast-out 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
        "toast-swipe-out": "toast-swipe-out 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
      },
    },
  },
  plugins: [],
};

export default config;
