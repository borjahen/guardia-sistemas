import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";
import { VitePWA } from "vite-plugin-pwa";

// Solo en la build: el servidor de desarrollo inyecta scripts en línea.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'";

/* ---------- edición para Claude: un solo HTML con todo dentro ---------- */
const SALIDA = "dist-claude";
/** Datos del manual y licencias: en la web se piden aparte; aquí viajan dentro. */
const datosDentro = (): Plugin => ({
  name: "datos-dentro",
  resolveId: (id) => (id === "virtual:datos" ? "\0virtual:datos" : null),
  load: (id) => {
    if (id !== "\0virtual:datos") return null;
    const lee = (f: string): string => readFileSync(`public/${f}`, "utf8"), nombres = readdirSync("public/licencias").filter((f) => f !== "LEEME.txt" && !f.includes("Workbox"));
    return `export const man = ${JSON.stringify(lee("datos/man.json"))};\nexport const tldr = ${JSON.stringify(lee("datos/tldr.json"))};\nexport const licencias = ${JSON.stringify(["LEEME.txt", ...nombres].map((f) => [f.replace(".txt", ""), f === "LEEME.txt" ? lee(`licencias/${f}`).replace(" Workbox, MIT.", "") : lee(`licencias/${f}`)]))};`;
  },
});
const unSoloArchivo = (): Plugin => ({
  name: "un-solo-archivo",
  enforce: "post",
  generateBundle(_, hechos) {
    const todo = Object.values(hechos), html = todo.find((x) => x.fileName === "index.html"), js = todo.filter((x) => x.type === "chunk"), css = todo.filter((x) => x.fileName.endsWith(".css")), otros = todo.filter((x) => x !== html && !js.includes(x as never) && !css.includes(x));
    if (html?.type !== "asset" || js.length !== 1 || css.length !== 1 || otros.length) this.error(`No cabe en un solo archivo: ${todo.map((x) => x.fileName).join(", ")}`);
    const estilos = String((css[0] as { source: string | Uint8Array }).source), icono = Buffer.from(readFileSync("public/iconos/icono.svg")).toString("base64");
    // Dentro de <script> no puede aparecer el cierre de la etiqueta ni el principio de un comentario, y la página no admite U+FFFD.
    const codigo = (js[0] as { code: string }).code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--").replaceAll("\uFFFD", "\\uFFFD");
    const pagina = String(html.source)
      .replace(/\s*<script\b[^>]*src=[^>]*><\/script>/g, "").replace(/\s*<link\b[^>]*rel="(?:stylesheet|modulepreload|apple-touch-icon)"[^>]*>/g, "")
      .replace(/<link\b[^>]*rel="icon"[^>]*>/, () => `<link rel="icon" href="data:image/svg+xml;base64,${icono}">`)
      .replace(" Funciona sin conexión.", "")
      .replace("</head>", () => `<style>${estilos}</style>\n</head>`)
      .replace("</body>", () => `<script>${codigo}</script>\n</body>`);
    if (pagina.includes("\uFFFD")) this.error("La página lleva U+FFFD y no se podría publicar");
    for (const f of Object.keys(hechos)) delete hechos[f];
    rmSync(SALIDA, { recursive: true, force: true });
    mkdirSync(SALIDA, { recursive: true });
    writeFileSync(`${SALIDA}/guardia-de-sistemas.html`, pagina);
  },
});

export default defineConfig(({ mode }) => {
  const claude = mode === "claude";
  return {
    base: "./",
    publicDir: claude ? false : "public",
    plugins: claude ? [datosDentro(), unSoloArchivo()] : [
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
    define: { "process.arch": JSON.stringify("x64"), __CLAUDE__: JSON.stringify(claude) },
    build: claude
      ? { target: "es2022", outDir: SALIDA, write: false, assetsInlineLimit: 10_000_000, cssCodeSplit: false, modulePreload: false, rollupOptions: { output: { format: "iife", inlineDynamicImports: true } } }
      : { target: "es2022" },
    test: { include: ["pruebas/**/*.test.ts"] },
  };
});
