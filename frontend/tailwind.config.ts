import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: { sans: ["var(--font-geist-sans)", "Inter", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"], mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"] },
      colors: {
        ink: { DEFAULT: "#0B1B3F", 2: "#43506B", 3: "#7783A0" },
        line: { DEFAULT: "#E6EAF2", strong: "#D3DAE8" },
        canvas: "#F8F9FC",
        brand: { DEFAULT: "#1F4FE0", deep: "#0F2A6B", hover: "#1A43C2", soft: "#EEF3FF", mid: "#C9D8FF" },
        ok: { DEFAULT: "#0E7A57", soft: "#E8F6F0" },
        warn: { DEFAULT: "#A15C07", soft: "#FFF4E0" },
        bad: { DEFAULT: "#BF3150", soft: "#FDECF0" },
      },
      boxShadow: {
        card: "0 1px 2px rgba(11,27,63,.04), 0 8px 24px -12px rgba(11,27,63,.10)",
        pop: "0 12px 40px -8px rgba(11,27,63,.22), 0 2px 6px rgba(11,27,63,.06)",
        ring: "0 0 0 4px rgba(31,79,224,.14)",
      },
      borderRadius: { xl2: "18px" },
      keyframes: {
        rise: { "0%": { opacity: "0", transform: "translateY(6px)" }, "100%": { opacity: "1", transform: "none" } },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: { rise: "rise .35s cubic-bezier(.2,.7,.2,1) both", shimmer: "shimmer 1.4s infinite" },
    },
  },
  plugins: [],
};
export default config;
