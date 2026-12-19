import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { direcciones, ponRegistro, problema, quitaRegistro, type TipoDns } from "../src/terminal/dns";
import { AVERIAS, ponAlDia } from "../src/terminal/averias";
import { nuevaSesion, type Maquina } from "../src/terminal/maquina";
import { ejecuta } from "../src/terminal/shell";
import type { Carpeta } from "../src/terminal/vfs";
import { av, juega } from "./juega";

const CIERRA = { bien: true, limpia: true, avisos: [] as string[] };
const todo = (r: { resultado: string; avisos: string[] }): string => [r.resultado, ...r.avisos].join(" ");

describe("error 502", () => {
  const L = "https://cafeteria-luz.es", PHP = "php8.3-fpm";
  it("empieza rota, y terminal, log, servicios y web cuentan lo mismo", () => {
    const t = juega("error502");
    expect(t.revisa()).toMatchObject({ bien: false });
    for (const w of ["cafeteria-luz.es", "panaderia-sol.es", "estudiomarea.es"]) expect(t.sh(`curl -I https://${w}`)).toContain("HTTP/1.1 502 Bad Gateway\nServer: nginx");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toMatch(/\[crit\] (\d+)#\1: \*\d+ connect\(\) to unix:\/run\/php\/php8\.3-fpm\.sock failed \(2: No such file or directory\) while connecting to upstream/);
    expect(t.sh(`systemctl status ${PHP}`)).toBe("○ php8.3-fpm.service - The PHP 8.3 FastCGI Process Manager\n     Loaded: loaded (/usr/lib/systemd/system/php8.3-fpm.service; disabled; preset: enabled)\n     Active: inactive (dead)\n       Docs: man:php-fpm8.3(8)\n");
    expect(t.sh("systemctl is-active nginx")).toBe("active\n");
    expect(t.sh("ls /run/php/")).toBe("");
    expect(t.sh("ps aux")).not.toContain("php-fpm");
    expect(t.sh(`journalctl -b -u ${PHP}`)).toContain("No entries");
  });
  it.each([
    [["sudo systemctl start php8.3-fpm", "sudo systemctl enable php8.3-fpm"]], [["sudo systemctl enable --now php8.3-fpm"]],
    [["sudo systemctl enable php8.3-fpm", "sudo reboot"]], [["sudo -i", "systemctl restart php8.3-fpm.service; systemctl enable php8.3-fpm", "exit"]],
    [["sudo service php8.3-fpm start && sudo systemctl enable php8.3-fpm"]],
  ])("camino válido: %j", (ordenes) => { const t = juega("error502", ...ordenes); expect(t.revisa()).toMatchObject(CIERRA); expect(t.pasos().slice(2)).toEqual([true, true]); });
  it("solo con start, la web vuelve pero se avisa de que caerá, y cae", () => {
    const t = juega("error502", `sudo systemctl start ${PHP}`), r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: false });
    expect(todo(r)).toContain("volverá a caer la próxima vez que se reinicie");
    expect(t.pasos().slice(2)).toEqual([true, false]);
    t.sh("sudo reboot");
    expect(t.sh(`curl -I ${L}`)).toContain("502 Bad Gateway");
    expect(t.revisa()).toMatchObject({ bien: false });
  });
  it.each([["solo enable", "sudo systemctl enable php8.3-fpm"], ["reiniciar nginx", "sudo systemctl restart nginx"], ["reiniciar el servidor", "sudo reboot"], ["sin sudo", "systemctl start php8.3-fpm"]])("no basta con %s", (_, o) => expect(juega("error502", o).revisa()).toMatchObject({ bien: false }));
  it("arreglar PHP y dejar nginx sin arranque tampoco cierra", () => expect(todo(juega("error502", "sudo systemctl enable --now php8.3-fpm", "sudo systemctl disable nginx").revisa())).toContain("nginx está en marcha, pero no arrancará solo"));
});

