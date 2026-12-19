import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * La edición de Claude, abierta como un solo archivo con una política como la de los artefactos: nada de peticiones,
 * y todo lo que necesita, dentro. window.claude es de mentira y se porta como dice src/claude/INTERFAZ.md. Antes: npm run build:claude.
 */
const ARCHIVO = "dist-claude/guardia-de-sistemas.html", DIR = "https://artefacto.example/";
const CAPTURAS = process.env.CAPTURAS;
const foto = async (page: Page, nombre: string): Promise<void> => { if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/claude-${test.info().project.name}-${nombre}.png` }); };
const movil = (): boolean => test.info().project.name === "movil";
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src data: https://fonts.gstatic.com; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'";

/** La cuenta: un documento por ruta, con aviso a todos los dispositivos que lo miran. */
interface Cuenta { datos: Map<string, unknown>; paginas: Set<Page> }
const nuevaCuenta = (): Cuenta => ({ datos: new Map(), paginas: new Set() });
interface Montaje { claude?: boolean; aislado?: boolean; cuenta?: Cuenta | null; sinCuenta?: string; permisos?: string[] }
let problemas: string[] = [];
test.beforeEach(() => { problemas = []; });
test.afterEach(() => expect(problemas).toEqual([]));

async function abre(ctx: BrowserContext, o: Montaje = {}): Promise<Page> {
  const page = await ctx.newPage(), { claude = true, aislado = false, cuenta = null } = o;
  page.on("pageerror", (e) => problemas.push(`error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problemas.push(`consola: ${m.text()}`); });
  page.on("request", (r) => { if (r.url() !== DIR && !r.url().startsWith("data:")) problemas.push(`petición: ${r.url().slice(0, 100)}`); });
  await page.route(DIR, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", headers: { "Content-Security-Policy": CSP + (aislado ? "; sandbox allow-scripts allow-forms allow-popups" : "") }, body: readFileSync(ARCHIVO, "utf8") }));
  if (claude) {
    if (cuenta) {
      cuenta.paginas.add(page);
      await page.exposeFunction("__lee", (r: string) => cuenta.datos.get(r) ?? null);
      await page.exposeFunction("__pon", async (r: string, v: unknown) => { cuenta.datos.set(r, v); for (const p of cuenta.paginas) if (!p.isClosed()) void p.evaluate(([x, y]) => (window as any).__llega?.(x, y), [r, v] as const).catch(() => {}); });
    }
    await page.addInitScript(({ conCuenta, permisos, falla }) => {
      const w = window as any;
      w.__pedidos = [];
      // Cómo contesta: lo cambia cada prueba. «cuelga» no acaba hasta que se llama a __acaba; «llega» es lo que sale antes.
      w.__como = { texto: "Es un **lector**: se sale con `q`.\n- Uno\n- Dos" };
      w.__paradas = 0;
      const sample = (texto: string, opciones: any = {}) => {
        w.__pedidos.push({ texto, opciones: { modelTier: opciones.modelTier, cache: opciones.cache, conSenal: opciones.signal instanceof AbortSignal } });
        const c = w.__como;
        return new Promise((ok, no) => {
          let antes = "", hecho = false;
          const dice = (t: string): void => { if (hecho || !t.trim()) return; const delta = t.slice(antes.length); antes = t; if (delta) opciones.onText?.({ text: t, delta }); };
          const falla = (code: string, mas = {}): void => { if (hecho) return; hecho = true; no({ code, message: "para quien programa", ...(antes && code !== "refused" ? { text: antes } : {}), ...mas }); };
          const acaba = (t: string): void => { if (hecho) return; if (!t.trim()) { falla("empty_completion"); return; } dice(t); hecho = true; ok({ text: t, truncated: !!c.cortada, modelTierApplied: "default" }); };
          opciones.signal?.addEventListener("abort", () => { if (!hecho) w.__paradas++; falla("cancelled"); });
          w.__dice = dice;
          w.__acaba = acaba;
          setTimeout(() => { if (c.llega) dice(c.llega); if (c.cuelga) return; if (c.code) falla(c.code, c.mas); else acaba(c.texto); }, 60);
        });
      };
      const doc = (r: string) => {
        if (r.split("/").length % 2) throw new TypeError("una ruta de documento tiene un número par de partes");
        return {
          set: async (v: unknown) => { if (falla) throw { code: falla, message: "" }; if (new TextEncoder().encode(JSON.stringify(v)).length > 262144) throw { code: "invalid_argument", message: "" }; await w.__pon(r, v); },
          onSnapshot: (bien: (s: unknown) => void) => {
            const foto = (v: unknown) => bien(Object.freeze({ id: r.split("/").at(-1), exists: !!v, data: () => (v ? Object.freeze(v) : undefined), metadata: { fromCache: false, hasPendingWrites: false } }));
            w.__llega = (x: string, v: unknown) => { if (x === r) foto(v); };
            void w.__lee(r).then(foto);
            return () => {};
          },
        };
      };
      const hay: Record<string, unknown> = { sample, ...(conCuenta ? { user: { id: async () => "u1" }, db: { doc } } : {}) };
      w.claude = { use: async (n: string) => (permisos && !permisos.includes(n) ? null : (hay[n] ?? null)) };
    }, { conCuenta: !!cuenta, permisos: o.permisos, falla: o.sinCuenta });
  }
  await page.goto(DIR);
  await expect(page.locator("#home")).toBeVisible();
  return page;
}
const pedidos = (page: Page): Promise<{ texto: string; opciones: unknown }[]> => page.evaluate(() => (window as any).__pedidos);
const contesta = (page: Page, como: object): Promise<void> => page.evaluate((c) => { (window as any).__como = c; }, como);
const chat = (page: Page) => page.locator("#chat");
const sinDesborde = async (page: Page): Promise<void> => { const [a, v] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); expect(a, "desplazamiento horizontal").toBeLessThanOrEqual(v!); };
/** Abre el chat desde un botón, pregunta con un atajo o escribiendo, y devuelve lo que se ha mandado. */
async function pregunta(page: Page, boton: string, que: string): Promise<string> {
  const antes = (await pedidos(page)).length;
  if (!(await chat(page).isVisible())) await page.locator(`${boton} >> visible=true`).first().click();
  await expect(chat(page)).toBeVisible();
  expect(await pedidos(page), "abrir el chat no gasta nada").toHaveLength(antes);
  const dichas = await page.locator("#chLog .bu.claude").count();
  const atajo = page.locator("#chAta button", { hasText: que });
  if (await atajo.isVisible()) await atajo.click(); else { await page.locator("#chTxt").fill(que); await page.locator("#chEnv").click(); }
  await expect(page.locator("#chLog .bu.claude")).toHaveCount(dichas + 1);
  await expect(page.locator("#chLog .bu.claude").last()).toContainText("lector");
  await sinDesborde(page);
  const t = await pedidos(page);
  expect(t).toHaveLength(antes + 1);
  return t.at(-1)!.texto;
}
/** El botón no se encoge por largo que sea el aviso de al lado. */
const cancelarEntero = async (page: Page): Promise<void> => expect(await page.locator("#chCan").evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
const cierraChat = async (page: Page): Promise<void> => { await page.locator("#chX").click(); await expect(chat(page)).toBeHidden(); };
/** Entra en una lección y salta las tarjetas hasta el primer reto. */
async function hastaElReto(page: Page): Promise<void> {
  for (let i = 0; i < 12 && await page.locator("#pKnow").isVisible(); i++) await page.locator("#pKnow").click();
  await expect(page.locator("#pKnow")).toBeHidden();
}
async function leccion(page: Page, zona: string, id: string): Promise<void> { await page.locator(`[data-z="${zona}"]`).click(); await page.locator(`[data-l="${id}"]`).click(); await expect(page.locator("#play")).toBeVisible(); }

test("una tarjeta, un reto sin responder y su corrección", async ({ context }) => {
  const page = await abre(context);
  await leccion(page, "lx", "lx1");
  const tarjeta = await pregunta(page, "#play .preg", "No entiendo esto");
  expect(tarjeta).toContain("El jugador lee una tarjeta que explica");
  expect(tarjeta).not.toContain("SECRETA");
  await expect(page.locator("#chAta button", { hasText: "Dame una pista" })).toBeHidden();
  await expect(page.locator("#chLog .bu.claude strong")).toHaveText("lector");
  await expect(page.locator("#chLog .bu.claude li")).toHaveCount(2);
  await foto(page, "tarjeta");
  await cierraChat(page);
  await hastaElReto(page);
  const enunciado = await page.locator("#pQ").innerText();
  const sin = await pregunta(page, "#play .preg", "Dame una pista");
  expect(sin).toContain(enunciado);
  expect(sin).toContain("SIN RESPONDER");
  expect(sin).toContain("es SECRETA");
  await foto(page, "reto");
  // Se sigue preguntando sobre lo mismo, con lo hablado.
  const otra = await pregunta(page, "#play .preg", "¿Y eso qué es?");
  expect(otra).toMatch(/<conversacion>\nJugador: Dame una pista\nTú: Es un/);
  expect(otra).toMatch(/<pregunta>\n¿Y eso qué es\?/);
  await cierraChat(page);
  // Lo tecleado en el chat no ha tocado el reto, que sigue ahí.
  await expect(page.locator("#pQ")).toHaveText(enunciado);
  await page.evaluate(() => { for (const b of document.querySelectorAll<HTMLElement>("#pArea .chip:not([disabled]), #pArea .oitem:not([disabled])")) b.click(); document.querySelector<HTMLElement>("#pArea .opt")?.click(); });
  if (await page.locator("#pCheck").isVisible()) await page.locator("#pCheck").click();
  else { // Parejas: se une todo a fuerza de probar.
    const filas = await page.locator('.mi[data-s="L"]').count();
    for (let i = 0; i < filas; i++) { const a = page.locator(`.mi[data-s="L"][data-i="${i}"]`); if (await a.isEnabled()) { await a.click(); await page.locator(`.mi[data-s="R"][data-i="${i}"]`).click(); } }
  }
  await expect(page.locator("#pSheet")).toBeVisible();
  const ya = await pregunta(page, "#pSheet .preg", "Explícamelo más fácil");
  expect(ya).toContain("YA CORREGIDO");
  expect(ya).not.toContain("SECRETA");
  await foto(page, "correccion");
});

test("en PC se sigue jugando con el chat al lado, y al cambiar de pantalla la conversación empieza de nuevo", async ({ context }) => {
  const page = await abre(context);
  await leccion(page, "lx", "lx1");
  await pregunta(page, "#play .preg", "No entiendo esto");
  if (movil()) {
    // En el móvil, lo de debajo queda quieto y al cerrar vuelve a funcionar.
    expect(await page.locator("#play").evaluate((e) => (e as HTMLElement).inert)).toBe(true);
    await page.locator("#chFondo").click({ position: { x: 20, y: 10 } });
    await expect(chat(page)).toBeHidden();
    expect(await page.locator("#play").evaluate((e) => (e as HTMLElement).inert)).toBe(false);
    await page.locator("#pCheck").click();
    await page.locator("#play > .pbar .preg").click();
    await expect(page.locator("#chLog .bu")).toHaveCount(0);
    return;
  }
  const [play, lado] = [await page.locator("#play").boundingBox(), await chat(page).boundingBox()];
  expect(play!.x + play!.width).toBeLessThanOrEqual(lado!.x + 1);
  const titulo = await page.locator("#chDe").innerText();
  await page.locator("#pCheck").click();
  await expect(page.locator("#chLog .bu")).toHaveCount(0);
  await expect(page.locator("#chDe")).not.toHaveText(titulo);
  await expect(page.locator("#chEst")).toContainText("conversación nueva");
  // Los números del teclado van al cuadro, no eligen opciones.
  await page.locator("#chTxt").fill("");
  await page.locator("#chTxt").press("1");
  await expect(page.locator("#chTxt")).toHaveValue("1");
  await expect(page.locator("#pArea .sel")).toHaveCount(0);
  await page.locator("#chTxt").press("Escape");
  await expect(chat(page)).toBeHidden();
  await expect(page.locator("#play")).toBeVisible();
});

test("manual de bolsillo, ficha de tldr y manual encima de un reto", async ({ context }) => {
  const page = await abre(context);
  await page.locator("#bMan").click();
  await page.locator('.ment[data-k="man"] summary').click();
  // Los datos del manual y de tldr van dentro del archivo.
  await expect(page.locator('.ment[data-k="man"] .mman')).toContainText("NAME");
  expect(await pregunta(page, '.ment[data-k="man"] .preg', "No entiendo esto")).toContain("ficha del manual de man");
  await cierraChat(page);
  await page.locator("#mSearch").fill("rsync");
  await page.locator("#mTl .ment summary").first().click();
  expect(await pregunta(page, "#mTl .ment .preg", "Explícamelo más fácil")).toContain("ejemplos de la comunidad tldr");
  await cierraChat(page);
  await page.locator("#mBack").click();
  await leccion(page, "lx", "lx1");
  await hastaElReto(page);
  await page.locator("#pMan").click();
  const t = await pregunta(page, "#man .preg", "No entiendo esto");
  expect(t).toContain("Lo ha abierto sin salir de esto:");
  expect(t).toContain("es SECRETA");
  await cierraChat(page);
  // Cerrar el chat no suelta lo que el manual tenía quieto.
  expect(await page.locator("#play").evaluate((e) => (e as HTMLElement).inert)).toBe(true);
  await page.locator("#manX").click();
  expect(await page.locator("#play").evaluate((e) => (e as HTMLElement).inert)).toBe(false);
});

test("una avería, con el editor y con el panel de DNS", async ({ context }) => {
  const page = await abre(context);
  const entra = async (id: string, modo: string): Promise<void> => { await page.locator("#bAverias").click(); await page.locator(`[data-a="${id}"][data-m="${modo}"]`).click(); };
  const orden = async (l: string): Promise<void> => { await page.locator("#tIn").fill(l); await page.locator("#tIn").press("Enter"); };
  await entra("error500", "solo");
  expect(await pregunta(page, "#previa .preg", "No entiendo esto")).toContain("tarjeta que explica");
  await cierraChat(page);
  await page.locator("#vYa").click();
  await orden("tail -n 2 /var/log/nginx/error.log");
  const t = await pregunta(page, "#term > .pbar .preg", "Dame una pista");
  for (const x of ["Ticket de Panadería Sol", "$ tail -n 2 /var/log/nginx/error.log", "PHP Parse error", "Estado real del servidor", "es SECRETA"]) expect(t).toContain(x);
  await foto(page, "averia");
  await cierraChat(page);
  await orden("sudo nano /var/www/panaderia-sol.es/wp-content/themes/sol/functions.php");
  expect(await pregunta(page, "#ed .preg", "No entiendo esto")).toMatch(/functions\.php en un editor como nano\. Cursor en la línea 1 de/);
  await cierraChat(page);
  await page.locator("#edX").click();
  await page.locator("#tClose").click();
  await page.locator("#aBack").click();
  await entra("dominio", "guiada");
  await page.locator("#vYa").click();
  await page.locator('[data-q="panel"]:visible').first().click();
  expect(await pregunta(page, "#dns .preg", "Explícamelo más fácil")).toContain("Tiene abierto el panel de DNS de panaderia-sol.es");
  await foto(page, "dns");
});

test("en el simulacro no aparece hasta terminar; después, en cada pregunta del repaso", async ({ context }) => {
  const page = await abre(context);
  await page.locator("#bExam").click();
  await expect(page.locator("#pTimer")).toBeVisible();
  await expect(page.locator(".preg:visible")).toHaveCount(0);
  for (let i = 0; i < 20; i++) {
    await expect(page.locator("#pCount")).toHaveText(`${i + 1}/20`);
    await page.locator("#pArea .opt").first().click();
    await page.locator("#pCheck").click();
    await expect(page.locator(".preg:visible")).toHaveCount(i < 19 ? 0 : 20);
  }
  const cual = await page.locator("#dRev li").nth(3).locator(".rq").innerText();
  await page.locator("#dRev li").nth(3).locator(".preg").click();
  const t = await pregunta(page, "#dRev .preg", "No entiendo esto");
  expect(t).toContain(`Enunciado: ${cual}`);
  expect(t).toContain("YA CORREGIDO");
});

/** Abre el chat en una tarjeta y envía una pregunta, sin esperar la respuesta. */
async function envia(page: Page, que = "¿Qué es esto?"): Promise<void> {
  if (!(await chat(page).isVisible())) await page.locator("#play > .pbar .preg").click();
  await page.locator("#chTxt").fill(que);
  await page.locator("#chEnv").click();
}
const ventana = (page: Page, f: string, t?: string): Promise<void> => page.evaluate(([g, x]) => { (window as any)[g!](x); }, [f, t]);

test("la respuesta se ve según llega, se anuncia una vez y cancelar la para de verdad", async ({ context }) => {
  const page = await abre(context);
  await leccion(page, "lx", "lx1");
  await contesta(page, { cuelga: true });
  await envia(page);
  await expect(page.locator("#chTrab")).toContainText("Si se abre una ventana para darle permiso");
  await expect(page.locator("#chEnv")).toBeDisabled();
  await cancelarEntero(page);
  await foto(page, "esperando");
  // Cancelar antes de que llegue nada: la pregunta vuelve al cuadro.
  await page.locator("#chCan").click();
  await expect(page.locator("#chTrab")).toBeHidden();
  await expect(page.locator("#chTxt")).toHaveValue("¿Qué es esto?");
  await expect(page.locator("#chLog .bu")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__paradas)).toBe(1);
  expect((await pedidos(page))[0]!.opciones).toEqual({ modelTier: "default", cache: false, conSenal: true });
  await envia(page);
  await page.waitForTimeout(100);
  await ventana(page, "__dice", "Es un **lec");
  const b = page.locator("#chLog .bu.claude");
  await expect(b).toHaveText("Es un **lec");
  await expect(b).toHaveAttribute("aria-busy", "true");
  await expect(page.locator("#chTrab")).toContainText("Claude está escribiendo");
  await ventana(page, "__dice", "Es un **lector** con `q`.\n\n- Uno");
  await expect(b.locator("strong")).toHaveText("lector");
  await expect(b.locator("li")).toHaveCount(1);
  await foto(page, "llegando");
  expect(await page.locator("#anuncio").textContent(), "no se lee a trozos").not.toContain("lector");
  const largo = `Es un **lector** con \`q\`.\n\n${Array.from({ length: 60 }, (_, i) => `- Línea ${i}`).join("\n")}`;
  await ventana(page, "__dice", largo);
  // Se queda a la vista el principio; si el jugador se mueve, no se le devuelve.
  const arriba = (): Promise<number> => page.locator("#chCuerpo").evaluate((l) => l.scrollTop);
  await expect(b.locator("li").first()).toBeInViewport();
  await page.locator("#chCuerpo").evaluate((l) => { l.scrollTop += 300; });
  const sitio = await arriba();
  await ventana(page, "__dice", `${largo}\n- Otra`);
  expect(await arriba()).toBe(sitio);
  await ventana(page, "__acaba", `${largo}\n- Otra\n- Final`);
  await expect(page.locator("#chTrab")).toBeHidden();
  await expect(b).not.toHaveAttribute("aria-busy", "true");
  await expect(b.locator("li").last()).toHaveText("Final");
  expect(await arriba()).toBe(sitio);
  await expect(page.locator("#anuncio")).toContainText("Claude: Es un **lector**");
  // Cancelar a mitad: lo que había llegado se queda y se puede pedir que siga.
  await envia(page, "¿Y luego?");
  await expect(page.locator("#chTrab")).toContainText("Esperando a Claude…");
  await expect(page.locator("#chTrab"), "ya hay permiso").not.toContainText("ventana");
  await page.waitForTimeout(100);
  await ventana(page, "__dice", "A medio camino");
  await page.locator("#chCan").click();
  await expect(b.last()).toHaveText("A medio camino");
  await expect(page.locator("#chLog .fallo")).toContainText("Cancelada");
  expect(await page.evaluate(() => (window as any).__paradas)).toBe(2);
  await ventana(page, "__acaba", "tarde");
  await expect(b.last()).toHaveText("A medio camino");
  await contesta(page, { texto: "y aquí el resto" });
  await page.locator("#chLog .fallo button", { hasText: "Que siga" }).click();
  await expect(b.last()).toHaveText("y aquí el resto");
  await expect(page.locator("#chLog .fallo")).toHaveCount(0);
  expect((await pedidos(page)).at(-1)!.texto).toMatch(/Tú: A medio camino\n<\/conversacion>\n\n<pregunta>\nSigue justo por donde/);
  await sinDesborde(page);
});

