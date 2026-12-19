import { describe, expect, it } from "vitest";
import { AVERIAS } from "../src/terminal/averias";
import { archivoEn } from "../src/terminal/averias/servidor";
import { completa, sugerencias } from "../src/terminal/completar";
import { ponRegistro } from "../src/terminal/dns";
import { COMANDOS } from "../src/terminal/comandos";
import { explicacion } from "../src/motor/ensenanza";
import { revisaPhp } from "../src/terminal/php";
import { arch } from "../src/terminal/averias/servidor";
import { coloca, creaCarpeta, existe } from "../src/terminal/vfs";
import { juega } from "./juega";

/** Hallazgos de la segunda revisión. */
const WEB = "https://panaderia-sol.es", TEMA = "/var/www/panaderia-sol.es/wp-content/themes/sol", F = `${TEMA}/functions.php`, R = "/var/www/estudiomarea.es";
const AVISO = "El 24 de diciembre cerramos a las 14:00.";
const todo = (r: { resultado: string; avisos: string[] }): string => [r.resultado, ...r.avisos].join(" ");
const BIEN = { bien: true, limpia: true };

/** Error 500 con la función del aviso cambiada por otro código, y lo que venga detrás. */
function con(funcion: string, gancho = "add_action( 'wp_body_open', 'sol_aviso_navidad' );") {
  const t = juega("error500"), f = archivoEn(t.m, F);
  f.texto = `${f.texto.slice(0, f.texto.indexOf("// Aviso de Navidad."))}${funcion}\n${gancho}\n`;
  return { ...t, pon: (ruta: string, texto: string) => { if (!existe(t.m, "root", `${TEMA}/inc`)) creaCarpeta(t.m, "www-data", `${TEMA}/inc`, t.m.ahora); coloca(t.m, "www-data", ruta, { ...arch(texto), dueno: "www-data", grupo: "www-data" }, t.m.ahora); } };
}
const fn = (cuerpo: string): string => `function sol_aviso_navidad() {\n    ${cuerpo}\n}`;
const BUENA = fn(`$texto = '${AVISO}';\n    echo '<p class="aviso">' . esc_html( $texto ) . '</p>';`);

describe("O-01: el DNS del servidor es el del proveedor", () => {
  it("resolv.conf, dig, host y nslookup cuentan lo mismo, y no es 127.0.0.53", () => {
    const t = juega("dominio"), ip = /^nameserver (\S+)$/m.exec(t.sh("cat /etc/resolv.conf"))![1]!;
    expect(ip).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$/);
    expect(t.sh("dig panaderia-sol.es")).toContain(`;; SERVER: ${ip}#53(${ip}) (UDP)`);
    expect(t.sh("nslookup panaderia-sol.es")).toContain(`Server:\t\t${ip}\nAddress:\t${ip}#53`);
    expect(t.sh(`dig +short @${ip} panaderia-sol.es`)).toBe("198.51.100.24\n");
    expect(t.sh("host panaderia-sol.es")).toContain("198.51.100.24");
    expect(t.sh("grep panaderia /etc/hosts")).toContain("127.0.0.1 panaderia-sol.es");
    expect(t.sh("dig @127.0.0.53 panaderia-sol.es")).toContain("simulador");
  });
  it("se explica que en muchos Ubuntu contesta 127.0.0.53, que sí mira /etc/hosts, y cómo evitarlo", () => {
    expect(AVERIAS.find((a) => a.id === "dominio")!.pasos.flatMap((p) => p.pistas).join(" ")).toMatch(/127\.0\.0\.53.*\/etc\/hosts.*@ns1/);
    expect(explicacion("dig")!.mirar).toMatch(/127\.0\.0\.53.*\/etc\/hosts/);
  });
});

