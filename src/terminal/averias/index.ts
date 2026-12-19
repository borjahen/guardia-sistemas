import { error500 } from "./error500";
import { permisos } from "./permisos";
import { servicio } from "./servicio";
import type { Averia } from "./tipos";

export const AVERIAS: Averia[] = [error500, permisos, servicio];
export { apuntaEvidencias, hecha, pasoActual, pasosHechos } from "./guia";
export { ponAlDia } from "./servidor";
export type { Averia, PasoAveria, Revision } from "./tipos";
