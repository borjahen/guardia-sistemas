import { linux } from "./linux";
import { redes } from "./redes";
import { windows } from "./windows";
import { infraestructura } from "./infraestructura";
import { azure } from "./azure";
import { seguridad } from "./seguridad";
import type { Zona } from "../tipos";

/** Orden de los racks en la sala. */
export const ZONAS: Zona[] = [linux, redes, windows, infraestructura, azure, seguridad];
