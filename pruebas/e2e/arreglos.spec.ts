import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

/** Comprobaciones de navegador de los arreglos de la revisión. Los que solo tocan el motor están en pruebas/*.test.ts. */
const guardado = (page: Page, clave = "guardia.progreso.v1") => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), clave);
/** Abre la lección con todo ya explicado, para ir directo a los retos. */
async function leccion(page: Page, zona: string, id: string): Promise<void> {
  await page.locator(`#racks [data-z="${zona}"]`).click();
  await page.locator(`[data-l="${id}"]`).click();
  while (await page.locator(".expl").isVisible()) await page.locator("#pKnow").click();
}
/** Pone un reto concreto en pantalla, como si la ronda se hubiera quedado ahí. */
async function ponReto(page: Page, turnos: unknown[], extra: Record<string, unknown> = {}, progreso: Record<string, unknown> = {}): Promise<void> {
  await page.goto("./");
  await page.evaluate(([t, x, p]) => {
    const conocidos = Object.fromEntries(["rd1", "rd2", "rd3", "rd4", "rd5", "rd6", "rd7", "sec1"].map((k) => [`concepto:${k}`, "visto"]).concat(["ls", "sudo", "grep", "op:tuberia", "sort", "du", "wc", "cat"].map((k) => [k, "visto"])));
    localStorage.setItem("guardia.progreso.v1", JSON.stringify({ version: 1, retos: {}, dias: {}, temas: {}, averias: {}, chuleta: [], conocidos, ...(p as object) }));
    localStorage.setItem("guardia.partida.v1", JSON.stringify({ modo: "leccion", arg: "rd1", turnos: t, i: 0, respuestas: [], xp: 0, vistos: [], inicio: Date.now(), consultas: 0, ...(x as object) }));
  }, [turnos, extra, progreso] as const);
  await page.reload();
  await expect(page.locator("#play")).toBeVisible();
}
const CORRECTA_RD1_01 = "192.168.10.25";
async function entraEnAveria(page: Page, id: string, modo = "guiada"): Promise<void> {
  await page.locator("#bAverias").click();
  await page.locator(`[data-a="${id}"][data-m="${modo}"]`).click();
  if (await page.locator("#previa").isVisible()) await page.locator("#vYa").click();
  await expect(page.locator("#term")).toBeVisible();
}
const orden = async (page: Page, l: string): Promise<void> => { await page.locator("#tIn").fill(l); await page.locator("#tIn").press("Enter"); };
const verGuia = async (page: Page): Promise<void> => { const b = page.locator('[data-q="plegar"]'); if (await b.isVisible() && (await b.innerText()) === "Ver guía") await b.click(); };

let errores: string[] = [];
test.beforeEach(({ page }) => { errores = []; page.on("pageerror", (e) => errores.push(e.message)); });
test.afterEach(() => expect(errores).toEqual([]));

test("dos pestañas no se pisan (X-01)", async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await b.goto("./");
  await a.goto("./");
  // B queda en segundo plano mientras A avanza.
  await leccion(a, "lx", "lx1");
  const conocidos = Object.keys((await guardado(a)).conocidos).length;
  expect(conocidos).toBeGreaterThan(0);
  await b.bringToFront();
  await b.locator("#bSubnet").click();
  await b.locator("#pKnow").click();
  await b.locator(".opt").first().click();
  await b.locator("#pCheck").click();
  const g = await guardado(b);
  expect(Object.keys(g.conocidos)).toHaveLength(conocidos + 1);
  expect(g.retos.subred).toBeDefined();
});

test("recargar con la corrección en pantalla no vuelve a puntuar ni borra el fallo (C-11, X-32)", async ({ page }) => {
  await ponReto(page, ["rd1-01", "rd1-06"]);
  await page.locator(".opt").filter({ hasNotText: CORRECTA_RD1_01 }).first().click();
  await page.locator("#pCheck").click();
  await expect(page.locator("#sTitle")).toHaveText("No era eso");
  const antes = await guardado(page);
  await page.reload();
  await expect(page.locator("#pQ")).toContainText("protocolo averigua la MAC");
  await expect(page.locator("#pCount")).toHaveText("2/3");
  expect(await guardado(page)).toEqual(antes);
  expect(antes.retos["rd1-01"]).toMatchObject({ fallos: 1, aciertos: 0 });
});

