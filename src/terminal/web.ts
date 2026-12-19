import { anota, anyoMes, fechaAcceso, fechaHttp, fechaNginx, type Maquina } from "./maquina";
import { sitioPara, ubicacionPara, type Sitio } from "./nginx";
import { existeFuncion, partesPhp, revisaPhp, sinDefinir } from "./php";
import { activo, phpEscucha } from "./servicios";
import { creaCarpeta, ErrorFs, escribe, existe, lee, lista, normaliza, resuelve, type Nodo } from "./vfs";

/** Respuesta HTTP de una web del servidor, calculada a partir del estado real de nginx, PHP, la base de datos y el disco. */
export interface Respuesta {
  codigo: number;
  cabeceras: [string, string][];
  cuerpo: string;
}
const MOTIVO: Record<number, string> = { 200: "OK", 301: "Moved Permanently", 302: "Found", 403: "Forbidden", 404: "Not Found", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Temporarily Unavailable" };
export const motivo = (c: number): string => MOTIVO[c] ?? "";

const CLIENTE = "88.12.4.9";
const paginaNginx = (c: number): string => `<html>\r\n<head><title>${c} ${motivo(c)}</title></head>\r\n<body>\r\n<center><h1>${c} ${motivo(c)}</h1></center>\r\n<hr><center>nginx/1.24.0 (Ubuntu)</center>\r\n</body>\r\n</html>\r\n`;

interface Peticion { nombre: string; puerto: number; ruta: string; metodo: string; cliente?: string; agente?: string }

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
  anota(m, "/var/log/nginx/error.log", `${fechaNginx(m.ahora)} [${grado}] ${pid}#${pid}: *${m.peticiones} ${texto}, client: ${p.cliente ?? "127.0.0.1"}, server: ${s.nombres[0] ?? ""}, request: "${p.metodo} ${p.ruta} HTTP/1.1"${subida ? `, upstream: "${subida}"` : ""}, host: "${p.nombre}"\n`);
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
    const texto = n.tipo === "archivo" && n.binario ? "" : lee(m, "www-data", real);
    return deNginx(m, 200, texto, TIPOS[ruta.split(".").pop() ?? ""] ?? "application/octet-stream");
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
  const roto = primerFallo(m, guion, codigo) ?? ganchoRoto(m, guion) ?? funcionRota(m, guion);
  if (roto) {
    queja(`PHP message: PHP ${roto.clase}:  ${roto.mensaje}`);
    return dePhp(m, 500, avisoWp("<p>Ha habido un error crítico en esta web.</p>"), NO_CACHE);
  }
  const raiz = raizWordPress(m, guion);
  if (!raiz) return dePhp(m, 200, "");
  if (!existe(m, "www-data", `${raiz}/wp-config.php`)) return dePhp(m, 302, "", [["Location", `https://${p.nombre}/wp-admin/setup-config.php`]]);
  if (!activo(m, "mysql")) return dePhp(m, 500, avisoWp("<h1>Error al establecer una conexión con la base de datos</h1>"), NO_CACHE);
  if (p.metodo === "POST") return dePhp(m, 200, "", NO_CACHE);
  if (/\/wp-(admin|login)/.test(guion)) return guion.endsWith("wp-login.php") ? dePhp(m, 200, "<title>Acceder</title>\n", NO_CACHE) : dePhp(m, 302, "", [...NO_CACHE, ["Location", `https://${p.nombre}/wp-login.php`]]);
  return dePhp(m, 200, portada(m, raiz, p.nombre), [["Link", `<https://${p.nombre}/wp-json/>; rel="https://api.w.org/"`]]);
}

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
    if (e) return { clase: "Parse error", mensaje: `${e.mensaje} in ${f} on line ${e.linea}` };
  }
  return null;
}