describe("O-02: sin debug.log, los avisos del plugin siguen llegando a error.log", () => {
  const VACIA = `sudo truncate -s 0 ${R}/wp-content/debug.log`;
  it.each([["WP_DEBUG en false", "s/'WP_DEBUG', true/'WP_DEBUG', false/"], ["WP_DEBUG_LOG en false", "s/'WP_DEBUG_LOG', true/'WP_DEBUG_LOG', false/"]])("%s: se cierra, con una nota, y los avisos se ven", (_, sed) => {
    const t = juega("disco", VACIA, `sudo sed -i "${sed}" ${R}/wp-config.php`, "curl -I https://estudiomarea.es");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toMatch(/\[error\] .*FastCGI sent in stderr: "; PHP message: PHP Warning: {2}Undefined array key "orden" in .*galeria-marea\.php on line 14" while reading upstream/);
    expect(t.sh("ls -l " + R + "/wp-content/debug.log")).toContain(" 0 ");
    for (let i = 0; i < 12; i++) t.sh("curl -I https://estudiomarea.es");
    const r = t.revisa();
    expect(r).toMatchObject(BIEN);
    expect(todo(r)).toMatch(/siguen llegando a \/var\/log\/nginx\/error\.log.*corregir el plugin/);
    expect(t.sh("df -h /")).toMatch(/2\d% \/$/m);
    expect(t.pasos().slice(2)).toEqual([true, true]);
  });
  it("con el plugin corregido y la depuración quitada no hay nota ni avisos", () => {
    const t = juega("disco", VACIA, `sudo sed -i "s/'WP_DEBUG', true/'WP_DEBUG', false/" ${R}/wp-config.php`, `sudo sed -i "s/\\['orden'\\]/['orden'] ?? ''/" ${R}/wp-content/plugins/galeria-marea/galeria-marea.php`, "curl -I https://estudiomarea.es");
    expect(t.revisa()).toMatchObject({ ...BIEN, avisos: [] });
    expect(t.sh("cat /var/log/nginx/error.log")).not.toContain("PHP Warning");
  });
  it("los textos no dicen que no se apunte nada", () => {
    const a = AVERIAS.find((x) => x.id === "disco")!, t = JSON.stringify([a.pasos, a.solucion, a.porque, a.alternativas, explicacion("op:depuracion")]);
    expect(t).not.toMatch(/no se apunta nada|deja de apuntar/);
    expect(t).toContain("error.log");
  });
});

describe("O-03 y O-04: las formas habituales de pintar el aviso", () => {
  it.each<[string, string]>([
    ["HTML dentro de la función", `$texto = '${AVISO}';\n    ?>\n    <p class="aviso"><?php echo esc_html( $texto ); ?></p>\n    <?php`],
    ["con <?=", `$texto = '${AVISO}'; ?><p class="aviso"><?= esc_html( $texto ) ?></p><?php`],
    ["HTML sin PHP", `?>\n    <p class="aviso">${AVISO}</p>\n    <?php`],
    ["otra variable", `$mensaje = '${AVISO}';\n    echo '<p class="aviso">' . esc_html( $mensaje ) . '</p>';`],
    ["sin variable", `echo '<p class="aviso">${AVISO}</p>';`],
    ["traducible", `echo '<p class="aviso">' . esc_html( __( '${AVISO}', 'sol' ) ) . '</p>';`],
    ["comillas dobles", `$t = '${AVISO}';\n    echo "<p class=\\"aviso\\">$t</p>";`],
    ["heredoc", `echo <<<HTML\n    <p class="aviso">${AVISO}</p>\n    HTML;`],
    ["a trozos", `$a = 'El 24 de diciembre ';\n    $a .= 'cerramos a las 14:00.';\n    echo '<p>', $a, '</p>';`],
    ["esc_html_e", `echo '<p>'; esc_html_e( '${AVISO}', 'sol' ); echo '</p>';`],
  ])("%s", (_, cuerpo) => {
    const t = con(fn(cuerpo));
    expect(t.sh(`php -l ${F}`)).toContain("No syntax errors");
    const html = t.sh(`curl -s ${WEB}`);
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html.replace(/\s+/g, " ")).toContain(AVISO);
    expect(t.revisa()).toMatchObject({ ...BIEN, resultado: `La web abre y enseña el aviso: «${AVISO}»`, avisos: [] });
    expect(t.pasos().slice(2)).toEqual([true, true]);
  });
  it.each<[string, string, string?]>([
    ["una función anónima", "", `add_action( 'wp_body_open', function () { echo '<p>${AVISO}</p>'; } );`],
    ["en el pie", BUENA, "add_action( 'wp_footer', 'sol_aviso_navidad' );"],
    ["con condición", fn(`if ( is_front_page() ) { echo '<p>${AVISO}</p>'; }`)],
    ["con printf", fn(`printf( '<p>%s</p>', esc_html( '${AVISO}' ) );`)],
    ["con una opción", fn("echo get_option( 'sol_aviso' );")],
    ["en una clase", `class Sol_Aviso { public function __construct() { add_action( 'wp_body_open', array( $this, 'pinta' ) ); } public function pinta() { echo '<p>${AVISO}</p>'; } }\nnew Sol_Aviso();`, ""],
    ["con una plantilla", fn("get_template_part( 'aviso' );")],
  ])("%s: se acepta sin afirmar que el aviso ya no sale", (_, f, gancho) => {
    const r = con(f, gancho).revisa();
    expect(r).toMatchObject(BIEN);
    expect(todo(r)).not.toMatch(/ya no sale/);
  });
  it("si no queda ninguna función enganchada, sí se dice", () => expect(todo(con("", "").revisa())).toContain("El aviso de Navidad ya no sale"));
  it("HTML fuera de toda función sale por encima de la página, y se explica como lo que es", () => {
    const t = con(`?>\n<p class="aviso">${AVISO}</p>\n<?php`, "");
    expect(t.sh(`curl -s ${WEB}`)).toMatch(/^<p class="aviso">/);
    const r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: false });
    expect(todo(r)).toMatch(/fuera de una función/);
    expect(todo(r)).not.toMatch(/no está leyendo/);
  });
});

