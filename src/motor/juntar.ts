import { leeDato, ponDato } from "./almacen";
import { claveNota, estado, normaliza, pon, ponerseAlDia, type Estado, type Nota, type Parte, type Registro, type Tema } from "./progreso";

/**
 * Juntar el progreso de varios dispositivos sin perder nada y sin contar nada dos veces. Las cuentas (aciertos, XP,
 * retos por día) se llevan por dispositivo: de cada uno vale la cifra más alta, y el total es la suma. Así da igual
 * en qué orden lleguen las copias o que la misma llegue varias veces.
 */
export interface Copia { aparato: string; estado: Estado }

const CLAVE_APARATO = "guardia.aparato.v1";
let enMemoria = "";
/** Nombre al azar de este dispositivo. No dice nada de él ni de quién juega. */
export function aparato(): string {
  const g = leeDato(CLAVE_APARATO);
  if (g && /^[a-z0-9]{6,20}$/.test(g)) return g;
  enMemoria ||= Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join("");
  ponDato(CLAVE_APARATO, enMemoria);
  return enMemoria;
}
export const miCopia = (): Copia => ({ aparato: aparato(), estado });

const suma = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);
/** Lo que ha hecho cada dispositivo, con lo de este aparte: es el total menos lo de los demás. */
function porAparato({ aparato: yo, estado: e }: Copia): Record<string, Parte> {
  const otras = { ...e.partes };
  // Si una copia trae cuentas con el nombre de su propio dispositivo, ya están en el total.
  delete otras[yo];
  const de = Object.values(otras), resto = (total: number, f: (p: Parte) => number): number => Math.max(0, total - suma(de.map(f)));
  return {
    ...otras,
    [yo]: {
      retos: Object.fromEntries(Object.entries(e.retos).map(([id, r]) => [id, [resto(r.aciertos, (p) => p.retos[id]?.[0] ?? 0), resto(r.fallos, (p) => p.retos[id]?.[1] ?? 0), resto(r.xp, (p) => p.retos[id]?.[2] ?? 0)]])),
      dias: Object.fromEntries(Object.entries(e.dias).map(([d, n]) => [d, resto(n, (p) => p.dias[d] ?? 0)])),
    },
  };
}
const union = (a: object | undefined, b: object | undefined): string[] => [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])];
function mayor(a: Parte | undefined, b: Parte | undefined): Parte {
  const p: Parte = { retos: {}, dias: {} };
  for (const id of union(a?.retos, b?.retos)) {
    const x = a?.retos[id] ?? [0, 0, 0], y = b?.retos[id] ?? [0, 0, 0], z: [number, number, number] = [Math.max(x[0], y[0]), Math.max(x[1], y[1]), Math.max(x[2], y[2])];
    if (z.some(Boolean)) p.retos[id] = z;
  }
  for (const d of union(a?.dias, b?.dias)) { const n = Math.max(a?.dias[d] ?? 0, b?.dias[d] ?? 0); if (n) p.dias[d] = n; }
  return p;
}
/** Compara por orden varios datos. Así, dos dispositivos que empatan eligen lo mismo. */
const gana = (a: (number | string)[], b: (number | string)[]): boolean => { const i = a.findIndex((x, k) => x !== b[k]); return i < 0 || a[i]! > b[i]!; };
const pesoReto = (r: Registro): (number | string)[] => [r.t ?? 0, r.caja, r.toca, r.fallado ? 0 : 1];
const pesoTema = (t: Tema): (number | string)[] => [t.t ?? 0, t.nivel, t.bien, -t.mal];

/** El progreso de `mia` con lo de `otra` añadido. `conBorradas`: una nota borrada en el otro dispositivo se borra también aquí. */
export function junta(mia: Copia, otra: Copia, conBorradas = true): Estado {
  const a = mia.estado, b = otra.estado, pa = porAparato(mia), pb = porAparato(otra);
  const partes = Object.fromEntries(union(pa, pb).map((k) => [k, mayor(pa[k], pb[k])])), todas = Object.values(partes);
  const e: Estado = { version: 1, retos: {}, dias: {}, conocidos: { ...a.conocidos }, temas: {}, averias: {}, chuleta: [] };
  for (const id of union(a.retos, b.retos)) {
    const x = a.retos[id], y = b.retos[id], r = !y || (x && gana(pesoReto(x), pesoReto(y))) ? x! : y;
    e.retos[id] = { ...r, aciertos: suma(todas.map((p) => p.retos[id]?.[0] ?? 0)), fallos: suma(todas.map((p) => p.retos[id]?.[1] ?? 0)), xp: suma(todas.map((p) => p.retos[id]?.[2] ?? 0)) };
  }
  for (const d of union(a.dias, b.dias)) e.dias[d] = suma(todas.map((p) => p.dias[d] ?? 0));
  for (const [k, c] of Object.entries(b.conocidos)) if (e.conocidos[k] !== "visto") e.conocidos[k] = c;
  for (const k of union(a.temas, b.temas)) { const x = a.temas[k], y = b.temas[k]; e.temas[k] = !y || (x && gana(pesoTema(x), pesoTema(y))) ? x! : y; }
  for (const k of union(a.averias, b.averias)) {
    const modo = (m: "guiada" | "solo"): Partial<Record<typeof m, number>> => { const n = Math.max(a.averias[k]?.[m] ?? 0, b.averias[k]?.[m] ?? 0); return n ? { [m]: n } : {}; };
    e.averias[k] = { ...modo("guiada"), ...modo("solo") };
  }
  const borradas = new Set([...(a.borradas ?? []), ...(conBorradas ? (b.borradas ?? []) : [])]), tengo = new Set(a.chuleta.map(claveNota));
  const llegan = b.chuleta.filter((n) => !tengo.has(claveNota(n)));
  const orden = (n: Nota): string => `${n.fecha} ${n.id ?? ""}`;
  e.chuleta = [...a.chuleta, ...llegan].filter((n) => !borradas.has(claveNota(n)));
  if (llegan.length) e.chuleta.sort((x, y) => (orden(x) < orden(y) ? 1 : orden(x) > orden(y) ? -1 : 0));
  if (borradas.size) e.borradas = [...borradas].slice(-500);
  delete partes[mia.aparato];
  if (Object.keys(partes).length) e.partes = partes;
  return e;
}

