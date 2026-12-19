import { COMANDOS } from "./comandos";
import { registraLanzador } from "./comandos/archivos";
import { EN_LINUX } from "./conocidos";
import { casaGlob } from "./expresiones";
import { pasaTiempo, type Maquina, type Sesion } from "./maquina";
import { FaltaValor, NoSimulado, type Efecto, type Proceso, type Trozo } from "./proceso";
import { comparaNombres, ErrorFs, escribe, lee, leeArchivo, lista, normaliza } from "./vfs";

/** Lo que devuelve ejecutar una línea: texto para la pantalla y, si toca, algo que abrir. */
export interface Resultado { trozos: Trozo[]; efecto: Efecto | null }

/* ---------- leer la línea ---------- */
interface Pieza { texto: string; citada: boolean; fija: boolean }
type Ficha = { op: string } | { palabra: Pieza[] };
const OPERADORES = ["2>&1", "&>>", "2>>", "&&", "||", ">>", "2>", "&>", ">|", "<<", ">&", "|", ">", "<", ";", "&"];

class ErrorSintaxis extends Error {}

const sinHistorial = (): never => { throw new NoSimulado("Repetir órdenes con ! (como en «sudo !!») existe en bash, pero este simulador no lo incluye. Pulsa la flecha arriba para recuperar la orden anterior y corrígela."); };

