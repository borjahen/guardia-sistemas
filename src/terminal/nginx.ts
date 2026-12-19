import { casaGlob, enrevesada } from "./expresiones";
import type { Maquina } from "./maquina";
import { ErrorFs, lee, lista, normaliza, resuelve, type Disco } from "./vfs";

/** Analizador de la configuración de nginx. Da los mismos errores que `nginx -t` sobre los archivos del disco virtual. */

export interface Escucha { puerto: number; ssl: boolean; porDefecto: boolean }
export interface Ubicacion { modo: "" | "=" | "^~" | "~" | "~*"; patron: string; niega: boolean; prueba: string[] | null; fastcgi: string | null; devuelve: { codigo: number; texto: string } | null; /** client_max_body_size propio. */ limite?: string }
export interface Sitio {
  archivo: string;
  nombres: string[];
  escuchas: Escucha[];
  raiz: string;
  indices: string[];
  ubicaciones: Ubicacion[];
  devuelve: Ubicacion["devuelve"];
  certificados: string[];
  /** client_max_body_size del sitio o, si no lo dice, el de http. */
  limite?: string;
}

export class ErrorNginx extends Error {}

type Contexto = "main" | "events" | "http" | "server" | "location" | "if" | "otro";
interface Regla { en: Contexto[]; args: [number, number]; bloque?: boolean; unica?: boolean }
const HSL: Contexto[] = ["http", "server", "location"];
const MUCHOS = 99;

/** Directivas que el simulador entiende y comprueba. */
const REGLAS: Record<string, Regla> = {
  user: { en: ["main"], args: [1, 2], unica: true }, worker_processes: { en: ["main"], args: [1, 1], unica: true }, pid: { en: ["main"], args: [1, 1], unica: true },
  error_log: { en: ["main", ...HSL], args: [1, MUCHOS] }, include: { en: ["main", "events", "http", "server", "location", "if", "otro"], args: [1, 1] },
  events: { en: ["main"], args: [0, 0], bloque: true }, http: { en: ["main"], args: [0, 0], bloque: true },
  worker_connections: { en: ["events"], args: [1, 1], unica: true }, multi_accept: { en: ["events"], args: [1, 1], unica: true },
  server: { en: ["http"], args: [0, 0], bloque: true }, location: { en: ["server", "location"], args: [1, 2], bloque: true }, if: { en: ["server", "location"], args: [1, MUCHOS], bloque: true },
  types: { en: HSL, args: [0, 0], bloque: true }, map: { en: ["http"], args: [2, 2], bloque: true },
  listen: { en: ["server"], args: [1, MUCHOS] }, server_name: { en: ["server"], args: [1, MUCHOS] },
  root: { en: [...HSL, "if"], args: [1, 1], unica: true }, alias: { en: ["location"], args: [1, 1], unica: true }, index: { en: HSL, args: [1, MUCHOS] },
  try_files: { en: ["server", "location"], args: [2, MUCHOS] }, return: { en: ["server", "location", "if"], args: [1, 2] },
  deny: { en: HSL, args: [1, 1] }, allow: { en: HSL, args: [1, 1] }, fastcgi_pass: { en: ["location", "if"], args: [1, 1], unica: true },
  access_log: { en: [...HSL, "if"], args: [1, MUCHOS] }, log_not_found: { en: HSL, args: [1, 1], unica: true },
  client_max_body_size: { en: HSL, args: [1, 1], unica: true }, sendfile: { en: HSL, args: [1, 1], unica: true }, tcp_nopush: { en: HSL, args: [1, 1], unica: true },
  default_type: { en: HSL, args: [1, 1], unica: true }, gzip: { en: HSL, args: [1, 1], unica: true }, expires: { en: HSL, args: [1, 2], unica: true },
  ssl_certificate: { en: ["http", "server"], args: [1, 1] }, ssl_certificate_key: { en: ["http", "server"], args: [1, 1] },
  ssl_protocols: { en: ["http", "server"], args: [1, MUCHOS] }, ssl_prefer_server_ciphers: { en: ["http", "server"], args: [1, 1], unica: true },
  fastcgi_param: { en: HSL, args: [2, 3] }, fastcgi_index: { en: HSL, args: [1, 1], unica: true }, fastcgi_split_path_info: { en: ["location"], args: [1, 1], unica: true },
  set: { en: ["server", "location", "if"], args: [2, 2] }, rewrite: { en: ["server", "location", "if"], args: [2, 3] }, add_header: { en: [...HSL, "if"], args: [2, 3] },
};

