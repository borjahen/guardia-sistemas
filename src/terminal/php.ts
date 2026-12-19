import { Engine } from "php-parser";
import clases from "./clases.txt?raw";
import constantesPhp from "./constantes.txt?raw";
import funciones from "./funciones.txt?raw";
import { sintaxis } from "./php-sintaxis";

export interface ErrorPhp { mensaje: string; linea: number; /** Línea de la primera, si es una función repetida. */ previa?: number; /** PHP lo ve al compilar: no es un error de sintaxis. */ fatal?: true }

const motor = new Engine({ parser: { version: "8.3", suppressErrors: false }, lexer: { all_tokens: true }, ast: { withPositions: true } });

/* ---------- límites ---------- */
/** El analizador ha gastado todo el trabajo que se le deja: del código no se sabe nada. */
export class Limite extends Error {}
/** Más largo que esto no se analiza: se acepta sin decir nada. */
const LARGO_MAXIMO = 400_000;
/**
 * php-parser se queda dando vueltas con algunos textos a medias, como un «enum» sin terminar. Como aquí no se puede
 * interrumpir, se cuenta cada llamada a sus funciones y se corta al pasarse. WordPress entero gasta como mucho 7
 * llamadas por letra.
 */
let quedan = 0;
for (const parte of [motor.parser, motor.lexer] as unknown as Record<string, unknown>[]) {
  for (const k in parte) {
    const f = parte[k];
    if (typeof f === "function") parte[k] = function (this: unknown, ...a: unknown[]): unknown { if (--quedan < 0) throw new Limite(); return (f as (...x: unknown[]) => unknown).apply(this, a); };
  }
}
/** Recuerda los últimos resultados: en una visita se mira varias veces el mismo archivo. */
function conMemoria<T>(fn: (codigo: string) => T): (codigo: string) => T {
  const hechos = new Map<string, T>();
  return (codigo) => {
    if (hechos.has(codigo)) return hechos.get(codigo)!;
    const r = fn(codigo);
    hechos.set(codigo, r);
    if (hechos.size > 24) hechos.delete(hechos.keys().next().value!);
    return r;
  };
}
function conLimite<T>(codigo: string, fn: () => T): T {
  if (codigo.length > LARGO_MAXIMO) throw new Limite();
  quedan = 20_000 + codigo.length * 60;
  return fn();
}
const tokens = (codigo: string): FichaPhp[] => conLimite(codigo, () => motor.tokenGetAll(codigo) as unknown as FichaPhp[]);
export const gastado = (codigo: string): number => (20_000 + codigo.length * 60 - quedan) / Math.max(1, codigo.length);

/** [nombre, texto, línea] o un signo suelto. */
type FichaPhp = string | [string, string, number];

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
    const fs = tokens(codigo), t = fs.map((f) => (typeof f === "string" ? f : f[1]));
    if (t.join("") !== codigo) return codigo;
    const sigue = (i: number): string => { let j = i + 1; while (/^\s*$/.test(t[j] ?? "x")) j++; return t[j] ?? ""; };
    return fs.map((f, i) => (typeof f === "string" || sigue(i) !== "(" ? t[i] : f[0] === "T_CLONE" ? "trim " : f[0] === "T_READ_ONLY" ? "readonl_" : t[i])).join("");
  } catch { return codigo; }
}
function analizado(codigo: string): Rama {
  const x = sinAtributos(codigo);
  const limpio = x.abierto ? codigo.trimEnd() : entendible(x.codigo);
  return conLimite(codigo, () => motor.parseCode(limpio, "archivo.php") as unknown as Rama);
}
const fichasDe = (codigo: string): FichaPhp[] => { const x = sinAtributos(codigo); if (x.abierto) throw new Error("atributo sin cerrar"); return tokens(x.codigo); };
/** El árbol del código, o null si no se puede leer. */
export const arbol = conMemoria((codigo: string): Rama | null => { try { return analizado(codigo); } catch { return null; } });