test("fallar subredes sin parar termina la ronda (X-14)", async ({ page }) => {
  const s = { tipo: "subred", id: "subred", clase: "red", ip: 3232235853, prefijo: 26, ip2: null, enunciado: "¿Red?", corto: "¿Red?", grande: "192.168.1.77/26", correcta: "BIEN", falsas: ["MAL 1", "MAL 2", "MAL 3"] };
  await ponReto(page, [s, s], { modo: "subredes", arg: null });
  for (let i = 0; i < 4; i++) {
    await expect(page.locator("#pCount")).toHaveText(`${i + 1}/${Math.min(3 + i, 4)}`.replace(/^1\/3/, "1/2").replace(/^2\/4/, "2/3"));
    const correcta = await page.evaluate(() => { const p = JSON.parse(localStorage.getItem("guardia.partida.v1")!); return p.turnos[p.i].correcta as string; });
    await page.locator(".opt").filter({ hasNotText: new RegExp(`^\\d+${correcta.replaceAll(".", "\\.")}$`) }).first().click();
    await page.locator("#pCheck").click();
    await page.locator("#sNext").click();
  }
  await expect(page.locator("#dTitle")).toHaveText("Ronda de subredes terminada");
});

test("dejar en blanco en el simulacro no cuenta como fallo (X-34)", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bExam").click();
  for (let i = 0; i < 4; i++) { await expect(page.locator("#pCount")).toHaveText(`${i + 1}/20`); await page.locator(".opt.blank").click(); await page.locator("#pCheck").click(); }
  await expect(page.locator("#pCount")).toHaveText("5/20");
  const g = await guardado(page);
  expect([g.retos, g.dias]).toEqual([{}, {}]);
});

test("salir con respuestas dadas se confirma; sin ellas, no (G-13, C-19)", async ({ page }) => {
  await ponReto(page, ["rd1-01", "rd1-06"]);
  await page.keyboard.press("Escape");
  await expect(page.locator("#home")).toBeVisible();
  await ponReto(page, ["rd1-01", "rd1-06"]);
  await page.locator(".opt").first().click();
  await page.locator("#pCheck").click();
  await page.locator("#sNext").click();
  for (const pide of [() => page.keyboard.press("Escape"), () => page.locator("#pClose").click(), () => page.evaluate(() => history.back())]) {
    await pide();
    await expect(page.locator("#pregunta")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("#pregunta")).toBeHidden();
    await expect(page.locator("#play")).toBeVisible();
  }
  await page.locator("#pClose").click();
  await page.locator("#qSi").click();
  await expect(page.locator("#home")).toBeVisible();
});

test("una partida a la que le faltan campos se puede corregir (C-21)", async ({ page }) => {
  await ponReto(page, ["rd1-01"], { vistos: undefined, xp: undefined, consultas: undefined, inicio: undefined });
  await page.locator(".opt").first().click();
  await page.locator("#pCheck").click();
  await expect(page.locator("#pSheet")).toBeVisible();
});

test("con el almacenamiento bloqueado el juego arranca y avisa (X-35, G-12)", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Denied", "SecurityError"); } }));
  await page.goto("./");
  await expect(page.locator("#sync")).toContainText("no deja guardar");
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(1);
  await entraEnAveria(page, "permisos");
  await orden(page, "pwd");
  await expect(page.locator("#tPant")).toContainText("/home/admin");
});

test("sin espacio, la avería no se cierra ni se pierde la nota (X-04)", async ({ page }) => {
  await page.goto("./");
  await entraEnAveria(page, "permisos", "solo");
  await orden(page, "sudo chown -R www-data:www-data /var/www/estudiomarea.es/wp-content/uploads");
  await verGuia(page);
  await page.locator('[data-q="probar"]').click();
  await page.locator('[data-q="cerrar"]').click();
  await page.locator("#cCmd").fill("chown");
  await page.locator("#cPor").fill("Los archivos eran de root.");
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("Full", "QuotaExceededError"); }; });
  await page.locator("#cForm [type=submit]").click();
  await expect(page.locator("#cFalta")).toContainText("No se ha podido guardar");
  await expect(page.locator("#cPor")).toHaveValue("Los archivos eran de root.");
  await page.reload();
  await expect(page.locator("#term")).toBeVisible();
  await expect(page.locator("#tPant")).toContainText("chown -R");
});