/** Directivas reales de nginx que se aceptan sin simular su efecto, para no llamar «desconocida» a una que existe. */
const REALES = new Set(("absolute_redirect accept_mutex aio auth_basic auth_basic_user_file autoindex charset chunked_transfer_encoding client_body_buffer_size client_body_timeout client_header_buffer_size client_header_timeout connection_pool_size daemon debug_connection directio disable_symlinks env error_page etag fastcgi_buffer_size fastcgi_buffering fastcgi_buffers fastcgi_busy_buffers_size fastcgi_cache fastcgi_cache_key fastcgi_cache_path fastcgi_cache_valid fastcgi_connect_timeout fastcgi_hide_header fastcgi_intercept_errors fastcgi_read_timeout fastcgi_send_timeout geo gzip_comp_level gzip_disable gzip_min_length gzip_proxied gzip_static gzip_types gzip_vary http2 http2_push if_modified_since internal keepalive_requests keepalive_timeout large_client_header_buffers limit_conn limit_conn_zone limit_except limit_rate limit_req limit_req_zone load_module lock_file log_format master_process max_ranges open_file_cache open_file_cache_errors open_file_cache_valid port_in_redirect proxy_buffering proxy_buffers proxy_cache proxy_connect_timeout proxy_http_version proxy_pass proxy_read_timeout proxy_redirect proxy_send_timeout proxy_set_header proxy_ssl_server_name real_ip_header reset_timedout_connection resolver satisfy send_timeout server_name_in_redirect server_names_hash_bucket_size server_names_hash_max_size server_tokens set_real_ip_from split_clients ssl ssl_buffer_size ssl_ciphers ssl_dhparam ssl_ecdh_curve ssl_password_file ssl_reject_handshake ssl_session_cache ssl_session_tickets ssl_session_timeout ssl_stapling ssl_stapling_verify ssl_trusted_certificate sub_filter tcp_nodelay thread_pool types_hash_bucket_size types_hash_max_size underscores_in_headers upstream uwsgi_pass valid_referers variables_hash_max_size worker_cpu_affinity worker_rlimit_nofile worker_shutdown_timeout stream mail").split(" "));
const REALES_BLOQUE = new Set(["upstream", "geo", "limit_except", "split_clients", "stream", "mail"]);

interface Ficha { texto: string; linea: number; comillas: boolean }

/** Parte un archivo como lo hace nginx: palabras, comillas, comentarios y los signos ; { }. */
function* fichas(texto: string): Generator<Ficha> {
  let i = 0, linea = 1;
  while (i < texto.length) {
    const c = texto[i]!;
    if (c === "\n") { linea++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "#") { while (i < texto.length && texto[i] !== "\n") i++; continue; }
    if (c === ";" || c === "{" || c === "}") { yield { texto: c, linea, comillas: false }; i++; continue; }
    let t = "";
    if (c === '"' || c === "'") {
      i++;
      while (i < texto.length && texto[i] !== c) {
        if (texto[i] === "\n") linea++;
        if (texto[i] === "\\" && i + 1 < texto.length) t += texto[i++];
        t += texto[i++];
      }
      if (i >= texto.length) throw new FinInesperado(linea, ';" or "}');
      i++;
      yield { texto: t, linea, comillas: true };
      continue;
    }
    // ${var} lleva llaves dentro de la palabra.
    while (i < texto.length && !/[\s;]/.test(texto[i]!) && !(texto[i] === "{" && texto[i - 1] !== "$") ) {
      if (texto[i] === "}" && !/\$\{[^}]*$/.test(t)) break;
      t += texto[i++];
    }
    yield { texto: t, linea, comillas: false };
  }
}
class FinInesperado extends Error { constructor(readonly linea: number, readonly espera: string) { super(); } }

interface Marco { ctx: Contexto; sitio: Sitio | null; ubicacion: Ubicacion | null; vistas: Set<string>; raiz: string | null; indices: string[] | null }
const marco = (ctx: Contexto, de: Marco | null): Marco => ({ ctx, sitio: de?.sitio ?? null, ubicacion: de?.ubicacion ?? null, vistas: new Set(), raiz: null, indices: null });