test("si tarda más de lo normal se avisa sin cortar, y la respuesta larga se puede seguir", async ({ context }) => {
  const page = await abre(context);
  await page.clock.install();
  await leccion(page, "lx", "lx1");
  await contesta(page, { cuelga: true });
  await envia(page);
  await page.clock.runFor(300_000);
  await expect(page.locator("#chTrab"), "quizá está leyendo la ventana de permiso").toContainText("ventana para darle permiso");
  await ventana(page, "__acaba", "Primera");
  await expect(page.locator("#chTrab")).toBeHidden();
  await contesta(page, { cuelga: true, cortada: true });
  await envia(page);
  await page.clock.runFor(61_000);
  await expect(page.locator("#chTrab")).toContainText("Está tardando más de lo normal");
  await expect(page.locator("#chCan")).toBeVisible();
  await cancelarEntero(page);
  await foto(page, "tarda");
  await page.clock.runFor(120_000);
  await ventana(page, "__acaba", "Al final llegó, pero a med");
  await expect(page.locator("#chLog .bu.claude").last()).toHaveText("Al final llegó, pero a med");
  await expect(page.locator("#chLog .fallo")).toContainText("se ha quedado a medias");
  await foto(page, "cortada");
  await sinDesborde(page);
  await expect(page.locator("#chLog .fallo button")).toHaveText("Que siga");
});

