import type { Maquina, Sesion } from "../maquina";
import type { Resultado } from "../shell";
import type { Averia } from "./tipos";

/** Una orden ya ejecutada, con todo lo que enseñó, también lo que se abrió en el editor o en less. */
export interface Hecha { linea: string; codigo: number; texto: string }

export function hecha(linea: string, s: Sesion, r: Resultado): Hecha {
  const abierto = r.efecto?.tipo === "editor" || r.efecto?.tipo === "visor" ? r.efecto.texto : "";
  return { linea, codigo: s.salida, texto: r.trozos.filter((t) => t.canal !== "sim").map((t) => t.texto).join("") + abierto };
}

/** Pasos cuya prueba acaba de salir en pantalla. Una vez vista, queda vista. */
export function apuntaEvidencias(a: Averia, m: Maquina, vistas: boolean[], o: Hecha): boolean[] {
  return a.pasos.map((p, i) => !!vistas[i] || (!!p.evidencia && (!p.estado || p.estado(m)) && p.evidencia(o)));
}

/** Un paso está hecho si se vio lo que había que ver y el servidor está como debe. */
export const pasosHechos = (a: Averia, m: Maquina, vistas: readonly boolean[]): boolean[] =>
  a.pasos.map((p, i) => (!p.evidencia || !!vistas[i]) && (!p.estado || p.estado(m)));
