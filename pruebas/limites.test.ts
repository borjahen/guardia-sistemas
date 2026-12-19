import { describe, expect, it } from "vitest";
import { archivoEn } from "../src/terminal/averias/servidor";
import { casaGlob, enrevesada } from "../src/terminal/expresiones";
import { revisaPhp } from "../src/terminal/php";
import { visita } from "../src/terminal/web";
import { juega } from "./juega";

/** Hallazgos de la comprobación final: errores que se daban por buenos y textos que bloqueaban la pestaña. */
const F = "/var/www/panaderia-sol.es/wp-content/themes/sol/functions.php", R = "/var/www/estudiomarea.es", PLUGIN = `${R}/wp-content/plugins/galeria-marea/galeria-marea.php`, LOG = `${R}/wp-content/debug.log`;
const todo = (r: { resultado: string; avisos: string[] }): string => [r.resultado, ...r.avisos].join(" ");
const edita = (t: ReturnType<typeof juega>, ruta: string, cambia: (x: string) => string) => { const f = archivoEn(t.m, ruta), antes = f.texto; f.texto = cambia(antes); expect(f.texto).not.toBe(antes); return t; };
const sol = (cambia: (x: string) => string) => edita(edita(juega("error500"), F, (x) => x.replace("14:00.'\n", "14:00.';\n")), F, cambia);
const ultima = (t: ReturnType<typeof juega>): string => t.sh("tail -n 1 /var/log/nginx/error.log");

describe("V-01: la sintaxis, con los mensajes de PHP 8.3", () => {
  it.each<[string, (x: string) => string, string]>([
    ["sin el último punto y coma", (x) => x.trimEnd().slice(0, -1), "syntax error, unexpected end of file in"],
    ["sin el $ al asignar", (x) => x.replace("$texto =", "texto ="), 'syntax error, unexpected token "=" in'],
    ["comentario sin cerrar", (x) => `${x}/* pendiente\n`, "Unterminated comment starting line 23 in"],
    ["sin nombre de función", (x) => x.replace("sol_aviso_navidad()", "()"), 'syntax error, unexpected identifier "add_action" in'],
    ["comilla sin cerrar", (x) => `${x}echo 'hola;\n`, 'syntax error, unexpected string content "hola;" in'],
  ])("%s", (_, cambia, dice) => {
    const t = sol(cambia);
    expect(t.sh(`php -l ${F}`)).toContain(`PHP Parse error:  ${dice} ${F} on line `);
    expect(t.revisa()).toMatchObject({ bien: false });
    expect(ultima(t)).toContain(`PHP Parse error:  ${dice} ${F}`);
  });
  it("también en el plugin de «Disco lleno»", () => expect(edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.trimEnd().slice(0, -1)).revisa()).toMatchObject({ bien: false }));
  it("lo que PHP rechaza al compilar", () => expect(sol((x) => x.replace("echo '", "break; echo '")).sh(`php -l ${F}`)).toContain("PHP Fatal error:  'break' not in the 'loop' or 'switch' context in"));
});