test("cada error en una frase, y «Reintentar» solo cuando sirve", async ({ context }) => {
  const page = await abre(context);
  await leccion(page, "lx", "lx1");
  const casos: [object, RegExp, boolean][] = [[{ code: "rate_limited" }, /demasiadas preguntas/, false], [{ code: "rate_limited", mas: { reason: "usage_limit" } }, /límite de uso de tu plan/, false], [{ code: "session_expired" }, /sesión de Claude ha caducado/, false], [{ code: "refused", llega: "Pues" }, /no ha querido/, false], [{ code: "prompt_too_large" }, /demasiado larga/, false], [{ texto: " " }, /no ha contestado nada/, false], [{ code: "upstream_error" }, /No he podido/, true]];
  for (const [como, dice, reintenta] of casos) {
    await contesta(page, como);
    await envia(page);
    await expect(page.locator("#chLog .fallo")).toContainText(dice);
    await expect(page.locator("#chLog .fallo button")).toHaveCount(reintenta ? 1 : 0);
    await expect(page.locator("#chLog .bu.claude")).toHaveCount(0);
    if (!reintenta) await expect(page.locator("#chTxt")).toHaveValue("¿Qué es esto?");
  }
  await foto(page, "error");
  await contesta(page, { texto: "Ahora sí, un lector. <img src=x onerror=\"document.title='mal'\"> [pincha](javascript:alert(1))" });
  await page.locator("#chLog .fallo button").click();
  await expect(page.locator("#chLog .bu.claude")).toContainText("<img src=x");
  await expect(page.locator("#chLog .bu.claude img, #chLog .bu.claude a")).toHaveCount(0);
  await expect(page.locator("#chLog .fallo")).toHaveCount(0);
  expect(await page.title()).toBe("Guardia de sistemas");
  // Se corta a mitad: lo que llegó se queda.
  await contesta(page, { code: "upstream_error", llega: "Llegó esto" });
  await envia(page, "otra más");
  await expect(page.locator("#chLog .bu.claude").last()).toHaveText("Llegó esto");
  await expect(page.locator("#chLog .fallo")).toContainText("se ha interrumpido");
  await expect(page.locator("#chLog .fallo button")).toHaveText("Que siga");
  // La función desaparece a mitad: se dice y se quita el botón, y el juego sigue.
  await contesta(page, { code: "capability_removed" });
  await envia(page, "otra");
  await expect(page.locator("#chLog .fallo")).toContainText("En esta vista no se puede preguntar");
  await cierraChat(page);
  await expect(page.locator(".preg:visible")).toHaveCount(0);
  await page.locator("#pCheck").click();
});

