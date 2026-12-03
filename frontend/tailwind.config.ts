import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: {
          bg: "#0A0A0B",
          card: "#121215",
          elevated: "#18181D",
          border: "#24242B",
        },
        cyanAccent: "#22D3EE",
        goldAccent: "#F59E0B",
      },
    },
  },
  plugins: [],
};

export default config;