describe("V-02: wp-config.php", () => {
  const con = (por: string) => edita(juega("disco", `sudo truncate -s 0 ${LOG}`), `${R}/wp-config.php`, (x) => x.replace("define( 'WP_DEBUG', true );", por));
  it.each(["define( 'WP_DEBUG', 'false' );", "define( 'WP_DEBUG', 1 );", "define( 'WP_DEBUG', ! false );"])("%s sigue encendido", (l) => { const r = con(l).revisa(); expect(r.limpia).toBe(false); expect(todo(r)).toContain("la causa sigue ahí"); });
  it.each(["define( 'WP_DEBUG', false );", "define( 'WP_DEBUG', 0 );", "define( 'WP_DEBUG', '' );", "define( 'WP_DEBUG', '0' );", 'define("WP_DEBUG",FALSE);', "const WP_DEBUG = false;", ""])("«%s» está apagado", (l) => expect(con(l).revisa()).toMatchObject({ bien: true, limpia: true }));
  it.each<[string, string]>([
    ["define( WP_DEBUG, false );", 'Uncaught Error: Undefined constant "WP_DEBUG"'], ["define( 'WP_DEBUG', flase );", 'Uncaught Error: Undefined constant "flase"'], ["defin( 'WP_DEBUG', false );", "Uncaught Error: Call to undefined function defin()"],
    ["define( 'WP_DEBUG' );", "Uncaught ArgumentCountError: define() expects at least 2 arguments, 1 given"], ["add_filter( 'x', 'y' );", "Uncaught Error: Call to undefined function add_filter()"],
  ])("%s tira la web", (l, dice) => { const t = con(l); expect(t.revisa()).toMatchObject({ bien: false }); expect(ultima(t)).toContain(dice); });
  it("sin cargar wp-settings.php no hay WordPress", () => { const t = edita(con("define( 'WP_DEBUG', false );"), `${R}/wp-config.php`, (x) => x.replace(/^require_once.*$/m, "")); expect(t.revisa()).toMatchObject({ bien: false }); expect(ultima(t)).toContain("Call to undefined function wp()"); });
  it.each([["'marea_wp' );\ndefine( 'DB_PASS", "'marea' );\ndefine( 'DB_PASS"], ["simulada-no", "simulad-no"], ["'DB_NAME'", "'DB_NAM'"], ["'localhost'", "'localhos'"]])("con los datos de la base de datos mal (%s) no conecta", (a, b) => expect(visita(edita(con("define( 'WP_DEBUG', false );"), `${R}/wp-config.php`, (x) => x.replace(a, b)).m, "estudiomarea.es")).toMatchObject({ codigo: 500, sinBaseDeDatos: true }));
  it("con otro prefijo, WordPress cree que está sin instalar", () => expect(visita(edita(con("define( 'WP_DEBUG', false );"), `${R}/wp-config.php`, (x) => x.replace("'wp_'", "'wp'")).m, "estudiomarea.es").codigo).toBe(302));
});

describe("constantes, variables y funciones que no existen", () => {
  it.each<[string, string, string]>([["esc_html( $texto )", "esc_html( texto )", 'Uncaught Error: Undefined constant "texto"'], ["esc_html( $texto )", "esc_html()", "Uncaught ArgumentCountError: Too few arguments to function esc_html(), 0 passed"], ["esc_html( $texto )", "new Aviso()", 'Uncaught Error: Class "Aviso" not found'], ["'<p class=\"aviso\">' .", "'<p class=\"aviso\">' -", "Unsupported operand types: string - string"]])("%s → %s", (a, b, dice) => { const t = sol((x) => x.replace(a, b)); expect(t.revisa()).toMatchObject({ bien: false }); expect(ultima(t)).toContain(dice); });
  it.each(["define( 'SOL_AVISO', 'Hola' ); function sol_z() { echo esc_html( SOL_AVISO ); } add_action( 'wp_footer', 'sol_z' );", "const SOL_B = 'b'; echo ''; $x = SOL_B;", "if ( defined( 'SOL_C' ) ) { $x = SOL_C; } $y = defined( 'SOL_C' ) ? SOL_C : 1;", "$x = PHP_VERSION . PHP_INT_MAX . M_PI . E_ALL . DIRECTORY_SEPARATOR . HOUR_IN_SECONDS . WP_CONTENT_DIR . ABSPATH . \\true . NULL;", "class Sol_D { const A = 1; } $x = Sol_D::A;", "$x = new WP_Query( array() ); $y = new DateTime(); $z = new \\stdClass();"])("no se rechaza: %s", (c) => expect(sol((x) => `${x}${c}\n`).revisa()).toMatchObject({ bien: true, limpia: true }));
  const disco = (de: string, a: string) => edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.replace(de, a));
  it("GET['orden'], sin $_, tira la web", () => { const t = disco("$_GET['orden']", "GET['orden']"); expect(t.revisa()).toMatchObject({ bien: false }); expect(t.sh(`tail -n 1 ${LOG}`)).toContain('Undefined constant "GET"'); });
  it("$orden en vez de $_GET['orden'] sigue dando un aviso por foto", () => {
    const t = disco("$_GET['orden']", "$orden");
    t.sh("curl -I https://estudiomarea.es");
    expect(t.sh(`tail -n 1 ${LOG}`)).toContain(`PHP Warning:  Undefined variable $orden in ${PLUGIN} on line 14`);
    const r = t.revisa();
    expect(r.limpia).toBe(false);
    expect(todo(r)).toMatch(/la causa sigue ahí: WordPress apunta \d+ KB/);
    expect(todo(r)).not.toContain("Has corregido el plugin");
  });
  it.each(["$orden = 'a';", "global $orden;", "static $orden;", "list( $orden ) = array( 1 );", "foreach ( array( 1 ) as $orden ) {}", "preg_match( '/a/', 'a', $orden );", "extract( array( 'orden' => 1 ) );", "parse_str( 'orden=1', $q ); $orden = $q['orden'];", "if ( is_rtl() ) { $orden = 1; } else { $orden = 2; }"])("con %s la variable existe", (l) => expect(edita(disco("$_GET['orden']", "$orden"), PLUGIN, (x) => x.replace("    $fotos = array();", `    ${l}\n    $fotos = array();`)).revisa()).toMatchObject({ bien: true, limpia: true }));
  it("un solo aviso no son «0 KB»", () => { const r = edita(disco("$_GET['orden'] )", "'' )"), PLUGIN, (x) => x.replace("    $fotos = array();", "    $a = $_GET['orden'];\n    $fotos = array();")).revisa(); expect(todo(r)).toContain("apunta menos de 1 KB en debug.log"); });
});