test("cada avería conserva su partida (X-05, G-27) y se puede entrar sin ver las explicaciones (G-16)", async ({ page }) => {
  await page.goto("./");
  await entraEnAveria(page, "error500");
  await orden(page, "echo primera");
  expect((await guardado(page)).conocidos).toEqual({});
  await verGuia(page);
  await page.locator('#tGuia [data-e="curl"]').click();
  await expect(page.locator("#manBody")).toContainText("Para qué lo usarás");
  await page.locator("#manX").click();
  expect((await guardado(page)).conocidos).toEqual({ curl: "visto" });
  await page.locator("#tClose").click();
  await page.locator('[data-a="servicio"][data-m="guiada"]').click();
  await page.locator("#vYa").click();
  await orden(page, "echo segunda");
  await page.locator("#tClose").click();
  await expect(page.locator("[data-sigue]")).toHaveCount(2);
  await page.locator('[data-sigue="error500"]').click();
  await expect(page.locator("#tPant")).toContainText("primera");
});

test("al resolver, la guía no deja pistas ni pasos pendientes, ni inventa diagnósticos (C-18)", async ({ page }) => {
  await page.goto("./");
  await entraEnAveria(page, "servicio");
  await orden(page, "sudo cp /var/backups/webs/cafeteria-luz.es/2026-12-17/nginx.conf /etc/nginx/sites-available/cafeteria-luz.es");
  await orden(page, "sudo systemctl start nginx");
  await verGuia(page);
  await page.locator('[data-q="probar"]').click();
  await expect(page.locator(".revis.ok")).toBeVisible();
  await expect(page.locator("#tGuia .pistas")).toHaveCount(0);
  await expect(page.locator('#tGuia [data-q="pista"]')).toHaveCount(0);
  await expect(page.locator("#tGuia .pasos li")).toHaveCount(2);
  await expect(page.locator("#tGuia .pasos li.ya")).toHaveCount(2);
});

test("Atrás con cambios en el editor pregunta como al salir (X-06)", async ({ page }) => {
  await page.goto("./");
  await entraEnAveria(page, "error500");
  await orden(page, "nano nota.txt");
  await page.locator("#edTxt").fill("borrador");
  await page.evaluate(() => history.back());
  await expect(page.locator("#edMsg")).toContainText("¿Guardar antes de salir?");
  await page.locator("#edCan").click();
  await expect(page.locator("#edTxt")).toHaveValue("borrador");
  await page.evaluate(() => history.back());
  await page.locator("#edSi").click();
  await expect(page.locator("#ed")).toBeHidden();
  await orden(page, "cat nota.txt");
  await expect(page.locator("#tPant")).toContainText("borrador");
  await page.evaluate(() => history.back());
  await expect(page.locator("#home")).toBeVisible();
});

test("antes del primer cálculo de subredes hay un ejemplo, y el binario no chiva (X-38, G-02)", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bSubnet").click();
  await expect(page.locator(".expl")).toContainText("resuelto desde cero");
  await page.locator("#pCheck").click();
  await expect(page.locator("#bitsV")).toBeVisible();
  await expect(page.locator("#bitsV .br")).toHaveCount(2);
  await page.locator(".opt").first().click();
  await page.locator("#pCheck").click();
  await expect(page.locator("#bitsV .br")).toHaveCount(3);
  // Los 32 bits, en una sola línea y sin salirse.
  const filas = await page.locator("#bitsV .bb").evaluateAll((bs) => bs.map((b) => ({ alturas: new Set([...b.querySelectorAll("i")].map((i) => i.getBoundingClientRect().top)).size, cabe: b.scrollWidth <= b.clientWidth + 1 })));
  for (const f of filas) expect(f).toEqual({ alturas: 1, cabe: true });
});

