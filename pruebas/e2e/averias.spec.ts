import { expect, test, type Page } from "@playwright/test";

/**
 * Las seis averías de principio a fin, como las haría un jugador: en PC tecleando y en móvil tocando las fichas.
 * A mitad se recarga la página y se corta la conexión, y se termina así.
 */
const CAPTURAS = process.env.CAPTURAS;
const foto = async (page: Page, nombre: string): Promise<void> => { if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${test.info().project.name}-${nombre}.png` }); };
const movil = (): boolean => test.info().project.name === "movil";
let problemas: string[] = [];
test.beforeEach(({ page, baseURL }) => {
  problemas = [];
  page.on("pageerror", (e) => problemas.push(`error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") problemas.push(`consola: ${m.text()}`); });
  page.on("request", (r) => { if (!r.url().startsWith(baseURL!) && !r.url().startsWith("data:")) problemas.push(`petición a un tercero: ${r.url()}`); });
});
test.afterEach(() => expect(problemas).toEqual([]));

const sinDesborde = async (page: Page): Promise<void> => { const [a, v] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); expect(a, "desplazamiento horizontal").toBeLessThanOrEqual(v!); };
const pantalla = (page: Page) => page.locator("#tPant");
async function orden(page: Page, ...toques: string[]): Promise<void> {
  if (!movil()) {
    await page.locator("#tIn").fill(toques.reduce((l, t) => l + (!l || /[/\s]$/.test(l) ? "" : " ") + t, ""));
    await page.keyboard.press("Enter");
  } else {
    for (const t of toques) await page.locator("#tSug button").getByText(t, { exact: true }).first().click();
    await page.locator("#tTeclas").getByText("Intro", { exact: true }).click();
  }
  await sinDesborde(page);
}
const verGuia = async (page: Page): Promise<void> => { const b = page.locator('[data-q="plegar"]'); if (await b.isVisible() && (await b.innerText()) === "Ver guía") await b.click(); };
async function prueba(page: Page): Promise<void> { await verGuia(page); await page.locator('[data-q="probar"]').click(); await sinDesborde(page); }
/** Cambia un trozo del archivo abierto en el editor: lo selecciona y escribe encima. */
async function edita(page: Page, trozo: string, por: string): Promise<void> {
  await expect(page.locator("#ed")).toBeVisible();
  await page.locator("#edTxt").evaluate((t: HTMLTextAreaElement, s) => { const i = t.value.indexOf(s); if (i < 0) throw new Error(`No está: ${s}`); t.focus(); t.setSelectionRange(i, i + s.length); }, trozo);
  await page.keyboard.insertText(por);
  await page.locator("#edOk").click();
  await expect(page.locator("#edMsg")).toContainText("Guardado");
  await page.locator("#edX").click();
}
const paso = (page: Page, i: number) => page.locator(`#tGuia .pasos li:nth-child(${i})`);