/** Ganchos que WordPress ejecuta en cualquier petición y los que solo tocan al pintar la portada. */
const SIEMPRE = ["plugins_loaded", "after_setup_theme", "init", "wp_loaded"], EN_PORTADA = ["template_redirect", "wp_enqueue_scripts", "wp_head", "wp_body_open", "wp_footer"];
/** Un add_action que apunta a una función que no existe: PHP lo acepta al leerlo, pero se para cuando WordPress lo ejecuta. */
function ganchoRoto(m: Maquina, guion: string): { clase: string; mensaje: string } | null {
  const raiz = raizWordPress(m, guion);
  if (!raiz || !existe(m, "www-data", `${raiz}/wp-config.php`)) return null;
  const tema = partesPhp(leeO(m, `${rutaTema(m, raiz)}/functions.php`)).activo;
  const plugins = rutasPlugins(m, raiz).map((f) => partesPhp(leeO(m, f)).activo).join("\n");
  const codigo = `${plugins}\n${partesPhp(leeO(m, `${raiz}/wp-config.php`)).activo}\n${tema}`;
  const hay = new Set([...codigo.matchAll(/\bfunction\s+&?\s*(\w+)\s*\(/gi)].map((x) => x[1]!.toLowerCase()));
  const tocan = /\/wp-(admin|login)/.test(guion) ? SIEMPRE : [...SIEMPRE, ...EN_PORTADA];
  for (const [, , gancho, , funcion] of codigo.matchAll(/\badd_(?:action|filter)\s*\(\s*(['"])(\w+)\1\s*,\s*(['"])(\w+)\3/g)) {
    if (!tocan.includes(gancho!) || hay.has(funcion!.toLowerCase()) || existeFuncion(funcion!)) continue;
    return { clase: "Fatal error", mensaje: `Uncaught TypeError: call_user_func_array(): Argument #1 ($callback) must be a valid callback, function "${funcion}" not found or invalid function name in ${raiz}/wp-includes/class-wp-hook.php:324` };
  }
  return null;
}

/** Una función que no existe, como esc_htm(): PHP no lo nota al leer el archivo, solo cuando llega a esa línea. */
function funcionRota(m: Maquina, guion: string): { clase: string; mensaje: string } | null {
  const raiz = raizWordPress(m, guion);
  if (!raiz || !existe(m, "www-data", `${raiz}/wp-config.php`)) return null;
  const e = sinDefinir([...rutasPlugins(m, raiz), `${rutaTema(m, raiz)}/functions.php`].map((f) => [f, leeO(m, f)]), /\/wp-(admin|login)/.test(guion) ? SIEMPRE : [...SIEMPRE, ...EN_PORTADA]);
  return e && { clase: "Fatal error", mensaje: `Uncaught Error: Call to undefined function ${e.nombre}() in ${e.ruta}:${e.linea}` };
}

/** Portada tal como la montaría el tema. Si el tema no está, WordPress responde 200 con la página vacía. */
function portada(m: Maquina, raiz: string, nombre: string): string {
  const tema = rutaTema(m, raiz);
  if (!existe(m, "www-data", `${tema}/index.php`)) return "";
  const { activo: f, suelto } = partesPhp(leeO(m, `${tema}/functions.php`));
  const engancha = (gancho: string): boolean => new RegExp(`add_action\\s*\\(\\s*['"]${gancho}['"]`).test(f);
  const titulo = /Description:\s*(.+)/.exec(leeO(m, `${tema}/style.css`))?.[1] ?? nombre;
  const aviso = engancha("wp_body_open") ? /class="aviso">/.exec(f) && /\$texto\s*=\s*(['"])(.*?)\1/.exec(f)?.[2] : null;
  return (suelto.trim() ? `${suelto.trim()}\n` : "") + [
    "<!DOCTYPE html>", '<html lang="es">', "<head>", '<meta charset="UTF-8">', `<title>${titulo}</title>`,
    ...(engancha("wp_enqueue_scripts") ? [`<link rel="stylesheet" id="tema-css" href="https://${nombre}${tema.slice(raiz.length)}/style.css" media="all">`] : []),
    "</head>", "<body>", ...(aviso ? [`<p class="aviso">${aviso}</p>`] : []), `<h1>${titulo}</h1>`, "</body>", "</html>", "",
  ].join("\n");
}

/* ---------- lo que ve el cliente ---------- */
export interface Visita { codigo: number | null; titulo: string; conEstilos: boolean; aviso: string; sinBaseDeDatos: boolean; /** Enseña código PHP como si fuera texto. */ codigoALaVista: boolean }
/** Visita la portada como un cliente con su navegador. */
export function visita(m: Maquina, nombre: string): Visita {
  const r = pide(m, { nombre, puerto: 443, ruta: "/", metodo: "GET", cliente: CLIENTE, agente: "Mozilla/5.0" });
  const saca = (re: RegExp): string => re.exec(r?.cuerpo ?? "")?.[1] ?? "";
  // Si el tema sale como texto, lo que parezca un aviso es su código fuente.
  const codigoALaVista = r?.codigo === 200 && /^\s*(?!<!DOCTYPE)\S/.test(r.cuerpo);
  return { codigo: r?.codigo ?? null, titulo: r?.codigo === 200 ? saca(/<h1>(.*?)<\/h1>/) : "", conEstilos: /id="tema-css"/.test(r?.cuerpo ?? ""), aviso: codigoALaVista ? "" : saca(/class="aviso">(.*?)</), sinBaseDeDatos: /conexión con la base de datos/.test(r?.cuerpo ?? ""), codigoALaVista };
}

export interface Subida { bien: boolean; mensaje: string }
/** Sube una imagen a la biblioteca de medios, con el usuario y los permisos con los que trabaja PHP. */
export function subeImagen(m: Maquina, nombre: string, archivo = "escaparate.webp"): Subida {
  const v = pide(m, { nombre, puerto: 443, ruta: "/wp-admin/async-upload.php", metodo: "POST", cliente: CLIENTE, agente: "Mozilla/5.0" });
  if (!v || v.codigo !== 200) return { bien: false, mensaje: !v ? "No se puede conectar con la web." : v.codigo >= 500 ? "Ha habido un error crítico en esta web." : `«${archivo}» no se ha podido subir: el servidor ha rechazado el envío con un error ${v.codigo}.` };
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
  let libre = archivo;
  for (let i = 1; existe(m, "root", `${ruta}/${libre}`); i++) libre = archivo.replace(/(\.\w+)$/, `-${i}$1`);
  try {
    escribe(m, "www-data", `${ruta}/${libre}`, "", m.ahora);
    const n = resuelve(m, "www-data", `${ruta}/${libre}`).nodo;
    if (n.tipo === "archivo") n.binario = { clase: "RIFF (little-endian) data, Web/P image", bytes: 184_320 };
    return { bien: true, mensaje: `«${libre}» se ha subido a la biblioteca de medios.` };
  } catch {
    return { bien: false, mensaje: `«${archivo}» no se ha podido subir. El archivo subido no se ha podido mover a wp-content/uploads/${mes}.` };
  }
}