/** Con las claves en orden, para saber si dos progresos dicen lo mismo. */
const ordenado = (x: unknown): unknown => (Array.isArray(x) ? x.map(ordenado) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([p], [q]) => (p < q ? -1 : 1)).map(([k, v]) => [k, ordenado(v)])) : x);
/** Igual digan lo que digan los nombres de dispositivo: se comparan las partes de todos. */
export const iguales = (a: Copia, b: Copia): boolean => {
  const plano = (c: Copia): string => JSON.stringify(ordenado({ ...c.estado, partes: Object.fromEntries(Object.entries(porAparato(c)).map(([k, p]): [string, Parte] => [k, mayor(p, undefined)]).filter(([, p]) => Object.keys(p.retos).length || Object.keys(p.dias).length)), chuleta: c.estado.chuleta.map((n) => JSON.stringify(ordenado(n))).sort(), borradas: [...(c.estado.borradas ?? [])].sort() }));
  return plano(a) === plano(b);
};

/** Añade otra copia al progreso de este dispositivo. Devuelve si ha cambiado algo y si se ha podido guardar. */
export function recoge(otra: Copia, conBorradas = true): { cambia: boolean; guardado: boolean } {
  ponerseAlDia();
  const mia = miCopia(), nuevo = junta(mia, otra, conBorradas);
  if (iguales(mia, { aparato: mia.aparato, estado: nuevo })) return { cambia: false, guardado: true };
  return { cambia: true, guardado: pon(nuevo) };
}

/* ---------- código para pasar el progreso a mano ---------- */
const MAXIMO = 4_000_000;
const huella = (t: string): string => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, "0"); };
async function pasa(b: Uint8Array, s: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array> {
  const r = (new Blob([b as Uint8Array<ArrayBuffer>]).stream() as ReadableStream).pipeThrough(s as ReadableWritablePair).getReader(), trozos: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > MAXIMO) { void r.cancel(); throw new Error("demasiado grande"); }
    trozos.push(value);
  }
  const todo = new Uint8Array(n);
  let i = 0;
  for (const t of trozos) { todo.set(t, i); i += t.length; }
  return todo;
}
const aTexto = (b: Uint8Array): string => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, ""); };
const aBytes = (t: string): Uint8Array => Uint8Array.from(atob(t.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export async function creaCodigo(c: Copia = miCopia()): Promise<string> {
  const plano = new TextEncoder().encode(JSON.stringify({ a: c.aparato, e: c.estado })), comprime = typeof CompressionStream !== "undefined";
  const cuerpo = aTexto(comprime ? await pasa(plano, new CompressionStream("deflate")) : plano);
  return `GUARDIA1.${comprime ? "z" : "p"}.${huella(cuerpo)}.${cuerpo}`;
}
/** Lee un código pegado. Devuelve null si está estropeado o incompleto: entonces no se toca nada. */
export async function leeCodigo(texto: string): Promise<Copia | null> {
  // Al pegar pueden colarse espacios y saltos de línea.
  const [marca, modo, h, cuerpo, ...sobra] = texto.replace(/\s+/g, "").split(".");
  if (marca !== "GUARDIA1" || !cuerpo || sobra.length || cuerpo.length > MAXIMO || h !== huella(cuerpo) || (modo !== "z" && modo !== "p")) return null;
  try {
    const b = aBytes(cuerpo), j = JSON.parse(new TextDecoder().decode(modo === "z" ? await pasa(b, new DecompressionStream("deflate")) : b)) as { a?: unknown; e?: unknown };
    if (typeof j?.a !== "string" || !/^[a-z0-9]{6,20}$/.test(j.a) || typeof j.e !== "object" || !j.e) return null;
    return { aparato: j.a, estado: normaliza(j.e) };
  } catch { return null; }
}