interface Guion { modo: "guiada" | "solo"; antes: (page: Page) => Promise<void>; despues: (page: Page) => Promise<void> }
const GUIONES: Record<string, Guion> = {
  error502: {
    modo: "guiada",
    antes: async (p) => {
      await orden(p, "curl", "-I", "https://cafeteria-luz.es");
      await expect(pantalla(p)).toContainText("HTTP/1.1 502 Bad Gateway");
      await orden(p, "tail", "/var/log/nginx/error.log");
      await expect(pantalla(p)).toContainText("connect() to unix:/run/php/php8.3-fpm.sock failed");
      await foto(p, "502-log");
      await orden(p, "systemctl", "status", "php8.3-fpm");
      await expect(pantalla(p)).toContainText("Active: inactive (dead)");
      await orden(p, "sudo", "systemctl", "start", "php8.3-fpm");
      await prueba(p);
      await expect(p.locator(".revis.ojo")).toContainText("volverá a caer la próxima vez que se reinicie");
      await foto(p, "502-solo-start");
    },
    despues: async (p) => {
      await expect(paso(p, 3)).toHaveClass("ya");
      await expect(paso(p, 4)).toHaveClass("ahora");
      await orden(p, "sudo", "systemctl", "enable", "php8.3-fpm");
    },
  },
  error500: {
    modo: "solo",
    antes: async (p) => { await orden(p, "curl", "-I", "https://panaderia-sol.es"); await orden(p, "tail", "/var/log/nginx/error.log"); await expect(pantalla(p)).toContainText("functions.php on line 20"); },
    despues: async (p) => { await orden(p, "cd", "/var/www/panaderia-sol.es/", "wp-content/", "themes/", "sol/"); await orden(p, "sudo", "nano", "functions.php"); await edita(p, "las 14:00.'\n", "las 14:00.';\n"); },
  },
  permisos: {
    modo: "guiada",
    antes: async (p) => { await orden(p, "cd", "/var/www/estudiomarea.es/", "wp-content/"); await orden(p, "ls", "-l"); await expect(pantalla(p)).toContainText("root     root"); },
    despues: async (p) => { await orden(p, "sudo", "chown", "-R", "www-data:www-data", "uploads/"); },
  },
  servicio: {
    modo: "solo",
    antes: async (p) => { await orden(p, "systemctl", "status", "nginx"); await orden(p, "sudo", "nginx", "-t"); await expect(pantalla(p)).toContainText("test failed"); },
    despues: async (p) => { await orden(p, "sudo", "nano", "/etc/nginx/", "sites-available/", "cafeteria-luz.es"); await edita(p, "size 64M\n", "size 64M;\n"); await orden(p, "sudo", "systemctl", "start", "nginx"); },
  },
  dominio: {
    modo: "guiada",
    antes: async (p) => {
      await orden(p, "dig", "+short", "panaderia-sol.es");
      await expect(pantalla(p)).toContainText("198.51.100.24");
      await orden(p, "hostname", "-I");
      await orden(p, "curl", "-I", "https://panaderia-sol.es");
      await foto(p, "dominio-terminal");
      await p.locator('[data-q="panel"]:visible').first().click();
      await expect(p.locator("#dns")).toBeVisible();
      await foto(p, "dominio-panel");
      await p.getByLabel("Editar el registro A de @").click();
      await p.locator('#dns [data-ip="203.0.113.20"]').click();
      await sinDesborde(p);
      await foto(p, "dominio-editar");
      const bajos = await p.locator("#dns button:visible, #dns input:visible, #dns select:visible").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()).filter((r) => r.height < 44).length);
      expect(bajos).toBe(0);
      await p.locator("#dns [type=submit]").click();
      await expect(p.locator("#dns .dcambios")).toContainText("A @ → 198.51.100.24");
      await p.locator("#dnsX").click();
      await prueba(p);
      await expect(p.locator(".revis")).toContainText("todavía recuerda la dirección anterior");
      await foto(p, "dominio-ttl");
      await orden(p, "dig", "+short", "@ns1.dominios.example", "panaderia-sol.es");
      await expect(pantalla(p).locator("span").last()).toHaveText(/203\.0\.113\.20/);
      await orden(p, "dig", "+short", "panaderia-sol.es");
      await expect(pantalla(p).locator("span").last()).toHaveText(/198\.51\.100\.24/);
    },
    despues: async (p) => {
      await verGuia(p);
      await p.locator('[data-q="hora"]').click();
      await orden(p, "dig", "+short", "panaderia-sol.es");
      await expect(pantalla(p).locator("span").last()).toHaveText(/203\.0\.113\.20/);
    },
  },
  disco: {
    modo: "guiada",
    antes: async (p) => {
      await orden(p, "tail", "/var/log/nginx/error.log");
      await expect(pantalla(p)).toContainText("No space left on device");
      await orden(p, "df", "-h");
      await expect(pantalla(p)).toContainText("100% /");
      await foto(p, "disco-df");
      await orden(p, "du", "-sh", "/var/www/*");
      await orden(p, "ls", "-lh", "/var/www/estudiomarea.es/", "wp-content/");
      await expect(pantalla(p)).toContainText("debug.log");
      await orden(p, "sudo", "rm", "/var/www/estudiomarea.es/", "wp-content/", "debug.log");
      await prueba(p);
      await expect(p.locator(".revis")).toContainText("un programa lo tiene abierto");
      await foto(p, "disco-borrado-abierto");
    },
    despues: async (p) => {
      await orden(p, "lsof", "+L1");
      await expect(pantalla(p)).toContainText("debug.log (deleted)");
      await orden(p, "kill", "18942");
      await orden(p, "df", "-h");
      await expect(pantalla(p)).toContainText("23% /");
      await prueba(p);
      await expect(p.locator(".revis.ojo")).toContainText("la causa sigue ahí");
      await foto(p, "disco-causa");
      await orden(p, "sudo", "nano", "/var/www/estudiomarea.es/", "wp-config.php");
      await edita(p, "'WP_DEBUG', true", "'WP_DEBUG', false");
    },
  },
};

for (const [id, g] of Object.entries(GUIONES)) test(`${id}: entera, con recarga a mitad y sin conexión`, async ({ page, context }) => {
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.locator("#bAverias").click();
  await expect(page.locator("#avLista > li")).toHaveCount(6);
  if (id === "error502") await foto(page, "lista-averias");
  await page.locator(`[data-a="${id}"][data-m="${g.modo}"]`).click();
  // Cada explicación, entera: ninguna se sale.
  while (await page.locator("#previa").isVisible()) { await expect(page.locator("#vArea")).toContainText("Para qué lo usarás"); await sinDesborde(page); await page.locator("#vNext").click(); }
  await expect(page.locator("#term")).toBeVisible();
  await g.antes(page);
  const escrito = await pantalla(page).innerText();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("#term")).toBeVisible();
  expect(await pantalla(page).innerText()).toBe(escrito);
  await g.despues(page);
  await prueba(page);
  await expect(page.locator(".revis.ok")).toContainText("Avería resuelta");
  if (["error502", "dominio", "disco"].includes(id)) await foto(page, `${id}-resuelta`);
  await page.locator('[data-q="cerrar"]').click();
  await page.locator("[data-c]").first().click();
  await page.locator("#cPor").fill("Una nota de prueba sobre la causa.");
  await page.locator("#cForm button[type=submit]").click();
  await expect(page.locator("#tGuia")).toContainText("Solución de referencia");
  await sinDesborde(page);
  await page.locator("#cFin").click();
  await expect(page.locator("#avLista")).toContainText("✓ Resuelta");
  await page.locator("#aBack").click();
  await expect(page.locator("#averiasS")).toHaveText("1 de 6 resueltas");
});