function trocea(linea: string): Ficha[] {
  const sale: Ficha[] = [];
  let palabra: Pieza[] | null = null, i = 0;
  const pon = (texto: string, citada: boolean, fija: boolean): void => {
    palabra ??= [];
    const u = palabra.at(-1);
    if (u && u.citada === citada && u.fija === fija) u.texto += texto; else palabra.push({ texto, citada, fija });
  };
  const cierra = (): void => { if (palabra) sale.push({ palabra }); palabra = null; };
  while (i < linea.length) {
    const c = linea[i]!;
    if (c === "!" && /^![^\s=("]/.test(linea.slice(i))) sinHistorial();
    if (/\s/.test(c)) { cierra(); i++; continue; }
    if (c === "#" && !palabra) break;
    if (c === "'") {
      const f = linea.indexOf("'", i + 1);
      if (f < 0) throw new ErrorSintaxis("bash: EOF inesperado mientras se buscaba un «'» coincidente");
      pon(linea.slice(i + 1, f), true, true);
      i = f + 1;
      continue;
    }
    if (c === '"') {
      let t = "";
      i++;
      while (i < linea.length && linea[i] !== '"') {
        if (linea[i] === "\\" && /["\\$`]/.test(linea[i + 1] ?? "")) { if (t) pon(t, true, false); pon(linea[i + 1]!, true, true); t = ""; i += 2; continue; }
        if (linea[i] === "`" || (linea[i] === "$" && linea[i + 1] === "(")) throw new NoSimulado("La sustitución de comandos, $(…) o `…`, existe en Linux, pero este simulador no la incluye. Ejecuta primero un comando y después el otro.");
        if (linea[i] === "!" && /^![^\s=("]/.test(linea.slice(i))) sinHistorial();
        t += linea[i++];
      }
      if (i >= linea.length) throw new ErrorSintaxis("bash: EOF inesperado mientras se buscaba un «\"» coincidente");
      i++;
      pon(t, true, false);
      continue;
    }
    if (c === "\\") { if (linea[i + 1]) pon(linea[i + 1]!, true, true); i += 2; continue; }
    if (c === "`" || (c === "$" && linea[i + 1] === "(")) throw new NoSimulado("La sustitución de comandos, $(…) o `…`, existe en Linux, pero este simulador no la incluye. Ejecuta primero un comando y después el otro.");
    if (c === "(" || c === ")") throw new NoSimulado("Las subshells con paréntesis existen en Linux, pero este simulador no las incluye. Si el paréntesis es parte del texto, ponlo entre comillas.");
    // «2>» solo es un operador si el 2 va suelto: «archivo2>x» redirige la salida normal.
    const op = OPERADORES.find((o) => linea.startsWith(o, i) && !(o.startsWith("2") && palabra));
    if (op) { cierra(); sale.push({ op }); i += op.length; continue; }
    pon(c, false, false);
    i++;
  }
  cierra();
  return sale;
}

/* ---------- expansiones ---------- */
const literal = (ps: Pieza[]): string => ps.map((p) => p.texto).join("");

/** {a,b} sin comillas: copia{,.bak} → copia copia.bak */
function llaves(ps: Pieza[], cuenta = { n: 0 }): Pieza[][] {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i]!, m = p.citada ? null : /^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/s.exec(p.texto);
    if (!m) continue;
    return m[2]!.split(",").flatMap((op) => {
      if (++cuenta.n > 5000) throw new NoSimulado("Esas llaves darían miles de palabras, y este simulador no llega a tanto.");
      return llaves([...ps.slice(0, i), { ...p, texto: m[1]! + op + m[3]! }, ...ps.slice(i + 1)], cuenta);
    });
  }
  return [ps];
}

export const entorno = (m: Maquina, s: Sesion): Record<string, string> => ({
  HOME: m.cuentas[s.usuario]?.casa ?? "/", USER: s.usuario, LOGNAME: s.usuario, PWD: s.cwd, OLDPWD: s.anterior, SHELL: "/bin/bash",
  LANG: "es_ES.UTF-8", PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", "?": String(s.salida),
});

function expande(m: Maquina, s: Sesion, palabra: Pieza[]): string[] {
  const env = entorno(m, s);
  return llaves(palabra).flatMap((ps) => {
    const piezas = ps.map((p, i) => {
      let t = p.texto;
      if (!p.fija) t = t.replace(/\$(\w+|\?)|\$\{(\w+|\?)\}/g, (_, a: string, b: string) => env[a ?? b] ?? "");
      if (i === 0 && !p.citada) t = t.replace(/^~(?=\/|$)/, env.HOME!).replace(/^~([a-z][\w-]*)(?=\/|$)/, (x, u: string) => m.cuentas[u]?.casa ?? x);
      return { ...p, texto: t };
    });
    if (!piezas.some((p) => !p.citada && /[*?]|\[[^\]]+\]/.test(p.texto))) return [literal(piezas)];
    const sale = comodines(m, s, piezas);
    return sale.length ? sale : [literal(piezas)];
  });
}

/** Nombres que encajan con * y ?. Si no encaja ninguno, bash deja el patrón tal cual. */
function comodines(m: Maquina, s: Sesion, ps: Pieza[]): string[] {
  const patron = ps.map((p) => (p.citada ? p.texto.replace(/[*?[\]\\]/g, "\\$&") : p.texto)).join("");
  const partes = patron.split("/"), absoluta = patron.startsWith("/");
  let hay = [absoluta ? "/" : ""];
  for (const parte of partes) {
    if (!parte) continue;
    const suelta = parte.replace(/\\(.)/g, "$1"), magia = /(^|[^\\])([*?]|\[[^\]]+\])/.test(parte);
    const junta = (b: string, n: string): string => (b === "" || b.endsWith("/") ? b + n : `${b}/${n}`);
    if (!magia) { hay = hay.map((b) => junta(b, suelta)); continue; }
    const re = { test: (n: string): boolean => casaGlob(parte, n) };
    hay = hay.flatMap((b) => {
      try { return lista(m, s.usuario, normaliza(b || ".", s.cwd)).map(([n]) => n).filter((n) => re.test(n) && (parte.startsWith(".") || !n.startsWith("."))).map((n) => junta(b, n)); } catch { return []; }
    });
  }
  if (patron.endsWith("/")) hay = hay.map((h) => `${h}/`);
  return hay.filter((h) => { try { lista(m, "root", normaliza(h, s.cwd)); return true; } catch (e) { return e instanceof ErrorFs && e.codigo === "ENOTDIR" && !h.endsWith("/"); } }).sort(comparaNombres);
}

/* ---------- ejecutar ---------- */
/** «2>&1» no lleva archivo: manda los errores a donde vaya la salida normal en ese momento. */
interface Redireccion { canal: "1" | "2" | "ambos" | "2>&1"; destino: string; anade: boolean }
interface Orden { args: string[]; entrada: string | null; redirecciones: Redireccion[] }

const NO_PALABRAS = new Set(["for", "while", "until", "if", "case", "function", "select", "then", "do", "done", "fi"]);
const YA_USADO = (op: string): string => `bash: error sintáctico cerca del elemento inesperado «${op}»`;

function prepara(m: Maquina, s: Sesion, fichas: Ficha[]): Orden[] {
  const ordenes: Orden[] = [];
  let o: Orden = { args: [], entrada: null, redirecciones: [] };
  for (let i = 0; i < fichas.length; i++) {
    const f = fichas[i]!;
    if ("palabra" in f) {
      if (!o.args.length && /^[A-Za-z_]\w*=/.test(literal(f.palabra))) throw new NoSimulado("Definir variables existe en bash, pero este simulador no lo incluye.");
      o.args.push(...expande(m, s, f.palabra));
      continue;
    }
    if (f.op === "|") {
      if (!o.args.length || i === fichas.length - 1) throw new ErrorSintaxis(YA_USADO("|"));
      ordenes.push(o);
      o = { args: [], entrada: null, redirecciones: [] };
      continue;
    }
    if (f.op === "2>&1") { o.redirecciones.push({ canal: "2>&1", destino: "", anade: false }); continue; }
    if (f.op === "<<" || f.op === ">&") throw new NoSimulado(`«${f.op}» existe en bash, pero este simulador no lo incluye.`);
    const sig = fichas[++i];
    if (!sig || "op" in sig) throw new ErrorSintaxis(YA_USADO(sig && "op" in sig ? sig.op : "newline"));
    const [destino = ""] = expande(m, s, sig.palabra);
    if (f.op === "<") { o.entrada = destino; continue; }
    o.redirecciones.push({ canal: f.op.startsWith("2") ? "2" : f.op.startsWith("&") ? "ambos" : "1", destino, anade: f.op.endsWith(">>") });
  }
  if (!o.args.length && !o.redirecciones.length) throw new ErrorSintaxis(YA_USADO("newline"));
  ordenes.push(o);
  return ordenes;
}

/** Lanza un comando ya separado en argumentos. Lo usan la shell, sudo y find -exec. */
export function lanza(p: Omit<Proceso, "args">, nombre: string, args: string[]): number {
  const c = COMANDOS[nombre.replace(/^\/(usr\/)?s?bin\//, "")];
  if (c) {
    try { return c({ ...p, args }) ?? 0; } catch (e) {
      // Red de seguridad: un error de disco que el comando no ha tratado sale con su nombre.
      if (e instanceof ErrorFs) { p.err(`${nombre}: ${e.message}`); return 1; }
      if (e instanceof FaltaValor) { p.err(`${nombre}: ${e.message}`); return 2; }
      throw e;
    }
  }
  if (nombre.includes("/")) {
    const ruta = normaliza(nombre, p.s.cwd);
    try { lee(p.m, p.usuario, ruta); } catch (e) {
      if (e instanceof ErrorFs && e.codigo !== "EACCES") { p.err(`bash: ${nombre}: ${e.message}`); return e.codigo === "ENOENT" ? 127 : 126; }
    }
    throw new NoSimulado("Ejecutar scripts o programas por su ruta existe en Linux, pero este simulador no lo incluye.");
  }
  if (EN_LINUX.has(nombre)) throw new NoSimulado(`«${nombre}» existe en Linux, pero este simulador no lo incluye. Prueba con otro camino: hay varios que funcionan.`);
  p.err(p.conSudo ? `sudo: ${nombre}: orden no encontrada` : `${nombre}: orden no encontrada`);
  return 127;
}

function ejecutaTuberia(m: Maquina, s: Sesion, ordenes: Orden[], sale: Trozo[], pon: (e: Efecto) => void): number {
  let entrada: string | null = null, codigo = 0;
  ordenes.forEach((o, i) => {
    const ultimo = i === ordenes.length - 1;
    // En una tubería cada orden va en su propia subshell: un cd no cambia de carpeta la sesión.
    const propia = ordenes.length > 1 ? { ...s, pila: [...s.pila] } : s;
    // Se aplican de izquierda a derecha, cada una sobre cómo haya dejado los canales la anterior.
    let a1: Redireccion | "salida" | "error" = "salida", a2: Redireccion | "salida" | "error" = "error";
    for (const r of o.redirecciones) {
      if (r.canal === "2>&1") a2 = a1;
      if (r.canal === "1" || r.canal === "ambos") a1 = r;
      if (r.canal === "2" || r.canal === "ambos") a2 = r;
    }
    // Los archivos de destino se abren (y se vacían) antes de lanzar el comando, con los permisos de la shell.
    for (const r of o.redirecciones) {
      if (r.canal === "2>&1" || r.destino === "/dev/null") continue;
      try { escribe(m, s.usuario, normaliza(r.destino, s.cwd), "", m.ahora, { anade: r.anade }); } catch (e) {
        if (!(e instanceof ErrorFs)) throw e;
        sale.push({ canal: 2, texto: `bash: ${r.destino}: ${e.message}\n` });
        codigo = 1;
        entrada = "";
        return;
      }
    }
    if (o.entrada !== null) {
      try {
        const n = leeArchivo(m, s.usuario, normaliza(o.entrada, s.cwd));
        if (n.oculto) throw new NoSimulado(`«${o.entrada}» es enorme: leerlo entero tardaría muchos minutos. Mira el final con tail.`);
        entrada = n.texto;
      } catch (e) {
        if (!(e instanceof ErrorFs)) throw e;
        sale.push({ canal: 2, texto: `bash: ${o.entrada}: ${e.message}\n` });
        codigo = 1;
        entrada = "";
        return;
      }
    }
    if (!o.args.length) return;
    let lleno = false, escrito = 0;
    const aArchivo = (r: Redireccion, t: string): void => {
      if (r.destino === "/dev/null" || lleno) return;
      if ((escrito += t.length) > 5_000_000) throw new NoSimulado("Ese archivo se haría enorme, y este simulador no llega a tanto.");
      try { escribe(m, s.usuario, normaliza(r.destino, s.cwd), t, m.ahora, { anade: true }); } catch (e) {
        if (!(e instanceof ErrorFs) || e.codigo !== "ENOSPC") throw e;
        if (!lleno) sale.push({ canal: 2, texto: `${o.args[0] === "echo" ? "bash: " : ""}${o.args[0]}: error de escritura: ${e.message}\n` });
        lleno = true;
      }
    };
    let tubo = "";
    const manda = (a: Redireccion | "salida" | "error", t: string): void => {
      if (typeof a === "object") aArchivo(a, t);
      else if (a === "error") sale.push({ canal: 2, texto: t });
      else if (ultimo) sale.push({ canal: 1, texto: t });
      else tubo += t;
    };
    const uno = (t: string): void => manda(a1, t), dos = (t: string): void => manda(a2, t);
    const [nombre, ...args] = o.args as [string, ...string[]];
    if (NO_PALABRAS.has(nombre)) throw new NoSimulado(`«${nombre}» forma parte del lenguaje de bash, pero este simulador no incluye bucles ni condiciones.`);
    codigo = lanza({
      m, s: propia, usuario: s.usuario, entrada: i === 0 && o.entrada === null ? null : entrada, pantalla: ultimo && a1 === "salida", conSudo: false,
      escribe: uno, sal: (t) => uno(`${t}\n`), err: (t) => dos(`${t}\n`), efecto: pon,
    }, nombre, args);
    if (lleno) codigo = 1;
    entrada = tubo;
  });
  return codigo;
}

/** Ejecuta una línea completa. Nunca lanza: lo que no se puede simular se dice como tal. */
export function ejecuta(m: Maquina, s: Sesion, linea: string): Resultado {
  const trozos: Trozo[] = [];
  let efecto: Efecto | null = null;
  const texto = linea.trim();
  if (!texto) return { trozos, efecto };
  if (s.historial.at(-1) !== texto) s.historial.push(texto);
  pasaTiempo(m, 7);
  try {
    if (texto.length > 20_000) throw new NoSimulado("Esa orden es larguísima: este simulador no llega a tanto. Si era el contenido de un archivo, pégalo en el editor: nano ARCHIVO.");
    let grupo: Ficha[] = [], enlace = ";";
    const corre = (): void => {
      const toca = enlace === ";" || (enlace === "&&" ? s.salida === 0 : s.salida !== 0);
      if (toca && grupo.length) s.salida = ejecutaTuberia(m, s, prepara(m, s, grupo), trozos, (e) => { efecto = e; });
      grupo = [];
    };
    const fichas = trocea(texto);
    fichas.forEach((f, i) => {
      if ("op" in f && ["&&", "||", ";"].includes(f.op)) {
        if (!grupo.length || (f.op !== ";" && i === fichas.length - 1)) throw new ErrorSintaxis(YA_USADO(f.op));
        corre();
        enlace = f.op;
      } else if ("op" in f && f.op === "&") throw new NoSimulado("Lanzar procesos en segundo plano con & existe en Linux, pero este simulador no lo incluye.");
      else grupo.push(f);
    });
    corre();
  } catch (e) {
    if (e instanceof NoSimulado) { trozos.push({ canal: "sim", texto: `${e.message}\n` }); s.salida = 125; }
    else if (e instanceof ErrorSintaxis) { trozos.push({ canal: 2, texto: `${e.message}\n` }); s.salida = 2; }
    else throw e;
  }
  return { trozos, efecto };
}

/** admin@srv01:/var/www$ */
export function prompt(m: Maquina, s: Sesion): string {
  const casa = m.cuentas[s.usuario]?.casa ?? "/";
  const aqui = s.cwd === casa ? "~" : s.cwd.startsWith(`${casa}/`) ? `~${s.cwd.slice(casa.length)}` : s.cwd;
  return `${s.usuario}@${m.nombre}:${aqui}${s.usuario === "root" ? "#" : "$"}`;
}

registraLanzador((p, nombre, args) => lanza(p, nombre, args));

/** sh -c "…": una línea entera con otro usuario. Con sudo delante, también la redirección se hace como root. */
COMANDOS.sh = COMANDOS.bash = (p) => {
  if (p.args[0] !== "-c" || p.args.length !== 2) throw new NoSimulado("De bash, este simulador incluye bash -c \"ORDEN\" y, con sudo, abrir una consola de root.");
  const s: Sesion = { ...p.s, usuario: p.usuario, historial: [], pila: [] }, r = ejecuta(p.m, s, p.args[1]!);
  for (const t of r.trozos) { if (t.canal === "sim") throw new NoSimulado(t.texto.trimEnd()); if (t.canal === 1) p.escribe(t.texto); else p.err(t.texto.replace(/\n$/, "")); }
  return s.salida;
};
