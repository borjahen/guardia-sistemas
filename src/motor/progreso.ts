import { ZONAS } from "../contenido/zonas";
import type { Leccion, Zona } from "../contenido/tipos";
import { RETOS, ZONA } from "./indice";
import { leeDato, ponDato } from "./almacen";
import { hoy, sumaDias } from "./util";

/** Registro de un reto: caja de repaso (0-5), aciertos, fallos, XP y día en que vuelve a tocar. */
export interface Registro {
  caja: number;
  aciertos: number;
  fallos: number;
  xp: number;
  toca: string;
  /** El último intento fue un fallo. */
  fallado?: boolean;
}

/** Nivel de ayuda de un tema (lección) y rachas que lo mueven. */
export interface Tema { nivel: number; bien: number; mal: number }

/** Lo que el jugador apunta al cerrar una avería. */
export interface Nota { averia: string; modo: "guiada" | "solo"; comando: string; porque: string; fecha: string }

export interface Estado {
  version: 1;
  retos: Record<string, Registro>;
  /** Retos respondidos cada día. El total de días practicados nunca baja. */
  dias: Record<string, number>;
  /** Explicaciones ya enseñadas («visto») o saltadas con «Ya lo conozco» («sabido»). */
  conocidos: Record<string, "visto" | "sabido">;
  temas: Record<string, Tema>;
  /** Averías cerradas: XP ganada en cada modo. */
  averias: Record<string, { guiada?: number; solo?: number }>;
  chuleta: Nota[];
}

const CLAVE = "guardia.progreso.v1";
/** Días hasta el siguiente repaso según la caja. */
const INTERVALOS = [0, 1, 3, 7, 14, 30];
export const RANGOS: [number, string][] = [[0, "En prácticas"], [150, "Soporte N1"], [500, "Soporte N2"], [1200, "Sistemas júnior"], [2500, "Sistemas"], [4500, "Cloud"], [7000, "Seguridad cloud"]];

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const vacio = (): Estado => ({ version: 1, retos: {}, dias: {}, conocidos: {}, temas: {}, averias: {}, chuleta: [] });

/** Lee lo guardado sin fiarse de su forma: un dato roto no puede impedir que arranque el juego. */
export function normaliza(v: unknown): Estado {
  const e = vacio();
  if (!esObjeto(v)) return e;
  const n = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) ? Math.max(0, x) : 0);
  if (esObjeto(v.retos)) for (const [id, r] of Object.entries(v.retos)) {
    if (esObjeto(r)) e.retos[id] = { caja: Math.min(5, n(r.caja)), aciertos: n(r.aciertos), fallos: n(r.fallos), xp: n(r.xp), toca: typeof r.toca === "string" ? r.toca : "", ...(r.fallado === true ? { fallado: true } : {}) };
  }
  if (esObjeto(v.dias)) for (const [d, c] of Object.entries(v.dias)) if (/^\d{4}-\d{2}-\d{2}$/.test(d) && n(c) > 0) e.dias[d] = n(c);
  if (esObjeto(v.conocidos)) for (const [k, c] of Object.entries(v.conocidos)) if (c === "visto" || c === "sabido") e.conocidos[k] = c;
  if (esObjeto(v.temas)) for (const [k, t] of Object.entries(v.temas)) if (esObjeto(t)) e.temas[k] = { nivel: Math.min(2, Math.floor(n(t.nivel))), bien: n(t.bien), mal: n(t.mal) };
  if (esObjeto(v.averias)) for (const [k, a] of Object.entries(v.averias)) if (esObjeto(a)) e.averias[k] = { ...(n(a.guiada) ? { guiada: n(a.guiada) } : {}), ...(n(a.solo) ? { solo: n(a.solo) } : {}) };
  if (Array.isArray(v.chuleta)) e.chuleta = v.chuleta.filter((x): x is Nota => esObjeto(x) && ["averia", "comando", "porque", "fecha"].every((k) => typeof x[k] === "string")).map((x) => ({ averia: x.averia, modo: x.modo === "solo" ? "solo" : "guiada", comando: x.comando, porque: x.porque, fecha: x.fecha }));
  return e;
}

export let estado: Estado = vacio();

/** Lo último que esta pestaña leyó o escribió. Si lo guardado es otra cosa, lo ha cambiado otra pestaña. */
let ultimo: string | null = null;

export function cargar(): void {
  ultimo = leeDato(CLAVE);
  try { estado = normaliza(JSON.parse(ultimo ?? "null")); } catch { estado = vacio(); }
}

/**
 * Recoge lo que haya guardado otra pestaña. Se llama antes de cada cambio, así que funciona también si esta pestaña
 * estaba dormida. Devuelve true si había algo nuevo.
 */
export function ponerseAlDia(): boolean {
  const g = leeDato(CLAVE);
  if (g === null || g === ultimo) return false;
  cargar();
  return true;
}

/** Devuelve false si el navegador no deja guardar (modo privado, sin espacio). */
export function guardar(): boolean {
  const t = JSON.stringify(estado);
  if (!ponDato(CLAVE, t)) return false;
  ultimo = t;
  return true;
}

