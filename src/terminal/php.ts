import { Engine } from "php-parser";
import funciones from "./funciones.txt?raw";

/** Comprobación de sintaxis PHP con los mensajes de PHP 8.3. El análisis es real, así que vale cualquier arreglo. */
export interface ErrorPhp { mensaje: string; linea: number; /** Línea de la primera, si es una función repetida: no es un error de sintaxis. */ previa?: number }

const motor = new Engine({ parser: { version: "8.3", suppressErrors: false }, lexer: { all_tokens: true }, ast: { withPositions: true } });

/** [nombre, texto, línea] o un signo suelto. */
type FichaPhp = string | [string, string, number];
const CIERRA: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const DOS_COMILLAS = /^"/;
function comoLoDicePhp(texto: string, clase: string | undefined): string {
  if (clase === "T_VARIABLE") return `variable "${texto}"`;
  if (clase === "T_STRING") return `identifier "${texto}"`;
  if (clase === "T_CONSTANT_ENCAPSED_STRING") return `${DOS_COMILLAS.test(texto) ? "double" : "single"}-quoted string "${texto.slice(1, -1)}"`;
  if (clase === "T_LNUMBER") return `integer "${texto}"`;
  if (clase === "T_DNUMBER") return `floating-point number "${texto}"`;
  return `token "${texto}"`;
}

/** Paréntesis, corchetes y llaves sin pareja: PHP los detecta antes de mirar la gramática. */
function descuadre(codigo: string): ErrorPhp | null {
  const abiertas: { signo: string; linea: number }[] = [];
  let linea = 1;
  let fichas: FichaPhp[];
  try { fichas = fichasDe(codigo); } catch { return null; }
  for (const f of fichas) {
    const [clase, texto] = typeof f === "string" ? ["", f] : [f[0], f[1]];
    if (typeof f !== "string") linea = f[2];
    if (clase === "T_HALT_COMPILER") break;
    if (clase === "T_CURLY_OPEN" || clase === "T_DOLLAR_OPEN_CURLY_BRACES") abiertas.push({ signo: "{", linea });
    else if (clase === "" && "([{".includes(texto)) abiertas.push({ signo: texto, linea });
    else if (clase === "" && CIERRA[texto]) {
      const a = abiertas.pop();
      if (!a) return { mensaje: `Unmatched '${texto}'`, linea };
      if (a.signo !== CIERRA[texto]) return { mensaje: `Unclosed '${a.signo}'${a.linea !== linea ? ` on line ${a.linea}` : ""} does not match '${texto}'`, linea };
    }
    linea += (texto.match(/\n/g) ?? []).length;
  }
  const a = abiertas.at(-1), ultima = codigo.split("\n").length;
  return a ? { mensaje: `Unclosed '${a.signo}'${a.linea !== ultima ? ` on line ${a.linea}` : ""}`, linea: ultima } : null;
}

export type Rama = { kind: string; loc?: { start: { line: number } } } & Record<string, unknown>;
export const esRama = (x: unknown): x is Rama => !!x && typeof x === "object" && typeof (x as Rama).kind === "string";

/** Cadenas, comentarios y texto fuera de <?php: lo que hay dentro no es código. */
const OPACO = /'(?:\\[^]|[^\\'])*'|"(?:\\[^]|[^\\"])*"|\/\*[^]*?\*\/|(?:\/\/|#(?!\[)).*?(?=\?>|\n|$)|<<<[ \t]*(['"]?)(\w+)\1\r?\n[^]*?\n[ \t]*\2\b|\?>[^]*?(?:<\?(?:php\b|=)|$)/y;
/**
 * Cambia los atributos de PHP 8, #[...], por espacios: no hacen nada en una web como estas, y el analizador no los
 * entiende todos. Con uno sin cerrar se queda dando vueltas para siempre, así que de esos se avisa con `abierto`.
 */
function sinAtributos(codigo: string): { codigo: string; abierto: boolean } {
  if (!codigo.includes("#[")) return { codigo, abierto: false };
  let sale = "", i = 0, hondo = 0, desde = 0;
  const salta = (): boolean => { OPACO.lastIndex = i; const x = OPACO.exec(codigo); if (!x?.[0]) return false; i += x[0].length; return true; };
  const inicio = codigo.search(/<\?(php\b|=)/);
  if (inicio < 0) return { codigo, abierto: false };
  i = inicio + 2;
  sale = codigo.slice(0, i);
  while (i < codigo.length) {
    const antes = i;
    if (!salta()) {
      if (!hondo && codigo.startsWith("#[", i)) { desde = i; hondo = 1; i += 2; continue; }
      if (hondo) hondo += codigo[i] === "[" ? 1 : codigo[i] === "]" ? -1 : 0;
      i++;
      if (hondo === 0 && desde) { sale += codigo.slice(desde, i).replace(/[^\n]/g, " "); desde = 0; continue; }
    }
    if (!hondo) sale += codigo.slice(antes, i);
  }
  return hondo ? { codigo, abierto: true } : { codigo: sale, abierto: false };
}