describe("O-05: lo que en PHP 8 tira la web, solo cuando es seguro", () => {
  it("una función pegada dos veces", () => {
    const t = con(`${BUENA}\n${BUENA}`), dice = `Cannot redeclare sol_aviso_navidad() (previously declared in ${F}:`;
    expect(t.sh(`php -l ${F}`)).toMatch(/PHP Fatal error: {2}Cannot redeclare sol_aviso_navidad\(\) \(previously declared in .*functions\.php:\d+\) in .*functions\.php on line \d+\nErrors parsing/);
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain(dice);
  });
  it.each(["echo '<p>' + esc_html( 'a' ) + '</p>';", "$t = 'a'; echo $t + '</p>';"])("textos unidos con +: %s", (c) => {
    const t = con(fn(c));
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain("PHP Fatal error:  Uncaught TypeError: Unsupported operand types: string + string in");
  });
  it.each([
    "echo '5' + 1;", "echo ' 5 euros' + 1;", "echo '.5' + 1;", "if ( wp_is_mobile() ) { echo 'a' + 'b'; }", "$a = array( 1 ) + array( 2 ); echo 'x';", "$n = get_option( 'n' ) + 1; echo $n;", "try { echo 'a' + 'b'; } catch ( TypeError $e ) { echo 'x'; }",
    "if ( wp_is_mobile() ) { return; } echo 'a' + 'b';", "if ( ! function_exists( 'sol_x' ) ) { function sol_x() {} } if ( ! function_exists( 'sol_x' ) ) { function sol_x() {} } echo 'x';",
  ])("no se rechaza: %s", (c) => expect(con(fn(c)).revisa()).toMatchObject(BIEN));
  it("dos funciones iguales en ramas distintas tampoco", () => expect(con(`if ( is_rtl() ) { function sol_y() {} } else { function sol_y() {} }\n${BUENA}`).revisa()).toMatchObject(BIEN));
});

describe("O-06: arreglos del plugin que no dejan ningún aviso", () => {
  const PLUGIN = `${R}/wp-content/plugins/galeria-marea/galeria-marea.php`;
  const con2 = (cambia: (x: string) => string) => { const t = juega("disco", `sudo truncate -s 0 ${R}/wp-content/debug.log`), f = archivoEn(t.m, PLUGIN), antes = f.texto; f.texto = cambia(antes); expect(f.texto).not.toBe(antes); return t; };
  const alPrincipio = (l: string) => (x: string): string => x.replace("    $fotos = array();", `    ${l}\n    $fotos = array();`);
  it.each<[string, (x: string) => string]>([
    ["asignar antes", alPrincipio("$_GET['orden'] = $_GET['orden'] ?? '';")], ["asignar con ??=", alPrincipio("$_GET['orden'] ??= '';")], ["callarlo con @", (x) => x.replace("$_GET['orden'] )", "@$_GET['orden'] )")],
    ["isset y salir", alPrincipio("if ( ! isset( $_GET['orden'] ) ) { return; }")], ["isset con ?:", (x) => x.replace("$_GET['orden'] )", "isset( $_GET['orden'] ) ? $_GET['orden'] : '' )")],
    ["filter_input", (x) => x.replace("$_GET['orden']", "filter_input( INPUT_GET, 'orden' )")], ["wp_parse_args sobre todo $_GET", alPrincipio("$_GET = wp_parse_args( $_GET, array( 'orden' => '' ) );")], ["en una variable con ??", (x) => alPrincipio("$orden = $_GET['orden'] ?? '';")(x).replace("$i, $_GET['orden'] )", "$i, $orden )")],
    ["solo si hace falta", alPrincipio("if ( empty( $_GET ) ) { $_GET['orden'] = ''; }")],
  ])("%s", (_, cambia) => { const t = con2(cambia); t.sh("curl -I https://estudiomarea.es"); expect(t.sh(`tail ${R}/wp-content/debug.log`)).toBe(""); expect(t.revisa()).toMatchObject(BIEN); });
  it("leerla antes de definirla sí avisa, y la cuenta es la de verdad", () => {
    const t = con2(alPrincipio("$_GET['orden'] = $_GET['orden'];"));
    t.sh("curl -I https://estudiomarea.es");
    expect(t.sh(`cat ${R}/wp-content/debug.log`).match(/Undefined array key/g)).toHaveLength(1);
    expect(t.revisa().limpia).toBe(false);
  });
});