test("con el permiso denegado no se insiste y se dice cómo activarlo, también en otra pantalla", async ({ context }) => {
  const page = await abre(context);
  await leccion(page, "lx", "lx1");
  await contesta(page, { code: "not_granted" });
  await envia(page);
  await expect(page.locator("#chLog .fallo")).toContainText("Para activarlo, cierra el juego, vuelve a abrirlo");
  await expect(page.locator("#chLog .fallo button")).toHaveCount(0);
  await foto(page, "sin-permiso");
  await cierraChat(page);
  await page.locator("#pCheck").click();
  await page.locator("#play > .pbar .preg").click();
  await expect(page.locator("#chEst")).toContainText("Para activarlo");
  await expect(page.locator("#chEnv")).toBeDisabled();
  await page.locator("#chTxt").fill("otra");
  await page.locator("#chTxt").press("Enter");
  expect(await pedidos(page)).toHaveLength(1);
});

test("el progreso guardado por la versión anterior se conserva al actualizar", async ({ context }) => {
  const cuenta = nuevaCuenta(), ruta = "data/users/u1/guardia-terminal", reto = (xp: number) => ({ caja: 1, aciertos: 1, fallos: 0, xp, toca: "2027-01-01", t: 1 });
  cuenta.datos.set(ruta, { v: 1, aparato: "elmovillll", datos: JSON.stringify({ version: 1, retos: { "lx1-02": reto(15) }, dias: {}, conocidos: {}, temas: {}, averias: {}, chuleta: [{ averia: "disco", modo: "solo", comando: "df -h", porque: "mi nota", fecha: "2026-12-19", id: "n1" }] }) });
  const page = await abre(context, { cuenta });
  await expect(page.locator("#xpTxt")).toContainText("15 XP");
  await page.evaluate((r) => { const e = JSON.parse(localStorage.getItem("guardia.progreso.v1")!); e.retos["lx1-01"] = r; localStorage.setItem("guardia.progreso.v1", JSON.stringify(e)); }, reto(10));
  cuenta.paginas.delete(page);
  const otra = await abre(context, { cuenta });
  await expect(otra.locator("#xpTxt")).toContainText("25 XP");
  await expect.poll(() => { const d = cuenta.datos.get(ruta) as { v: number; datos: string }; const e = JSON.parse(d.datos); return [d.v, Object.keys(e.retos).length, e.chuleta[0]?.porque]; }).toEqual([1, 2, "mi nota"]);
});