/** Dos funciones con el mismo nombre en el primer nivel de un archivo: PHP se niega a cargarlo. */
function repetida(raiz: Rama): ErrorPhp | null {
  const vistas = new Map<string, number>();
  for (const f of raiz.children as Rama[]) {
    if (f.kind !== "function") continue;
    const nombre = String((f.name as { name: string }).name), linea = ultimaLinea(f), previa = vistas.get(nombre.toLowerCase());
    if (previa !== undefined) return { mensaje: `Cannot redeclare ${nombre}()`, linea, previa };
    vistas.set(nombre.toLowerCase(), primeraLinea(f));
  }
  return null;
}
/** Al quejarse de una función repetida, PHP da la línea de lo primero que hace la otra, no la de su nombre. */
export const primeraLinea = (f: Rama): number => {
  if ((f.arguments as Rama[]).length) return f.loc?.start.line ?? 1;
  const dentro = ((f.body as Rama | null)?.children as Rama[] | undefined)?.[0];
  return dentro?.loc?.start.line ?? (f.loc as unknown as { end?: { line: number } } | undefined)?.end?.line ?? 1;
};
/** Y la queja lleva la línea de lo último que hace la nueva, que es por donde va PHP al darse cuenta. */
export const ultimaLinea = (f: Rama): number => {
  let n = f.body as Rama | null, linea = f.loc?.start.line ?? 1;
  while (n) {
    linea = n.loc?.start.line ?? linea;
    n = (n.kind === "block" ? (n.children as Rama[]).at(-1) : n.kind === "if" ? (n.alternate ?? n.body) as Rama | null : null) ?? null;
  }
  return linea;
};
const hijosDe = (n: Rama): unknown[] => Object.entries(n).filter(([k]) => k !== "loc").map(([, v]) => v);
const llamada = (n: unknown): boolean => esRama(n) && n.kind === "call" && esRama(n.what) && n.what.kind === "name";
const SOLO_VALOR = new Set(["number", "string", "boolean", "nowdoc", "encapsed", "bin", "nullkeyword"]);
/**
 * Lo que PHP rechaza al compilar, con la sintaxis ya bien. Están los despistes más corrientes: lo que no está aquí se
 * acepta. Contrastado con `php -l`.
 */
