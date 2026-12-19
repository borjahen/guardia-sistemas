import { describe, expect, it } from "vitest";
import { apuntaEvidencias, AVERIAS, hecha, pasosHechos, ponAlDia } from "../src/terminal/averias";
import { archivoEn, servidorSano } from "../src/terminal/averias/servidor";
import { nuevaSesion, type Maquina } from "../src/terminal/maquina";
import { ejecuta } from "../src/terminal/shell";
import { visita } from "../src/terminal/web";

const av = (id: string) => AVERIAS.find((x) => x.id === id)!;
function juega(id: string, ...ordenes: string[]) {
  const a = av(id), m: Maquina = a.prepara(), s = nuevaSesion();
  let vistas: boolean[] = [];
  const sh = (linea: string): string => {
    const r = ejecuta(m, s, linea);
    vistas = apuntaEvidencias(a, m, vistas, hecha(linea, s, r));
    return r.trozos.map((t) => t.texto).join("");
  };
  ordenes.forEach(sh);
  return { m, sh, revisa: () => a.revisa(m), pasos: () => pasosHechos(a, m, vistas) };
}
const U = "/var/www/estudiomarea.es/wp-content/uploads", DUENO = `sudo chown -R www-data:www-data ${U}`;
const F = "/var/www/panaderia-sol.es/wp-content/themes/sol/functions.php", C = "/etc/nginx/sites-available/cafeteria-luz.es";
const PUNTO = `sudo sed -i 's/64M$/64M;/' ${C}`, ARRANCA = "sudo systemctl start nginx";
const ACEPTADA = { bien: true, limpia: true };

describe("permisos: lo que no se acepta", () => {
  it.each([
    ["777, probar y 755 (C-01)", [`sudo chmod -R 777 ${U}`, "PRUEBA", `sudo chmod -R 755 ${U}`], /no se ha podido mover/],
    ["solo la carpeta del mes (X-12, G-04, C-05)", [`sudo chown -R www-data:www-data ${U}/2026/12`], /mes que viene/],
    ["uploads/* sin la propia uploads (C-05)", [`sudo chown -R www-data:www-data ${U}/*`], /mes que viene/],
    ["subida rechazada con un 403 (X-02)", [DUENO, "sudo chmod 000 /var/www/estudiomarea.es/wp-admin/async-upload.php"], /error 403/],
    ["subida rechazada con un 404 (G-05)", [DUENO, "sudo rm /var/www/estudiomarea.es/wp-admin/async-upload.php"], /error 404/],
    ["fotos borradas (C-04)", [`sudo rm -rf ${U}`, `sudo mkdir ${U}`, `sudo chown www-data:www-data ${U}`], /desaparecido fotos/],
    ["todo el disco de www-data (C-04)", ["sudo chown -R www-data:www-data /"], /no son de esta web/],
    ["777 en una carpeta superior (X-11)", [DUENO, "sudo chmod 777 /var/www"], /no es seguro/],
  ])("%s", (_, ordenes, dice) => {
    const t = juega("permisos");
    for (const o of ordenes) if (o === "PRUEBA") t.revisa(); else t.sh(o);
    const r = t.revisa();
    expect(r.limpia).toBe(false);
    expect([r.resultado, ...r.avisos].join(" ")).toMatch(dice);
  });
  it("la segunda foto busca un nombre libre, aunque la primera ya no se pueda tocar (X-41)", () => {
    const t = juega("permisos", DUENO);
    expect(t.revisa()).toMatchObject(ACEPTADA);
    t.sh(`sudo chown root:root ${U}/2026/12/escaparate.webp`);
    expect(t.revisa()).toMatchObject({ ...ACEPTADA, resultado: expect.stringContaining("escaparate-1.webp") });
  });
});

describe("permisos: soluciones válidas que se siguen aceptando", () => {
  it.each([
    [[DUENO]], [[`sudo chown -R www-data ${U}`]], [[`sudo chown -R 33:33 ${U}`]],
    [[`sudo chgrp -R www-data ${U}`, `sudo chmod -R g+w ${U}`]],
    [[`sudo chmod -R 777 ${U}`, DUENO, `sudo find ${U} -type d -exec chmod 755 {} +`, `sudo find ${U} -type f -exec chmod 644 {} +`]],
    [[`sudo chmod -R 777 ${U}`, `${DUENO} && sudo chmod -R 755 ${U}`]],
    [[`cd ${U}/..`, "sudo cp -a uploads uploads.bak", "sudo chown -R www-data: uploads"]],
  ])("%j", (ordenes) => expect(juega("permisos", ...ordenes).revisa()).toMatchObject({ ...ACEPTADA, avisos: [] }));
});

