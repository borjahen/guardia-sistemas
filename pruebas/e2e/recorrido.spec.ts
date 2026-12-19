import { expect, test, type Page } from "@playwright/test";

/** Carpeta donde dejar capturas. Sin ella, el recorrido no guarda ninguna. */
const CAPTURAS = process.env.CAPTURAS;
const foto = async (page: Page, nombre: string): Promise<void> => { if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-${nombre}.png` }); };

let problemas: string[] = [];
test.beforeEach(({ page, baseURL }) => {
  problemas = [];
  page.on("pageerror", (e) => problemas.push(`error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problemas.push(`consola: ${m.text()}`); });
  page.on("request", (r) => { if (!r.url().startsWith(baseURL!) && !r.url().startsWith("data:")) problemas.push(`petición a un tercero: ${r.url()}`); });
});
test.afterEach(() => { expect(problemas).toEqual([]); });

const sinDesborde = async (page: Page): Promise<void> => {
  const [ancho, ventana] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  expect(ancho, "desplazamiento horizontal").toBeLessThanOrEqual(ventana!);
};
const esMovil = (): boolean => test.info().project.name === "movil";

/** En PC se teclea; en móvil se tocan las fichas. Cada línea se da partida en toques. */
async function orden(page: Page, ...toques: string[]): Promise<void> {
  if (!esMovil()) {
    await page.locator("#tIn").fill(toques.reduce((l, t) => l + (!l || /[/\s]$/.test(l) ? "" : " ") + t, ""));
    await page.keyboard.press("Enter");
    return;
  }
  for (const t of toques) await page.locator("#tSug button").getByText(t, { exact: true }).first().click();
  await page.locator("#tTeclas").getByText("Intro", { exact: true }).click();
}
const pantalla = (page: Page) => page.locator("#tPant");

async function entra(page: Page, id: string, modo: "guiada" | "solo"): Promise<void> {
  await page.goto("./");
  await page.locator("#bAverias").click();
  await page.locator(`[data-a="${id}"][data-m="${modo}"]`).click();
  await expect(page.locator("#vArea")).toContainText("Qué hace");
  await page.locator("#vTodos").click();
  await expect(page.locator("#term")).toBeVisible();
}
async function revisa(page: Page): Promise<void> {
  const ver = page.locator('[data-q="plegar"]');
  if (esMovil() && (await ver.innerText()) === "Ver guía") await ver.click();
  await page.locator('[data-q="probar"]').click();
}
async function cierra(page: Page, porque: string): Promise<void> {
  await expect(page.locator(".revis.ok")).toContainText("Avería resuelta");
  await sinDesborde(page);
  await page.locator('[data-q="cerrar"]').click();
  await page.locator("#cForm button[type=submit]").click();
  await expect(page.locator("#cFalta")).toContainText("Falta el comando");
  await page.locator("[data-c]").first().click();
  await page.locator("#cPor").fill(porque);
  await page.locator("#cForm button[type=submit]").click();
  await expect(page.locator("#tGuia")).toContainText("Solución de referencia");
  await sinDesborde(page);
  await page.locator("#cChu").click();
  await expect(page.locator("#chLista")).toContainText(porque);
  await sinDesborde(page);
}
/** Pone el cursor al final de la línea que contiene el texto y escribe un punto y coma. */
async function puntoYComa(page: Page, trozo: string): Promise<void> {
  await expect(page.locator("#ed")).toBeVisible();
  await page.locator("#edTxt").evaluate((t: HTMLTextAreaElement, s) => {
    const fin = t.value.indexOf("\n", t.value.indexOf(s));
    t.focus();
    t.setSelectionRange(fin, fin);
  }, trozo);
  if (esMovil()) await page.locator('#edTeclas [data-t=";"]').click(); else await page.keyboard.type(";");
  await page.locator("#edOk").click();
  await expect(page.locator("#edMsg")).toContainText("Guardado");
  await sinDesborde(page);
  await page.locator("#edX").click();
}

