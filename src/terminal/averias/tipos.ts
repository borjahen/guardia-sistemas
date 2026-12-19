import type { Maquina } from "../maquina";
import type { Hecha } from "./guia";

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
  /** Comandos que ayudan en este paso, para poder abrir su explicación. */
  comandos: string[];
  /** Diagnósticos: la orden encontró lo que buscaba. Se mira lo que enseñó, no cómo se escribió. */
  evidencia?: (o: Hecha) => boolean;
  /** Arreglos: cómo tiene que estar el servidor. Vale cualquier camino. */
  estado?: (m: Maquina) => boolean;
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
  /** Dominio cuyo panel de DNS se puede abrir desde la avería. */
  panel?: string;
  /** Fichas del teclado táctil propias de esta avería, además de las comunes. */
  fichas: string[];
  /** `panel`: no es un comando, sino algo que se hace en el panel de DNS. */
  solucion: { orden: string; nota: string; panel?: true }[];
  porque: string;
  alternativas: string;
}
