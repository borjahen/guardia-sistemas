import { defineConfig } from "@playwright/test";

/** Recorrido sobre la build servida en local o, con DIRECCION, sobre una publicada. Usa el Chrome instalado en el equipo. */
const publicada = process.env.DIRECCION;

export default defineConfig({
  testDir: "pruebas/e2e",
  timeout: 60_000,
  fullyParallel: true,
  reporter: "list",
  use: { baseURL: publicada ?? "http://localhost:4317", channel: "chrome", locale: "es-ES", actionTimeout: 10_000 },
  projects: [
    { name: "pc", use: { viewport: { width: 1280, height: 800 } } },
    { name: "movil", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: publicada ? undefined : { command: "npx vite preview --port 4317 --strictPort --bypass-lock", url: "http://localhost:4317", reuseExistingServer: true },
});
