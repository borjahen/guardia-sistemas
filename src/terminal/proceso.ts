import type { Maquina, Sesion } from "./maquina";

/** Texto para la pantalla: salida normal (1), errores (2) o un aviso del propio simulador, que no es salida de Linux. */
export interface Trozo { canal: 1 | 2 | "sim"; texto: string }

/** Cosas que un comando abre en la interfaz. */
export type Efecto =
  | { tipo: "editor"; ruta: string; usuario: string; texto: string; nuevo: boolean; linea: number; soloLectura: boolean }
  | { tipo: "visor"; titulo: string; texto: string }
  | { tipo: "manual"; ficha: string }
  | { tipo: "limpiar" };

/** Lo que recibe un comando al ejecutarse. */
export interface Proceso {
  m: Maquina;
  s: Sesion;
  /** Con qué usuario se ejecuta: el de la sesión o el que diga sudo. */
  usuario: string;
  args: string[];
  /** Entrada estándar, o null si no le llega nada por tubería ni por redirección. */
  entrada: string | null;
  /** La salida va a la pantalla, no a una tubería ni a un archivo. */
  pantalla: boolean;
  conSudo: boolean;
  escribe: (texto: string) => void;
  sal: (linea: string) => void;
  err: (linea: string) => void;
  efecto: (e: Efecto) => void;
}
export type Comando = (p: Proceso) => number | void;

/** Existe en Linux, pero aquí no está: se dice claramente en vez de inventar una salida. */
export class NoSimulado extends Error {}

/** Opciones de un comando. Una que no esté en la lista no se da por inexistente: se avisa de que aquí no está. */
export function opciones(nombre: string, args: readonly string[], cortas: string, largas: Record<string, string> = {}): { o: Map<string, string>; resto: string[] } {
  const o = new Map<string, string>(), resto: string[] = [];
  const conValor = new Set([...cortas.matchAll(/(.):/g)].map((x) => x[1]!));
  const no = (x: string): never => { throw new NoSimulado(`Este simulador no incluye la opción «${x}» de ${nombre}. Puede que exista en Linux: en un servidor real lo verías con «man ${nombre}».`); };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--") { resto.push(...args.slice(i + 1)); break; }
    if (a.startsWith("--")) {
      const [k, v] = a.split(/=(.*)/s) as [string, string | undefined];
      const c = largas[k] ?? no(k);
      o.set(c, conValor.has(c) ? (v ?? args[++i] ?? "") : "");
    } else if (a.startsWith("-") && a.length > 1) {
      for (let j = 1; j < a.length; j++) {
        const c = a[j]!;
        if (c === ":" || !cortas.includes(c)) no(`-${c}`);
        if (!conValor.has(c)) { o.set(c, ""); continue; }
        const v = a.slice(j + 1) || args[++i];
        if (v === undefined) throw new FaltaValor(c);
        o.set(c, v);
        break;
      }
    } else resto.push(a);
  }
  return { o, resto };
}
export class FaltaValor extends Error { constructor(readonly opcion: string) { super(`la opción requiere un argumento -- «${opcion}»`); } }
