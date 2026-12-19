import { FICHAS } from "../contenido/fichas";
import type { Shell } from "../contenido/tipos";

/** Extracto de una página man: línea NAME, sinopsis y las opciones que explica la ficha. */
export interface ManOriginal { src: string; n: string; s: string[]; o: Record<string, { h: string; d?: string }> }
/** Página de tldr en una plataforma: descripción, ejemplos [explicación, comando], si está en español y enlace. */
export interface PaginaTldr { d?: string; x: [string, string][]; es?: number; u?: string }
export type Plataforma = "c" | "l" | "w";
export type PaginasTldr = Partial<Record<Plataforma, PaginaTldr>>;

function unaVez<T>(url: string): () => Promise<T | null> {
  let p: Promise<T | null> | null = null;
  return () => (p ??= fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.json() as Promise<T>; }).catch(() => { p = null; return null; }));
}
/** En la edición de Claude no se puede pedir nada fuera: los datos van dentro del archivo. */
function dentro<T>(cual: "man" | "tldr"): () => Promise<T | null> {
  let p: Promise<T | null> | null = null;
  return () => (p ??= import("virtual:datos").then((d) => JSON.parse(d[cual]) as T));
}
type Man = { cmds: Record<string, ManOriginal> };
type Tldr = { pages: Record<string, PaginasTldr> };
export const datosMan = __CLAUDE__ ? dentro<Man>("man") : unaVez<Man>("./datos/man.json");
export const datosTldr = __CLAUDE__ ? dentro<Tldr>("tldr") : unaVez<Tldr>("./datos/tldr.json");

export const ordenPlataformas = (a: Shell): Plataforma[] => (a === "lx" ? ["l", "c", "w"] : a === "cmd" || a === "ps" ? ["w", "c", "l"] : ["c", "l", "w"]);
export const clavesManual = (): string[] => Object.keys(FICHAS).filter((k) => FICHAS[k]!.sintaxis !== "—");