function compila(raiz: Rama): ErrorPhp | null {
  let mal: ErrorPhp | null = null;
  const dice = (mensaje: string, n: Rama): void => { const linea = n.loc?.start.line ?? 1; if (!mal || linea < mal.linea) mal = { mensaje, linea, fatal: true }; };
  const leyendo = (n: unknown): void => { if (esRama(n) && n.kind === "offsetlookup" && n.offset === false) dice("Cannot use [] for reading", n); };
  const parametros = (f: Rama, promueve: boolean): void => {
    const vistos = new Set<string>(), ps = f.arguments as Rama[];
    for (const p of ps) {
      const n = String((p.name as { name: string }).name);
      if (n === "this") dice("Cannot use $this as parameter", p); else if (vistos.has(n)) dice(`Redefinition of parameter $${n}`, p);
      vistos.add(n);
      if (p.flags && !promueve) dice("Cannot declare promoted property outside a constructor", p);
      if (p.variadic && p !== ps.at(-1)) dice("Only the last parameter can be variadic", p);
    }
  };
  const recorre = (x: unknown, bucle: boolean, vacia: boolean): void => {
    if (Array.isArray(x)) { for (const y of x) recorre(y, bucle, vacia); return; }
    if (!esRama(x)) return;
    const args = x.arguments as Rama[];
    switch (x.kind) {
      case "function": case "closure": case "arrowfunc": case "method": {
        parametros(x, x.kind === "method" && /^__construct$/i.test(String((x.name as { name?: string })?.name)));
        const tipo = esRama(x.type) ? String(x.type.name ?? x.type.raw ?? "").toLowerCase() : "";
        recorre([x.arguments, x.body], false, x.kind !== "arrowfunc" && tipo === "void");
        return;
      }
      case "class": case "interface": case "trait": case "enum": {
        const metodos = new Set<string>();
        for (const m of (x.body as Rama[]) ?? []) if (m.kind === "method") { const n = String((m.name as { name: string }).name); if (metodos.has(n.toLowerCase()) && esRama(x.name)) dice(`Cannot redeclare ${String(x.name.name)}::${n}()`, m); metodos.add(n.toLowerCase()); }
        recorre(x.body, false, false);
        return;
      }
      case "for": case "foreach": case "while": case "do": case "switch":
        if (x.kind === "switch" && ((x.body as Rama).children as Rama[]).filter((c) => c.kind === "case" && !c.test).length > 1) dice("Switch statements may only contain one default clause", ((x.body as Rama).children as Rama[]).filter((c) => c.kind === "case" && !c.test)[1]!);
        for (const y of hijosDe(x)) recorre(y, true, vacia);
        return;
      case "break": case "continue": if (!bucle) dice(`'${x.kind}' not in the 'loop' or 'switch' context`, x); break;
      case "return": if (vacia && x.expr) dice("A void function must not return a value", x); leyendo(x.expr); break;
      case "echo": for (const y of x.expressions as unknown[]) leyendo(y); break;
      case "bin": leyendo(x.left); leyendo(x.right); break;
      case "array": if ((x.items as Rama[]).some((i) => i.kind === "noop")) dice("Cannot use empty array elements in arrays", x); break;
      case "call": case "new": if (Array.isArray(args)) { const i = args.findIndex((y) => y.kind === "namedargument"); if (i >= 0 && args.slice(i).some((y) => y.kind !== "namedargument" && y.kind !== "spread")) dice("Cannot use positional argument after named argument", x); } break;
      case "assign": {
        const izq = x.left as Rama;
        leyendo(x.right);
        if (llamada(izq)) dice("Can't use function return value in write context", x);
        if (izq.kind === "variable" && izq.name === "this") dice("Cannot re-assign $this", x);
        if (izq.kind === "list" || izq.kind === "array") {
          const hay = (izq.items as Rama[]).filter((i) => i.kind !== "noop");
          if (!hay.length) dice("Cannot use empty list", x);
          if (hay.some((i) => i.kind === "entry" && esRama(i.value) && SOLO_VALOR.has(i.value.kind))) dice("Assignments can only happen to writable values", x);
          recorre(x.right, bucle, vacia);
          return;
        }
      }
    }
    for (const y of hijosDe(x)) recorre(y, bucle, vacia);
  };
  try { recorre(raiz, false, false); } catch (e) { if (!(e instanceof RangeError)) throw e; }
  return mal;
}
/** Clase de error y frase completa, como las escribe PHP. */
export const diceError = (e: ErrorPhp, ruta: string): [clase: string, mensaje: string] =>
  e.previa === undefined ? [e.fatal ? "Fatal error" : "Parse error", `${e.mensaje} in ${ruta} on line ${e.linea}`] : ["Fatal error", `${e.mensaje} (previously declared in ${ruta}:${e.previa}) in ${ruta} on line ${e.linea}`];

/** Lo mismo que `php -l`. De un archivo enorme no se dice nada. */
export const revisaPhp = conMemoria((codigo: string): ErrorPhp | null => {
  if (codigo.length > LARGO_MAXIMO) return null;
  const mal = sintaxis(codigo);
  if (mal) return mal;
  const raiz = arbol(codigo);
  // El analizador que da el árbol ya se queja de esto, que PHP ve al compilar.
  if (!raiz) try { analizado(codigo); } catch (e) { const { message, lineNumber } = e as { message: string; lineNumber?: number }; if (/^readonly properties can be used only/.test(message)) return { mensaje: "Cannot declare promoted property outside a constructor", linea: lineNumber ?? 1, fatal: true }; }
  return mal ?? (raiz && (repetida(raiz) ?? compila(raiz)));
});

