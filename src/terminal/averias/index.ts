import { disco } from "./disco";
import { dominio } from "./dominio";
import { error500 } from "./error500";
import { error502 } from "./error502";
import { permisos } from "./permisos";
import { servicio } from "./servicio";
import type { Averia } from "./tipos";

/** De más fácil a más difícil. */
export const AVERIAS: Averia[] = [error502, error500, permisos, servicio, dominio, disco];
export { apuntaEvidencias, hecha, pasoActual, pasosHechos } from "./guia";
export { ponAlDia } from "./servidor";
export type { Averia, PasoAveria, Revision } from "./tipos";
