/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // One accent: muted violet (sat 40%), keeps harmony with the clay
        // mascot art without the default violet-600 look.
        brand: {
          50: "#f4f1fb",
          100: "#e8e2f6",
          200: "#d0c5ec",
          300: "#b0a0dc",
          400: "#8d78c9",
          500: "#6e56b8",
          600: "#5a449f",
          700: "#483680",
        },
        // Semantic colours only (reward, success, error, sound), all muted.
        sunny: {
          50: "#fdf8ec",
          100: "#faefd2",
          300: "#f2d48a",
          400: "#e9bf5c",
          500: "#d9a33a",
        },
        mint: {
          50: "#eef7f2",
          100: "#d7ede1",
          400: "#5fb38c",
          500: "#3f9a72",
          700: "#2b6e51",
        },
        coral: {
          50: "#fcf1f1",
          100: "#f7dfe0",
          300: "#e8a9ad",
          400: "#dc7f86",
          500: "#c95f69",
          600: "#ad4652",
        },
        sky: {
          50: "#eef5fa",
          100: "#dcebf5",
          400: "#6aa6cf",
          500: "#4a8bb8",
        },
        paper: "#f7f5f0",
        ink: "#1f1d2b",
        "ink-fixed": "#1f1d2b",
      },
      fontFamily: {
        sans: ['"Geist Variable"', "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      // Snapped to the Tailwind scale; weights capped at 600.
      fontSize: {
        display: ["1.875rem", { lineHeight: "2.25rem", fontWeight: "600", letterSpacing: "-0.01em" }],
        title: ["1.5rem", { lineHeight: "2rem", fontWeight: "600", letterSpacing: "-0.01em" }],
        heading: ["1.25rem", { lineHeight: "1.75rem", fontWeight: "600" }],
        body: ["1.125rem", { lineHeight: "1.75rem", fontWeight: "500" }],
        label: ["1rem", { lineHeight: "1.5rem", fontWeight: "600" }],
        utility: ["0.75rem", { lineHeight: "1rem" }],
        // Reading scale for dyslexia: functional exception with wider leading.
        "read-base": ["1.25rem", { lineHeight: "1.8", letterSpacing: "0.02em" }],
        "read-lg": ["1.5rem", { lineHeight: "1.8", letterSpacing: "0.02em" }],
      },
      borderRadius: {
        blob: "2rem",
      },
      boxShadow: {
        // One soft neutral elevation; the clay-* names are kept as aliases so
        // existing markup keeps working without coloured glows.
        clay: "0 1px 2px rgba(31, 29, 43, 0.06), 0 8px 24px -12px rgba(31, 29, 43, 0.18)",
        "clay-coral": "0 1px 2px rgba(31, 29, 43, 0.06), 0 8px 24px -12px rgba(31, 29, 43, 0.18)",
        "clay-sunny": "0 1px 2px rgba(31, 29, 43, 0.06), 0 8px 24px -12px rgba(31, 29, 43, 0.18)",
        "clay-soft": "0 1px 2px rgba(31, 29, 43, 0.05), 0 6px 20px -12px rgba(31, 29, 43, 0.14)",
      },
      transitionTimingFunction: {
        DEFAULT: "cubic-bezier(0.22, 1, 0.36, 1)",
        out: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
      transitionDuration: {
        DEFAULT: "300ms",
      },
      animation: {
        "fade-in": "fadeIn 0.4s cubic-bezier(0.22, 1, 0.36, 1)",
        wiggle: "wiggle 2.5s cubic-bezier(0.22, 1, 0.36, 1) infinite",
        float: "floaty 4s cubic-bezier(0.22, 1, 0.36, 1) infinite",
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        wiggle: {
          "0%, 100%": { transform: "rotate(-3deg)" },
          "50%": { transform: "rotate(3deg)" },
        },
        floaty: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
    },
  },
  plugins: [],
};