/** El código sin comentarios ni lo que queda fuera de las etiquetas. */
export const activoPhp = conMemoria((codigo: string): string => {
  try { return fichasDe(codigo).map((f) => (typeof f === "string" ? f : ["T_INLINE_HTML", "T_COMMENT", "T_DOC_COMMENT"].includes(f[0]) ? "" : f[1])).join(""); } catch { return codigo; }
});

/* ---------- lo que ya existe ---------- */
/** Primera línea, lo de PHP; segunda, lo de WordPress 6.8.3. Sacado de PHP y de su código. */
const dos = (t: string): [string[], string[]] => { const [a, b] = t.trim().split("\n"); return [a!.split(" "), b!.split(" ")]; };
/** «nombre/12&»: cuántos argumentos pide, cuántos tiene (z, los que sean) y si recibe alguno por referencia. */
const firmas = (xs: string[]): Map<string, string> => new Map(xs.map((x) => x.split("/") as [string, string]));
const [CLA_PHP, CLA_WP] = dos(clases).map((x) => new Set(x)) as [Set<string>, Set<string>], [FUN_PHP, FUN_WP] = dos(funciones).map(firmas) as [Map<string, string>, Map<string, string>], [CONST_PHP, CONST_WP] = dos(constantesPhp).map((x) => new Set(x)) as [Set<string>, Set<string>];
export interface Firma { pide: number; tiene: number; referencia: boolean; dePhp: boolean }
/** Cómo se llama a una función de PHP o de WordPress, o null si no está en la lista. */
export function firma(f: string): Firma | null {
  const n = f.toLowerCase(), php = FUN_PHP.get(n), x = php ?? FUN_WP.get(n);
  return x ? { pide: parseInt(x[0]!, 36), tiene: x[1] === "z" ? Infinity : parseInt(x[1]!, 36), referencia: x.endsWith("&"), dePhp: php !== undefined } : null;
}
/** `sinWp`: WordPress todavía no se ha cargado, como al leer wp-config.php. */
export const existeFuncion = (f: string, sinWp = false): boolean => FUN_PHP.has(f.toLowerCase()) || (!sinWp && (FUN_WP.has(f.toLowerCase()) || /^wpcf7/i.test(f)));
/** Familias enteras de extensiones de PHP, que no están en la lista: con ese principio se da por buena. */
const FAMILIAS = /^(CURL|SOCKET_|MSG_|PGSQL_|FILEINFO_|XML_|XSL_|SQLITE3?_|MYSQLI?_|INTL_|IDNA_|U_|GRAPHEME_|ULOC_|PNG_|IMG_|IMAGETYPE_|GD_|OPENSSL_|PKCS7_|X509_|CMS_|SODIUM_|FTP_|FFI_|PCNTL_|SIG[A-Z]|POSIX_|T_|LIBXML_|ICONV_|MB_|ZLIB_|ZIP_|SO_|TCP_|IPPROTO_|IPV6_|AF_|SOL_|XSD_|READLINE_|STREAM_|TOKEN_|LOG_|LC_|DNS_|AI_|EBML_|GETID3_|MAGPIE_|SIMPLEPIE_|REQUESTS_|CAL_|EXIF_|INI_|WP_|WPCF7_|WPMU)/;
/** Clases de PHP y de WordPress. */
export const existeClase = (c: string): boolean => CLA_PHP.has(c.toLowerCase()) || CLA_WP.has(c.toLowerCase()) || /^(wp|wc|acf|elementor|jetpack)/i.test(c);
export const existeConstante = (c: string, sinWp = false): boolean => CONST_PHP.has(c) || (FAMILIAS.test(c) && !(sinWp && /^WP/.test(c))) || (!sinWp && CONST_WP.has(c));