describe("ningún texto bloquea la pestaña", () => {
  const rapido = (fn: () => unknown, ms = 1500): void => { const t = performance.now(); fn(); expect(performance.now() - t).toBeLessThan(ms); };
  const raros = ["<?php enum", "<?php enum Nombre", "<?php enum A\n", "<?php #[A\n", "<?php class A { enum", "<?php\n$a = [", `<?php ${"(".repeat(50_000)}`, `<?php $a = ${"[".repeat(20_000)}${"]".repeat(20_000)};`, `<?php $a = ${"'a' . ".repeat(20_000)}'b';`, `<?php ${"if ( $a ) { ".repeat(5000)}${"}".repeat(5000)}`, `<?php ${"echo <<<A\n{$a[".repeat(3000)}`, `<?php ${"/*".repeat(50_000)}`, `<?php ${"& ".repeat(50_000)}`, `<?php ${"x".repeat(900_000)}`, "<?php ".repeat(20_000), `<?php ${"\"$a[".repeat(20_000)}`, "\0".repeat(1000), "<?php \u{1F600} = 1;"];
  it.each(raros.map((c) => [c.slice(0, 40), c]))("php -l y la web con %j", (_, c) => { rapido(() => revisaPhp(c)); const t = juega("error500"); archivoEn(t.m, F).texto = c; rapido(() => t.revisa(), 4000); });
  it.each([
    ["un for de cien mil millones", "for ( $i = 0; $i < 99999999999; $i++ ) { $x = $_GET['a']; }"], ["fors metidos unos en otros", `${"for ( $i = 0; $i < 9999; $i++ ) { ".repeat(40)}$x = $_GET['a'];${"}".repeat(40)}`],
    ["una función que se llama a sí misma", "function sol_r() { sol_r(); sol_r(); sol_r(); } sol_r();"], ["llamadas que se multiplican", `${Array.from({ length: 12 }, (_, i) => `function sol_r${i}() { ${`sol_r${i + 1}();`.repeat(12)} }`).join("\n")}\nfunction sol_r12() {}\nsol_r0();`],
    ["un texto que se dobla", `$a = 'aaaaaaaaaa';\n${"$a .= $a;\n".repeat(60)}echo $a;`], ["mil avisos distintos", Array.from({ length: 3000 }, (_, i) => `$x = $_GET['a${i}'];`).join("\n")], ["un require de sí mismo", "require __FILE__;"], ["isset sin fin", `$x = ${"isset( $a[ ".repeat(800)}1${" ] )".repeat(800)};`],
  ])("ejecutar %s", (_, c) => { const t = sol((x) => `${x}${c}\n`); rapido(() => t.revisa(), 4000); rapido(() => t.sh("curl -s https://panaderia-sol.es")); });
  it("un bucle enorme en el plugin sigue contando como causa, y no se afirma nada de lo que no se puede seguir", () => {
    const t = edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.replace("240", "99999999"));
    rapido(() => { const r = t.revisa(); expect(r.limpia).toBe(false); expect(todo(r)).toContain("la causa sigue ahí"); }, 4000);
    const u = edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.replace("    $fotos = array();", "    if ( wp_rand( 0, 1 ) ) { return; }\n    $fotos = array();"));
    expect(todo(u.revisa())).not.toContain("Has corregido el plugin");
  });
  it.each([`grep -E '(a+)+$' largo`, `grep -E '(a|a)*b' largo`, `grep -E '(a*)*b' largo`, `grep 'a*a*a*a*a*a*b' largo`, `sed 's/\\(a*\\)*b/x/' largo`, `grep -E '([a-z]+)*[0-9]' largo`, `echo ${"{a,b}".repeat(30)}`, `ls ${"*a".repeat(40)}b`, `find . -name '${"*a".repeat(40)}b'`, `echo ${"x".repeat(50_000)}`])("%s", (l) => { const t = juega("servicio", `echo ${"a".repeat(400)} > largo`, `touch ${"a".repeat(200)}`); rapido(() => t.sh(l.length > 300 ? l : l)); });
  it("una configuración de nginx que se incluye a sí misma", () => { const t = juega("servicio", `sudo sh -c 'echo "include /etc/nginx/conf.d/a.conf; include /etc/nginx/conf.d/a.conf; include /etc/nginx/conf.d/a.conf;" > /etc/nginx/conf.d/a.conf'`); rapido(() => expect(t.sh("sudo nginx -t")).toContain("test failed")); });
  it("las expresiones normales siguen valiendo", () => {
    for (const x of ["PHP (Warning|Fatal)", "(\\d+)-(\\d+)", "^\\s*define", "[a-z]+@[a-z.]+", "(foo|bar)+", ".*error.*line", "(?:ab)*c"]) expect(enrevesada(x), x).toBe(false);
    expect(juega("servicio").sh("grep -nE 'client_max.*[0-9]+M|listen +[0-9]+' /etc/nginx/sites-available/cafeteria-luz.es")).toContain("client_max_body_size 64M");
    for (const [p, n, si] of [["*.log", "error.log", true], ["*.log", "error.logs", false], ["a?c", "abc", true], ["[ab]*", "bota", true], ["[!ab]*", "bota", false], ["*", "", true], ["a*b*c", "axxbyyc", true], ["a*b*c", "axxbyy", false], ["[0-9][0-9]", "12", true], ["\\*", "*", true], ["[a", "[a", true], ["*a*", "banana", true]] as const) expect(casaGlob(p, n), `${p} ${n}`).toBe(si);
  });
});

