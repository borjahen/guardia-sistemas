import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

// Solo en la build: el servidor de desarrollo inyecta scripts en línea.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'";

export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "csp",
      apply: "build",
      transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
    },
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      // clientsClaim, sin skipWaiting: la página queda controlada desde la primera visita y la versión nueva espera.
      workbox: { clientsClaim: true, globPatterns: ["**/*.{js,css,html,json,woff2,svg,png,txt}"], maximumFileSizeToCacheInBytes: 4 * 1024 * 1024 },
      manifest: {
        name: "Guardia de sistemas",
        short_name: "Guardia",
        description: "Aprende administración de sistemas jugando, también sin conexión.",
        lang: "es",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#0b2a33",
        theme_color: "#082029",
        icons: [
          { src: "iconos/icono-192.png", sizes: "192x192", type: "image/png" },
          { src: "iconos/icono-512.png", sizes: "512x512", type: "image/png" },
          { src: "iconos/icono-enmascarable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
  // php-parser mira process.arch, que no existe en el navegador.
  define: { "process.arch": JSON.stringify("x64") },
  build: { target: "es2022" },
  test: { include: ["pruebas/**/*.test.ts"] },
});