const CONF = "/etc/nginx/nginx.conf";

/** Lee la configuración del disco con los permisos de `usuario`. Lanza ErrorNginx con el texto exacto del fallo. */
export function analizaConfiguracion(d: Disco, usuario: string, leidos?: { ruta: string; texto: string }[]): Sitio[] {
  const sitios: Sitio[] = [];
  let leidosEnTotal = 0;
  let raizHttp: string | null = null, indicesHttp: string[] | null = null, hayEventos = false, limiteHttp: string | undefined;

  const falla = (msg: string, archivo: string, linea: number): never => { throw new ErrorNginx(`${msg} in ${archivo}:${linea}`); };

  function procesa(archivo: string, m: Marco, profundidad: number, desde?: { archivo: string; linea: number }): void {
    if (++leidosEnTotal > 300) throw new ErrorNginx(`open() "${archivo}" failed (24: Too many open files)${desde ? ` in ${desde.archivo}:${desde.linea}` : ""}`);
    if (profundidad > 10) throw new ErrorNginx(`too many includes in ${archivo}`);
    let texto: string;
    try { texto = lee(d, usuario, archivo); } catch (e) {
      const motivo = e instanceof ErrorFs && e.codigo === "EACCES" ? "13: Permission denied" : "2: No such file or directory";
      throw new ErrorNginx(`open() "${archivo}" failed (${motivo})${desde ? ` in ${desde.archivo}:${desde.linea}` : ""}`);
    }
    if (leidos && !leidos.some((l) => l.ruta === archivo)) leidos.push({ ruta: archivo, texto });
    const pila: Marco[] = [m];
    let args: Ficha[] = [];
    const ultimaLinea = texto.split("\n").length;
    const it = fichas(texto);
    for (;;) {
      let f: Ficha;
      try { const n = it.next(); if (n.done) break; f = n.value; } catch (e) {
        if (e instanceof FinInesperado) return falla(`unexpected end of file, expecting "${e.espera}"`, archivo, e.linea);
        throw e;
      }
      if (f.comillas || !";{}".includes(f.texto)) { args.push(f); continue; }
      if (f.texto === "}") {
        if (args.length || pila.length === 1) falla('unexpected "}"', archivo, f.linea);
        const fuera = pila.pop()!;
        if (fuera.ctx === "server") cierraSitio(fuera, archivo, f.linea);
        continue;
      }
      if (!args.length) falla(`unexpected "${f.texto}"`, archivo, f.linea);
      const [nombre, ...resto] = args.map((a) => a.texto) as [string, ...string[]];
      args = [];
      const aqui = pila.at(-1)!;
      if (aqui.ctx === "otro" && f.texto === ";") continue; // contenido de map, types, upstream…
      const nuevo = directiva(nombre, resto, f.texto === "{", aqui, archivo, f.linea, profundidad);
      if (nuevo) pila.push(nuevo);
    }
    if (args.length) falla('unexpected end of file, expecting ";" or "}"', archivo, ultimaLinea);
    if (pila.length > 1) falla('unexpected end of file, expecting "}"', archivo, ultimaLinea);
  }

  function directiva(nombre: string, a: string[], abre: boolean, m: Marco, archivo: string, linea: number, profundidad: number): Marco | null {
    const regla = Object.hasOwn(REGLAS, nombre) ? REGLAS[nombre]! : null;
    if (!regla && !REALES.has(nombre)) falla(`unknown directive "${nombre}"`, archivo, linea);
    const esBloque = regla ? !!regla.bloque : REALES_BLOQUE.has(nombre);
    if (regla && !regla.en.includes(m.ctx)) falla(`"${nombre}" directive is not allowed here`, archivo, linea);
    if (abre && !esBloque) falla(`directive "${nombre}" is not terminated by ";"`, archivo, linea);
    if (!abre && esBloque) falla(`directive "${nombre}" has no opening "{"`, archivo, linea);
    if (!regla) return abre ? marco("otro", m) : null;
    if (a.length < regla.args[0] || a.length > regla.args[1]) falla(`invalid number of arguments in "${nombre}" directive`, archivo, linea);
    if (regla.unica) {
      if (m.vistas.has(nombre)) falla(`"${nombre}" directive is duplicate`, archivo, linea);
      m.vistas.add(nombre);
    }
    const s = m.sitio, u = m.ubicacion;
    switch (nombre) {
      case "include": {
        const ruta = normaliza(a[0]!, "/etc/nginx");
        for (const r of expandeInclude(d, usuario, ruta)) procesa(r, m, profundidad + 1, { archivo, linea });
        return null;
      }
      case "events": hayEventos = true; return marco("events", m);
      case "http": return marco("http", m);
      case "server": { const n = marco("server", m); n.sitio = { archivo, nombres: [], escuchas: [], raiz: "", indices: [], ubicaciones: [], devuelve: null, certificados: [] }; return n; }
      case "location": {
        const modos = ["=", "^~", "~", "~*"];
        if (a.length === 2 && !modos.includes(a[0]!)) falla(`invalid location modifier "${a[0]}"`, archivo, linea);
        const n = marco("location", m);
        n.ubicacion = { modo: (a.length === 2 ? a[0] : "") as Ubicacion["modo"], patron: a.at(-1)!, niega: false, prueba: null, fastcgi: null, devuelve: null };
        if (n.ubicacion.modo.startsWith("~")) { try { new RegExp(n.ubicacion.patron); } catch { falla(`pcre2_compile() failed in "${n.ubicacion.patron}"`, archivo, linea); } }
        s!.ubicaciones.push(n.ubicacion);
        return n;
      }
      case "if": return marco("if", m);
      case "types": case "map": return marco("otro", m);
      case "listen": s!.escuchas.push(escucha(a, archivo, linea)); break;
      case "server_name": s!.nombres.push(...a); break;
      case "root": if (m.ctx === "http") raizHttp = a[0]!; else if (m.ctx === "server") m.raiz = a[0]!; break;
      case "index": if (m.ctx === "http") indicesHttp = a; else if (m.ctx === "server") m.indices = a; break;
      case "deny": if (u && a[0] === "all") u.niega = true; break;
      case "try_files": if (u) u.prueba = a; break;
      case "fastcgi_pass": if (u) u.fastcgi = a[0]!; break;
      case "ssl_certificate": case "ssl_certificate_key": s?.certificados.push(normaliza(a[0]!, "/etc/nginx")); break;
      case "return": {
        if (!/^\d{3}$/.test(a[0]!) && !/^(https?:\/\/|\$scheme)/.test(a[0]!)) falla(`invalid return code "${a[0]}"`, archivo, linea);
        const r = /^\d{3}$/.test(a[0]!) ? { codigo: Number(a[0]), texto: a[1] ?? "" } : { codigo: 302, texto: a[0]! };
        if (m.ctx === "location" && u) u.devuelve = r; else if (m.ctx === "server") s!.devuelve = r;
        break;
      }
      default: {
        const valor = a[0]?.toLowerCase();
        if (["sendfile", "tcp_nopush", "gzip", "log_not_found", "multi_accept", "ssl_prefer_server_ciphers"].includes(nombre) && valor !== "on" && valor !== "off") falla(`invalid value "${a[0]}" in "${nombre}" directive, it must be "on" or "off"`, archivo, linea);
        if (nombre === "client_max_body_size" && !/^\d+[kmg]?$/i.test(a[0]!)) falla(`"client_max_body_size" directive invalid value`, archivo, linea);
        if (nombre === "client_max_body_size") { if (m.ctx === "http") limiteHttp = a[0]; else if (m.ctx === "location" && u) u.limite = a[0]; else if (s) s.limite = a[0]; }
      }
    }
    return null;
  }

  function escucha(a: string[], archivo: string, linea: number): Escucha {
    const puerto = Number(a[0]!.replace(/^.*:/, ""));
    if (a[0]!.startsWith("unix:")) return { puerto: 0, ssl: false, porDefecto: false };
    if (/^\d+$/.test(a[0]!) || /:[^\]]*$/.test(a[0]!)) { if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) falla(`invalid port in "${a[0]}" of the "listen" directive`, archivo, linea); }
    else if (!/^(\*|[\d.]+|\[[\da-fA-F:]+\])$/.test(a[0]!)) falla(`host not found in "${a[0]}" of the "listen" directive`, archivo, linea);
    for (const p of a.slice(1)) if (!/^(ssl|http2|quic|default_server|reuseport|deferred|bind|proxy_protocol|(backlog|rcvbuf|sndbuf|ipv6only|so_keepalive|fastopen|setfib)=.*)$/.test(p)) falla(`invalid parameter "${p}"`, archivo, linea);
    return { puerto: Number.isInteger(puerto) && puerto > 0 ? puerto : 80, ssl: a.includes("ssl"), porDefecto: a.includes("default_server") };
  }

  function cierraSitio(m: Marco, archivo: string, linea: number): void {
    const s = m.sitio!;
    if (!s.escuchas.length) s.escuchas.push({ puerto: 80, ssl: false, porDefecto: false });
    s.raiz = normaliza(m.raiz ?? raizHttp ?? "html", "/usr/share/nginx");
    s.indices = m.indices ?? indicesHttp ?? ["index.html"];
    for (const e of s.escuchas) if (e.porDefecto && sitios.some((o) => o.escuchas.some((x) => x.porDefecto && x.puerto === e.puerto))) falla(`a duplicate default server for 0.0.0.0:${e.puerto}`, archivo, linea);
    if (s.escuchas.some((e) => e.ssl) && !s.certificados.length) falla('no "ssl_certificate" is defined for the "listen ... ssl" directive', archivo, linea);
    sitios.push(s);
  }

  procesa(CONF, marco("main", null), 0);
  // La directiva de http puede ir después de los sitios: se hereda al final.
  for (const s of sitios) s.limite ??= limiteHttp;
  if (!hayEventos) throw new ErrorNginx('no "events" section in configuration');
  // Los certificados se abren al final, con la sintaxis ya comprobada.
  for (const s of sitios) for (const c of s.certificados) {
    try { lee(d, usuario, c); } catch (e) {
      const permiso = e instanceof ErrorFs && e.codigo === "EACCES";
      throw new ErrorNginx(`cannot load certificate${c.includes("key") ? " key" : ""} "${c}": BIO_new_file() failed (SSL: error:${permiso ? "8000000D" : "80000002"}:system library::${permiso ? "Permission denied" : "No such file or directory"}:calling fopen(${c}, r)${permiso ? "" : " error:10000080:BIO routines::no such file"})`);
    }
  }
  return sitios;
}