// Líneas sacadas de `php -l` 8.3.6 con cada archivo.
it.each([
  ["con un comentario y un eco", "/** d */\nfunction a()\n{\n\n  echo 1;\n}", 6, 8],
  ["vacía", "function a()\n{\n\n}", 5, 6],
  ["con los parámetros en varias líneas", "function a(\n  $x,\n  $y\n) {\n  return 1;\n}", 2, 8],
  ["con una llamada", "function a()\n{\n  return f(\n    1,\n    2\n  );\n}", 4, 9],
])("función repetida %s: la línea de la anterior es la de PHP", (_n, f, antes, linea) => {
  const r = revisaPhp(`<?php\n${f}\nfunction a() {}\n`);
  expect(r?.previa).toBe(antes);
  expect(r?.linea).toBe(linea);
});
it.each([
  ["vacía", "function a()\n{\n\n}", 4],
  ["vacía con parámetros en varias líneas", "function a(\n $x,\n $y\n)\n{\n}", 7],
  ["que acaba en un if", "function a()\n{\n  b();\n  if (c()) {\n    d();\n  }\n}", 7],
  ["que acaba en un if vacío", "function a()\n{\n  b();\n  if (c()) {\n  }\n}", 6],
  ["que acaba en un foreach", "function a()\n{\n  foreach (b() as $x) {\n    d();\n  }\n}", 5],
  ["que acaba en una función anónima", "function a()\n{\n  $f = function () {\n    d();\n  };\n}", 5],
  ["con un comentario delante", "/** x */\nfunction a( $x = 1 )\n{\n}", 5],
])("función repetida %s: la línea de la queja es la de PHP", (_n, f, linea) => {
  expect(revisaPhp(`<?php\nfunction a() {}\n${f}\n`)?.linea).toBe(linea);
});

