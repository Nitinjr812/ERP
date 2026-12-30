import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    // Caches only the app shell. API calls are never cached or queued: billing, stock and payments need a live server.
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Design Book ERP", short_name: "Design Book", description: "Production, stock and billing in one place.",
        theme_color: "#050505", background_color: "#050505", display: "standalone", start_url: "/parties", scope: "/",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { navigateFallback: "/index.html", navigateFallbackDenylist: [/^\/api\//], globIgnores: ["**/{exceljs,xlsx,jspdf,html2canvas,purify,index.es}*.js"], runtimeCaching: [{ urlPattern: /\/assets\/.*\.js$/, handler: "CacheFirst", options: { cacheName: "lazy-js", expiration: { maxEntries: 40 } } }], globPatterns: ["**/*.{js,css,html,svg,png,woff2}"] },
    }),
  ],
  // Same-origin /api in development: the session cookie just works and no CORS is needed.
  server: { port: 5173, host: true, proxy: { "/api": "http://localhost:4000" } },
});