test("dos dispositivos con la misma cuenta suman lo jugado en los dos", async ({ browser }, info) => {
  const cuenta = nuevaCuenta(), opciones = { viewport: info.project.use.viewport, locale: "es-ES" };
  const [c1, c2] = [await browser.newContext(opciones), await browser.newContext(opciones)];
  const pc = await abre(c1, { cuenta }), movilP = await abre(c2, { cuenta });
  for (const p of [pc, movilP]) await expect(p.locator("#sync")).toContainText("guardado en tu cuenta");
  const juega = async (p: Page, n: number): Promise<void> => {
    await p.locator("#bSubnet").click();
    for (let i = 0; i < 2 && await p.locator("#pKnow").isVisible(); i++) await p.locator("#pKnow").click();
    for (let i = 0; i < n; i++) { await p.locator("#pArea .opt").first().click(); await p.locator("#pCheck").click(); await p.locator("#sNext").click(); }
    await p.locator("#pClose").click();
    await p.locator("#qSi").click();
  };
  await Promise.all([juega(pc, 3), juega(movilP, 2)]);
  for (const p of [pc, movilP]) await expect(p.locator("#goal")).toHaveText("5/10", { timeout: 15_000 });
  expect([...cuenta.datos.keys()]).toEqual(["data/users/u1/guardia-terminal"]);
  // Un tercero, vacío, lo recibe todo al abrir.
  const c3 = await browser.newContext(opciones), otro = await abre(c3, { cuenta });
  await expect(otro.locator("#goal")).toHaveText("5/10");
  expect(await otro.locator("#xpTxt").innerText()).toBe(await pc.locator("#xpTxt").innerText());
  await Promise.all([c1, c2, c3].map((c) => c.close()));
});

