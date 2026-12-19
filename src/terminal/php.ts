import { Engine } from "php-parser";
import funciones from "./funciones.txt?raw";

/** Comprobación de sintaxis PHP con los mensajes de PHP 8.3. El análisis es real, así que vale cualquier arreglo. */
export interface ErrorPhp { mensaje: string; linea: number }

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
  try { fichas = motor.tokenGetAll(codigo) as unknown as FichaPhp[]; } catch { return null; }
  for (const f of fichas) {
    const [clase, texto] = typeof f === "string" ? ["", f] : [f[0], f[1]];
    if (typeof f !== "string") linea = f[2];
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

export function revisaPhp(codigo: string): ErrorPhp | null {
  const signos = descuadre(codigo);
  let gramatica: ErrorPhp | null = null;
  try { motor.parseCode(codigo, "archivo.php"); } catch (e) {
    const { message, lineNumber } = e as { message: string; lineNumber?: number };
    const m = message.match(/unexpected '([\s\S]*?)'(?: \((T_\w+)\))?(?:, expecting '(.*?)')?(?: \(T_\w+\))? on line/);
    const linea = lineNumber ?? Number(message.match(/on line (\d+)/)?.[1] ?? 1);
    // PHP solo dice qué esperaba cuando hay pocas posibilidades: lo damos en los casos que hemos contrastado con php -l.
    const cierre = m?.[3] === ")" || m?.[3] === "]" ? `, expecting "${m[3]}"` : "";
    gramatica = { linea, mensaje: m ? `syntax error, unexpected ${comoLoDicePhp(m[1]!, m[2])}${cierre}` : "syntax error, unexpected end of file" };
  }
  if (signos && (!gramatica || gramatica.mensaje.endsWith("end of file") || signos.linea < gramatica.linea || (signos.mensaje.startsWith("Unmatched") && signos.linea === gramatica.linea))) return signos;
  return gramatica;
}

/**
 * Lo que PHP ejecuta de verdad (sin comentarios ni lo que queda fuera de las etiquetas) y lo que enviaría tal cual
 * al navegador por estar fuera de <?php.
 */
export function partesPhp(codigo: string): { activo: string; suelto: string } {
  let activo = "", suelto = "";
  try {
    for (const f of motor.tokenGetAll(codigo) as unknown as FichaPhp[]) {
      if (typeof f === "string") activo += f;
      else if (f[0] === "T_INLINE_HTML") suelto += f[1];
      else if (f[0] !== "T_COMMENT" && f[0] !== "T_DOC_COMMENT") activo += f[1];
    }
  } catch { activo = codigo; }
  return { activo, suelto };
}

/* ---------- funciones que no existen ---------- */
/** Nombres de las funciones de PHP 8 y de WordPress 6.8.3. Sacados de get_defined_functions() y de su código. */
const CONOCIDAS = new Set(funciones.trim().split(" "));
export const existeFuncion = (f: string): boolean => CONOCIDAS.has(f.toLowerCase()) || /^wpcf7/i.test(f);

type Rama = { kind: string; loc?: { start: { line: number } } } & Record<string, unknown>;
const esRama = (x: unknown): x is Rama => !!x && typeof x === "object" && typeof (x as Rama).kind === "string";
/** De lo que puede no ejecutarse solo se mira la parte que se ejecuta seguro. */
const SEGURO: Record<string, string[]> = { if: ["test"], switch: ["test"], while: ["test"], foreach: ["source"], for: ["init", "test"], retif: ["test"], try: [], silent: [], function: [], closure: [], arrowfunc: [], class: [], interface: [], trait: [], enum: [] };

/**
 * Primera llamada a una función que no existe en lo que WordPress ejecuta: lo suelto de cada archivo y las funciones
 * enganchadas a los ganchos dados. Ante la duda (condiciones, variables, métodos, function_exists) no dice nada.
 */
export function sinDefinir(archivos: [ruta: string, codigo: string][], ganchos: readonly string[]): { nombre: string; ruta: string; linea: number } | null {
  const arboles: { ruta: string; arbol: Rama }[] = [], propias = new Map<string, { ruta: string; nodo: Rama }>(), dudosas = new Set<string>(), vistas = new Set<unknown>();
  const recorre = (x: unknown, fn: (n: Rama) => void): void => { if (Array.isArray(x)) x.forEach((y) => recorre(y, fn)); else if (esRama(x)) { fn(x); for (const [k, v] of Object.entries(x)) if (k !== "loc") recorre(v, fn); } };
  for (const [ruta, codigo] of archivos) {
    try { arboles.push({ ruta, arbol: motor.parseCode(codigo, ruta) as unknown as Rama }); } catch { return null; }
    for (const [, n] of codigo.matchAll(/function_exists\s*\(\s*['"](\w+)['"]/g)) dudosas.add(n!.toLowerCase());
  }
  for (const { ruta, arbol } of arboles) recorre(arbol, (n) => { if (n.kind === "function") propias.set(String((n.name as { name?: string })?.name ?? n.name).toLowerCase(), { ruta, nodo: n }); });
  const enganchadas: { ruta: string; nodo: Rama }[] = [];
  const mira = (x: unknown, ruta: string): { nombre: string; ruta: string; linea: number } | null => {
    if (Array.isArray(x)) { for (const y of x) { const e = mira(y, ruta); if (e) return e; } return null; }
    if (!esRama(x)) return null;
    if (x.kind === "bin" && ["&&", "||", "??", "and", "or"].includes(String(x.type))) return mira(x.left, ruta);
    if (x.kind === "call" && esRama(x.what) && x.what.kind === "name") {
      const nombre = String(x.what.name), bajo = nombre.toLowerCase(), args = x.arguments as Rama[], suya = propias.get(bajo);
      const e = mira(args, ruta);
      if (e) return e;
      if (/^add_(action|filter)$/.test(bajo) && ganchos.includes(String(args[0]?.value)) && args[1]) {
        const f = args[1].kind === "string" ? propias.get(String(args[1].value).toLowerCase()) : args[1].kind === "closure" || args[1].kind === "arrowfunc" ? { ruta, nodo: args[1] } : undefined;
        if (f) enganchadas.push(f);
      }
      if (suya) return entra(suya);
      return nombre.includes("\\") || dudosas.has(bajo) || existeFuncion(bajo) ? null : { nombre, ruta, linea: x.loc?.start.line ?? 1 };
    }
    for (const k of SEGURO[x.kind] ?? Object.keys(x)) if (k !== "loc") { const e = mira(x[k], ruta); if (e) return e; }
    return null;
  };
  const entra = (f: { ruta: string; nodo: Rama }): ReturnType<typeof mira> => { if (vistas.has(f.nodo)) return null; vistas.add(f.nodo); return mira(f.nodo.body, f.ruta); };
  for (const { ruta, arbol } of arboles) { const e = mira(arbol, ruta); if (e) return e; }
  for (const f of enganchadas) { const e = entra(f); if (e) return e; }
  return null;
}