test("una lección nueva enseña cada comando antes de preguntarlo, y el progreso se conserva al recargar", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("#streakL")).toHaveText("días practicados");
  await sinDesborde(page);
  await foto(page, "inicio");
  await page.locator('[data-z="lx"]').click();
  await expect(page.locator("#zGuide")).not.toContainText("Fechas");
  await sinDesborde(page);
  await page.locator('[data-l="lx1"]').click();
  await expect(page.locator("#pKind")).toContainText("Antes del reto");
  for (const t of ["Qué hace", "Para qué lo usarás", "Un ejemplo", "Qué mirar"]) await expect(page.locator(".expl")).toContainText(t);
  await expect(page.locator("#pKnow")).toHaveText("Ya lo conozco");
  await sinDesborde(page);
  await foto(page, "leccion-explicacion");
  const comando = await page.locator(".expl h3").innerText();
  while (await page.locator(".expl").isVisible()) await page.locator("#pCheck").click();
  await expect(page.locator("#pNivel")).toHaveText("Guiado");
  await expect(page.locator(".rec")).toContainText(comando);
  await sinDesborde(page);
  await foto(page, "leccion-reto");

  // Con la pista, ficha a ficha, se llega a la solución: se responde una vez y se recarga.
  const construye = page.locator(".term .cl");
  if (await construye.isVisible()) { await page.locator(".chip:not([disabled])").first().click(); await page.locator("#pCheck").click(); } else {
    await page.locator(".opt").first().click();
    await page.locator("#pCheck").click();
  }
  await expect(page.locator("#pSheet")).toBeVisible();
  await sinDesborde(page);
  await page.locator("#sNext").click();
  const cuenta = await page.locator("#pCount").innerText();
  await page.reload();
  await expect(page.locator("#play")).toBeVisible();
  await expect(page.locator("#pCount")).toHaveText(cuenta);
  await page.locator("#pClose").click();
  await expect(page.locator("#streak")).toHaveText("1");
  await expect(page.locator("#streakL")).toHaveText("día practicado");
  await expect(page.locator("#goal")).toHaveText("1/10");
});

test("el simulacro no enseña nada ni da ayudas", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bExam").click();
  for (let i = 0; i < 20; i++) {
    await expect(page.locator("#pCount")).toHaveText(`${i + 1}/20`);
    await expect(page.locator(".expl")).toHaveCount(0);
    for (const s of ["#pHint", "#pMan", "#pRec", "#pNivel", "#pKnow"]) await expect(page.locator(s)).toBeHidden();
    await page.locator(".opt").first().click();
    await page.locator("#pCheck").click();
  }
  await expect(page.locator("#dTitle")).toHaveText("Simulacro terminado");
  await sinDesborde(page);
});

test("avería 1, con guía: error 500", async ({ page }) => {
  await entra(page, "error500", "guiada");
  await sinDesborde(page);
  await orden(page, "curl", "-I", "https://panaderia-sol.es");
  await expect(pantalla(page)).toContainText("HTTP/1.1 500 Internal Server Error");
  await orden(page, "tail", "/var/log/nginx/error.log");
  await expect(pantalla(page)).toContainText("functions.php on line 20");
  await sinDesborde(page);
  await foto(page, "terminal");
  await orden(page, "cd", "/var/www/panaderia-sol.es/", "wp-content/", "themes/", "sol/");
  await orden(page, "sudo", "nano", "functions.php");
  await expect(page.locator("#ed")).toBeVisible();
  await foto(page, "terminal-editor");
  await puntoYComa(page, "cerramos a las 14:00");
  await orden(page, "curl", "-I", "https://panaderia-sol.es");
  await expect(pantalla(page)).toContainText("HTTP/1.1 200 OK");
  await revisa(page);
  await cierra(page, "Faltaba un punto y coma y PHP no podía leer functions.php.");
});