describe("«Disco lleno»: solo dice que está corregido cuando consta", () => {
  const con = (cuerpo: string) => edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.replace(/function marea_galeria[\s\S]*$/, cuerpo)).revisa();
  const bucle = (antes: string, valor: string): string => `function marea_galeria() {\n${antes}\n    $fotos = array();\n    for ( $i = 0; $i < 240; $i++ ) {\n        $fotos[] = marea_foto( $i, ${valor} );\n    }\n    return $fotos;\n}\nclass Orden { public function pon() { echo $this->nada; } }\nadd_action( 'init', 'marea_galeria' );\n`;
  // Con PHP 8.3 real, ninguna avisa.
  it.each([
    ["??", "", "$_GET['orden'] ?? ''"],
    ["isset con ternario", "", "isset( $_GET['orden'] ) ? $_GET['orden'] : ''"],
    ["if y else", "if ( isset( $_GET['orden'] ) ) { $orden = $_GET['orden']; } else { $orden = ''; }", "$orden"],
    ["un valor de partida y un if", "$orden = '';\nif ( ! empty( $_GET['orden'] ) ) { $orden = sanitize_text_field( $_GET['orden'] ); }", "$orden"],
    ["un ternario guardado", "$orden = isset( $_GET['orden'] ) ? $_GET['orden'] : 'fecha';", "$orden"],
    ["un foreach completo", "$n = 0;\nforeach ( array( 1, 2 ) as $x ) { $y = $x; $n = $n + $y; }", "$_GET['orden'] ?? ''"],
    ["un switch con valor de partida", "$orden = '';\nswitch ( $_GET['orden'] ?? '' ) { case 'a': $orden = 'a'; break; default: $orden = 'b'; }", "$orden"],
  ])("bien con %s", (_n, antes, v) => expect(todo(con(bucle(antes, v)))).toContain("Has corregido el plugin"));
  // Con PHP 8.3 real, todas avisan o pueden avisar.
  it.each([
    ["un if sin else", "if ( isset( $_GET['orden'] ) ) { $orden = $_GET['orden']; }", "$orden"],
    ["un switch sin todos los casos", "switch ( 1 ) { case 2: $orden = 'a'; }", "$orden"],
    ["la variable leída antes de darle valor", "$a = $orden;\n$orden = '';", "$orden"],
    ["== en vez de =", "$orden == '';\nif ( false ) { $orden = 1; }", "$orden"],
    ["una variable borrada", "$orden = '';\nunset( $orden );", "$orden"],
    ["una lista donde va un texto", "", "array( 'orden' )"],
    ["una clase propia", "$orden = '';\nif ( true ) { $o = new Orden(); $o->pon(); }", "$orden"],
    ["una constante repetida", "define( 'SOL_A', 1 );\ndefine( 'SOL_A', 2 );", "''"],
  ])("no lo afirma con %s", (_n, antes, v) => expect(todo(con(bucle(antes, v)))).not.toContain("Has corregido el plugin"));
  it("no inventa un aviso en $d?->format() ?? 0", () => expect(todo(con(bucle("$h = $d?->format( 'H' ) ?? 0;", "''")))).not.toContain("la causa sigue ahí"));
  it("ni con las líneas cambiadas de sitio", () => expect(todo(con(bucle("", "''").replace("    return $fotos;\n", "").replace("    $fotos = array();\n", "    return $fotos;\n    $fotos = array();\n")))).not.toContain("Has corregido el plugin"));
  it("una clave con espacios sale entera", () => {
    const t = edita(juega("disco", `sudo truncate -s 0 ${LOG}`), PLUGIN, (x) => x.replace("$_GET['orden']", "$_GET['orden orden']"));
    t.revisa();
    expect(t.sh(`tail -n 1 ${LOG}`)).toContain('Undefined array key "orden orden"');
  });
  it("$i++ cambia el valor", () => expect(todo(con(bucle("$n = 0;\n$n++;\nif ( $n ) { $x = $_GET['orden']; }", "''")))).not.toContain("Has corregido el plugin"));
});
