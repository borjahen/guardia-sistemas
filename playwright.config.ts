import { defineConfig } from "@playwright/test";

/** Recorrido sobre la build servida en local. Usa el Chrome instalado en el equipo. */
export default defineConfig({
  testDir: "pruebas/e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: "http://localhost:4317", channel: "chrome", locale: "es-ES" },
  projects: [
    { name: "pc", use: { viewport: { width: 1280, height: 800 } } },
    { name: "movil", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: { command: "npx vite preview --port 4317 --strictPort", url: "http://localhost:4317", reuseExistingServer: true },
});
