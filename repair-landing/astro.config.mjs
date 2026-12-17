import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: process.env.PUBLIC_COUNTRY === "CO" ? "https://repairops.com.co" : "https://repairops.com.mx",
  integrations: [sitemap()],
  vite: {
    plugins: [tailwindcss()],
  },
});
