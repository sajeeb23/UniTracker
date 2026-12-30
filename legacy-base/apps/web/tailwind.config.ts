import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F5F9FF",
        surface: "#FFFFFF",
        panel: "#EFF6FF",
        borderSubtle: "#DBEAFE",
      },
    },
  },
  plugins: [],
};

export default config;