test("avería 2, en solitario: permisos, con chmod 777 señalado como inseguro y recarga a medias", async ({ page }) => {
  await entra(page, "permisos", "solo");
  await expect(page.locator(".pasos")).toHaveCount(0);
  await expect(page.locator(".pistas")).toHaveCount(0);
  await orden(page, "cd", "/var/www/estudiomarea.es/", "wp-content/");
  await page.locator("#tIn").fill("sudo chmod -R 777 uploads");
  await page.locator("#tIn").press("Enter");
  await revisa(page);
  await expect(page.locator(".revis")).toContainText("Funciona, pero no es seguro");
  await expect(page.locator('[data-q="cerrar"]')).toHaveCount(0);

  await page.reload();
  await expect(page.locator("#term")).toBeVisible();
  await expect(page.locator("#tPrompt")).toContainText("estudiomarea.es/wp-content");
  await expect(pantalla(page)).toContainText("chmod -R 777 uploads");
  for (const l of ["sudo chown -R www-data:www-data uploads", "sudo find uploads -type d -exec chmod 755 {} +", "sudo find uploads -type f -exec chmod 644 {} +"]) {
    await page.locator("#tIn").fill(l);
    await page.locator("#tIn").press("Enter");
  }
  await revisa(page);
  await cierra(page, "Los archivos eran de root y la web trabaja como www-data.");
});

test("avería 3, con guía: servicio caído", async ({ page }) => {
  await entra(page, "servicio", "guiada");
  await orden(page, "systemctl", "status", "nginx");
  await expect(pantalla(page)).toContainText("failed (Result: exit-code)");
  await orden(page, "journalctl", "-u nginx");
  await expect(pantalla(page)).toContainText('directive "client_max_body_size" is not terminated by ";"');
  await orden(page, "sudo", "nginx", "-t");
  await expect(pantalla(page)).toContainText("test failed");
  await orden(page, "sudo", "nano", "/etc/nginx/", "sites-available/", "cafeteria-luz.es");
  await puntoYComa(page, "client_max_body_size 64M");
  await orden(page, "sudo", "nginx", "-t");
  await expect(pantalla(page)).toContainText("test is successful");
  await orden(page, "sudo", "systemctl", "start", "nginx");
  await revisa(page);
  await cierra(page, "Un punto y coma que faltaba impedía arrancar nginx entero.");
});

test("historial con flechas, Tab y avisos del simulador", async ({ page }) => {
  await entra(page, "error500", "solo");
  const campo = page.locator("#tIn");
  for (const l of ["pwd", "htop", "noexiste"]) { await campo.fill(l); await campo.press("Enter"); }
  await expect(pantalla(page).locator(".sim").last()).toContainText("existe en Linux, pero este simulador no lo incluye");
  await expect(pantalla(page)).toContainText("noexiste: orden no encontrada");
  await campo.press("ArrowUp");
  await campo.press("ArrowUp");
  await campo.press("ArrowUp");
  await expect(campo).toHaveValue("pwd");
  await campo.fill("cat /var/log/ngi");
  await campo.press("Tab");
  await expect(campo).toHaveValue("cat /var/log/nginx/");
  await campo.press("Tab");
  await expect(pantalla(page)).toContainText("access.log  error.log");
});

test("funciona entero sin conexión después de la primera carga", async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(async () => { for (const n of await caches.keys()) { const c = await caches.open(n); if ((await c.keys()).some((r) => r.url.includes("tldr.json"))) return true; } return false; })).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#roomT")).toBeVisible();
  expect(await page.evaluate(() => document.fonts.load("700 20px 'Chakra Petch'").then((f) => f.length))).toBeGreaterThan(0);
  await page.locator("#bMan").click();
  await page.locator("#mSearch").fill("rsync");
  await expect(page.locator("#mTl")).toContainText("rsync");
  await expect(page.locator("#mTl")).toContainText("CC BY 4.0");
  await sinDesborde(page);
  await page.locator("#mBack").click();
  await page.locator("#bAverias").click();
  await page.locator('[data-a="servicio"][data-m="solo"]').click();
  await page.locator("#vTodos").click();
  await orden(page, "systemctl", "status", "nginx");
  await expect(pantalla(page)).toContainText("failed (Result: exit-code)");
});