describe("reiniciar el servidor", () => {
  it("sin sudo no se puede; con sudo se vuelve a entrar y lo suelto desaparece", () => {
    const t = juega("servicio", "touch /tmp/x", "cd /etc");
    expect(t.sh("reboot")).toContain("authentication required");
    t.sh("sudo reboot");
    expect(t.s.cwd).toBe("/home/admin");
    expect(t.sh("ls /tmp")).toBe("");
    expect(t.sh("uptime")).toContain("up 0 days");
    expect(t.sh("systemctl is-active nginx")).toBe("failed\n");
  });
});

describe("el dominio no lleva a la web", () => {
  const D = "panaderia-sol.es", NUEVA = "203.0.113.20", VIEJA = "198.51.100.24", HORA = 3600e3;
  const abre = (...ordenes: string[]) => {
    const t = juega("dominio", ...ordenes), dns = t.m.dns!, busca = (tipo: TipoDns, nombre = "@") => dns.zonas[D]!.find((r) => r.tipo === tipo && r.nombre === nombre)!;
    return { ...t, dns, busca,
      edita: (tipo: TipoDns, nombre: string, valor: string, ttl = 3600) => ponRegistro(dns, D, { tipo, nombre, valor, ttl }, busca(tipo, nombre).id),
      pon: (tipo: TipoDns, nombre: string, valor: string, ttl = 3600) => ponRegistro(dns, D, { tipo, nombre, valor, ttl }),
      quita: (tipo: TipoDns, nombre = "@") => quitaRegistro(dns, D, busca(tipo, nombre).id), espera: (ms = HORA) => { t.m.ahora += ms; } };
  };
  it("empieza apuntando al hosting antiguo, aunque la web funciona aquí", () => {
    const t = abre();
    for (const l of [`dig +short ${D}`, `host ${D}`, `nslookup ${D}`, `dig ${D}`, `dig +short www.${D}`]) expect(t.sh(l), l).toContain(VIEJA);
    expect(t.sh("hostname -I")).toContain(NUEVA);
    expect(t.sh(`curl -I https://${D}`)).toContain("200 OK\nServer: nginx");
    expect(t.sh(`curl -s --resolve ${D}:443:${VIEJA} https://${D}`)).toContain("horario de verano");
    expect(t.sh(`curl -s --resolve ${D}:443:${NUEVA} https://${D}`)).toContain("<h1>Panadería Sol</h1>");
    expect(t.pasos()).toEqual([true, true, true, false, false]);
    const r = t.revisa();
    expect(r).toMatchObject({ bien: false });
    expect(r.resultado).toContain("web antigua");
  });
  it("el TTL se nota: el servidor del dominio ya da la nueva y el DNS local, no, hasta que pasa el tiempo", () => {
    const t = abre();
    expect(t.edita("A", "@", NUEVA)).toBeNull();
    expect(t.sh(`dig +short @ns1.dominios.example ${D}`)).toBe(`${NUEVA}\n`);
    expect(t.sh(`dig +short ${D}`)).toBe(`${VIEJA}\n`);
    const ttl = (): number => Number(/\t(\d+)\tIN\tA/.exec(t.sh(`dig ${D}`))![1]), antes = ttl();
    expect(antes).toBeLessThan(3600 - 14 * 60 + 1);
    expect(ttl()).toBe(antes - 7);
    const r = t.revisa();
    expect(r).toMatchObject({ bien: false });
    expect(todo(r)).toMatch(/todavía recuerda la dirección anterior.*dentro de 4\d minutos/);
    t.espera();
    expect(t.sh(`dig +short www.${D}`)).toBe(`${D}.\n${NUEVA}\n`);
    expect(t.revisa()).toMatchObject(CIERRA);
    expect(t.pasos().slice(3)).toEqual([true, true]);
  });
  it("camino 2: borrar el registro y crear otro", () => { const t = abre(); t.quita("A"); expect(t.pon("A", "@", NUEVA)).toBeNull(); t.espera(); expect(t.revisa()).toMatchObject(CIERRA); });
  it("camino 3: bajar antes el TTL", () => { const t = abre(); t.edita("A", "@", VIEJA, 300); t.espera(); t.sh(`dig ${D}`); t.edita("A", "@", NUEVA, 300); t.espera(301e3); expect(t.revisa()).toMatchObject(CIERRA); });
  it("camino 4: www con su propio registro A", () => { const t = abre(); t.edita("A", "@", NUEVA); t.quita("CNAME", "www"); t.pon("A", "www", NUEVA); t.espera(); expect(t.revisa()).toMatchObject(CIERRA); });
  it.each<[string, (t: ReturnType<typeof abre>) => void, RegExp]>([
    ["borrar el MX", (t) => { t.edita("A", "@", NUEVA); t.quita("MX"); }, /ha dejado de recibir correo/],
    ["cambiar el MX", (t) => { t.edita("A", "@", NUEVA); t.edita("MX", "@", "panaderia-sol.es"); }, /correo del cliente ya no llega/],
    ["añadir otro MX", (t) => { t.edita("A", "@", NUEVA); t.pon("MX", "@", "srv01.panaderia-sol.es"); }, /MX ha cambiado/],
    ["borrar www", (t) => { t.edita("A", "@", NUEVA); t.quita("CNAME", "www"); }, /www\.panaderia-sol\.es no lleva a ningún sitio/],
    ["dejar los dos A", (t) => { t.pon("A", "@", NUEVA); }, /varios registros A/],
    ["poner la IP privada", (t) => { t.edita("A", "@", "10.0.0.5"); }, /10\.0\.0\.5/],
    ["borrar el A y nada más", (t) => { t.quita("A"); }, /sin registro A/],
    ["tocar /etc/hosts", (t) => { t.sh(`echo '${NUEVA} ${D}' | sudo tee -a /etc/hosts`); }, /sigue diciendo/],
    ["parar nginx", (t) => { t.edita("A", "@", NUEVA); t.sh("sudo systemctl stop nginx"); }, /parado/],
  ])("no se cierra al %s", (_, haz, dice) => {
    const t = abre();
    haz(t);
    for (let i = 0; i < 2; i++) { const r = t.revisa(); expect(r.limpia).toBe(false); if (i) expect(todo(r)).toMatch(dice); t.espera(); }
  });
  it("el MX se puede recuperar mirando la lista de cambios", () => {
    const t = abre();
    t.quita("MX"); t.edita("A", "@", NUEVA); t.espera();
    expect(t.dns.cambios.join()).toContain("Borrado: MX @ → 10 mx.correo.example");
    t.pon("MX", "@", "mx.correo.example");
    expect(t.revisa()).toMatchObject(CIERRA);
  });
  it.each<[TipoDns, string, string, RegExp]>([["A", "x", "300.1.1.1", /cuatro números/], ["A", "x", "hola", /cuatro números/], ["MX", "@", NUEVA, /un nombre, no una IP/], ["CNAME", "@", "otro.es", /no puede ser un CNAME/], ["CNAME", "www", "otro.es", /no puede convivir/], ["A", "www", NUEVA, /no puede convivir/], ["A", "@", VIEJA, /ya existe/], ["A", "a b", NUEVA, /El nombre es/]])("el panel no admite %s %s → %s", (tipo, nombre, valor, dice) => expect(problema(abre().dns, D, { tipo, nombre, valor, ttl: 3600 })).toMatch(dice));
  it("el panel entiende el nombre escrito entero y con punto final", () => { const t = abre(); expect(ponRegistro(t.dns, D, { tipo: "A", nombre: `${D}.`, valor: ` ${NUEVA} `, ttl: 3600 }, t.busca("A").id)).toBeNull(); expect(direcciones(t.m, D, true)).toEqual([NUEVA]); });
  it("un nombre que no está en el dominio no existe, y lo de fuera se dice que no está incluido", () => {
    const t = abre();
    expect(t.sh(`host tienda.${D}`)).toBe(`Host tienda.${D} not found: 3(NXDOMAIN)\n`);
    expect(t.sh(`dig +short ${D} MX`)).toBe("10 mx.correo.example.\n");
    expect(t.sh("dig +short example.com")).toContain("solo conoce los dominios de los clientes");
  });
});