describe("O-07: PHP 8 válido", () => {
  it.each(["#[Attribute]\nclass Sol_X {}", "#[A( [ 1, 2 ] ), B]\nfunction f( #[C] $x ) { return $x; }", "$b = clone( $a );", "$b = clone ( $a );\n$c = clone $a;", "function readonly( $a ) { return $a; }", "echo 1;\n__halt_compiler(); basura ((("])("%s", (c) => expect(revisaPhp(`<?php\n${c}\n`)).toBeNull());
  it("y lo que está mal se sigue viendo, en su línea", () => {
    expect(revisaPhp("<?php\n#[Attribute\nclass X {}\n")).not.toBeNull();
    expect(revisaPhp("<?php\n$b = clone( $a );\n$c = [ 1, 2 ;\n")).toMatchObject({ linea: 3 });
    expect(revisaPhp("<?php\n$a = 1 ];\n")).toEqual({ mensaje: "Unmatched ']'", linea: 2 });
  });
  it("en la web", () => { const t = con(`${BUENA}\n#[Attribute]\nclass Sol_X {}`); expect(t.sh(`php -l ${F}`)).toContain("No syntax errors"); expect(t.revisa()).toMatchObject(BIEN); });
});

describe("O-08: los require del tema", () => {
  const INC = `<?php\n${BUENA}\n`;
  it.each(["get_template_directory() . '/inc/aviso.php'", "get_stylesheet_directory() . '/inc/aviso.php'", "__DIR__ . '/inc/aviso.php'", "dirname( __FILE__ ) . '/inc/aviso.php'", "get_theme_file_path( 'inc/aviso.php' )", "'inc/aviso.php'", "TEMPLATEPATH . \"/inc/aviso.php\""])("require %s", (ruta) => {
    const t = con(`require ${ruta};`);
    t.pon(`${TEMA}/inc/aviso.php`, INC);
    expect(t.revisa()).toMatchObject({ ...BIEN, resultado: `La web abre y enseña el aviso: «${AVISO}»` });
  });
  it.each([["con la ruta en una variable que no se sabe", "require apply_filters( 'sol_ruta', 'x' );"], ["en un bucle", "foreach ( glob( __DIR__ . '/inc/*.php' ) as $f ) { require $f; }"], ["con condición", "if ( file_exists( __DIR__ . '/inc/aviso.php' ) ) { require __DIR__ . '/inc/aviso.php'; }"], ["en una función", "function sol_carga() { require_once __DIR__ . '/inc/aviso.php'; }\nsol_carga();"], ["con include", "include __DIR__ . '/inc/aviso.php';"], ["dos veces con _once", "require_once __DIR__ . '/inc/aviso.php';\nrequire_once __DIR__ . '/inc/../inc/aviso.php';"]])("%s", (_, c) => {
    const t = con(c);
    t.pon(`${TEMA}/inc/aviso.php`, INC);
    const r = t.revisa();
    expect(r).toMatchObject(BIEN);
    expect(todo(r)).not.toContain("ya no sale");
  });
  it.each(["require", "require_once"])("%s de un archivo que no existe tira la web", (x) => {
    const t = con(`${x} get_template_directory() . '/inc/nada.php';\n${BUENA}`);
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toContain(`Uncaught Error: Failed opening required '${TEMA}/inc/nada.php' (include_path='.:/usr/share/php') in ${F}:`);
  });
  it("pero con include, o si no se sabe si se carga, no", () => { for (const c of ["include __DIR__ . '/nada.php';", "if ( is_rtl() ) { require __DIR__ . '/nada.php'; }", "require ABSPATH . 'wp-admin/includes/plugin.php';"]) expect(con(`${c}\n${BUENA}`).revisa(), c).toMatchObject(BIEN); });
  it("un error dentro del archivo cargado se dice con su nombre", () => {
    const t = con("require __DIR__ . '/inc/aviso.php';");
    t.pon(`${TEMA}/inc/aviso.php`, INC.replace("14:00.';", "14:00.'"));
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toMatch(/PHP Parse error: .*inc\/aviso\.php on line 4/);
  });
});