test("con teclado: el foco sigue en las fichas, el resultado se anuncia y no depende del color (C-13, X-40, G-26)", async ({ page }) => {
  await ponReto(page, ["lx1-01", "rd1-03", "rd1-01"], {}, { temas: { lx1: { nivel: 2, bien: 0, mal: 0 }, rd1: { nivel: 2, bien: 0, mal: 0 } } });
  for (const t of ["ls", "-la"]) { await page.locator(".chip").getByText(t, { exact: true }).focus(); await page.keyboard.press("Enter"); expect(await page.evaluate(() => document.activeElement?.className)).toContain("chip"); }
  await page.locator("#pCheck").click();
  await expect(page.locator("#anuncio")).toContainText("Correcto");
  await page.keyboard.press("Enter");
  // Emparejar: la marcada se sabe y el foco no se pierde.
  const izquierda = page.locator('.mi[data-s="L"][data-i="0"]');
  await izquierda.focus();
  await page.keyboard.press("Enter");
  await expect(izquierda).toHaveAttribute("aria-pressed", "true");
  await expect(izquierda).toBeFocused();
  await page.locator('.mi[data-s="R"][data-i="0"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#anuncio")).toContainText("Unidas: Switch");
  await expect(izquierda.locator(".pc")).toContainText("1");
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("BUTTON");
  for (const i of [1, 2, 3, 4]) { await page.locator(`.mi[data-s="L"][data-i="${i}"]`).click(); await page.locator(`.mi[data-s="R"][data-i="${i}"]`).click(); }
  await page.locator("#sNext").click();
  await page.locator(".opt").filter({ hasNotText: CORRECTA_RD1_01 }).first().click();
  await page.locator("#pCheck").click();
  await expect(page.locator(".opt.good .n")).toContainText("✓");
  await expect(page.locator(".opt.bad .n")).toContainText("✗");
  await expect(page.locator("#anuncio")).toContainText(`Incorrecto. No era eso. Respuesta correcta${CORRECTA_RD1_01}`);
});

test("las tarjetas de Redes y Seguridad caben enteras", async ({ page }) => {
  await page.goto("./");
  for (const [z, n] of [["rd", 7], ["sec", 6]] as const) {
    await page.locator(`#racks [data-z="${z}"]`).click();
    for (let i = 1; i <= n; i++) {
      await page.locator(`[data-l="${z}${i}"]`).click();
      await expect(page.locator(".expl .siglas")).toBeVisible();
      expect(await page.locator("#pBody").evaluate((b) => b.scrollWidth - b.clientWidth), `${z}${i}`).toBeLessThanOrEqual(1);
      await page.locator("#pClose").click();
    }
    await page.locator("#zBack").click();
  }
});

test("el foco no sale de los diálogos (X-39)", async ({ page }) => {
  await page.goto("./");
  await entraEnAveria(page, "error500");
  await orden(page, "nano nota.txt");
  await expect(page.locator("#edTxt")).toBeFocused();
  const dentro = (s: string) => page.evaluate((x) => document.activeElement === document.body || !!document.querySelector(x)!.contains(document.activeElement), s);
  for (let i = 0; i < 20; i++) { await page.keyboard.press("Shift+Tab"); expect(await dentro("#ed")).toBe(true); }
  await page.locator("#edX").click();
  await orden(page, "man ls");
  await expect(page.locator("#manX")).toBeFocused();
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); expect(await dentro("#man")).toBe(true); }
  await page.locator("#manX").click();
  await expect(page.locator("#tIn")).toBeEnabled();
  await orden(page, "pwd");
  await expect(page.locator("#tPant")).toContainText("/home/admin");
});

test("las fichas que se tocan miden al menos 44 px (G-26)", async ({ page }) => {
  const bajos = (s: string) => page.locator(s).evaluateAll((bs) => bs.filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect()).filter((r) => r.height < 44 || r.width < 44).length);
  await ponReto(page, ["lx1-01"]);
  await page.locator(".chip:not([disabled])").first().click();
  expect(await bajos(".chip, .tk, .tools button")).toBe(0);
  await page.locator("#pClose").click();
  await entraEnAveria(page, "error500");
  expect(await bajos("#tSug button, #tTeclas button, .expls button")).toBe(0);
  await orden(page, "nano x");
  expect(await bajos("#edTeclas button, #edPie button")).toBe(0);
});