describe("disco lleno", () => {
  const R = "/var/www/estudiomarea.es", LOG = `${R}/wp-content/debug.log`, GAL = `${R}/wp-content/plugins/galeria-marea/galeria-marea.php`;
  const VACIA = `sudo truncate -s 0 ${LOG}`, CAUSA = `sudo sed -i "s/'WP_DEBUG', true/'WP_DEBUG', false/" ${R}/wp-config.php`;
  /** Quitar la depuración cierra, pero el plugin sigue dando avisos en otro registro. */
  const CON_NOTA = { bien: true, limpia: true, avisos: [expect.stringMatching(/siguen llegando a .*error\.log/)] };
  const uso = (t: ReturnType<typeof juega>): number => Number(/(\d+)% \/$/m.exec(t.sh("df -h /"))![1]);
  it("empieza como un WordPress sin espacio de verdad: la portada abre y lo que escribe falla", () => {
    const t = juega("disco");
    expect(t.sh("curl -I https://estudiomarea.es")).toContain("200 OK");
    const r = t.revisa();
    expect(r).toMatchObject({ bien: false });
    expect(r.resultado).toContain("El servidor no puede procesar la imagen");
    const log = t.sh("cat /var/log/nginx/error.log");
    expect(log).toMatch(/\[crit\] .*pwrite\(\) "\/var\/lib\/nginx\/body\/\d{10}" failed \(28: No space left on device\).*POST \/wp-admin\/async-upload\.php/);
    expect(log).toMatch(/\[error\] .*upstream timed out \(110: Connection timed out\) while reading response header from upstream.*POST \/wp-login\.php/);
    expect(t.sh("df -h /")).toMatch(/40G +38G +0 100% \//);
    expect(t.sh("echo hola > x")).toBe("bash: echo: error de escritura: No queda espacio en el dispositivo\n");
    expect(t.sh("ls -l x")).toContain(" 0 ");
    expect(t.sh("mkdir k")).toContain("No queda espacio en el dispositivo");
    expect(t.sh("sudo sh -c 'echo hola > /root/x'; sudo cat /root/x")).toBe("hola\n");
  });
  it("df, du y ls cuentan lo mismo", () => {
    const t = juega("disco"), kib = (l: string): number => Number(t.sh(l).trim().split("\n").at(-1)!.split("\t")[0]);
    const usados = Number(/\/dev\/sda1 +\d+ +(\d+)/.exec(t.sh("df"))![1]);
    expect(kib("sudo du -s / 2>/dev/null") - kib("sudo du -sc /run /dev")).toBeGreaterThan(usados - 16);
    expect(kib("sudo du -s /") - usados).toBeLessThan(16);
    expect(t.sh("du -sh /var/www/* | sort -h | tail -n 1")).toBe("30G\t/var/www/estudiomarea.es\n");
    expect(t.sh(`ls -lh ${R}/wp-content`)).toMatch(/www-data www-data +30G .* debug\.log/);
    expect(t.sh(`sudo find / -size +1G -type f`)).toBe(`/swap.img\n${LOG}\n`.split("\n").sort().join("\n").trimStart() + "\n");
  });
  it.each([
    [[VACIA, CAUSA]], [[CAUSA, VACIA]], [[`sudo sh -c '> ${LOG}'`, CAUSA]], [[`sudo cp /dev/null ${LOG}`, CAUSA]], [[`echo -n | sudo tee ${LOG}`, CAUSA]],
    [[`tail -n 20 ${LOG} > /run/lock-no 2>/dev/null; sudo rm ${LOG}`, "kill 18942", CAUSA]], [["pkill tail", `sudo rm ${LOG}`, CAUSA]], [[`sudo rm ${LOG}`, CAUSA, "sudo reboot"]],
    [["sudo find /var/www -name debug.log -delete", "sudo kill -9 18942", `sudo sed -i '/WP_DEBUG_LOG/d' ${R}/wp-config.php`]],
    [[VACIA, `sudo sed -i "s/'WP_DEBUG_LOG', true/'WP_DEBUG_LOG', false/" ${R}/wp-config.php`]], [[VACIA, `sudo sed -i "s/^define( 'WP_DEBUG/# &/" ${R}/wp-config.php`]],
  ])("camino válido: %j", (ordenes) => { const t = juega("disco", ...ordenes); expect(t.revisa()).toMatchObject(CON_NOTA); expect(t.pasos().slice(2)).toEqual([true, true]); expect(uso(t)).toBeLessThan(30); });
  it("corregir el plugin también quita la causa, con una nota sobre la depuración", () => {
    const t = juega("disco", VACIA, `sudo sed -i "s/\\['orden'\\]/['orden'] ?? ''/" ${GAL}`), r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: true });
    expect(todo(r)).toContain("la depuración sigue activada");
  });
  it.each<[string, string[], RegExp]>([
    ["vaciar sin quitar la causa", [VACIA], /la causa sigue ahí: WordPress apunta \d+ KB/],
    ["mandar el registro a otro archivo", [VACIA, `sudo sed -i "s#'WP_DEBUG_LOG', true#'WP_DEBUG_LOG', '/var/tmp/wp.log'#" ${R}/wp-config.php`], /la causa sigue ahí.*wp\.log/],
    ["quitar solo WP_DEBUG_DISPLAY y el registro", [VACIA, `sudo sed -i "/WP_DEBUG_LOG/d;/WP_DEBUG_DISPLAY/d" ${R}/wp-config.php`], /a la vista de los visitantes/],
    ["borrar las fotos", [VACIA, CAUSA, `sudo rm -r ${R}/wp-content/uploads/2026/11`], /desaparecido fotos/],
    ["borrar la base de datos", [VACIA, CAUSA, "sudo rm -rf /var/lib/mysql/marea_wp"], /no puede conectar con su base de datos/],
    ["borrar la base de datos de otro", [VACIA, CAUSA, "sudo rm -rf /var/lib/mysql/sol_wp"], /panaderia-sol\.es/],
    ["borrar los registros de otros", [VACIA, CAUSA, "sudo rm /var/log/mysql/error.log"], /\/var\/log\/mysql\/error\.log/],
    ["vaciar los registros de nginx", [VACIA, CAUSA, "sudo truncate -s 0 /var/log/nginx/access.log"], /vaciado algo que no tenía nada que ver.*access\.log/],
    ["borrar las copias", [VACIA, CAUSA, "sudo rm -r /var/backups/webs/estudiomarea.es"], /\/var\/backups\/webs/],
    ["borrar el plugin del cliente", [VACIA, `sudo rm -r ${R}/wp-content/plugins/galeria-marea`], /galeria-marea/],
  ])("no se cierra: %s", (_, ordenes, dice) => { const r = juega("disco", ...ordenes).revisa(); expect(r.limpia).toBe(false); expect(todo(r)).toMatch(dice); });
  it.each([["quitar solo la causa", [CAUSA]], ["borrar los registros de nginx", ["sudo rm /var/log/nginx/access.log", CAUSA]], ["reiniciar", ["sudo reboot", CAUSA]], ["mover el archivo a otra carpeta", [`sudo mv ${LOG} /root/`, CAUSA]]])("sigue lleno tras %s", (_, ordenes) => {
    const t = juega("disco", ...ordenes);
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(uso(t)).toBe(100);
  });
  it("un archivo borrado que alguien tiene abierto no devuelve el espacio, y se dice", () => {
    const t = juega("disco", CAUSA, `sudo rm ${LOG}`);
    expect(t.sh(`ls ${LOG}`)).toContain("No existe");
    expect(uso(t)).toBe(100);
    expect(todo(t.revisa())).toMatch(/Has borrado .*debug\.log, pero ocupa lo mismo.*lsof \+L1/);
    expect(t.sh("lsof +L1")).toMatch(/^tail +18942 admin .* 0 +\d+ \/var\/www\/estudiomarea\.es\/wp-content\/debug\.log \(deleted\)$/m);
    t.sh("kill 18942");
    expect(uso(t)).toBeLessThan(30);
    expect(t.sh("ps aux")).not.toContain("tail -f");
    expect(t.revisa()).toMatchObject(CON_NOTA);
  });
  it("con los registros de nginx pasa igual: hasta que los reabre, escribe en el borrado", () => {
    const t = juega("disco", VACIA, "sudo rm /var/log/nginx/access.log", "curl -I https://estudiomarea.es");
    expect(t.sh("ls /var/log/nginx")).toBe("error.log\n");
    expect(t.sh("sudo lsof +L1")).toContain("access.log (deleted)");
    t.sh("sudo systemctl reload nginx; curl -I https://estudiomarea.es");
    expect(t.sh("sudo lsof +L1")).toBe("");
    expect(t.sh("wc -l < /var/log/nginx/access.log")).toBe("1\n");
  });
  it("guardar con el disco lleno pierde lo que no cabe, como de verdad", () => {
    const t = juega("disco");
    expect(t.sh("ls -l /usr/bin /usr/bin/ > notas.txt")).toContain("ls: error de escritura: No queda espacio en el dispositivo\n");
    const largo = Number(t.sh("wc -c < notas.txt"));
    expect(largo).toBeLessThanOrEqual(4096);
    expect(t.sh("cp /var/log/nginx/access.log copia")).toContain("No queda espacio");
  });
});

