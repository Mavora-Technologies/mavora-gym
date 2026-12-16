import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        mavora: {
          navy: "#041F56",
          blue: "#0554F4",
          bright: "#0C88FB",
          cyan: "#05BBBB",
          teal: "#176E84",
          bg: "#F5F8FE",
        },
      },
    },
  },
  plugins: [],
};

export default config;