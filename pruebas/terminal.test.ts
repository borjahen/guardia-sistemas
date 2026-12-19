import { describe, expect, it } from "vitest";
import { apuntaEvidencias, AVERIAS, hecha, pasosHechos } from "../src/terminal/averias";
import { explicacion } from "../src/motor/ensenanza";
import { completa, sugerencias } from "../src/terminal/completar";
import { guardaEditor } from "../src/terminal/comandos/texto";
import { nuevaSesion, type Maquina, type Sesion } from "../src/terminal/maquina";
import { ponRegistro } from "../src/terminal/dns";
import { revisaPhp } from "../src/terminal/php";
import { ejecuta, prompt } from "../src/terminal/shell";
import { archivoEn, en, servidorSano } from "../src/terminal/averias/servidor";
import { subeImagen, visita } from "../src/terminal/web";

const a = (id: string) => AVERIAS.find((x) => x.id === id)!;
const monta = (id?: string) => {
  const m: Maquina = id ? a(id).prepara() : servidorSano(), s: Sesion = nuevaSesion();
  let vistas: boolean[] = [];
  const todo = (linea: string) => {
    const r = ejecuta(m, s, linea);
    if (id) vistas = apuntaEvidencias(a(id), m, vistas, hecha(linea, s, r));
    return r;
  };
  return { m, s, todo, pasos: (): boolean[] => pasosHechos(a(id!), m, vistas), sh: (linea: string): string => todo(linea).trozos.map((t) => t.texto).join(""), sim: (linea: string): boolean => todo(linea).trozos.some((t) => t.canal === "sim") };
};
/** Edita un archivo pasando por el editor, con los permisos de quien lo abre. */
function edita(t: ReturnType<typeof monta>, orden: string, cambia: (x: string) => string): string | null {
  const e = t.todo(orden).efecto;
  if (e?.tipo !== "editor") throw new Error(`«${orden}» no ha abierto el editor`);
  return guardaEditor(t.m, e.usuario, e.ruta, cambia(e.texto));
}

const FUN = "/var/www/panaderia-sol.es/wp-content/themes/sol/functions.php";
const CONF = "/etc/nginx/sites-available/cafeteria-luz.es";
const BIEN = { bien: true, limpia: true };

