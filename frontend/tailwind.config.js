/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // KidZo-style palette: grape purple primary
        brand: {
          50: "#f3f0ff",
          100: "#e5deff",
          200: "#cdbdfe",
          300: "#ab8ffc",
          400: "#8f63f6",
          500: "#7c3aed",
          600: "#6d28d9",
          700: "#5b21b6",
        },
        sunny: {
          100: "#fef3c7",
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
        },
        mint: {
          100: "#d1fae5",
          400: "#34d399",
          500: "#10b981",
        },
        sky: {
          100: "#e0f2fe",
          400: "#38bdf8",
          500: "#0ea5e9",
        },
        ink: "#211a35",
      },
      fontSize: {
        // Dyslexia-friendly reading scale: large glyphs, generous leading
        "read-base": ["1.25rem", { lineHeight: "1.8", letterSpacing: "0.02em" }],
        "read-lg": ["1.5rem", { lineHeight: "1.8", letterSpacing: "0.02em" }],
      },
      borderRadius: {
        blob: "2rem",
      },
      boxShadow: {
        // Claymorphism: soft outer drop + inner top light / bottom dark
        clay: "0 12px 24px -8px rgba(124, 58, 237, 0.35), inset 0 -4px 8px rgba(0, 0, 0, 0.10), inset 0 4px 8px rgba(255, 255, 255, 0.45)",
        "clay-sunny":
          "0 12px 24px -8px rgba(245, 158, 11, 0.35), inset 0 -4px 8px rgba(0, 0, 0, 0.08), inset 0 4px 8px rgba(255, 255, 255, 0.55)",
        "clay-soft": "0 10px 30px -12px rgba(33, 26, 53, 0.25)",
      },
      animation: {
        "fade-in": "fadeIn 0.3s ease-out",
        wiggle: "wiggle 2.5s ease-in-out infinite",
        float: "floaty 4s ease-in-out infinite",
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
