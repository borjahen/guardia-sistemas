import type { RetoComando, Shell } from "../contenido/tipos";
import { desglosa, type Parte } from "./desglose";

/**
 * Comandos en los que el orden sí importa, aunque a primera vista parezca que no. Contrastado en Ubuntu 24.04.
 * En los demás, las opciones valen en cualquier sitio detrás del comando, como hace GNU getopt y como hacen los
 * parámetros con nombre de PowerShell y de az.
 */
export const ORDEN_FIJO: Record<string, string> = {
  which: "es un script que deja de leer opciones en el primer nombre",
  tar: "si lo primero no lleva guion, lo toma por un bloque de opciones a la antigua",
  "Where-Object": "propiedad, operador y valor se escriben en ese orden",
};
/** find exige la carpeta antes de las condiciones: «paths must precede expression». */
const RUTA_PRIMERO = new Set(["find"]);

const permuta = <T>(a: readonly T[]): T[][] => (a.length < 2 ? [[...a]] : a.flatMap((x, i) => permuta([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));

interface Unidad { toks: string[]; opcion: boolean }
/** Agrupa cada opción con su valor; un bloque { … } cuenta como un solo valor. */
function unidades(partes: readonly Parte[], shell: Shell): Unidad[] {
  const sale: Unidad[] = [];
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i]!;
    const opcion = p.clase === "opt" || p.tok.startsWith("-") || p.tok === "2>/dev/null" || (shell === "cmd" && p.tok.startsWith("/"));
    const toks = [p.tok];
    if (partes[i + 1]?.tok === "{") { while (toks.at(-1) !== "}" && i + 1 < partes.length) toks.push(partes[++i]!.tok); }
    else if (opcion && partes[i + 1]?.clase === "val") toks.push(partes[++i]!.tok);
    else if (p.clase === "op" && !opcion && partes[i + 1]) toks.push(partes[++i]!.tok); // > archivo
    sale.push({ toks, opcion: opcion || (p.clase === "op" && toks.length === 2) });
  }
  return sale;
}

/** Formas de escribir el mismo comando cambiando de sitio las opciones. Los argumentos conservan su orden. */
export function otrosOrdenes(tokens: readonly string[], shell: Shell, conFijos = false): string[][] {
  const tramos: Parte[][] = [[]];
  for (const p of desglosa(tokens, shell)) { if (p.tok === "|") tramos.push([]); else tramos.at(-1)!.push(p); }
  const porTramo = tramos.map((t) => {
    let i = 0;
    while (i < t.length && (t[i]!.clase === "cmd" || t[i]!.clase === "sub")) i++;
    const orden = t.slice(0, i).filter((p) => p.clase === "cmd").at(-1)?.tok ?? "", todo = t.map((p) => p.tok);
    if (ORDEN_FIJO[orden] && !conFijos) return [todo];
    const us = unidades(t.slice(i), shell), fijas = us.filter((u) => !u.opcion);
    return permuta(us)
      .filter((u) => u.filter((x) => !x.opcion).every((x, k) => x === fijas[k]))
      .filter((u) => conFijos || !RUTA_PRIMERO.has(orden) || u.findIndex((x) => !x.opcion) <= u.findIndex((x) => x.opcion && x.toks[0] !== "2>/dev/null") || !u.some((x) => x.opcion))
      .map((u) => [...todo.slice(0, i), ...u.flatMap((x) => x.toks)]);
  });
  return porTramo.reduce<string[][]>((acc, t, k) => (k ? acc.flatMap((a) => t.map((x) => [...a, "|", ...x])) : t), []);
}

/** Forma válida a la que corresponde lo que ha escrito el jugador, o null si no vale. */
export function formaValida(r: RetoComando, puesto: readonly string[]): string[] | null {
  const t = puesto.join(" ");
  return r.validos.find((v) => v.join(" ") === t) ?? r.validos.find((v) => v.length === puesto.length && otrosOrdenes(v, r.shell ?? "lx").some((o) => o.join(" ") === t)) ?? null;
}

/** Salida de la forma elegida: la suya, la de referencia si es el mismo comando, o null si no se enseña ninguna. */
export function salidaDe(r: RetoComando, forma: readonly string[]): string | null | undefined {
  const propia = r.salidas?.[forma.join(" ")];
  return propia === undefined ? r.salida : propia;
}
