import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#14110E",
        paper: "#F4EFE6",
        saffron: "#F2B705",
        chili: "#E4572E",
        basil: "#3F7D58",
        char: "#201A17",
        ember: "#8A2E12"
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"]
      },
      keyframes: {
        pulseSlow: {
          "0%,100%": { opacity: "1" },
          "50%": { opacity: "0.55" }
        },
        slideUp: {
          "0%": { transform: "translateY(12px)", opacity: "0" },
          "100%": { transform: "translateY(0)", opacity: "1" }
        },
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" }
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" }
        }
      },
      animation: {
        pulseSlow: "pulseSlow 1.8s ease-in-out infinite",
        slideUp: "slideUp 0.25s ease-out",
        fadeIn: "fadeIn 0.4s ease-out both",
        shimmer: "shimmer 2s infinite"
      }
    }
  },
  plugins: []
};
export default config;
