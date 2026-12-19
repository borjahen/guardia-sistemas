import { describe, expect, it } from "vitest";
import { CONCEPTOS } from "../src/contenido/conceptos";
import { RETO } from "../src/motor/indice";
import { comandosDeReto, explicacion } from "../src/motor/ensenanza";
import { pasoActual } from "../src/terminal/averias";
import { servidorSano } from "../src/terminal/averias/servidor";
import { nuevaSesion } from "../src/terminal/maquina";
import { ejecuta } from "../src/terminal/shell";
import { av, juega } from "./juega";

/** Detalles pendientes de la revisión de la primera versión publicada. */
const F = "/var/www/panaderia-sol.es/wp-content/themes/sol/functions.php", C = "/etc/nginx/sites-available/cafeteria-luz.es";
const U = "/var/www/estudiomarea.es/wp-content/uploads";
const todo = (r: { resultado: string; avisos: string[] }): string => [r.resultado, ...r.avisos].join(" ");

describe("2. mover con sudo el archivo de nginx corregido", () => {
  const t = juega("servicio", `cp ${C} ~/luz`, "sed -i 's/64M$/64M;/' ~/luz", `sudo mv /home/admin/luz ${C}`, "sudo systemctl start nginx");
  it("el aviso dice qué archivo, de quién es ahora y de quién debería ser", () => {
    const r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: false });
    expect(todo(r)).toContain(`${C} es ahora de admin y debería ser de root`);
    expect(todo(r)).not.toContain("carpeta del cliente");
  });
  it("y al devolvérselo a root, cierra", () => {
    t.sh(`sudo chown root:root ${C}`);
    expect(t.revisa()).toMatchObject({ bien: true, limpia: true });
  });
});

describe("4. la guía no marca pasos que no se han hecho", () => {
  it("cambiar el dueño a la primera no cuenta como haber averiguado el usuario", () => {
    const t = juega("permisos", `sudo chown -R www-data:www-data ${U}`);
    expect(t.pasos()).toEqual([false, false, true, false]);
    // Los pasos que se han saltado quedan atrás: la guía pasa a lo que falta.
    expect(pasoActual(av("permisos"), t.m, t.vistas())).toBe(3);
  });
  it.each(["id www-data", "ps aux", "grep user /etc/nginx/nginx.conf"])("%s sí lo averigua", (o) => expect(juega("permisos", o).pasos()[1]).toBe(true));
  it("sin avanzar nada, el paso actual es el primero", () => expect(pasoActual(av("permisos"), av("permisos").prepara(), [])).toBe(0));
  it("sin la línea <?php no hay nada arreglado, y el resultado se lee bien", () => {
    const t = juega("error500", `sudo cp /var/backups/webs/panaderia-sol.es/2026-12-17/functions.php ${F}`, "true");
    t.sh(`sudo sed -i '1d' ${F}`);
    t.sh("curl -I https://panaderia-sol.es");
    expect(t.pasos().slice(2)).toEqual([false, false]);
    const r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: false });
    const u = juega("error500", `sudo sed -i '1d' ${F}`).revisa();
    expect(todo(u)).not.toContain("esc_html(");
    expect(u.resultado).toBe("La web abre, pero en lo alto enseña código en vez de ejecutarlo.");
  });
});

describe("5. which, como en Ubuntu", () => {
  const en = (l: string): [string, number] => { const m = servidorSano(), s = nuevaSesion(), r = ejecuta(m, s, l); return [r.trozos.map((x) => x.texto).join(""), s.salida]; };
  it("which cd no dice nada y devuelve 1", () => expect(en("which cd")).toEqual(["", 1]));
  it("con varios, da los que encuentra", () => expect(en("which nginx php curl ls cd")).toEqual(["/usr/sbin/nginx\n/usr/bin/php\n/usr/bin/curl\n/usr/bin/ls\n", 1]));
  it.each(["export", "help", "source", "umask", "ll"])("which %s tampoco encuentra nada", (x) => expect(en(`which ${x}`)).toEqual(["", 1]));
  it("lo que existe y no está simulado se sigue diciendo", () => expect(en("which htop")[0]).toContain("no lo incluye"));
});