function apuntaDia(): void {
  const t = hoy();
  estado.dias[t] = (estado.dias[t] ?? 0) + 1;
}

/** Apunta la primera respuesta a un reto en la ronda y devuelve la XP ganada. */
export function registra(id: string, bien: boolean, xp: number): number {
  ponerseAlDia();
  const t = hoy();
  const r: Registro = { ...(estado.retos[id] ?? { caja: 0, aciertos: 0, fallos: 0, xp: 0, toca: "" }) };
  if (id === "subred") { if (bien) r.aciertos++; else r.fallos++; }
  else if (bien) {
    if (!r.toca || r.toca <= t) { r.caja = Math.min(r.caja + 1, 5); r.toca = sumaDias(t, INTERVALOS[r.caja]!); }
    else xp = Math.min(xp, 2);
    r.aciertos++;
    delete r.fallado;
  } else { r.fallado = true; r.caja = Math.max(0, r.caja - 2); r.fallos++; r.toca = t; }
  r.xp += xp;
  estado.retos[id] = r;
  apuntaDia();
  guardar();
  return xp;
}

/** XP de propina por acertar en la repetición un reto ya apuntado. */
export function propina(id: string, xp: number): void {
  ponerseAlDia();
  const r = estado.retos[id];
  if (r && xp) { r.xp += xp; guardar(); }
}

/**
 * Cierra una avería: guarda la nota en la chuleta y da XP solo la primera vez en cada modo. Si no se puede guardar,
 * lo deja todo como estaba y devuelve null.
 */
export function cierraAveria(nota: Omit<Nota, "fecha">, xp: number): number | null {
  ponerseAlDia();
  const antes = structuredClone(estado);
  const a = (estado.averias[nota.averia] ??= {}), gana = a[nota.modo] ? 0 : xp;
  if (gana) a[nota.modo] = gana;
  estado.chuleta.unshift({ ...nota, fecha: hoy() });
  apuntaDia();
  if (guardar()) return gana;
  estado = antes;
  return null;
}
export function borraNota(i: number): void {
  // Si otra pestaña ha añadido notas, la posición ya no vale: se busca la misma nota.
  const nota = JSON.stringify(estado.chuleta[i]);
  ponerseAlDia();
  const aqui = estado.chuleta.findIndex((n) => JSON.stringify(n) === nota);
  if (aqui >= 0) estado.chuleta.splice(aqui, 1);
  guardar();
}

export const xpTotal = (): number =>
  Object.values(estado.retos).reduce((a, r) => a + r.xp, 0) + Object.values(estado.averias).reduce((a, x) => a + (x.guiada ?? 0) + (x.solo ?? 0), 0);
export const diasPracticados = (): number => Object.keys(estado.dias).length;
export const hechosHoy = (): number => estado.dias[hoy()] ?? 0;

export function rango(xp: number): { nombre: string; desde: number; hasta?: number; siguiente?: string } {
  let i = 0;
  RANGOS.forEach(([min], k) => { if (xp >= min) i = k; });
  const sig = RANGOS[i + 1];
  return { nombre: RANGOS[i]![1], desde: RANGOS[i]![0], hasta: sig?.[0], siguiente: sig?.[1] };
}

export interface Avance { dominio: number; vistos: number; total: number }
export function avanceLeccion(l: Leccion): Avance {
  let vistos = 0, suma = 0;
  for (const { id } of l.retos) {
    const r = estado.retos[id];
    if (r) { vistos++; suma += Math.min(r.caja, 3) / 3; }
  }
  return { dominio: suma / l.retos.length, vistos, total: l.retos.length };
}
export const claseLed = (a: Avance): string => (!a.vistos ? "" : a.dominio >= 0.999 ? "s3" : a.dominio >= 0.5 ? "s2" : "s1");
export const dominioZona = (z: Zona): number => z.lecciones.reduce((a, l) => a + avanceLeccion(l).dominio, 0) / z.lecciones.length;

/** «Ahora toca» sigue tu progreso: pasas al siguiente paso al dominar el 70 % del actual. */
export const RUTA = [["rd"], ["win", "inf"], ["az"]];
export const META = 0.7;
export function zonasQueTocan(): string[] {
  for (const g of RUTA) {
    const faltan = g.filter((z) => dominioZona(ZONA.get(z)!) < META);
    if (faltan.length) return faltan;
  }
  return ["az"];
}

export const repasosDeHoy = (): string[] =>
  RETOS.filter(({ reto }) => estado.retos[reto.id] && estado.retos[reto.id]!.toca <= hoy())
    .sort((a, b) => estado.retos[a.reto.id]!.caja - estado.retos[b.reto.id]!.caja).map((u) => u.reto.id);
export const fallosPendientes = (): string[] =>
  RETOS.filter(({ reto }) => { const r = estado.retos[reto.id]; return r && (r.fallado || (r.fallos > 0 && r.caja <= 1)); }).map((u) => u.reto.id);

export const todasLasLecciones = (): Leccion[] => ZONAS.flatMap((z) => z.lecciones);