test("sin window.claude, con permisos denegados o aislado del todo, el juego funciona igual y lo dice", async ({ context }) => {
  const sin = await abre(context, { claude: false });
  await expect(sin.locator("#sync")).toContainText("Progreso guardado en este dispositivo");
  await expect(sin.locator("#chNota")).toContainText("no se puede preguntar a Claude");
  await leccion(sin, "lx", "lx1");
  await expect(sin.locator(".preg:visible")).toHaveCount(0);
  await hastaElReto(sin);
  await sin.locator("#pClose").click();
  const denegado = await abre(context, { cuenta: nuevaCuenta(), sinCuenta: "not_granted", permisos: ["user", "db"] });
  await expect(denegado.locator("#sync")).toContainText("guardado en este dispositivo");
  await expect(denegado.locator("#chNota")).toContainText("El juego funciona igual sin él");
  // Sin almacenamiento ni historial propios, como en un marco aislado.
  const solo = await abre(context, { aislado: true });
  await expect(solo.locator("#sync")).toContainText("el progreso se perderá al cerrar");
  await leccion(solo, "lx", "lx1");
  await pregunta(solo, "#play .preg", "No entiendo esto");
});

test("se abre también como archivo suelto, con las fuentes y las licencias dentro", async ({ page }) => {
  page.on("pageerror", (e) => problemas.push(e.message));
  page.on("request", (r) => { if (!/^(file|data):/.test(r.url())) problemas.push(r.url()); });
  await page.goto(pathToFileURL(ARCHIVO).href);
  await expect(page.locator("#home")).toBeVisible();
  expect(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("700 20px 'Chakra Petch'"); })).toBe(true);
  await page.locator("footer a", { hasText: "Créditos y licencias" }).click();
  await expect(page.locator("#lic")).toContainText("PHP License 3.01");
  await expect(page.locator("#lic details")).toHaveCount(7);
  await page.locator("#lic .btn").click();
});

