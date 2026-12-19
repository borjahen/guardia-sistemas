import { Engine } from "php-parser";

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