describe("error 500: lo que no se acepta", () => {
  it("borrar la función y dejar su gancho da 500, y el log dice por qué (C-02)", () => {
    const t = juega("error500", `sudo sed -i '18,21d' ${F}`);
    expect(t.sh(`php -l ${F}`)).toContain("No syntax errors");
    expect(t.sh("curl -I https://panaderia-sol.es")).toContain("500 Internal Server Error");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain('PHP Fatal error:  Uncaught TypeError: call_user_func_array(): Argument #1 ($callback) must be a valid callback, function "sol_aviso_navidad" not found');
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(t.pasos()[2]).toBe(false);
  });
  it("una función definida en un plugin sí existe", () => {
    const t = juega("error500", `sudo sed -i '18,21d' ${F}`, "echo 'function sol_aviso_navidad() { echo 1; }' | sudo tee -a /var/www/panaderia-sol.es/wp-content/plugins/contact-form-7/contact-form-7.php");
    expect(visita(t.m, "panaderia-sol.es").codigo).toBe(200);
  });
  it("sin <?php, PHP no ejecuta nada y el código se ve en la página (X-07)", () => {
    const t = juega("error500", `sudo sed -i '1d' ${F}`);
    expect(t.sh(`php -l ${F}`)).toContain("No syntax errors");
    expect(t.sh("curl -s https://panaderia-sol.es")).toContain("function sol_aviso_navidad");
    const r = t.revisa();
    expect(r.limpia).toBe(false);
    expect(r.avisos.join(" ")).toContain("como si fuera texto");
  });
  it("quitar la hoja de estilos del tema no pasa (X-19, X-08)", () => {
    const t = juega("error500", `sudo sed -i '19s/$/;/' ${F}`, `sudo mv ${F.replace("functions.php", "style.css")} /tmp/`);
    expect(t.revisa()).toMatchObject({ limpia: false });
    expect(t.revisa().avisos.join(" ")).toContain("style.css");
  });
});
describe("error 500: soluciones válidas", () => {
  it("add_action con un espacio antes del paréntesis (X-08)", () => {
    expect(juega("error500", `sudo sed -i '19s/$/;/' ${F}`, `sudo sed -i 's/add_action(/add_action (/' ${F}`).revisa()).toMatchObject({ ...ACEPTADA, avisos: [] });
  });
  it.each([[`sudo sed -i '17,22d' ${F}`], [`sudo cp /var/backups/webs/panaderia-sol.es/2026-12-17/functions.php ${F}`], [`sudo sed -i '17,22s/^/\\/\\/ /' ${F}`]])("%s, con el aviso de que se pierde el de Navidad", (orden) => {
    const r = juega("error500", orden).revisa();
    expect(r).toMatchObject(ACEPTADA);
    expect(r.avisos).toEqual([expect.stringContaining("díselo al cliente")]);
  });
});