test("el progreso pasa de una edición a la otra con un código", async ({ context, baseURL }) => {
  const web = await context.newPage();
  await web.goto(baseURL!);
  await web.evaluate(() => localStorage.setItem("guardia.progreso.v1", JSON.stringify({ version: 1, retos: { "lx1-01": { caja: 2, aciertos: 2, fallos: 0, xp: 25, toca: "2026-12-30" } }, dias: { "2026-12-18": 4 }, conocidos: { ls: "visto" }, temas: {}, averias: { permisos: { solo: 80 } }, chuleta: [] })));
  await web.reload();
  await expect(web.locator("#xpTxt")).toContainText("105 XP");
  await web.locator("#bPasar").click();
  await expect(web.locator("#pasMio")).toHaveValue(/^GUARDIA1\./);
  const codigo = await web.locator("#pasMio").inputValue();
  await foto(web, "pasar");
  expect(await web.locator(".preg, #chat, #chNota").count(), "en la web no hay rastro de «Preguntar»").toBe(0);
  const page = await abre(context, { cuenta: nuevaCuenta() });
  await page.locator("#bPasar").click();
  await page.locator("#pasSuyo").fill(codigo.slice(0, -9));
  await page.locator("#pasJunta").click();
  await expect(page.locator("#pasDice")).toContainText("incompleto o estropeado");
  for (const dice of ["sumas 105 XP", "Ya lo tenías todo"]) {
    await page.locator("#pasSuyo").fill(codigo);
    await page.locator("#pasJunta").click();
    await expect(page.locator("#pasDice")).toContainText(dice);
  }
  await page.locator("#pasX").click();
  await expect(page.locator("#xpTxt")).toContainText("105 XP");
});

test("la tarjeta de man se lee entera y destaca cómo se sale", async ({ context }) => {
  const page = await abre(context);
  await page.evaluate(() => localStorage.setItem("guardia.partida.v1", JSON.stringify({ modo: "leccion", arg: "lx0", turnos: ["lx0-01"], i: 0, respuestas: [], xp: 0, vistos: [], inicio: 1, consultas: 0, respondido: false })));
  await page.reload();
  const t = page.locator("#pArea .dentro");
  await expect(t).toContainText("Como cerrar la pestaña");
  await expect(t.locator(".salir")).toContainText("Pulsa la tecla q");
  await t.scrollIntoViewIfNeeded();
  await sinDesborde(page);
  await foto(page, "man");
});