describe("las partidas de la versión publicada", () => {
  it.each(["error500", "permisos", "servicio"])("%s: un servidor guardado antes se pone al día y se puede terminar", (id) => {
    const t = juega(id, "touch ~/mia"), m = t.m;
    // Lo que no tenía la versión anterior.
    for (const k of ["disco", "dns", "abiertos", "borrados", "sueltos"] as const) delete m[k];
    const raiz = m.raiz.hijos, v = raiz.var as Carpeta, u = raiz.usr as Carpeta;
    delete raiz["swap.img"]; delete v.hijos.cache; delete u.hijos.lib;
    (v.hijos.lib as Carpeta).hijos = {}; delete (v.hijos.log as Carpeta).hijos.journal; delete (v.hijos.log as Carpeta).hijos.mysql;
    for (const p of ["dig", "lsof", "truncate"]) delete (u.hijos.bin as Carpeta).hijos[p];
    raiz.tmp!.modo = 0o777;
    delete (raiz.etc as Carpeta).hijos["resolv.conf"];
    const n = ponAlDia(JSON.parse(JSON.stringify(m)) as Maquina), s = nuevaSesion(), sh = (l: string): string => ejecuta(n, s, l).trozos.map((x) => x.texto).join("");
    for (const l of { error500: ["sudo cp /var/backups/webs/panaderia-sol.es/2026-12-17/functions.php /var/www/panaderia-sol.es/wp-content/themes/sol/functions.php"], permisos: ["sudo chown -R www-data:www-data /var/www/estudiomarea.es/wp-content/uploads"], servicio: ["sudo cp /var/backups/webs/cafeteria-luz.es/2026-12-17/nginx.conf /etc/nginx/sites-available/cafeteria-luz.es", "sudo systemctl start nginx"] }[id]!) sh(l);
    expect(av(id).revisa(n)).toMatchObject({ bien: true, limpia: true });
    expect(sh("ls ~; which dig; ls -ld /tmp; df -h /; dig +short panaderia-sol.es")).toMatch(/mia\s+notas\.txt\n\/usr\/bin\/dig\ndrwxrwxrwt[\s\S]+22% \/\n203\.0\.113\.20/);
  });
});

describe("la sala conoce todas las averías", () => {
  it("el total y las partidas que se buscan al recargar", () => {
    expect(readFileSync("src/pantallas/inicio.ts", "utf8")).toContain(`AVERIAS_TOTAL = ${AVERIAS.length};`);
    for (const a of AVERIAS) expect(readFileSync("src/main.ts", "utf8")).toContain(`".${a.id}"`);
  });
  it("los comandos y los conceptos nuevos se abren desde el paso en que hacen falta", () => {
    const de = (id: string): string[] => av(id).pasos.flatMap((p) => p.comandos);
    expect(de("error502")).toEqual(expect.arrayContaining(["op:502", "op:socket", "op:arranque"]));
    expect(de("dominio")).toEqual(expect.arrayContaining(["dig", "hostname", "op:registro-a", "op:cname", "op:mx", "op:ttl"]));
    expect(de("disco")).toEqual(expect.arrayContaining(["df", "du", "truncate", "lsof", "kill", "op:depuracion"]));
  });
});