/**
 * Dos cosas válidas que el analizador no entiende: clone con paréntesis y una función llamada readonly. Se cambian
 * por otro nombre igual de largo, para que las líneas no se muevan.
 */
function entendible(codigo: string): string {
  if (!/\b(clone|readonly)\s*\(/i.test(codigo)) return codigo;
  try {
    const fs = motor.tokenGetAll(codigo) as unknown as FichaPhp[], t = fs.map((f) => (typeof f === "string" ? f : f[1]));
    if (t.join("") !== codigo) return codigo;
    const sigue = (i: number): string => { let j = i + 1; while (/^\s*$/.test(t[j] ?? "x")) j++; return t[j] ?? ""; };
    return fs.map((f, i) => (typeof f === "string" || sigue(i) !== "(" ? t[i] : f[0] === "T_CLONE" ? "trim " : f[0] === "T_READ_ONLY" ? "readonl_" : t[i])).join("");
  } catch { return codigo; }
}
function analizado(codigo: string): Rama {
  const x = sinAtributos(codigo);
  return motor.parseCode(x.abierto ? codigo.trimEnd() : entendible(x.codigo), "archivo.php") as unknown as Rama;
}
const fichasDe = (codigo: string): FichaPhp[] => { const x = sinAtributos(codigo); if (x.abierto) throw new Error("atributo sin cerrar"); return motor.tokenGetAll(x.codigo) as unknown as FichaPhp[]; };
/** El árbol del código, o null si no se puede leer. */
export const arbol = (codigo: string): Rama | null => { try { return analizado(codigo); } catch { return null; } };

/** Dos funciones con el mismo nombre en el primer nivel de un archivo: PHP se niega a cargarlo. */
function repetida(raiz: Rama): ErrorPhp | null {
  const vistas = new Map<string, number>();
  for (const f of raiz.children as Rama[]) {
    if (f.kind !== "function") continue;
    const nombre = String((f.name as { name: string }).name), linea = f.loc?.start.line ?? 1, previa = vistas.get(nombre.toLowerCase());
    if (previa !== undefined) return { mensaje: `Cannot redeclare ${nombre}()`, linea, previa };
    vistas.set(nombre.toLowerCase(), linea);
  }
  return null;
}
/** Clase de error y frase completa, como las escribe PHP. */
export const diceError = (e: ErrorPhp, ruta: string): [clase: string, mensaje: string] =>
  e.previa === undefined ? ["Parse error", `${e.mensaje} in ${ruta} on line ${e.linea}`] : ["Fatal error", `${e.mensaje} (previously declared in ${ruta}:${e.previa}) in ${ruta} on line ${e.linea}`];

export function revisaPhp(codigo: string): ErrorPhp | null {
  const signos = descuadre(codigo);
  let gramatica: ErrorPhp | null = null, raiz: Rama | null = null;
  try { raiz = analizado(codigo); } catch (e) {
    const { message, lineNumber } = e as { message: string; lineNumber?: number };
    const m = message.match(/unexpected '([\s\S]*?)'(?: \((T_\w+)\))?(?:, expecting '(.*?)')?(?: \(T_\w+\))? on line/);
    const linea = lineNumber ?? Number(message.match(/on line (\d+)/)?.[1] ?? 1);
    // PHP solo dice qué esperaba cuando hay pocas posibilidades: lo damos en los casos que hemos contrastado con php -l.
    const cierre = m?.[3] === ")" || m?.[3] === "]" ? `, expecting "${m[3]}"` : "";
    gramatica = { linea, mensaje: m ? `syntax error, unexpected ${comoLoDicePhp(m[1]!, m[2])}${cierre}` : "syntax error, unexpected end of file" };
  }
  if (signos && (!gramatica || gramatica.mensaje.endsWith("end of file") || signos.linea < gramatica.linea || (signos.mensaje.startsWith("Unmatched") && signos.linea === gramatica.linea))) return signos;
  return gramatica ?? (raiz && repetida(raiz));
}

/** El código sin comentarios ni lo que queda fuera de las etiquetas. */
export function activoPhp(codigo: string): string {
  try { return fichasDe(codigo).map((f) => (typeof f === "string" ? f : ["T_INLINE_HTML", "T_COMMENT", "T_DOC_COMMENT"].includes(f[0]) ? "" : f[1])).join(""); } catch { return codigo; }
}

/* ---------- funciones que no existen ---------- */
/** Nombres de las funciones de PHP 8 y de WordPress 6.8.3. Sacados de get_defined_functions() y de su código. */
const CONOCIDAS = new Set(funciones.trim().split(" "));
export const existeFuncion = (f: string): boolean => CONOCIDAS.has(f.toLowerCase()) || /^wpcf7/i.test(f);
