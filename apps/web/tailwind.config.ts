import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/shared/**/*.{js,ts,jsx,tsx,mdx}",
  ],

  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: 'var(--engine-canvas)',
        surface: 'var(--engine-surface)',
        primary: {
          DEFAULT: 'var(--engine-accent)',
          hover: 'var(--engine-accent-hover)',
          dark: 'var(--engine-accent-strong)',
        },
        secondary: {
          DEFAULT: 'var(--engine-primary)',
          hover: 'var(--engine-primary-hover)',
        },
        text: {
          main: 'var(--engine-text)',
          muted: 'var(--engine-text-muted)',
        }
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "hero-glow": "radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--engine-accent) 15%, transparent), transparent 70%)",
      },
      animation: {
        "float-slow": "float 8s ease-in-out infinite",
        "pulse-glow": "pulse-glow 4s ease-in-out infinite",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-20px)" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.5", transform: "scale(1)" },
          "50%": { opacity: "1", transform: "scale(1.05)" },
        }
      },
    },
  },
  plugins: [],
};
export default config;
