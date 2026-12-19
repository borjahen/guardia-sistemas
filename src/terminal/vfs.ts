/**
 * Sistema de archivos virtual con dueños y permisos. Son datos planos (se pueden guardar como JSON) y funciones
 * que reciben siempre en nombre de qué usuario se actúa, para que los permisos se comprueben en un solo sitio.
 */

interface NodoBase {
  dueno: string;
  grupo: string;
  /** Permisos en octal, sin el tipo: 0o644. */
  modo: number;
  /** Última modificación, en milisegundos. */
  fecha: number;
}
export interface Archivo extends NodoBase {
  tipo: "archivo";
  texto: string;
  /** Para binarios simulados: lo que diría `file` y su tamaño. El texto queda vacío. */
  binario?: { clase: string; bytes: number };
  /** Punto de conexión entre procesos, como el de PHP. En `ls -l` sale con una s. */
  socket?: boolean;
}
export interface Carpeta extends NodoBase {
  tipo: "carpeta";
  hijos: Record<string, Nodo>;
}
export interface Enlace extends NodoBase {
  tipo: "enlace";
  destino: string;
}
export type Nodo = Archivo | Carpeta | Enlace;

export interface Cuenta {
  uid: number;
  gid: number;
  grupos: string[];
  casa: string;
  shell: string;
}
export interface Disco {
  raiz: Carpeta;
  cuentas: Record<string, Cuenta>;
  /** Grupo → GID. */
  grupos: Record<string, number>;
}

export type CodigoError = "ENOENT" | "ENOTDIR" | "EACCES" | "EISDIR" | "EEXIST" | "ENOTEMPTY" | "EPERM" | "ELOOP" | "EINVAL";
const TEXTO_ERROR: Record<CodigoError, string> = {
  ENOENT: "No existe el archivo o el directorio",
  ENOTDIR: "No es un directorio",
  EACCES: "Permiso denegado",
  EISDIR: "Es un directorio",
  EEXIST: "El archivo ya existe",
  ENOTEMPTY: "El directorio no está vacío",
  EPERM: "Operación no permitida",
  ELOOP: "Demasiados niveles de enlaces simbólicos",
  EINVAL: "Argumento inválido",
};
export class ErrorFs extends Error {
  constructor(readonly codigo: CodigoError) { super(TEXTO_ERROR[codigo]); }
}

/* ---------- rutas ---------- */
export function normaliza(ruta: string, cwd = "/"): string {
  const partes: string[] = [];
  for (const p of (ruta.startsWith("/") ? ruta : `${cwd}/${ruta}`).split("/")) {
    if (p === "..") partes.pop();
    else if (p && p !== ".") partes.push(p);
  }
  return "/" + partes.join("/");
}
export const padreDe = (ruta: string): string => ruta.slice(0, ruta.lastIndexOf("/")) || "/";
export const nombreDe = (ruta: string): string => ruta.slice(ruta.lastIndexOf("/") + 1);
export const une = (carpeta: string, nombre: string): string => (carpeta.endsWith("/") ? carpeta + nombre : `${carpeta}/${nombre}`);

/* ---------- permisos ---------- */
export type Permiso = "r" | "w" | "x";
const BIT: Record<Permiso, number> = { r: 4, w: 2, x: 1 };

export function puede(d: Disco, usuario: string, n: Nodo, p: Permiso): boolean {
  if (n.tipo === "enlace") return true;
  // root entra en todo; para ejecutar un archivo, alguien tiene que tener la x.
  if (usuario === "root") return p !== "x" || n.tipo === "carpeta" || (n.modo & 0o111) !== 0;
  const c = d.cuentas[usuario];
  const turno = n.dueno === usuario ? 6 : c?.grupos.includes(n.grupo) ? 3 : 0;
  return ((n.modo >> turno) & BIT[p]) !== 0;
}

/* ---------- resolver ---------- */
export interface Resuelto { nodo: Nodo; ruta: string }

