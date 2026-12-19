import { anota, anyoMes, fechaAcceso, fechaHttp, fechaNginx, fechaPhp, CLAVE_BD, type Maquina } from "./maquina";
import { sitioPara, ubicacionPara, type Sitio } from "./nginx";
import { activoPhp, diceError, revisaPhp } from "./php";
import { analiza, HUECO, type Analisis, type AvisoPhp, type Valor } from "./php-ejecucion";
import { activo, phpEscucha } from "./servicios";
import { anexa, bytesDe, creaCarpeta, ErrorFs, escribe, existe, lee, libre, lista, normaliza, resuelve, type Nodo } from "./vfs";

/** Respuesta HTTP de una web del servidor, calculada a partir del estado real de nginx, PHP, la base de datos y el disco. */
export interface Respuesta {
  codigo: number;
  cabeceras: [string, string][];
  cuerpo: string;
  /** El archivo pedido es enorme y en el cuerpo solo va el final. */
  grande?: boolean;
}
const MOTIVO: Record<number, string> = { 200: "OK", 301: "Moved Permanently", 302: "Found", 403: "Forbidden", 404: "Not Found", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Temporarily Unavailable", 504: "Gateway Time-out" };
export const motivo = (c: number): string => MOTIVO[c] ?? "";

const CLIENTE = "88.12.4.9";
const paginaNginx = (c: number): string => `<html>\r\n<head><title>${c} ${motivo(c)}</title></head>\r\n<body>\r\n<center><h1>${c} ${motivo(c)}</h1></center>\r\n<hr><center>nginx/1.24.0 (Ubuntu)</center>\r\n</body>\r\n</html>\r\n`;

interface Peticion { nombre: string; puerto: number; ruta: string; metodo: string; cliente?: string; agente?: string; /** KiB que se envían con un POST. */ envia?: number }

/** null si no hay nadie escuchando en ese puerto (conexión rechazada). */
export function pide(m: Maquina, p: Peticion): Respuesta | null {
  if (!activo(m, "nginx")) return null;
  const s = sitioPara(m, p.nombre, p.puerto);
  if (!s) return null;
  m.peticiones++;
  const [ruta = "/"] = p.ruta.split("?");
  const r = sirve(m, s, p, normaliza(ruta) + (ruta.endsWith("/") && ruta !== "/" ? "/" : ""));
  anota(m, "/var/log/nginx/access.log", `${p.cliente ?? "127.0.0.1"} - - [${fechaAcceso(m.ahora)}] "${p.metodo} ${p.ruta} HTTP/1.1" ${r.codigo} ${r.cuerpo.length} "-" "${p.agente ?? "curl/8.5.0"}"\n`);
  return r;
}

const deNginx = (m: Maquina, codigo: number, cuerpo = paginaNginx(codigo), tipo = "text/html", extra: [string, string][] = []): Respuesta => ({
  codigo, cuerpo,
  cabeceras: [["Server", "nginx/1.24.0 (Ubuntu)"], ["Date", fechaHttp(m.ahora)], ["Content-Type", tipo], ["Content-Length", String(new TextEncoder().encode(cuerpo).length)], ["Connection", "keep-alive"], ...extra],
});

function errorNginx(m: Maquina, s: Sitio, p: Peticion, texto: string, subida = "", grado = "error"): void {
  const pid = m.servicios.nginx!.procesos[1]?.pid ?? m.servicios.nginx!.pid;
  const linea = `${fechaNginx(m.ahora)} [${grado}] ${pid}#${pid}: *${m.peticiones} ${texto}, client: ${p.cliente ?? "127.0.0.1"}, server: ${s.nombres[0] ?? ""}, request: "${p.metodo} ${p.ruta} HTTP/1.1"${subida ? `, upstream: "${subida}"` : ""}, host: "${p.nombre}"`;
  // nginx no escribe más de 2048 bytes por línea.
  anota(m, "/var/log/nginx/error.log", `${linea.slice(0, 2047)}\n`);
}

const TIPOS: Record<string, string> = { css: "text/css", js: "application/javascript", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", svg: "image/svg+xml", ico: "image/x-icon", html: "text/html", txt: "text/plain" };

function sirve(m: Maquina, s: Sitio, p: Peticion, ruta: string, vueltas = 0): Respuesta {
  if (vueltas > 10) { errorNginx(m, s, p, `rewrite or internal redirection cycle while internally redirecting to "${ruta}"`); return deNginx(m, 500); }
  const u = ubicacionPara(s, ruta);
  const devuelve = s.devuelve ?? u?.devuelve;
  if (devuelve) {
    const destino = devuelve.texto.replace("$host", p.nombre).replace("$scheme", p.puerto === 443 ? "https" : "http").replace("$request_uri", p.ruta).replace("$server_name", s.nombres[0] ?? "");
    return devuelve.codigo >= 300 && devuelve.codigo < 400 ? deNginx(m, devuelve.codigo, undefined, undefined, [["Location", destino]]) : deNginx(m, devuelve.codigo, devuelve.texto || undefined);
  }
  if (u?.niega) { errorNginx(m, s, p, "access forbidden by rule"); return deNginx(m, 403); }
  if (u?.prueba) {
    for (const x of u.prueba.slice(0, -1)) {
      const n = nodoDe(m, normaliza(`.${x.replace(/\$(uri|fastcgi_script_name)/, ruta)}`, s.raiz));
      if (n && (n.tipo === "carpeta") === x.endsWith("/")) return n.tipo === "carpeta" ? carpeta(m, s, p, ruta.endsWith("/") ? ruta : `${ruta}/`, vueltas) : estatico(m, s, p, u.fastcgi, normaliza(`.${ruta}`, s.raiz), ruta);
    }
    const ultimo = u.prueba.at(-1)!;
    if (/^=\d{3}$/.test(ultimo)) return deNginx(m, Number(ultimo.slice(1)));
    return sirve(m, s, p, ultimo.split("?")[0]!.replace("$uri", ruta), vueltas + 1);
  }
  const real = normaliza(`.${ruta}`, s.raiz), n = nodoDe(m, real);
  if (u?.fastcgi) return php(m, s, p, u.fastcgi, real);
  if (n?.tipo === "carpeta") return carpeta(m, s, p, ruta.endsWith("/") ? ruta : `${ruta}/`, vueltas);
  return estatico(m, s, p, null, real, ruta);
}
function nodoDe(m: Maquina, ruta: string): Nodo | null { try { return resuelve(m, "www-data", ruta).nodo; } catch { return null; } }

function carpeta(m: Maquina, s: Sitio, p: Peticion, ruta: string, vueltas: number): Respuesta {
  const real = normaliza(`.${ruta}`, s.raiz);
  for (const i of s.indices) if (existe(m, "www-data", `${real}/${i}`)) return sirve(m, s, p, `${ruta}${i}`, vueltas + 1);
  errorNginx(m, s, p, `directory index of "${real}/" is forbidden`);
  return deNginx(m, 403);
}

function estatico(m: Maquina, s: Sitio, p: Peticion, fastcgi: string | null, real: string, ruta: string): Respuesta {
  if (fastcgi) return php(m, s, p, fastcgi, real);
  try {
    const n = resuelve(m, "www-data", real).nodo;
    const texto = n.tipo === "archivo" && n.binario ? "" : lee(m, "www-data", real), r = deNginx(m, 200, texto, TIPOS[ruta.split(".").pop() ?? ""] ?? "application/octet-stream");
    r.cabeceras[3]![1] = String(bytesDe(n));
    return n.tipo === "archivo" && n.oculto ? { ...r, grande: true } : r;
  } catch (e) {
    const permiso = e instanceof ErrorFs && e.codigo === "EACCES";
    errorNginx(m, s, p, `open() "${real}" failed (${permiso ? "13: Permission denied" : "2: No such file or directory"})`);
    return deNginx(m, permiso ? 403 : 404);
  }
}

/* ---------- PHP y WordPress ---------- */
const dePhp = (m: Maquina, codigo: number, cuerpo: string, extra: [string, string][] = []): Respuesta => ({
  codigo, cuerpo,
  cabeceras: [["Server", "nginx/1.24.0 (Ubuntu)"], ["Date", fechaHttp(m.ahora)], ["Content-Type", "text/html; charset=UTF-8"], ["Connection", "keep-alive"], ...extra],
});
const NO_CACHE: [string, string][] = [["Expires", "Wed, 11 Jan 1984 05:00:00 GMT"], ["Cache-Control", "no-cache, must-revalidate, max-age=0, no-store, private"]];
const avisoWp = (texto: string): string => `<!DOCTYPE html>\n<html lang="es">\n<head><title>WordPress &rsaquo; Error</title></head>\n<body id="error-page">\n\t<div class="wp-die-message">${texto}</div>\n</body>\n</html>\n`;

function php(m: Maquina, s: Sitio, p: Peticion, destino: string, guion: string): Respuesta {
  const arriba = `fastcgi://${destino}:`;
  // nginx guarda en el disco lo que le envían antes de pasárselo a PHP. Si no cabe, responde él con un 500.
  if (p.envia && libre(m, "www-data") < p.envia) {
    errorNginx(m, s, p, `pwrite() "/var/lib/nginx/body/${String(m.peticiones).padStart(10, "0")}" failed (28: No space left on device)`, "", "crit");
    return deNginx(m, 500);
  }
  if (!phpEscucha(m, destino)) {
    errorNginx(m, s, p, `connect() to ${destino} failed (2: No such file or directory) while connecting to upstream`, arriba, "crit");
    return deNginx(m, 502);
  }
  const queja = (texto: string): void => errorNginx(m, s, p, `FastCGI sent in stderr: "${texto}" while reading response header from upstream`, arriba);
  let codigo: string;
  try { codigo = lee(m, "www-data", guion); } catch (e) {
    const permiso = e instanceof ErrorFs && e.codigo === "EACCES";
    queja(permiso ? `PHP message: PHP Warning:  PHP Request Startup: Failed to open stream: Permission denied in Unknown on line 0Unable to open primary script: ${guion} (Permission denied)` : "Primary script unknown");
    return dePhp(m, permiso ? 403 : 404, permiso ? "Access denied.\n" : "File not found.\n");
  }
  const raizWp = raizWordPress(m, guion), log = raizWp ? depuracion(m, raizWp) : null;
  const mal = primerFallo(m, guion, codigo), hace = !mal && raizWp && existe(m, "www-data", `${raizWp}/wp-config.php`) ? ejecucion(m, raizWp, guion) : null, roto = mal ?? hace?.fallo;
  if (roto) {
    // Con la depuración activada, WordPress se lleva los errores a su propio archivo. La sintaxis de wp-config.php falla antes.
    if (log?.archivo) apuntaDepuracion(m, log.archivo, [`PHP ${roto.clase}:  ${roto.mensaje}`]); else queja(`PHP message: PHP ${roto.clase}:  ${roto.mensaje}`);
    return dePhp(m, 500, avisoWp("<p>Ha habido un error crítico en esta web.</p>"), NO_CACHE);
  }
  const raiz = raizWp;
  if (!raiz) return dePhp(m, 200, "");
  // Sin un registro propio de WordPress, los avisos van por el mismo camino que los errores: PHP se los pasa a nginx.
  if (hace?.avisos.length) { if (log?.archivo) apuntaDepuracion(m, log.archivo, lineasDe(hace.avisos), pesoDe(hace.avisos)); else quejas(m, s, p, arriba, lineasDe(hace.avisos)); }
  if (!existe(m, "www-data", `${raiz}/wp-config.php`)) return dePhp(m, 302, "", [["Location", `https://${p.nombre}/wp-admin/setup-config.php`]]);
  const cuenta = base(m, raiz);
  if (cuenta === "mal") return dePhp(m, 500, avisoWp("<h1>Error al establecer una conexión con la base de datos</h1>"), NO_CACHE);
  if (cuenta === "prefijo") return dePhp(m, 500, avisoWp("<p><strong>Error:</strong> <code>$table_prefix</code> en <code>wp-config.php</code> solo puede contener números, letras y guiones bajos.</p>"), NO_CACHE);
  // Con otro prefijo, WordPress no encuentra sus tablas y cree que es una instalación nueva.
  if (cuenta === "vacia") return dePhp(m, 302, "", [...NO_CACHE, ["Location", `https://${p.nombre}/wp-admin/install.php`]]);
  // MySQL no da error cuando no puede escribir: se queda esperando a que alguien libere espacio, y nginx se cansa antes.
  if (p.metodo === "POST" && libre(m, "mysql") < 4) {
    errorNginx(m, s, p, "upstream timed out (110: Connection timed out) while reading response header from upstream", arriba.slice(0, -1));
    return deNginx(m, 504);
  }
  if (p.metodo === "POST") return dePhp(m, 200, "", NO_CACHE);
  if (/\/wp-(admin|login)/.test(guion)) return guion.endsWith("wp-login.php") ? dePhp(m, 200, "<title>Acceder</title>\n", NO_CACHE) : dePhp(m, 302, "", [...NO_CACHE, ["Location", `https://${p.nombre}/wp-login.php`]]);
  const aLaVista = log?.enPantalla && hace ? hace.avisos.map((a) => `<br />\n<b>Warning</b>:  ${a.mensaje} in <b>${a.ruta}</b> on line <b>${a.linea}</b><br />\n`).join("") : "";
  return dePhp(m, 200, aLaVista + (hace ? portada(m, raiz, p.nombre, hace) : ""), [["Link", `<https://${p.nombre}/wp-json/>; rel="https://api.w.org/"`]]);
}

/** Constantes y variables que deja wp-config.php. */
const configuracion = (m: Maquina, raiz: string): Analisis => analiza({ archivos: [`${raiz}/wp-config.php`], ganchos: [], raiz, tema: rutaTema(m, raiz), esAdmin: false, lee: (r) => { try { return lee(m, "www-data", r); } catch { return null; } } });
/** Qué encuentra WordPress al conectar con la base de datos. Lo que no se puede saber se da por bueno. */
function base(m: Maquina, raiz: string): "bien" | "mal" | "prefijo" | "vacia" {
  if (!activo(m, "mysql")) return "mal";
  const { constantes: c, globales, seguro } = configuracion(m, raiz), v = (n: string): Valor => (c.has(n) ? c.get(n) : "");
  const nombre = v("DB_NAME"), usuario = v("DB_USER"), clave = v("DB_PASSWORD"), sitio = v("DB_HOST"), distinto = (x: Valor, vale: boolean): boolean => x !== undefined && !vale;
  if (distinto(nombre, nombre !== "" && existe(m, "root", `/var/lib/mysql/${String(nombre)}`)) || distinto(usuario, nombre === undefined || usuario === nombre) || distinto(clave, clave === CLAVE_BD) || distinto(sitio, /^(localhost|127\.0\.0\.1)(:3306)?$/.test(String(sitio)))) return "mal";
  const prefijo = globales.get("table_prefix");
  if (typeof prefijo === "string") return /[^a-z0-9_]/i.test(prefijo) ? "prefijo" : prefijo === "wp_" ? "bien" : "vacia";
  return seguro && !/\$table_prefix\b/.test(activoPhp(leeO(m, `${raiz}/wp-config.php`))) ? "vacia" : "bien";
}
export interface Depuracion { /** Archivo en el que WordPress apunta los avisos, o null si no tiene uno propio. */ archivo: string | null; enPantalla: boolean }
/** Qué hace WordPress con los avisos de PHP, según su wp-config.php. Como wp_debug_mode(). */
export function depuracion(m: Maquina, raiz: string): Depuracion {
  const { constantes: c } = configuracion(m, raiz), si = VERDAD(c.get("WP_DEBUG")), log = c.get("WP_DEBUG_LOG"), ve = c.get("WP_DEBUG_DISPLAY"), t = log === true ? "true" : typeof log === "string" || typeof log === "number" ? String(log) : "";
  return { archivo: !si || !t ? null : /^(true|1)$/i.test(t) ? `${raiz}/wp-content/debug.log` : typeof log === "string" ? normaliza(t, raiz) : null, enPantalla: si && (!c.has("WP_DEBUG_DISPLAY") || VERDAD(ve)) };
}
/** Como un if de PHP: un texto solo es falso si está vacío o es "0". «'false'», entre comillas, es verdadero. */
const VERDAD = (v: Valor): boolean => v !== undefined && !!v && v !== "0";
/** Avisos de PHP que da el código de la web en cada visita. */
export const avisosPhp = (m: Maquina, raiz: string): { avisos: AvisoPhp[]; seguro: boolean } => ejecucion(m, raiz, `${raiz}/index.php`);
const lineaDe = (a: AvisoPhp): string => `PHP Warning:  ${a.mensaje} in ${a.ruta} on line ${a.linea}`;
/** Las líneas de los avisos, hasta un tope: un bucle largo puede dar millones. */
const lineasDe = (avisos: AvisoPhp[], tope = 600): string[] => avisos.flatMap((a) => Array.from({ length: Math.min(a.veces, Math.ceil(tope / avisos.length)) }, () => lineaDe(a)));
/** Bytes de todas ellas en el registro de WordPress, con su fecha delante. */
const pesoDe = (avisos: AvisoPhp[]): number => avisos.reduce((t, a) => t + a.veces * (28 + lineaDe(a).length), 0);
/**
 * Varios avisos de una misma visita en el registro de nginx. Junta en una línea los que lee de una vez, y corta cada
 * línea a los 2048 bytes; los últimos llegan sueltos. Es lo que hace nginx 1.24 con el PHP-FPM 8.3 de Ubuntu.
 */
function quejas(m: Maquina, s: Sitio, p: Peticion, arriba: string, lineas: string[]): void {
  const sobran = Math.max(0, lineas.length - 10), tandas: string[][] = [];
  for (let i = 0; i < sobran; i += 29) tandas.push(lineas.slice(i, Math.min(sobran, i + 29)));
  tandas.push(...lineas.slice(sobran).map((l) => [l]));
  tandas.forEach((t, i) => errorNginx(m, s, p, `FastCGI sent in stderr: "${i ? "; " : ""}${t.map((l) => `PHP message: ${l}`).join("; ")}" while reading ${i ? "upstream" : "response header from upstream"}`, arriba));
}
const GUARDA = 40;
/** Añade líneas al registro de depuración. PHP lo abre y lo cierra cada vez, y lo crea si no está. Solo se conserva el final. */
function apuntaDepuracion(m: Maquina, archivo: string, lineas: string[], peso = 0): void {
  const hora = fechaPhp(m.ahora), bloque = lineas.map((l) => `[${hora}] ${l}\n`).join("");
  try {
    if (!existe(m, "www-data", archivo)) escribe(m, "www-data", archivo, "", m.ahora);
    const n = resuelve(m, "www-data", archivo).nodo;
    if (n.tipo !== "archivo" || !anexa(m, "www-data", n, bloque, m.ahora)) return;
    const todas = n.texto.split("\n"), sobran = todas.slice(0, -GUARDA - 1).join("\n");
    // Lo que pesa de más respecto a las líneas escritas también ocupa, hasta llenar el disco.
    const mas = Math.min(peso - bloque.length, libre(m, "www-data") * 1024);
    if (mas > 0) n.oculto = (n.oculto ?? 0) + mas;
    if (sobran) { n.oculto = (n.oculto ?? 0) + sobran.length + 1; n.texto = n.texto.slice(sobran.length + 1); }
  } catch { /* sin permiso o sin sitio: la línea se pierde */ }
}
/** Bytes que una visita añade al registro de depuración de WordPress. 0 si no apunta nada en él. */
export const crecePorVisita = (m: Maquina, raiz: string): number => (depuracion(m, raiz).archivo ? pesoDe(avisosPhp(m, raiz).avisos) : 0);

const raizWordPress = (m: Maquina, guion: string): string | null => {
  for (let r = guion.slice(0, guion.lastIndexOf("/")); r.length > 1; r = r.slice(0, r.lastIndexOf("/"))) if (existe(m, "root", `${r}/wp-load.php`)) return r;
  return null;
};
const leeO = (m: Maquina, ruta: string): string => { try { return lee(m, "root", ruta); } catch { return ""; } };
export const rutaTema = (m: Maquina, raiz: string): string => `${raiz}/wp-content/themes/${m.temas[raiz] ?? ""}`;

const rutasPlugins = (m: Maquina, raiz: string): string[] => { try { return lista(m, "www-data", `${raiz}/wp-content/plugins`).filter(([, n]) => n.tipo === "carpeta").map(([n]) => `${raiz}/wp-content/plugins/${n}/${n}.php`); } catch { return []; } };

/** Archivos que PHP carga en cada visita, en el orden de WordPress. El primero que falla detiene todo. */
function primerFallo(m: Maquina, guion: string, codigo: string): { clase: string; mensaje: string } | null {
  const raiz = raizWordPress(m, guion), cadena: [string, string | null][] = [[guion, codigo]];
  if (raiz) {
    for (const f of [`${raiz}/wp-config.php`, ...rutasPlugins(m, raiz), `${rutaTema(m, raiz)}/functions.php`]) {
      if (!existe(m, "root", f)) continue;
      try { cadena.push([f, lee(m, "www-data", f)]); } catch { cadena.push([f, null]); }
    }
  }
  for (const [f, c] of cadena) {
    if (c === null) return { clase: "Fatal error", mensaje: `Uncaught Error: Failed opening required '${f}' (include_path='.:/usr/share/php')` };
    const e = revisaPhp(c);
    if (e) { const [clase, mensaje] = diceError(e, f); return { clase, mensaje }; }
  }
  return null;
}

/** Ganchos que WordPress ejecuta en cualquier petición y los que solo tocan al pintar la portada. */
const SIEMPRE = ["plugins_loaded", "after_setup_theme", "init", "wp_loaded"], EN_PORTADA = ["template_redirect", "wp_enqueue_scripts", "wp_head", "wp_body_open", "wp_footer"];
/** Lo que hacen los plugins y el tema en una visita. */
function ejecucion(m: Maquina, raiz: string, guion: string): Analisis {
  const tema = rutaTema(m, raiz), esAdmin = /\/wp-(admin|login)/.test(guion);
  return analiza({
    archivos: [`${raiz}/wp-config.php`, ...rutasPlugins(m, raiz), `${tema}/functions.php`].filter((f) => existe(m, "www-data", f)),
    ganchos: esAdmin ? SIEMPRE : [...SIEMPRE, ...EN_PORTADA], raiz, tema, esAdmin: /\/wp-admin/.test(guion),
    lee: (r) => { try { return lee(m, "www-data", r); } catch { return null; } },
  });
}

/** Portada tal como la montaría el tema. Si el tema no está, WordPress responde 200 con la página vacía. */
function portada(m: Maquina, raiz: string, nombre: string, hace: Analisis): string {
  const tema = rutaTema(m, raiz);
  if (!existe(m, "www-data", `${tema}/index.php`)) return "";
  const estilos = /add_action\s*\(\s*['"]wp_enqueue_scripts['"]/.test(hace.cargados.map(activoPhp).join("\n"));
  const titulo = /Description:\s*(.+)/.exec(leeO(m, `${tema}/style.css`))?.[1] ?? nombre;
  const pinta = (gancho: string): string[] => { const p = hace.pinta[gancho]; return p ? [p.html.trim(), p.dudoso ? HUECO : ""].filter(Boolean) : []; };
  return (hace.suelto.trim() ? `${hace.suelto.trim()}\n` : "") + [
    "<!DOCTYPE html>", '<html lang="es">', "<head>", '<meta charset="UTF-8">', `<title>${titulo}</title>`,
    ...(estilos ? [`<link rel="stylesheet" id="tema-css" href="https://${nombre}${tema.slice(raiz.length)}/style.css" media="all">`] : []),
    ...pinta("wp_head"), "</head>", "<body>", ...pinta("wp_body_open"), `<h1>${titulo}</h1>`, ...pinta("wp_footer"), "</body>", "</html>", "",
  ].join("\n");
}

/* ---------- lo que ve el cliente ---------- */
export interface Visita { /** Los visitantes ven avisos de PHP en la página. */ avisosALaVista: boolean; codigo: number | null; titulo: string; conEstilos: boolean; aviso: string; sinBaseDeDatos: boolean; /** Sale algo por encima de la página: código PHP como texto, o HTML escrito fuera de toda función. */ codigoALaVista: false | "php" | "html"; /** Puede haber una función enganchada que pinte algo más. */ pintores: boolean }
/** Texto de un trozo de HTML, como lo leería una persona. */
const legible = (html: string): string => html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]*>/g, " ").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
/** Visita la portada como un cliente con su navegador. */
export function visita(m: Maquina, nombre: string): Visita {
  const r = pide(m, { nombre, puerto: 443, ruta: "/", metodo: "GET", cliente: CLIENTE, agente: "Mozilla/5.0" });
  const saca = (re: RegExp): string => re.exec(r?.cuerpo ?? "")?.[1] ?? "";
  // Si el tema sale como texto, lo que parezca un aviso es su código fuente.
  const cuerpo = r?.codigo === 200 ? r.cuerpo : "", encima = /^\s*(?!<!DOCTYPE|<br \/>\n<b>Warning)\S/.test(cuerpo) ? cuerpo.split("<!DOCTYPE")[0]! : "";
  const codigoALaVista = encima ? (/<\?php|\bfunction\s+\w+\s*\(|\badd_action\s*\(|\$\w+\s*=/.test(encima) ? "php" : "html") : false;
  const antes = /<body>\n([\s\S]*?)<h1>/.exec(cuerpo)?.[1] ?? "";
  const sitio = cuerpo ? sitioPara(m, nombre, 443) : undefined, raiz = sitio ? raizWordPress(m, `${sitio.raiz}/index.php`) : null;
  return { avisosALaVista: r?.codigo === 200 && r.cuerpo.startsWith("<br />\n<b>Warning"), codigo: r?.codigo ?? null, titulo: r?.codigo === 200 ? saca(/<h1>(.*?)<\/h1>/) : "", conEstilos: /id="tema-css"/.test(r?.cuerpo ?? ""), aviso: codigoALaVista || antes.includes(HUECO) ? "" : legible(antes), sinBaseDeDatos: /conexión con la base de datos/.test(r?.cuerpo ?? ""), codigoALaVista, pintores: !!raiz && ejecucion(m, raiz, `${raiz}/index.php`).pintores };
}

const PESO_FOTO = 180;
export interface Subida { bien: boolean; mensaje: string }
/** Sube una imagen a la biblioteca de medios, con el usuario y los permisos con los que trabaja PHP. */
export function subeImagen(m: Maquina, nombre: string, archivo = "escaparate.webp"): Subida {
  const v = pide(m, { nombre, puerto: 443, ruta: "/wp-admin/async-upload.php", metodo: "POST", cliente: CLIENTE, agente: "Mozilla/5.0", envia: PESO_FOTO });
  // Con un error 5xx, la biblioteca de medios de WordPress 6.8 enseña siempre este texto, sea cual sea la causa.
  if (!v || v.codigo !== 200) return { bien: false, mensaje: !v ? "No se puede conectar con la web." : v.codigo >= 500 ? `«${archivo}» no se ha podido subir. El servidor no puede procesar la imagen. Esto puede ocurrir si el servidor está ocupado o no tiene suficientes recursos para completar la tarea.` : `«${archivo}» no se ha podido subir: el servidor ha rechazado el envío con un error ${v.codigo}.` };
  // PHP la deja primero en /tmp, mientras nginx todavía guarda su copia.
  if (libre(m, "www-data") < PESO_FOTO * 2) return { bien: false, mensaje: `«${archivo}» no se ha podido subir. El archivo no se ha podido grabar en el disco.` };
  const s = sitioPara(m, nombre, 443)!, uploads = `${s.raiz}/wp-content/uploads`, mes = anyoMes(m.ahora);
  let ruta = uploads;
  for (const parte of mes.split("/")) {
    ruta += `/${parte}`;
    if (nodoDe(m, ruta)?.tipo === "carpeta") continue;
    try { creaCarpeta(m, "www-data", ruta, m.ahora); } catch {
      return { bien: false, mensaje: `«${archivo}» no se ha podido subir. No se ha podido crear el directorio wp-content/uploads/${mes}. ¿Tiene su directorio superior permiso de escritura por parte del servidor?` };
    }
  }
  // Como WordPress, si el nombre ya está cogido busca uno libre: foto.webp, foto-1.webp…
  let propio = archivo;
  for (let i = 1; existe(m, "root", `${ruta}/${propio}`); i++) propio = archivo.replace(/(\.\w+)$/, `-${i}$1`);
  try {
    escribe(m, "www-data", `${ruta}/${propio}`, "", m.ahora);
    const n = resuelve(m, "www-data", `${ruta}/${propio}`).nodo;
    if (n.tipo === "archivo") n.binario = { clase: "RIFF (little-endian) data, Web/P image", bytes: PESO_FOTO * 1024 };
    return { bien: true, mensaje: `«${propio}» se ha subido a la biblioteca de medios.` };
  } catch {
    return { bien: false, mensaje: `«${archivo}» no se ha podido subir. El archivo subido no se ha podido mover a wp-content/uploads/${mes}.` };
  }
}