describe("6. detalles de la terminal", () => {
  const sh = (l: string): string => ejecuta(servidorSano(), nuevaSesion(), l).trozos.map((x) => x.texto).join("");
  it("nginx -t usa un solo PID en cada ejecución", () => {
    const pids = [...sh("nginx -t").matchAll(/(\d+)#(\d+)/g)].flatMap((x) => [x[1], x[2]]);
    expect(pids).toHaveLength(4);
    expect(new Set(pids).size).toBe(1);
  });
  it("/tmp lleva la t final", () => {
    expect(sh("ls -ld /tmp")).toMatch(/^drwxrwxrwt /);
    expect(sh("stat -c %a /tmp")).toBe("1777\n");
  });
  it("y la t impide borrar lo de otros", () => {
    const m = servidorSano(), s = nuevaSesion();
    ejecuta(m, s, "sudo touch /tmp/de-root");
    expect(ejecuta(m, s, "rm -f /tmp/de-root").trozos[0]?.texto).toContain("Operación no permitida");
  });
});

describe("7. frases ambiguas", () => {
  it("rd6 no dice que en un hosting solo estén el 80 y el 443", () => { expect(CONCEPTOS.rd6!.trabajo).not.toContain("solo ves abiertos"); expect(CONCEPTOS.rd6!.trabajo).toContain("21"); });
  it("rd4 no se puede leer como 2 × 6", () => expect(CONCEPTOS.rd4!.ejemplo[0]![1]).not.toContain("2 por cada bit"));
});

describe("el PATH se explica antes de preguntarlo", () => {
  it.each(["lx0-08", "lx0-09"])("%s", (id) => { expect(comandosDeReto(RETO.get(id)!.reto)).toContain("op:path"); expect(explicacion("op:path")).not.toBeNull(); });
});

describe("funciones que no existen", () => {
  const con = (de: string, a: string) => juega("error500", `sudo sed -i -e "s/14:00.'$/14:00.';/;s/${de}/${a}/" ${F}`);
  it("esc_htm en lugar de esc_html da un 500, y el log lo dice", () => {
    const t = con("esc_html", "esc_htm");
    expect(t.sh(`php -l ${F}`)).toContain("No syntax errors");
    expect(t.sh("curl -I https://panaderia-sol.es")).toContain("500 Internal Server Error");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain(`PHP Fatal error:  Uncaught Error: Call to undefined function esc_htm() in ${F}:20`);
    expect(t.revisa()).toMatchObject({ bien: false });
  });
  it.each(["esc_html", "esc_attr", "wp_kses_post", "strtoupper", "mb_strtoupper", "ucfirst", "__", "wp_strip_all_tags", "sol_soporte", "wptexturize"])("%s existe", (f) => expect(con("esc_html", f).revisa()).toMatchObject({ bien: true }));
  it.each([
    "if ( function_exists( 'acf_x' ) ) { acf_x(); }", "if ( is_admin() ) { no_se_sabe(); }", "function sol_nadie_la_llama() { no_existe(); }", "class Sol { function a() { return no_existe(); } }",
    "add_action( 'admin_menu', function () { no_existe(); } );", "$f = 'strlen'; $f( 'a' );",
  ])("no se rechaza código que no llega a fallar: %s", (c) => expect(juega("error500", `sudo sed -i "s/14:00.'$/14:00.';/" ${F}`, `echo "${c.replaceAll("$", "\\$")}" | sudo tee -a ${F}`).revisa()).toMatchObject({ bien: true }));
  it.each(["no_existe();", "add_action( 'wp_head', function () { no_existe(); } );", "function sol_a() { no_existe(); } function sol_b() { sol_a(); } add_action( 'init', 'sol_b' );"])("sí, el que falla: %s", (c) => expect(juega("error500", `sudo sed -i "s/14:00.'$/14:00.';/" ${F}`, `echo "${c}" | sudo tee -a ${F}`).revisa()).toMatchObject({ bien: false }));
});