/** Recorre la ruta comprobando el permiso de paso (x) de cada carpeta. Sigue enlaces salvo, si se pide, el último. */
export function resuelve(d: Disco, usuario: string, ruta: string, opts: { sinSeguir?: boolean } = {}, vueltas = 0): Resuelto {
  if (vueltas > 10) throw new ErrorFs("ELOOP");
  const partes = normaliza(ruta).split("/").filter(Boolean);
  let nodo: Nodo = d.raiz, aqui = "/";
  for (let i = 0; i < partes.length; i++) {
    if (nodo.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
    if (!puede(d, usuario, nodo, "x")) throw new ErrorFs("EACCES");
    const hijo: Nodo | undefined = Object.hasOwn(nodo.hijos, partes[i]!) ? nodo.hijos[partes[i]!] : undefined;
    if (!hijo) throw new ErrorFs("ENOENT");
    const ultimo = i === partes.length - 1;
    if (hijo.tipo === "enlace" && !(ultimo && opts.sinSeguir)) {
      const destino = normaliza(hijo.destino, aqui);
      return resuelve(d, usuario, [destino, ...partes.slice(i + 1)].join("/"), opts, vueltas + 1);
    }
    nodo = hijo;
    aqui = une(aqui, partes[i]!);
  }
  return { nodo, ruta: aqui };
}
export function existe(d: Disco, usuario: string, ruta: string): boolean {
  try { resuelve(d, usuario, ruta); return true; } catch { return false; }
}

/** Carpeta que contiene la ruta, ya resuelta. Sirve para crear, borrar y renombrar. */
function carpetaPadre(d: Disco, usuario: string, ruta: string): Carpeta {
  const p = resuelve(d, usuario, padreDe(normaliza(ruta))).nodo;
  if (p.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
  return p;
}
function carpetaModificable(d: Disco, usuario: string, ruta: string): Carpeta {
  const p = carpetaPadre(d, usuario, ruta);
  if (!puede(d, usuario, p, "x") || !puede(d, usuario, p, "w")) throw new ErrorFs("EACCES");
  return p;
}

/* ---------- leer ---------- */
export function lista(d: Disco, usuario: string, ruta: string): [string, Nodo][] {
  const { nodo } = resuelve(d, usuario, ruta);
  if (nodo.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
  if (!puede(d, usuario, nodo, "r")) throw new ErrorFs("EACCES");
  return Object.entries(nodo.hijos).sort(([a], [b]) => comparaNombres(a, b));
}
/** Como ordena `ls` en español: sin hacer caso de puntos iniciales ni de mayúsculas. */
export const comparaNombres = (a: string, b: string): number => {
  const limpia = (s: string): string => s.replace(/^\W+/, "");
  return limpia(a).localeCompare(limpia(b), "es", { sensitivity: "base" }) || (a < b ? -1 : 1);
};
export function leeArchivo(d: Disco, usuario: string, ruta: string): Archivo {
  const { nodo } = resuelve(d, usuario, ruta);
  if (nodo.tipo === "carpeta") throw new ErrorFs("EISDIR");
  if (nodo.tipo !== "archivo") throw new ErrorFs("ENOENT");
  if (!puede(d, usuario, nodo, "r")) throw new ErrorFs("EACCES");
  return nodo;
}
export const lee = (d: Disco, usuario: string, ruta: string): string => leeArchivo(d, usuario, ruta).texto;

export const bytesDe = (n: Nodo): number =>
  n.tipo === "archivo" ? (n.binario?.bytes ?? new TextEncoder().encode(n.texto).length) : n.tipo === "enlace" ? n.destino.length : 4096;

/* ---------- escribir ---------- */
const grupoDe = (d: Disco, usuario: string): string => {
  const gid = d.cuentas[usuario]?.gid;
  return Object.keys(d.grupos).find((g) => d.grupos[g] === gid) ?? usuario;
};
export const grupoPrincipal = grupoDe;

/** Ruta a la que apunta un enlace, o null si la ruta no es un enlace. */
function enlaceFinal(d: Disco, usuario: string, ruta: string): string | null {
  try {
    const r = resuelve(d, usuario, ruta, { sinSeguir: true });
    return r.nodo.tipo === "enlace" ? normaliza(r.nodo.destino, padreDe(r.ruta)) : null;
  } catch { return null; }
}

/** Escribe en un archivo, creándolo si hace falta. El contenido se conserva byte a byte. */
export function escribe(d: Disco, usuario: string, ruta: string, texto: string, fecha: number, opts: { anade?: boolean } = {}): void {
  let nodo: Nodo | null = null;
  try { nodo = resuelve(d, usuario, ruta).nodo; } catch (e) {
    if (!(e instanceof ErrorFs) || e.codigo !== "ENOENT") throw e;
    // Un enlace cuyo destino no existe: se crea el destino, no un archivo en lugar del enlace.
    const r = enlaceFinal(d, usuario, ruta);
    if (r) { escribe(d, usuario, r, texto, fecha, opts); return; }
  }
  if (nodo) {
    if (nodo.tipo === "carpeta") throw new ErrorFs("EISDIR");
    if (nodo.tipo !== "archivo") throw new ErrorFs("ENOENT");
    if (!puede(d, usuario, nodo, "w")) throw new ErrorFs("EACCES");
    nodo.texto = opts.anade ? nodo.texto + texto : texto;
    delete nodo.binario;
    nodo.fecha = fecha;
    return;
  }
  const padre = carpetaModificable(d, usuario, ruta);
  padre.hijos[nombreDe(normaliza(ruta))] = { tipo: "archivo", dueno: usuario, grupo: grupoDe(d, usuario), modo: 0o644, fecha, texto };
  padre.fecha = fecha;
}

export function creaCarpeta(d: Disco, usuario: string, ruta: string, fecha: number): void {
  const nombre = nombreDe(normaliza(ruta)), padre = carpetaPadre(d, usuario, ruta);
  if (!nombre || Object.hasOwn(padre.hijos, nombre)) throw new ErrorFs("EEXIST");
  if (!puede(d, usuario, padre, "w") || !puede(d, usuario, padre, "x")) throw new ErrorFs("EACCES");
  padre.hijos[nombre] = { tipo: "carpeta", dueno: usuario, grupo: grupoDe(d, usuario), modo: 0o755, fecha, hijos: {} };
  padre.fecha = fecha;
}

/** En una carpeta con la marca t, como /tmp, cada uno solo puede quitar lo suyo. */
export function quitable(usuario: string, padre: Carpeta, nodo: Nodo): void {
  if (padre.modo & 0o1000 && usuario !== "root" && nodo.dueno !== usuario && padre.dueno !== usuario) throw new ErrorFs("EPERM");
}

/** Coloca un nodo en una ruta, sustituyendo lo que hubiera. */
export function coloca(d: Disco, usuario: string, ruta: string, nodo: Nodo, fecha: number): void {
  const padre = carpetaModificable(d, usuario, ruta);
  padre.hijos[nombreDe(normaliza(ruta))] = nodo;
  padre.fecha = fecha;
}

export function borra(d: Disco, usuario: string, ruta: string, fecha: number): void {
  const nombre = nombreDe(normaliza(ruta));
  if (!nombre) throw new ErrorFs("EACCES");
  const padre = carpetaPadre(d, usuario, ruta), nodo = padre.hijos[nombre];
  if (!nodo || !Object.hasOwn(padre.hijos, nombre)) throw new ErrorFs("ENOENT");
  if (!puede(d, usuario, padre, "w") || !puede(d, usuario, padre, "x")) throw new ErrorFs("EACCES");
  quitable(usuario, padre, nodo);
  // Una carpeta con contenido solo se vacía si se puede escribir en ella.
  const vacia = (n: Nodo): void => {
    if (n.tipo !== "carpeta" || !Object.keys(n.hijos).length) return;
    if (!puede(d, usuario, n, "w") || !puede(d, usuario, n, "x")) throw new ErrorFs("EACCES");
    Object.values(n.hijos).forEach(vacia);
  };
  vacia(nodo);
  delete padre.hijos[nombre];
  padre.fecha = fecha;
}

/** Copia un nodo como lo haría `cp`: el que copia pasa a ser el dueño, salvo que se conserve todo (-a, -p). */
export function duplica(d: Disco, usuario: string, n: Nodo, fecha: number, conserva: boolean): Nodo {
  const base = conserva && usuario === "root"
    ? { dueno: n.dueno, grupo: n.grupo, modo: n.modo, fecha: n.fecha }
    : { dueno: usuario, grupo: grupoDe(d, usuario), modo: conserva ? n.modo : n.modo & ~0o022, fecha: conserva ? n.fecha : fecha };
  if (n.tipo === "archivo") return { ...base, tipo: "archivo", texto: n.texto, ...(n.binario ? { binario: { ...n.binario } } : {}) };
  if (n.tipo === "enlace") return { ...base, modo: 0o777, tipo: "enlace", destino: n.destino };
  return { ...base, tipo: "carpeta", hijos: Object.fromEntries(Object.entries(n.hijos).map(([k, h]) => [k, duplica(d, usuario, h, fecha, conserva)])) };
}

/** Recorre un árbol sin comprobar permisos. Para revisiones internas, no para comandos. */
export function* recorre(nodo: Nodo, ruta: string): Generator<[string, Nodo]> {
  yield [ruta, nodo];
  if (nodo.tipo === "carpeta") for (const [k, h] of Object.entries(nodo.hijos)) yield* recorre(h, une(ruta, k));
}

/* ---------- permisos en texto ---------- */
export function modoTexto(n: Nodo): string {
  const tipo = n.tipo === "carpeta" ? "d" : n.tipo === "enlace" ? "l" : n.socket ? "s" : "-";
  const tres = (v: number): string => (v & 4 ? "r" : "-") + (v & 2 ? "w" : "-") + (v & 1 ? "x" : "-");
  const m = n.tipo === "enlace" ? 0o777 : n.modo;
  const t = tipo + tres((m >> 6) & 7) + tres((m >> 3) & 7) + tres(m & 7);
  return m & 0o1000 ? t.slice(0, -1) + (m & 1 ? "t" : "T") : t;
}

/** Aplica un modo de chmod (octal o simbólico). Devuelve null si no se entiende. */
export function aplicaModo(expr: string, actual: number, esCarpeta: boolean): number | null {
  if (/^0?[0-7]{1,3}$/.test(expr)) return parseInt(expr, 8);
  let m = actual;
  for (const parte of expr.split(",")) {
    const c = parte.match(/^([ugoa]*)((?:[-+=][rwxX]*)+)$/);
    if (!c) return null;
    const quien = c[1] === "" || c[1]!.includes("a") ? "ugo" : c[1]!;
    for (const op of c[2]!.match(/[-+=][rwxX]*/g)!) {
      let bits = 0;
      for (const l of op.slice(1)) bits |= l === "X" ? (esCarpeta || m & 0o111 ? 1 : 0) : BIT[l as Permiso];
      for (const q of quien) {
        const turno = q === "u" ? 6 : q === "g" ? 3 : 0;
        // Sin decir a quién, la umask (022) protege la escritura de grupo y resto, como en el chmod real.
        const b = c[1] === "" && q !== "u" ? bits & ~2 : bits;
        if (op[0] === "+") m |= b << turno;
        else if (op[0] === "-") m &= ~(b << turno);
        else m = (m & ~(7 << turno)) | (b << turno);
      }
    }
  }
  return m;
}