describe("O-09: lo que el juego nombra no «no existe»", () => {
  it.each(["sudo php-fpm8.3 -t", "php-fpm8.3 -v", "sudo systemctl restart systemd-resolved", "systemctl status systemd-resolved", "systemctl is-active systemd-resolved.service", "sudo service systemd-resolved restart", "journalctl -u systemd-resolved", "sudo systemctl enable systemd-resolved", "resolvectl status"])("%s", (l) => {
    const t = juega("dominio");
    expect(t.sh(l)).toMatch(/existe en Linux, pero este simulador no lo incluye/);
  });
  it("y lo inventado sigue sin existir", () => expect(juega("dominio").sh("sudo systemctl restart nginxx")).toContain("not found"));
});

describe("K-01: el MX se puede pegar como se ve", () => {
  const D = "panaderia-sol.es", CORREO = "10 mx.correo.example";
  const abre = () => { const t = juega("dominio"), dns = t.m.dns!, mx = () => dns.zonas[D]!.find((r) => r.tipo === "MX")!; return { ...t, dns, mx, pon: (valor: string, id?: number) => ponRegistro(dns, D, { tipo: "MX", nombre: "@", valor, ttl: 3600 }, id) }; };
  it.each(["mx.correo.example", CORREO, "10  mx.correo.example.", " 10\tMX.correo.example "])("restaurarlo con «%s»", (v) => {
    const t = abre();
    expect(t.pon("mail.otro.example", t.mx().id)).toBeNull();
    const a = t.dns.zonas[D]!.find((r) => r.tipo === "A")!;
    ponRegistro(t.dns, D, { tipo: "A", nombre: "@", valor: "203.0.113.20", ttl: 3600 }, a.id);
    t.m.ahora += 3600e3;
    expect(todo(t.revisa())).toContain(`Déjalo como estaba: ${CORREO}.`);
    expect(t.pon(v, t.mx().id)).toBeNull();
    expect(t.mx()).toMatchObject({ valor: "mx.correo.example", prioridad: 10 });
    expect(t.dns.cambios[0]).toBe(`Cambiado: MX @ → 10 mail.otro.example (TTL 3600)  ⇒  MX @ → ${CORREO} (TTL 3600)`);
    expect(t.revisa()).toMatchObject(BIEN);
  });
  it("otra prioridad se guarda, se ve en dig y cuenta como cambio", () => {
    const t = abre();
    expect(t.pon("20 mx.correo.example", t.mx().id)).toBeNull();
    expect(t.sh(`dig +short @ns1.dominios.example ${D} MX`)).toBe("20 mx.correo.example.\n");
    expect(t.dns.cambios[0]).toContain("20 mx.correo.example");
    expect(todo(t.revisa())).toContain("MX ha cambiado");
  });
  it("crearlo de nuevo y lo que no vale", () => {
    const t = abre();
    expect(t.pon("20 otro.example")).toBeNull();
    expect(t.dns.cambios[0]).toBe("Añadido: MX @ → 20 otro.example (TTL 3600)");
    expect(t.pon("10 203.0.113.20")).toMatch(/un nombre, no una IP/);
    expect(t.pon("99999 otro.example")).toMatch(/prioridad/);
    expect(t.pon("10")).not.toBeNull();
    expect(ponRegistro(t.dns, D, { tipo: "CNAME", nombre: "tienda", valor: "10 otro.example", ttl: 3600 })).not.toBeNull();
  });
});

describe("K-02: las sugerencias solo ofrecen comandos que existen", () => {
  it.each(AVERIAS.map((a) => [a.id, a] as const))("%s", (_, a) => {
    const t = juega(a.id);
    for (const linea of ["", "sudo ", "cat x | ", "man ", "o"]) for (const s of sugerencias(t.m, t.s, linea, ["sudo", "ls", "cd", "cat", "tail", "grep", "nano", ...a.requiere], a.fichas)) {
      expect(s.rotulo, linea).not.toContain(":");
      if (linea !== "man ") expect(COMANDOS[s.linea.trim().split(/\s+/).at(-1)!], s.rotulo).toBeDefined();
    }
    for (const l of ["", "o", "op"]) expect(completa(t.m, t.s, l).candidatos.join(" ")).not.toContain("op:");
  });
});
