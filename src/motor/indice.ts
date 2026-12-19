import type { Leccion, Reto, RetoComando, Zona } from "../contenido/tipos";
import { ZONAS } from "../contenido/zonas";

export interface Ubicacion {
  reto: Reto;
  zona: Zona;
  leccion: Leccion;
}

/** Todos los retos en el orden del temario. */
export const RETOS: Ubicacion[] = ZONAS.flatMap((zona) => zona.lecciones.flatMap((leccion) => leccion.retos.map((reto) => ({ reto, zona, leccion }))));
export const RETO = new Map<string, Ubicacion>(RETOS.map((u) => [u.reto.id, u]));
export const ZONA = new Map<string, Zona>(ZONAS.map((z) => [z.id, z]));
export const LECCION = new Map<string, Leccion>(ZONAS.flatMap((z) => z.lecciones.map((l): [string, Leccion] => [l.id, l])));

/** Fichas que se ofrecen en un reto de construir comandos. */
export const fichasDeComando = (r: RetoComando): string[] => [...r.validos[0]!, ...r.trampas];
