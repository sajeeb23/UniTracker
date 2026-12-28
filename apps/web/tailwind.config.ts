import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#090D16",
        surface: "#111827",
        panel: "#172033",
        borderSubtle: "#253047",
      },
    },
  },
  plugins: [],
};

export default config;