describe("avería 1: error 500", () => {
  const revisa = (m: Maquina) => a("error500").revisa(m);

  it("empieza rota y el log lleva al archivo y a la línea", () => {
    const t = monta("error500");
    expect(revisa(t.m)).toMatchObject({ bien: false });
    expect(t.sh("curl -I https://panaderia-sol.es")).toContain("HTTP/1.1 500 Internal Server Error");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toMatch(/PHP Parse error: {2}syntax error, unexpected token "echo" in .*\/themes\/sol\/functions\.php on line 20"/);
    expect(t.sh(`php -l ${FUN}`)).toContain("on line 20");
  });
  it("camino 1: editar con sudo nano", () => {
    const t = monta("error500"), arregla = (x: string) => x.replace("las 14:00.'\n", "las 14:00.';\n");
    expect(edita(t, `nano ${FUN}`, arregla)).toBe("Permiso denegado");
    expect(revisa(t.m).bien).toBe(false);
    expect(edita(t, `sudo nano ${FUN}`, arregla)).toBeNull();
    expect(revisa(t.m)).toMatchObject({ ...BIEN, avisos: [] });
    expect(t.sh("curl -s https://panaderia-sol.es")).toContain("El 24 de diciembre cerramos a las 14:00.");
  });
  it("camino 2: restaurar la copia de ayer", () => {
    const t = monta("error500");
    t.sh(`sudo cp /var/backups/webs/panaderia-sol.es/2026-12-17/functions.php ${FUN}`);
    expect(revisa(t.m)).toMatchObject(BIEN);
    expect(revisa(t.m).avisos[0]).toContain("díselo al cliente");
    expect(en(t.m, FUN).dueno).toBe("www-data");
  });
  it("camino 3: sed, o quitar solo la función nueva", () => {
    const t = monta("error500");
    t.sh(`sudo sed -i "19s/$/;/" ${FUN}`);
    expect(revisa(t.m)).toMatchObject({ ...BIEN, avisos: [] });
    const u = monta("error500");
    u.sh(`sudo sed -i '17,22d' ${FUN}`);
    expect(revisa(u.m)).toMatchObject(BIEN);
  });
  it("vaciar o quitar el tema no se da por bueno", () => {
    const t = monta("error500");
    t.sh(`sudo rm ${FUN}`);
    expect(revisa(t.m)).toMatchObject({ bien: true, limpia: false });
    t.sh("sudo mv /var/www/panaderia-sol.es/wp-content/themes/sol /tmp/sol");
    expect(revisa(t.m)).toMatchObject({ bien: false });
  });
});

describe("avería 2: permisos", () => {
  const revisa = (m: Maquina) => a("permisos").revisa(m), WP = "cd /var/www/estudiomarea.es/wp-content";

  it("empieza rota: la web se ve, pero no se puede subir", () => {
    const t = monta("permisos");
    expect(visita(t.m, "estudiomarea.es").codigo).toBe(200);
    expect(revisa(t.m)).toMatchObject({ bien: false });
    expect(t.sh(`${WP} && ls -l`)).toMatch(/www-data www-data .* themes\ndrwxr-xr-x 3 root +root +.* uploads/);
    expect(t.sh("sudo -u www-data touch uploads/2026/12/prueba")).toContain("Permiso denegado");
  });
  it("camino 1: devolver el dueño con chown -R", () => {
    const t = monta("permisos");
    t.sh(WP);
    expect(t.sh("chown -R www-data:www-data uploads")).toContain("Operación no permitida");
    expect(t.sh("sudo chown -R www-data:www-data uploads")).toBe("");
    expect(revisa(t.m)).toMatchObject({ ...BIEN, avisos: [] });
  });
  it("camino 2: dar la carpeta al grupo", () => {
    const t = monta("permisos");
    t.sh(`${WP} && sudo chgrp -R www-data uploads && sudo chmod -R g+w uploads`);
    expect(revisa(t.m)).toMatchObject(BIEN);
  });
  it("camino 3: find -exec solo sobre lo que no es de www-data", () => {
    const t = monta("permisos");
    t.sh(`${WP}; sudo find . ! -user www-data -exec chown www-data:www-data {} +`);
    expect(revisa(t.m)).toMatchObject(BIEN);
  });
  it("sin -R no basta", () => {
    const t = monta("permisos");
    t.sh(`${WP} && sudo chown www-data:www-data uploads`);
    expect(revisa(t.m)).toMatchObject({ bien: false });
  });
  it("chmod 777 funciona, pero se señala como inseguro hasta que se corrige", () => {
    const t = monta("permisos");
    t.sh(`${WP} && sudo chmod -R 777 uploads`);
    const r = revisa(t.m);
    expect(r).toMatchObject({ bien: true, limpia: false });
    expect(r.avisos[0]).toContain("no es seguro");
    t.sh("sudo chown -R www-data:www-data uploads");
    expect(revisa(t.m).limpia).toBe(false);
    t.sh("sudo find uploads -type d -exec chmod 755 {} \\;");
    t.sh("sudo find uploads -type f -exec chmod 644 {} \\;");
    expect(revisa(t.m)).toMatchObject(BIEN);
  });
});

describe("avería 3: servicio caído", () => {
  const revisa = (m: Maquina) => a("servicio").revisa(m);

  it("systemctl, curl, journalctl, nginx -t, ss y ps cuentan lo mismo", () => {
    const t = monta("servicio");
    expect(t.sh("systemctl status nginx")).toContain("Active: failed (Result: exit-code)");
    expect(t.sh("curl -I https://cafeteria-luz.es")).toContain("curl: (7) Failed to connect to cafeteria-luz.es port 443");
    expect(t.sh("curl -I https://panaderia-sol.es")).toContain("curl: (7)");
    const error = 'directive "client_max_body_size" is not terminated by ";" in /etc/nginx/sites-enabled/cafeteria-luz.es:14';
    expect(t.sh("journalctl -u nginx -n 20")).toContain(error);
    expect(t.sh("sudo nginx -t")).toContain(error);
    expect(t.sh("cat /var/log/syslog")).toContain(error);
    expect(t.sh("sudo ss -tlpn")).not.toContain("nginx");
    expect(t.sh("pgrep -a nginx")).toBe("");
    expect(t.sh("sudo systemctl restart nginx")).toContain("Job for nginx.service failed");
    expect(revisa(t.m)).toMatchObject({ bien: false });
  });
  it("camino 1: corregir con nano y arrancar", () => {
    const t = monta("servicio");
    edita(t, `sudo nano ${CONF}`, (x) => x.replace("64M\n", "64M;\n"));
    expect(revisa(t.m)).toMatchObject({ bien: false });
    expect(t.sh("sudo nginx -t")).toContain("test is successful");
    t.sh("sudo systemctl start nginx");
    expect(revisa(t.m)).toMatchObject({ ...BIEN, avisos: [] });
    expect(t.sh("systemctl status nginx")).toContain("active (running)");
    expect(t.sh("curl -I https://cafeteria-luz.es")).toContain("200 OK");
    expect(t.sh("sudo ss -tlpn")).toContain("nginx");
  });
  it("camino 2: restaurar la copia y reiniciar con service", () => {
    const t = monta("servicio");
    t.sh(`sudo cp /var/backups/webs/cafeteria-luz.es/2026-12-17/nginx.conf ${CONF} && sudo service nginx restart`);
    expect(revisa(t.m)).toMatchObject(BIEN);
    expect(revisa(t.m).avisos[0]).toContain("64 MB");
  });
  it("quitar la web del cliente levanta nginx, pero no resuelve la avería", () => {
    const t = monta("servicio");
    t.sh("sudo rm /etc/nginx/sites-enabled/cafeteria-luz.es && sudo systemctl start nginx");
    expect(t.sh("systemctl is-active nginx")).toBe("active\n");
    expect(revisa(t.m)).toMatchObject({ bien: false });
  });
  it("una recarga con la configuración rota no tira el servicio", () => {
    const t = monta();
    t.sh(`sudo sed -i 's/32M;/32M/' ${CONF}`);
    expect(t.sh("sudo systemctl reload nginx")).toContain("failed");
    expect(t.sh("systemctl is-active nginx")).toBe("active\n");
    expect(visita(t.m, "cafeteria-luz.es").codigo).toBe(200);
  });
});

describe("en todas las averías", () => {
  it("cada comando de la solución se explica antes de empezar", () => {
    for (const x of AVERIAS) {
      for (const k of x.requiere) expect(explicacion(k), k).not.toBeNull();
      for (const s of x.solucion) if (!s.panel) expect(x.requiere, s.orden).toContain(s.orden.replace(/^sudo /, "").split(" ")[0]);
    }
  });
  it("se puede resolver con las fichas tocables: todo lo que hace falta está a un toque", () => {
    const t = monta("permisos"), comandos = ["sudo", "ls", "cd", ...a("permisos").requiere];
    for (const toques of [["cd", "/var/www/estudiomarea.es/", "wp-content/"], ["sudo", "chown", "-R", "www-data:www-data", "uploads/"]]) {
      let linea = "";
      for (const r of toques) {
        const s = sugerencias(t.m, t.s, linea, comandos, a("permisos").fichas).find((y) => y.rotulo === r);
        expect(s, `${linea} + ${r}`).toBeDefined();
        linea = s!.linea;
      }
      t.sh(linea);
    }
    expect(a("permisos").revisa(t.m)).toMatchObject(BIEN);
  });
  it("las pistas van de menos a más y no dan la línea de la solución", () => {
    for (const x of AVERIAS) for (const p of x.pasos) {
      expect(p.pistas.length, x.id).toBeGreaterThanOrEqual(3);
      for (const s of x.solucion.filter((y) => /sudo|\/var\/log|https/.test(y.orden))) for (const pista of p.pistas) expect(pista, x.id).not.toContain(s.orden);
    }
  });
  it("la solución de referencia funciona y completa los pasos", () => {
    const arreglos: Record<string, [string, (x: string) => string]> = { error500: ["las 14:00.'\n", (x) => x.replace("las 14:00.'\n", "las 14:00.';\n")], servicio: ["64M\n", (x) => x.replace("64M\n", "64M;\n")], permisos: ["", (x) => x], disco: ["", (x) => x.replace("'WP_DEBUG', true", "'WP_DEBUG', false")] };
    for (const x of AVERIAS) {
      const t = monta(x.id);
      for (const s of x.solucion) if (s.panel) ponRegistro(t.m.dns!, x.panel!, { tipo: "A", nombre: "@", valor: "203.0.113.20", ttl: 3600 }, t.m.dns!.zonas[x.panel!]!.find((r) => r.tipo === "A")!.id); else if (s.orden.includes("nano")) edita(t, s.orden, arreglos[x.id]![1]); else expect(t.sim(s.orden), s.orden).toBe(false);
      if (x.panel) t.m.ahora += 3600e3;
      expect(x.revisa(t.m), x.id).toMatchObject({ ...BIEN, avisos: x.id === "disco" ? [expect.stringContaining("error.log")] : [] });
      expect(t.pasos(), x.id).toEqual(x.pasos.map(() => true));
    }
  });
  it("al empezar no hay ningún paso hecho", () => {
    for (const x of AVERIAS) { expect(monta(x.id).pasos(), x.id).toEqual(x.pasos.map(() => false)); }
  });
  it("el servidor se puede guardar como JSON y seguir", () => {
    const t = monta("servicio"), m = JSON.parse(JSON.stringify(t.m)) as Maquina;
    expect(m).toEqual(t.m);
    expect(ejecuta(m, nuevaSesion(), "systemctl is-active nginx").trozos[0]!.texto).toBe("failed\n");
  });
});

describe("la shell", () => {
  it("distingue lo que no existe de lo que existe y no está incluido", () => {
    const t = monta();
    expect(t.todo("sistemctl status nginx").trozos).toEqual([{ canal: 2, texto: "sistemctl: orden no encontrada\n" }]);
    for (const l of ["htop", "awk '{print $1}' x", "sudo apt install htop", "ls --zero", "echo $(date)", "./copia.sh", "for x in a", "sleep 5 &", "curl https://example.com"]) if (l !== "./copia.sh") expect(t.sim(l), l).toBe(true);
    expect(t.sh("./copia.sh")).toContain("No existe el archivo o el directorio");
    expect(t.sh("htop")).toContain("existe en Linux, pero este simulador no lo incluye");
  });
  it("tuberías, redirecciones y encadenado", () => {
    const t = monta();
    expect(t.sh("cat /etc/passwd | grep nologin | wc -l")).toBe("2\n");
    t.sh("echo uno > a.txt; echo dos >> a.txt");
    expect(t.sh("cat a.txt")).toBe("uno\ndos\n");
    expect(t.sh("ls noexiste 2>/dev/null")).toBe("");
    expect(t.sh("ls noexiste > todo.txt 2>&1; cat todo.txt")).toContain("no se puede acceder");
    expect(t.sh("false && echo si || echo no")).toBe("no\n");
    expect(t.sh("echo x > /etc/prueba")).toBe("bash: /etc/prueba: Permiso denegado\n");
    expect(t.sh("sudo echo x > /etc/prueba")).toContain("Permiso denegado");
    expect(t.sh("echo x | sudo tee /etc/prueba; cat /etc/prueba")).toBe("x\nx\n");
  });
  it("comillas, variables, comodines y llaves", () => {
    const t = monta();
    expect(t.sh(`echo "$USER en $PWD" '$HOME'`)).toBe("admin en /home/admin $HOME\n");
    t.sh(`touch "dos palabras.txt" uno.log dos.log`);
    expect(t.sh("ls *.log")).toBe("dos.log  uno.log\n");
    expect(t.sh("echo '*.log' *.nada")).toBe("*.log *.nada\n");
    t.sh("cp uno.log{,.bak}");
    expect(t.sh("ls uno*")).toBe("uno.log  uno.log.bak\n");
    expect(t.sh("cat 'sin cerrar")).toContain("EOF inesperado");
  });
  it("los permisos se respetan también al entrar en carpetas", () => {
    const t = monta();
    expect(t.sh("cd /root")).toBe("bash: cd: /root: Permiso denegado\n");
    expect(t.sh("cat /var/www/panaderia-sol.es/wp-config.php")).toContain("Permiso denegado");
    expect(t.sh("sudo cat /var/www/panaderia-sol.es/wp-config.php")).toContain("DB_NAME");
    t.sh("sudo chmod 644 /var/www/estudiomarea.es/wp-content/uploads");
    expect(subeImagen(t.m, "estudiomarea.es").bien).toBe(false);
  });
  it("sudo -i cambia de usuario y exit vuelve", () => {
    const t = monta();
    t.sh("sudo -i");
    expect(prompt(t.m, t.s)).toBe("root@srv01:~#");
    t.sh("exit");
    expect(prompt(t.m, t.s)).toBe("admin@srv01:~$");
  });
  it("parar PHP da un 502 y parar MySQL, un 500", () => {
    const t = monta();
    t.sh("sudo systemctl stop php8.3-fpm");
    expect(t.sh("curl -sI https://panaderia-sol.es")).toContain("502 Bad Gateway");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain("php8.3-fpm.sock failed (2: No such file or directory)");
    t.sh("sudo systemctl start php8.3-fpm; sudo systemctl stop mysql");
    expect(t.sh("curl -s https://panaderia-sol.es")).toContain("conexión con la base de datos");
  });
  it("Tab completa comandos, rutas y servicios", () => {
    const { m, s } = monta();
    expect(completa(m, s, "journ").linea).toBe("journalctl ");
    expect(completa(m, s, "cat /var/log/ng").linea).toBe("cat /var/log/nginx/");
    expect(completa(m, s, "cat /var/log/nginx/").candidatos).toEqual(["access.log", "error.log"]);
    expect(completa(m, s, "sudo systemctl restart ngi").linea).toBe("sudo systemctl restart nginx ");
    expect(completa(m, s, "cat nada/").candidatos).toEqual([]);
  });
});

describe("PHP: mensajes contrastados con php -l 8.3", () => {
  it.each([
    ["<?php\n$x = 1\n$y = 2;", 'syntax error, unexpected variable "$y"', 3],
    ["<?php\nadd_action('x', 'y')\nadd_filter('z','w');", 'syntax error, unexpected identifier "add_filter"', 3],
    ["<?php\nfunction a(){\n foo();\n", "Unclosed '{' on line 2", 4],
    ["<?php\n}\n", "Unmatched '}'", 2],
    ["<?php\nfoo('a';", 'syntax error, unexpected token ";", expecting ")"', 2],
    ["<?php\nfoo 'a';", `syntax error, unexpected single-quoted string "a"`, 2],
  ])("%j", (codigo, mensaje, linea) => expect(revisaPhp(codigo)).toEqual({ mensaje, linea }));
  it("el código sano de las webs pasa", () => {
    const m = servidorSano();
    for (const f of ["index.php", "wp-config.php", "wp-content/themes/sol/functions.php"]) expect(revisaPhp(archivoEn(m, `/var/www/panaderia-sol.es/${f}`).texto), f).toBeNull();
  });
});

describe("arreglos de la revisión", () => {
  const sh = (...ls: string[]): string => { const t = monta(); return ls.map((l) => t.sh(l)).at(-1)!; };
  it("/etc/shadow es de root:shadow y admin no puede leerlo (C-09)", () => {
    expect(sh("ls -l /etc/shadow")).toMatch(/-rw-r----- 1 root shadow/);
    expect(sh("cat /etc/shadow")).toContain("Permiso denegado");
    expect(sh("sudo cat /etc/shadow")).toContain("root:");
  });
  it.each(["sudo kill 1", "sudo kill 811", "fgrep a b", "command -v php", "sudoedit /etc/hosts", "pstree", "xz a", "shopt", "[ -f x ]", "sudo !!", "!!", "!$", 'echo "!!"', "printf x", "nginx -V"])("«%s» existe en Linux: se dice que no está incluido (C-08, X-43, X-44)", (l) => {
    const t = monta();
    expect(t.todo(l).trozos.map((x) => x.canal)).toContain("sim");
    expect(t.sh(l)).not.toContain("orden no encontrada");
  });
  it("un ! normal no se confunde con el historial", () => expect(sh('echo "hola!" ! a')).toBe("hola! ! a\n"));
  it("ss -u no enseña TCP (X-29)", () => {
    expect(sh("ss -uln")).not.toMatch(/LISTEN|:80/);
    expect(sh("ss -tuln")).toContain(":80");
  });
  it("mv no sustituye una carpeta con contenido (X-13)", () => {
    const t = monta(), U = "/var/www/estudiomarea.es/wp-content/uploads";
    t.sh("sudo mkdir /tmp/2026");
    expect(t.sh(`sudo mv /tmp/2026 ${U}/`)).toContain("El directorio no está vacío");
    expect(t.sh(`ls ${U}/2026`)).toBe("11  12\n");
    t.sh("mkdir a b");
    expect(t.sh("mv a b/; ls b")).toBe("a\n");
  });
  it("2>&1 respeta el orden (X-30, G-10)", () => {
    const t = monta();
    expect(t.sh("ls /nada 2>&1 > uno")).toContain("no se puede acceder");
    expect(t.sh("cat uno")).toBe("");
    expect(t.sh("ls /nada > dos 2>&1")).toBe("");
    expect(t.sh("cat dos")).toContain("no se puede acceder");
    expect(t.sh("ls /nada 2>&1 | grep -c acceder")).toBe("1\n");
  });
  it("cd dentro de una tubería no cambia la sesión (X-30)", () => {
    const t = monta();
    t.sh("cd /tmp | cat");
    expect(t.sh("pwd")).toBe("/home/admin\n");
  });
  it("escribir en un enlace roto crea su destino (G-10)", () => {
    const t = monta();
    t.sh("ln -s /tmp/destino enlace; echo hola > enlace");
    expect(t.sh("ls -l enlace")).toContain("enlace -> /tmp/destino");
    expect(t.sh("cat /tmp/destino")).toBe("hola\n");
  });
  it("nginx -T vuelca lo que hay en el disco, con los archivos incluidos (G-08, X-44)", () => {
    const t = monta();
    t.sh("echo 'server { listen 8080; }' | sudo tee /etc/nginx/conf.d/extra.conf");
    const v = t.sh("sudo nginx -T");
    expect(v).toContain("# configuration file /etc/nginx/conf.d/extra.conf:");
    expect(v).toContain("SCRIPT_FILENAME");
  });
  it("opciones que antes se ignoraban (X-44)", () => {
    expect(sh("systemctl is-active --quiet nginx")).toBe("");
    expect(sh("pgrep worker")).toBe("");
    expect(sh("pgrep -f worker")).toBe("812\n813\n");
    expect(sh("pgrep -a nginx")).toContain("master process");
    expect(monta().todo("sudo nano +20 /etc/nginx/nginx.conf").efecto).toMatchObject({ tipo: "editor", linea: 20 });
    expect(sh("systemctl status nginx -n 1 2>&1")).not.toContain("5.service");
  });
  it("php-fpm, nginx -t sin sudo, el binario y el socket (C-15, C-16, X-42)", () => {
    expect(sh("systemctl status php8.3-fpm")).toContain("Main PID: 742 (php-fpm8.3)");
    expect(sh("nginx -t")).not.toContain("[alert]");
    expect(sh("ls -l /usr/bin/php")).toMatch(/^-rwxr-xr-x/);
    const t = monta();
    expect(t.sh("ls -l /run/php/php8.3-fpm.sock")).toMatch(/^srw-rw---- 1 www-data www-data/);
    t.sh("sudo systemctl stop php8.3-fpm");
    expect(t.sh("ls /run/php/php8.3-fpm.sock")).toContain("No existe");
    t.sh("sudo systemctl start php8.3-fpm");
    expect(visita(t.m, "panaderia-sol.es").codigo).toBe(200);
  });
  it("ssh.socket tiene su propio estado y mantiene abierto el 22 (X-21, G-18)", () => {
    const t = monta();
    expect(t.sh("systemctl status ssh.socket")).toMatch(/● ssh\.socket - .*\n.*ssh\.socket; enabled[\s\S]*Triggers: ● ssh\.service/);
    expect(t.sh("systemctl status ssh")).toContain("TriggeredBy: ● ssh.socket");
    expect(t.sh("sudo systemctl stop ssh")).toContain("its triggering units are still active");
    expect(t.sh("sudo ss -tlpn")).toContain(":22 ");
    t.sh("sudo systemctl stop ssh.socket");
    expect(t.sh("sudo ss -tlpn")).not.toContain(":22 ");
    expect(t.sh("systemctl status nada.socket")).toContain("Unit nada.socket could not be found");
  });
});