/* ---------- versiones nuevas ---------- */
const TIPOS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
/** Sirve una carpeta que se puede cambiar en marcha, como al publicar. */
function publica(): Promise<{ url: string; carpeta: { v: string }; srv: Server }> {
  const carpeta = { v: "" };
  const srv = createServer((q, r) => {
    const f = join(carpeta.v, (q.url ?? "/").split("?")[0]!.replace(/\/$/, "/index.html"));
    if (!existsSync(f)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "text/plain", "cache-control": "no-cache" }).end(readFileSync(f));
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${(srv.address() as { port: number }).port}/`, carpeta, srv })));
}
/** Otra versión del juego: la misma build con una marca en la página. */
function otraVersion(): string {
  const d = mkdtempSync(join(tmpdir(), "guardia-"));
  cpSync("dist", d, { recursive: true });
  writeFileSync(join(d, "index.html"), readFileSync(join(d, "index.html"), "utf8").replace("<title>", '<meta name="nueva" content="si"><title>'));
  writeFileSync(join(d, "sw.js"), readFileSync(join(d, "sw.js"), "utf8").replace(/(\{url:"index\.html",revision:")[^"]+|("revision":")[^"]+(","url":"index\.html")/, (_, a, b, c) => (a ? `${a}nueva` : `${b}nueva${c}`)));
  return d;
}
const esNueva = (page: Page) => page.evaluate(() => !!document.querySelector('meta[name="nueva"]'));

test("una versión nueva avisa, no recarga sola y entra al pulsar Actualizar (C-12, G-03)", async ({ context }) => {
  const page = await context.newPage(), { url, carpeta, srv } = await publica(), nueva = otraVersion();
  let cargas = 0;
  page.on("load", () => cargas++);
  carpeta.v = "dist";
  await page.goto(url);
  // clientsClaim: controlada desde la primera visita.
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await entraEnAveria(page, "error500");
  await orden(page, "nano nota.txt");
  await page.locator("#edTxt").fill("borrador");
  carpeta.v = nueva;
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting)).toBe(true);
  await page.waitForTimeout(600);
  expect(cargas).toBe(1);
  await expect(page.locator("#edTxt")).toHaveValue("borrador");
  await page.locator("#edX").click();
  await page.locator("#edNo").click();
  await page.locator("#tClose").click();
  await page.locator("#aBack").click();
  await expect(page.locator("#nueva")).toBeVisible();
  await page.locator("#nuevaB").click();
  await expect.poll(() => esNueva(page).catch(() => false)).toBe(true);
  await page.waitForTimeout(600);
  expect(cargas).toBe(2);
  srv.close();
  rmSync(nueva, { recursive: true, force: true });
});

test("actualizar en una pestaña no hace perder el texto sin guardar de otra", async ({ context }) => {
  const a = await context.newPage(), { url, carpeta, srv } = await publica(), nueva = otraVersion();
  carpeta.v = "dist";
  await a.goto(url);
  await expect.poll(() => a.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const b = await context.newPage();
  await b.goto(url);
  await entraEnAveria(b, "error500");
  await orden(b, "nano nota.txt");
  await b.locator("#edTxt").fill("borrador sin guardar");
  carpeta.v = nueva;
  await a.bringToFront();
  await a.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
  await expect(a.locator("#nueva")).toBeVisible();
  // La otra también se ha enterado.
  await expect(b.locator("#nueva")).not.toHaveAttribute("hidden");
  await a.locator("#nuevaB").click();
  await expect.poll(() => esNueva(a).catch(() => false)).toBe(true);
  await b.bringToFront();
  await b.waitForTimeout(800);
  await expect(b.locator("#edTxt")).toHaveValue("borrador sin guardar");
  // Se puede guardar y seguir; la versión nueva entra al volver a la sala.
  await b.locator("#edOk").click();
  await b.locator("#edX").click();
  await orden(b, "cat nota.txt");
  await expect(b.locator("#tPant")).toContainText("borrador sin guardar");
  await b.locator("#tClose").click();
  await b.locator("#aBack").click();
  await expect.poll(() => esNueva(b).catch(() => false)).toBe(true);
  srv.close();
  rmSync(nueva, { recursive: true, force: true });
});

// PUBLICADA: carpeta con la build que hay ahora mismo en la web, para probar el salto desde ella.
test("desde la versión publicada: avisa, se actualiza al pulsarlo y no se pierde nada", async ({ context }) => {
  test.skip(!process.env.PUBLICADA, "Falta PUBLICADA con la build anterior");
  const { url, carpeta, srv } = await publica(), page = await context.newPage();
  carpeta.v = process.env.PUBLICADA!;
  await page.goto(url);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // Con la publicada: un reto contestado, una avería cerrada con su nota y las otras dos a medias.
  await leccion(page, "rd", "rd1");
  await page.evaluate(() => document.querySelector<HTMLElement>(".opt, .mi")!.click());
  if (await page.locator("#pCheck").isEnabled()) await page.locator("#pCheck").click();
  await page.locator("#pClose").click();
  const sale = page.locator("#qSi:visible, #zBack:visible");
  await sale.first().click();
  await expect(page.locator("#zone:visible, #home:visible")).toBeVisible();
  if (await page.locator("#zBack").isVisible()) await page.locator("#zBack").click();
  await entraEnAveria(page, "permisos");
  await orden(page, "sudo chown -R www-data:www-data /var/www/estudiomarea.es/wp-content/uploads");
  await verGuia(page);
  await page.locator('[data-q="probar"]').click();
  await page.locator('[data-q="cerrar"]').click();
  await page.locator("#cCmd").fill("chown -R");
  await page.locator("#cPor").fill("Los archivos eran de root");
  await page.locator("#cForm [type=submit]").click();
  await page.locator("#cFin").click();
  for (const [id, l] of [["error500", "tail -n 2 /var/log/nginx/error.log"], ["servicio", "systemctl status nginx"]] as const) {
    await page.locator(`[data-a="${id}"][data-m="guiada"]`).click();
    if (await page.locator("#previa").isVisible()) await page.locator("#vYa").click();
    await orden(page, l);
    await orden(page, `touch mia-${id}`);
    await page.locator("#tClose").click();
  }
  await page.locator("#aBack").click();
  const antes = await guardado(page), partidas = await page.evaluate(() => Object.keys(localStorage).sort());
  expect(antes.averias.permisos.guiada).toBeGreaterThan(0);

  carpeta.v = "dist";
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
  await expect(page.locator("#nueva")).toBeVisible();
  const codigo = (): Promise<string> => page.evaluate(() => document.querySelector("script[src]")!.getAttribute("src")!), viejo = await codigo();
  await page.locator("#nuevaB").click();
  await expect.poll(() => codigo().catch(() => viejo)).not.toBe(viejo);
  await expect(page.locator("#averiasS")).toHaveText("1 de 6 resueltas");
  expect(await guardado(page)).toEqual(antes);
  expect(await page.evaluate(() => Object.keys(localStorage).sort())).toEqual(partidas);
  await expect(page.locator("#nueva")).toBeHidden();
  await page.locator("#bChuleta").click();
  await expect(page.locator("#chLista")).toContainText("Los archivos eran de root");
  await page.locator("#cBack").click();
  // Las partidas a medias siguen con lo tecleado, sus archivos y sus diagnósticos, y se pueden terminar.
  await page.locator("#bAverias").click();
  for (const [id, arreglo] of [["error500", "sudo cp /var/backups/webs/panaderia-sol.es/2026-12-17/functions.php /var/www/panaderia-sol.es/wp-content/themes/sol/functions.php"], ["servicio", "sudo cp /var/backups/webs/cafeteria-luz.es/2026-12-17/nginx.conf /etc/nginx/sites-available/cafeteria-luz.es && sudo systemctl start nginx"]] as const) {
    await page.locator(`[data-sigue="${id}"]`).click();
    await expect(page.locator("#tPant")).toContainText(`touch mia-${id}`);
    await orden(page, "ls; df -h");
    await expect(page.locator("#tPant")).toContainText(`mia-${id}`);
    await expect(page.locator("#tPant")).toContainText("22% /");
    // Las dos órdenes enseñan el fallo y su motivo.
    await expect(page.locator("#tGuia .pasos li.ya")).toHaveCount(2);
    await orden(page, arreglo);
    await verGuia(page);
    await page.locator('[data-q="probar"]').click();
    await expect(page.locator(".revis.ok")).toBeVisible();
    await page.locator("#tClose").click();
  }
  srv.close();
});