function expandeInclude(d: Disco, usuario: string, ruta: string): string[] {
  if (!/[*?]/.test(ruta)) return [ruta];
  const corte = ruta.lastIndexOf("/"), carpeta = ruta.slice(0, corte) || "/";
  try {
    return lista(d, usuario, carpeta).map(([n]) => n).filter((n) => casaGlob(ruta.slice(corte + 1), n) && !n.startsWith(".")).sort().map((n) => `${carpeta}/${n}`)
      .filter((r) => { try { return resuelve(d, usuario, r).nodo.tipo !== "carpeta"; } catch { return true; } });
  } catch { return []; }
}

/** Bloque `server` que atiende a un nombre en un puerto: el que lo tenga en server_name o, si no, el de por defecto. */
export function sitioPara(m: Maquina, nombre: string, puerto: number): Sitio | null {
  const aqui = m.nginxCargado.filter((s) => s.escuchas.some((e) => e.puerto === puerto));
  const comodin = (n: string): boolean => (n.startsWith("*.") && nombre.endsWith(n.slice(1))) || (n.startsWith(".") && (nombre === n.slice(1) || nombre.endsWith(n)));
  return aqui.find((s) => s.nombres.includes(nombre)) ?? aqui.find((s) => s.nombres.some(comodin))
    ?? aqui.find((s) => s.escuchas.some((e) => e.puerto === puerto && e.porDefecto)) ?? aqui[0] ?? null;
}

/** `location` que se aplica a una ruta, con las reglas de prioridad de nginx. */
export function ubicacionPara(s: Sitio, ruta: string): Ubicacion | null {
  const exacta = s.ubicaciones.find((u) => u.modo === "=" && u.patron === ruta);
  if (exacta) return exacta;
  const prefijo = s.ubicaciones.filter((u) => (u.modo === "" || u.modo === "^~") && ruta.startsWith(u.patron)).sort((a, b) => b.patron.length - a.patron.length)[0] ?? null;
  if (prefijo?.modo === "^~") return prefijo;
  return s.ubicaciones.find((u) => u.modo.startsWith("~") && !(ruta.length > 24 && enrevesada(u.patron)) && new RegExp(u.patron, u.modo === "~*" ? "i" : "").test(ruta)) ?? prefijo;
}