test("el panel de DNS: borrar pide confirmación, Atrás y Escape lo cierran y el foco no se escapa", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bAverias").click();
  await page.locator('[data-a="dominio"][data-m="solo"]').click();
  await page.locator("#vYa").click();
  const abre = () => page.locator('[data-q="panel"]:visible').first().click();
  await abre();
  await page.getByLabel("Borrar el registro MX de @").click();
  await expect(page.locator("#dns .dreg")).toHaveCount(3);
  await page.getByLabel("Confirmar: borrar el registro MX de @").click();
  await expect(page.locator("#dns .dreg")).toHaveCount(2);
  for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => document.activeElement === document.body || !!document.querySelector("#dns")!.contains(document.activeElement))).toBe(true); }
  await page.keyboard.press("Escape");
  await expect(page.locator("#dns")).toBeHidden();
  await expect(page.locator("#tPant")).toContainText("Borrado: MX @");
  await abre();
  await page.evaluate(() => history.back());
  await expect(page.locator("#dns")).toBeHidden();
  await expect(page.locator("#term")).toBeVisible();
  // Un error del panel se explica y no guarda nada.
  await abre();
  await page.getByLabel("Editar el registro A de @").click();
  await page.locator("#dns [name=valor]").fill("999.1.1.1");
  await page.locator("#dns [type=submit]").click();
  await expect(page.locator("#dns .falta")).toContainText("cuatro números");
  await page.locator('#dns [data-e="op:ttl"]').click();
  await expect(page.locator("#manBody")).toContainText("TTL: cuánto se recuerda");
  await page.locator("#manX").click();
  await expect(page.locator("#dns [name=valor]")).toHaveValue("999.1.1.1");
});

test("el MX se restaura pegando lo que enseña el panel, y las fichas solo ofrecen comandos (K-01, K-02)", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bAverias").click();
  for (const id of ["error502", "disco", "dominio"]) {
    await page.locator(`[data-a="${id}"][data-m="solo"]`).click();
    await page.locator("#vYa").click();
    expect((await page.locator("#tSug button").allTextContents()).filter((t) => t.includes(":"))).toEqual([]);
    if (id !== "dominio") await page.locator("#tClose").click();
  }
  await page.locator('[data-q="panel"]:visible').first().click();
  const editar = page.getByLabel("Editar el registro MX de @"), valor = page.locator("#dns [name=valor]"), visto = page.locator("#dns .dreg", { has: editar }).locator(".dval");
  await expect(visto).toContainText("10 mx.correo.example");
  for (const v of ["mail.otro.example", "10 mx.correo.example"]) {
    await editar.click();
    if (v.startsWith("mail")) await expect(valor).toHaveValue("10 mx.correo.example");
    await valor.fill(v);
    await page.locator("#dns [type=submit]").click();
  }
  await expect(visto).toContainText("10 mx.correo.example");
  await expect(page.locator("#dns .dcambios li").first()).toHaveText("Cambiado: MX @ → 10 mail.otro.example (TTL 3600)  ⇒  MX @ → 10 mx.correo.example (TTL 3600)");
  await sinDesborde(page);
});

test("un archivo mal escrito se rechaza como en PHP, y uno a medias no bloquea la pestaña (V-01, V-02)", async ({ page }) => {
  await page.goto("./");
  await page.locator("#bAverias").click();
  await page.locator('[data-a="error500"][data-m="solo"]').click();
  await page.locator("#vYa").click();
  const orden2 = async (l: string): Promise<void> => { await page.locator("#tIn").fill(l); await page.locator("#tIn").press("Enter"); };
  const F = "/var/www/panaderia-sol.es/wp-content/themes/sol/functions.php";
  for (const [de, a, dice] of [["las 14:00.'\n", "las 14:00.';\n", "No syntax errors"], ["'sol_aviso_navidad' );\n", "'sol_aviso_navidad' )\n", "unexpected end of file"], ["'sol_aviso_navidad' )\n", "'sol_aviso_navidad' );\nenum", "unexpected end of file"]] as const) {
    await orden2(`sudo nano ${F}`);
    await edita(page, de, a);
    await orden2("clear");
    await orden2(`php -l ${F}`);
    await expect(pantalla(page)).toContainText(dice);
    await prueba(page);
    await expect(page.locator(".revis")).toContainText(dice === "No syntax errors" ? "Avería resuelta" : "Todavía no");
  }
});
