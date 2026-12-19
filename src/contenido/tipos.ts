/** Shell en la que se escribe un comando: Linux, PowerShell, cmd de Windows o Azure CLI. */
export type Shell = "lx" | "ps" | "cmd" | "az";

interface RetoBase {
  /** Identificador estable: lección y número de orden. No cambia aunque se corrija el texto. */
  id: string;
  enunciado: string;
  /** Explicaciones que hacen falta además de las que se detectan en el texto. */
  requiere?: string[];
}

export interface RetoTest extends RetoBase {
  tipo: "test";
  correcta: string;
  falsas: string[];
  explicacion: string;
  /** Fichas del manual relacionadas que no se nombran en el texto. */
  fichas?: string[];
}

export interface RetoComando extends RetoBase {
  tipo: "comando";
  shell?: Exclude<Shell, "lx">;
  contexto?: string;
  /** Formas válidas, ya partidas en fichas. La primera es la de referencia. */
  validos: string[][];
  trampas: string[];
  salida?: string;
  /** Salida de otra forma válida, si no es la de referencia. null: no se enseña ninguna. */
  salidas?: Record<string, string | null>;
  explicacion: string;
}

export interface RetoOrden extends RetoBase {
  tipo: "orden";
  pasos: string[];
  explicacion: string;
}

export interface RetoParejas extends RetoBase {
  tipo: "parejas";
  parejas: [string, string][];
  explicacion: string;
}

export interface PasoCaso {
  pregunta: string;
  correcta: string;
  falsas: string[];
  explicacion: string;
  salida?: string;
}

export interface RetoCaso extends RetoBase {
  tipo: "caso";
  ticket: string;
  pasos: PasoCaso[];
}

export type Reto = RetoTest | RetoComando | RetoOrden | RetoParejas | RetoCaso;

export interface Leccion {
  id: string;
  nombre: string;
  descripcion: string;
  /** La lección mezcla preguntas de subredes generadas al vuelo. */
  subredes?: boolean;
  retos: Reto[];
}

export interface Zona {
  id: string;
  nombre: string;
  /** Nombre corto para la placa del rack. */
  rotulo?: string;
  pie?: string;
  color: string;
  paso: string;
  que: string;
  recurso: string;
  porque: string;
  lecciones: Leccion[];
}

export interface Subcomando {
  resumen: string;
  subcomandos?: Record<string, string>;
  opciones?: Record<string, string>;
}

export interface Ficha {
  area: Shell;
  /** Nombre que se enseña cuando la clave lleva prefijo («cmd:ping» → «ping»). */
  nombre?: string;
  resumen: string;
  /** «—» si el comando no existe en esa shell. */
  sintaxis: string;
  funcionamiento?: string;
  /** Clave «-n N»: la opción lleva un valor detrás. */
  opciones?: Record<string, string>;
  subcomandos?: Record<string, string | Subcomando>;
  valores?: Record<string, string>;
  argumentos?: string[];
  ejemplos?: [string, string][];
  ojo?: string;
  ayuda?: string;
}

/** Qué pasa al abrir un programa que se queda con la terminal, para quien nunca lo ha usado. */
export interface Dentro {
  titulo: string;
  /** Qué se abre y por qué ya no se pueden escribir comandos. */
  que: string;
  /** Tecla, qué hace y, si ayuda, a qué equivale en el navegador o en el editor de siempre. */
  teclas: [tecla: string, hace: string, como?: string][];
  ejemplo?: { titulo: string; pasos: string[] };
  /** Cómo se sale. Se enseña destacado. */
  salir: string;
}

/** Lo que se añade a una ficha para presentarla. Sin ficha (claves «op:»), título y «hace» son obligatorios. */
export interface Muestra {
  titulo?: string;
  hace?: string;
  /** Para qué se usa en el trabajo. */
  trabajo: string;
  /** Comandos con su salida. Salida vacía: el comando no dice nada. */
  ejemplo: [comando: string, salida: string][];
  mirar: string;
  /** Solo en los programas que ocupan la terminal o cambian lo que hacen las teclas. */
  dentro?: Dentro;
  /** Siglas y palabras nuevas, con lo que quieren decir. */
  siglas?: [string, string][];
}

/** Lo que se enseña antes de preguntar por un comando. */
export type Explicacion = Muestra & { hace: string };