describe("servicio: lo que no se acepta", () => {
  it.each([
    ["777 en la configuración (X-11, C-06)", [PUNTO, ARRANCA, `sudo chmod 777 ${C}`], /no es seguro/],
    ["configuración rota en el disco con nginx en marcha (X-09)", [PUNTO, ARRANCA, `sudo sed -i 's/64M;/64M/' ${C}`], /En cuanto se reinicie/],
    ["PHP parado: un 502 no es la web de otro cliente (G-06)", [PUNTO, ARRANCA, "sudo systemctl stop php8.3-fpm"], /502.*PHP/],
    ["nginx sin arranque automático", [PUNTO, ARRANCA, "sudo systemctl disable nginx"], /disabled/],
    ["otra web rota", [PUNTO, "sudo rm /etc/nginx/sites-enabled/panaderia-sol.es", ARRANCA], /falla panaderia-sol\.es/],
    ["sin la web del cliente", ["sudo rm /etc/nginx/sites-enabled/cafeteria-luz.es", ARRANCA], /web de otro cliente/],
  ])("%s", (_, ordenes, dice) => {
    const r = juega("servicio", ...ordenes).revisa();
    expect(r.limpia).toBe(false);
    expect([r.resultado, ...r.avisos].join(" ")).toMatch(dice);
    if (/502/.test(String(dice))) expect(r.resultado).not.toContain("otro cliente");
  });
});
describe("servicio: soluciones válidas", () => {
  it("renombrar el archivo del sitio y su enlace (X-03)", () => {
    const t = juega("servicio", PUNTO, "cd /etc/nginx/sites-available", "sudo mv cafeteria-luz.es luz.conf", "sudo rm ../sites-enabled/cafeteria-luz.es", "sudo ln -s /etc/nginx/sites-available/luz.conf ../sites-enabled/luz.conf", "sudo nginx -t && sudo systemctl start nginx");
    expect(t.revisa()).toMatchObject({ ...ACEPTADA, avisos: [] });
  });
  it("el límite de 64 MB en nginx.conf también vale (G-07)", () => {
    const t = juega("servicio", `sudo sed -i '/client_max/d' ${C}`, "sudo sed -i 's/gzip on;/gzip on; client_max_body_size 64M;/' /etc/nginx/nginx.conf", ARRANCA);
    expect(t.revisa()).toMatchObject({ ...ACEPTADA, avisos: [] });
  });
  it("y comentado no cuenta", () => {
    const t = juega("servicio", `sudo sed -i 's/client_max_body_size 64M/# client_max_body_size 64M;/' ${C}`, ARRANCA);
    expect(t.revisa().avisos).toEqual([expect.stringContaining("64 MB")]);
  });
});

describe("la guía no da por hecho lo que no se ha visto (X-15)", () => {
  it.each([
    ["error500", ["tail error.log", "curl -I https://estudiomarea.es", "tail /var/log/nginx/access.log"]],
    ["permisos", ["ls -l /noexiste", "ls -l /etc", "cat www-data"]],
    ["servicio", ["systemctl status mysql", "journalctl -u mysql", "journalctl -u ssh", "cat /etc/hosts"]],
  ])("%s: %j no avanza", (id, ordenes) => expect(juega(id, ...ordenes).pasos().slice(0, 2)).toEqual([false, false]));
  it.each([
    ["error500", ["curl https://panaderia-sol.es"], [true, false]],
    ["error500", ["less /var/log/nginx/error.log"], [true, true]],
    ["error500", ["cd /var/log/nginx && tail error.log"], [true, true]],
    ["permisos", [`ls -ld ${U}`], [true, false]],
    ["permisos", [`find ${U} ! -user www-data`], [true, true]],
    ["servicio", ["systemctl status nginx"], [true, true]],
    ["servicio", ["systemctl is-active nginx"], [true, false]],
    ["servicio", ["ps aux", "sudo nginx -t"], [true, true]],
  ])("%s: %j sí", (id, ordenes, espera) => expect(juega(id, ...ordenes).pasos().slice(0, 2)).toEqual(espera));
  it("cada paso ofrece la explicación de sus comandos (G-16)", () => {
    for (const a of AVERIAS) for (const p of a.pasos) { expect(p.comandos.length).toBeGreaterThan(0); for (const k of p.comandos) expect(a.requiere).toContain(k); }
  });
});

it("un servidor guardado por la primera versión se pone al día y se puede terminar", () => {
  const m = av("permisos").prepara();
  // Así lo dejaba aquella versión: sin grupo shadow, ni socket, ni ejecutables.
  delete m.grupos.shadow;
  delete m.servicios["ssh.socket"];
  archivoEn(m, "/etc/shadow").grupo = "adm";
  const s = nuevaSesion();
  for (const l of ["sudo rm -r /usr/bin /usr/sbin /run/php/php8.3-fpm.sock", "sudo mkdir /usr/bin /usr/sbin", "sudo rm /var/www/estudiomarea.es/wp-includes/class-wp-hook.php", DUENO]) ejecuta(m, s, l);
  ponAlDia(m);
  expect(av("permisos").revisa(m)).toMatchObject({ ...ACEPTADA, avisos: [] });
});
it("el servidor sano pasa la comprobación en todas", () => {
  // «Disco lleno» tiene un plugin que el servidor sano no lleva.
  for (const a of AVERIAS.filter((x) => x.id !== "disco")) expect(a.revisa(servidorSano()).limpia, a.id).toBe(true);
});
