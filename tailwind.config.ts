import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        "ink-2": "var(--ink-2)",
        paper: "var(--paper)",
        "paper-dim": "var(--paper-dim)",
        flag: "var(--flag)",
        "flag-dim": "var(--flag-dim)",
        teal: "var(--teal)",
        "teal-dim": "var(--teal-dim)",
        hold: "var(--hold)",
        "hold-dim": "var(--hold-dim)",
        line: "var(--line)",
      },
      fontFamily: {
        display: ["var(--font-display)"],
        body: ["var(--font-body)"],
        mono: ["var(--font-mono)"],
      },
    },
  },
  plugins: [],
};
export default config;
