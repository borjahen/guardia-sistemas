import type { Maquina } from "../maquina";

/** Lo que se ve al revisar el arreglo. `bien` es que funciona; `limpia`, que además no deja un problema peor. */
export interface Revision {
  bien: boolean;
  limpia: boolean;
  /** Qué ha pasado al probar, contado como lo vería el cliente. */
  resultado: string;
  /** Lo que hay que corregir o conviene avisar. */
  avisos: string[];
}

export interface PasoAveria {
  titulo: string;
  /** Se cumple según lo tecleado o el estado del servidor: vale cualquier camino. */
  hecho: (m: Maquina, historial: readonly string[]) => boolean;
  /** De menos a más. La última orienta casi del todo, pero no da la línea completa. */
  pistas: string[];
}

export interface Averia {
  id: string;
  nombre: string;
  resumen: string;
  ticket: { de: string; texto: string };
  /** Comandos que hay que haber visto antes de empezar. */
  requiere: string[];
  prepara: () => Maquina;
  /** Botón con el que se comprueba el arreglo. */
  prueba: string;
  revisa: (m: Maquina) => Revision;
  pasos: PasoAveria[];
  /** Fichas del teclado táctil propias de esta avería, además de las comunes. */
  fichas: string[];
  solucion: { orden: string; nota: string }[];
  porque: string;
  alternativas: string;
}

/** Si alguna de las órdenes tecleadas encaja. */
export const usa = (historial: readonly string[], re: RegExp): boolean => historial.some((l) => re.test(l));
