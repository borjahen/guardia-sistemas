import { activoPhp, arbol, diceError, esRama, existeFuncion, revisaPhp, type Rama } from "./php";
import { normaliza, padreDe } from "./vfs";

/**
 * Recorre lo que WordPress ejecutaría en una visita: los archivos en orden, los que estos cargan y, después, las
 * funciones enganchadas. No es un intérprete: solo mira lo que se ejecuta seguro. Ante la duda (condiciones,
 * variables, clases, métodos) no afirma nada, porque rechazar código válido es peor que dejar pasar uno malo.
 */
export interface AvisoPhp { mensaje: string; ruta: string; linea: number; /** Veces que sale en una visita. */ veces: number }
export interface Analisis {
  /** Primer error que detiene PHP. */
  fallo: { clase: string; mensaje: string } | null;
  avisos: AvisoPhp[];
  /** Lo que sale al cargar los archivos, fuera de toda función: va por encima de la página. */
  suelto: string;
  /** Lo que pinta cada gancho. `dudoso`: pinta algo que aquí no se puede calcular. */
  pinta: Record<string, { html: string; dudoso: boolean }>;
  /** Puede haber alguna función enganchada que pinte algo. */
  pintores: boolean;
  /** Texto de los archivos cargados, para buscar en ellos. */
  cargados: string[];
}
export interface Entorno {
  archivos: string[];
  ganchos: readonly string[];
  /** Texto de un archivo, o null si no existe o PHP no puede leerlo. */
  lee: (ruta: string) => string | null;
  raiz: string;
  tema: string;
  esAdmin: boolean;
}

type Valor = string | number | boolean | null | undefined;
interface Donde { ruta: string; vars: Map<string, Valor>; gancho: string | null; veces: number; hondo: number; callado: boolean }
interface Funcion { nodo: Rama; ruta: string; linea: number }
class Fallo extends Error { constructor(readonly clase: string, readonly mensaje: string) { super(mensaje); } }
/** return, exit o un punto a partir del cual no se sabe si se sigue. */
class Corte extends Error { constructor(readonly que: "return" | "exit" | "duda", readonly valor?: Valor) { super(); } }

const SUPER = new Set(["_GET", "_POST", "_REQUEST", "_COOKIE"]);
/** Ganchos en los que lo normal es preparar cosas, no pintar. */
const SIN_PINTAR = /^(plugins_loaded|after_setup_theme|init|wp_loaded|wp_enqueue_scripts|widgets_init|admin_.*|login_.*|rest_api_init|save_post.*)$/;
/** Funciones que devuelven su primer argumento tal cual o escapado. */
const IGUAL = new Set(["__", "_x", "wp_kses_post", "wp_kses_data", "strval", "wp_unslash"]), ESCAPA = new Set(["esc_html", "esc_attr", "esc_html__", "esc_attr__", "esc_html_x", "htmlspecialchars"]);
/** Trabajan sin pintar nada. De las demás no se sabe: printf() y the_title() sí pintan. */
const CALLADAS = /^(wp_(enqueue|register|add_inline|localize)|add_|register_|get_|is_|has_|sanitize_|esc_|str|array_|count|in_array|date|time|sprintf|number_format|implode|explode|current_time|load_theme_textdomain|set_post_thumbnail_size|update_option)/;
const escapa = (s: string): string => s.replace(/&(?!#?\w+;)/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
/** Reciben variables por referencia o las definen: no se sabe qué queda después. */
const CAMBIAN = new Set(["extract", "parse_str", "wp_parse_str", "settype", "preg_match", "preg_match_all"]);

const nombreDe = (n: Rama): string => String((n.name as { name?: string } | undefined)?.name ?? n.name ?? "");
const texto = (v: Valor): string | undefined => (v === undefined ? undefined : v === null || v === false ? "" : v === true ? "1" : String(v));
const linea = (n: Rama): number => n.loc?.start.line ?? 1;
function cada(x: unknown, fn: (n: Rama) => void): void {
  if (Array.isArray(x)) x.forEach((y) => cada(y, fn));
  else if (esRama(x)) { fn(x); for (const [k, v] of Object.entries(x)) if (k !== "loc") cada(v, fn); }
}
/** «_GET orden» si es $_GET['orden'], o null. */
function clave(n: unknown): string | null {
  if (!esRama(n) || n.kind !== "offsetlookup" || !esRama(n.what) || n.what.kind !== "variable" || !SUPER.has(String(n.what.name)) || !esRama(n.offset) || n.offset.kind !== "string") return null;
  return `${String(n.what.name)} ${String(n.offset.value)}`;
}

export function analiza(e: Entorno): Analisis {
  const a: Analisis = { fallo: null, avisos: [], suelto: "", pinta: {}, pintores: false, cargados: [] };
  const funciones = new Map<string, Funcion>(), dudosas = new Set<string>(), cargadas = new Set<string>(), constantes = new Map<string, Valor>();
  const enganchadas: { gancho: string; nodo?: Rama; nombre?: string; ruta: string }[] = [];
  /** Claves de $_GET y parecidos: las ya definidas, las asignaciones vistas y las ejecutadas. */
  const definidas = new Set<string>(), asignaciones: [Rama, string][] = [], asignadas = new Set<Rama>(), cambiadas = new Set<string>(), claves: string[] = [];
  let incierto = false, ganchosDudosos = false, pasos = 0;

  const salida = (gancho: string): { html: string; dudoso: boolean } => (a.pinta[gancho] ??= { html: "", dudoso: false });
  const pintaDudoso = (d: Donde): void => { if (d.gancho) salida(d.gancho).dudoso = true; };
  function sale(v: Valor, d: Donde): void {
    const t = texto(v);
    if (!d.gancho) a.suelto += t ?? "";
    else if (t === undefined || d.veces > 1) pintaDudoso(d);
    else salida(d.gancho).html += t;
  }

  /* ---------- lo que puede ejecutarse o no ---------- */
  /** Apunta lo que esa parte podría cambiar. Devuelve si podría cortar lo que viene después. */
  function quizas(x: unknown, d: Donde): boolean {
    let corta = false;
    const mira = (y: unknown): void => {
      if (Array.isArray(y)) { y.forEach(mira); return; }
      if (!esRama(y)) return;
      if (y.kind === "include" || y.kind === "eval") incierto = true;
      if (["return", "exit", "throw"].includes(y.kind)) corta = true;
      if (["echo", "inline", "print", "call"].includes(y.kind)) pintaDudoso(d);
      if (y.kind === "assign" && esRama(y.left) && y.left.kind === "variable") d.vars.delete(String(y.left.name));
      if (y.kind === "call" && esRama(y.what) && y.what.kind === "name") {
        const n = String(y.what.name).replace(/^\\/, "").toLowerCase();
        if (/^add_(action|filter)$/.test(n)) a.pintores = true;
        if (/^remove_/.test(n)) ganchosDudosos = true;
        if (n === "wp_die") corta = true;
        if (/^(locate_template|load_template)$/.test(n)) incierto = true;
      }
      const antes = corta;
      for (const [k, v] of Object.entries(y)) if (k !== "loc") mira(v);
      // Un return dentro de otra función no corta esta.
      if (["function", "closure", "arrowfunc", "class", "interface", "trait", "enum"].includes(y.kind)) corta = antes;
    };
    mira(x);
    return corta;
  }
  const duda = (x: unknown, d: Donde): undefined => { if (quizas(x, d)) throw new Corte("duda"); return undefined; };

  /* ---------- expresiones ---------- */
  const lista = (xs: unknown, d: Donde): Valor[] => (Array.isArray(xs) ? xs.map((y) => valor(y, d)) : []);
  function valor(x: unknown, d: Donde): Valor {
    if (Array.isArray(x)) { lista(x, d); return undefined; }
    if (!esRama(x)) return undefined;
    if (++pasos > 50_000) throw new Corte("duda");
    switch (x.kind) {
      case "string": case "nowdoc": case "boolean": return x.value as Valor;
      case "number": return Number(x.value);
      case "nullkeyword": return null;
      case "variable": return typeof x.name === "string" ? d.vars.get(x.name) : valor(x.name, d) && undefined;
      case "name": return constantes.get(nombreDe(x).replace(/^\\/, ""));
      case "magic": return x.value === "__DIR__" ? padreDe(d.ruta) : x.value === "__FILE__" ? d.ruta : undefined;
      case "encapsed": { const ps = (x.value as Rama[]).map((p) => texto(valor(p.kind === "encapsedpart" ? p.expression : p, d))); return ps.includes(undefined) ? undefined : ps.join(""); }
      case "cast": { const v = valor(x.expr, d); return x.type === "string" ? texto(v) : undefined; }
      case "unary": { const v = valor(x.what, d); return x.type === "!" && v !== undefined ? !v : undefined; }
      case "silent": valor(x.expr, { ...d, callado: true }); return undefined;
      case "bin": return binaria(x, d);
      case "retif": {
        const t = valor(x.test, d);
        if (t === undefined) return duda([x.trueExpr, x.falseExpr], d);
        return t && !x.trueExpr ? t : valor(t ? x.trueExpr : x.falseExpr, d);
      }
      case "isset": case "empty": case "function": case "class": case "interface": case "trait": case "enum": return undefined;
      case "closure": case "arrowfunc": quizas(x.body, { ...d, gancho: null, vars: new Map() }); return undefined;
      case "assign": case "assignref": return asigna(x, d);
      case "offsetlookup": {
        const k = clave(x);
        if (k) lee(k, x, d); else { valor(x.what, d); valor(x.offset, d); }
        return undefined;
      }
      case "include": return incluye(x, d);
      case "exit": valor(x.expression, d); throw new Corte("exit");
      case "throw": throw new Corte("duda");
      case "eval": incierto = true; return undefined;
      case "match": valor(x.test, d); return duda(x.arms, d);
      case "print": sale(valor(x.expression, d), d); return 1;
      case "call": return llama(x, d);
      case "new": lista(x.arguments, d); pintaDudoso(d); return undefined;
      default: for (const [k, v] of Object.entries(x)) if (k !== "loc") valor(v, d); return undefined;
    }
  }
  function binaria(x: Rama, d: Donde): Valor {
    const t = String(x.type);
    if (t === "??") { valor(x.left, { ...d, callado: true }); return duda(x.right, d); }
    if (["&&", "||", "and", "or"].includes(t)) {
      const i = valor(x.left, d), y = t === "&&" || t === "and";
      if (i === undefined) return duda(x.right, d);
      return y === !!i ? valor(x.right, d) : !y;
    }
    const i = valor(x.left, d), j = valor(x.right, d);
    if (t === ".") { const p = texto(i), q = texto(j); return p === undefined || q === undefined ? undefined : p + q; }
    // Sumar un texto que no es un número es un error en PHP 8. Con «5 euros» solo avisa.
    const noSuma = (n: unknown): boolean => esRama(n) && ["string", "nowdoc"].includes(n.kind) && !/^\s*[-+]?\.?\d/.test(String(n.value));
    if (t === "+" && (noSuma(x.left) || noSuma(x.right))) {
      const tipo = (v: Valor): string => (typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null ? "null" : typeof v === "boolean" ? "bool" : "string");
      throw new Fallo("Fatal error", `Uncaught TypeError: Unsupported operand types: ${tipo(i)} + ${tipo(j)} in ${d.ruta}:${linea(x)}`);
    }
    return undefined;
  }
  function lee(k: string, x: Rama, d: Donde): void {
    if (d.callado || definidas.has(k)) return;
    a.avisos.push({ mensaje: `Undefined array key "${k.split(" ")[1]}"`, ruta: d.ruta, linea: linea(x), veces: d.veces });
    claves.push(k);
  }
  function asigna(x: Rama, d: Donde): Valor {
    const izq = x.left as Rama, op = String(x.operator ?? "="), k = clave(izq), v = op === "??=" ? duda(x.right, d) : valor(x.right, d);
    if (k) {
      if (op !== "=" && op !== "??=") lee(k, izq, d);
      asignadas.add(izq);
      definidas.add(k);
      return v;
    }
    if (izq.kind === "list" || izq.kind === "array") { cada(izq, (n) => { if (n.kind === "variable") d.vars.delete(String(n.name)); }); return v; }
    if (izq.kind !== "variable" || typeof izq.name !== "string") return v;
    const antes = texto(d.vars.get(izq.name)), q = texto(v), nuevo = x.kind !== "assign" ? undefined : op === "=" ? v : op === ".=" && antes !== undefined && q !== undefined ? antes + q : undefined;
    if (SUPER.has(izq.name)) cambiadas.add(izq.name);
    if (nuevo === undefined) d.vars.delete(izq.name); else d.vars.set(izq.name, nuevo);
    return v;
  }
  function incluye(x: Rama, d: Donde): Valor {
    const t = valor(x.target, d);
    if (typeof t !== "string") { incierto = true; return undefined; }
    const rutas = (t.startsWith("/") ? [t] : /^\.\.?\//.test(t) ? [`${e.raiz}/${t}`] : [`${e.raiz}/${t}`, `${padreDe(d.ruta)}/${t}`]).map((r) => normaliza(r));
    // Los archivos del propio WordPress no están enteros en el simulador: se dan por buenos.
    if (t.startsWith("/") && rutas[0]!.startsWith(`${e.raiz}/`) && !rutas[0]!.startsWith(`${e.raiz}/wp-content/`)) return undefined;
    const r = rutas.find((y) => e.lee(y) !== null);
    if (r === undefined) {
      if (x.require) throw new Fallo("Fatal error", `Uncaught Error: Failed opening required '${t}' (include_path='.:/usr/share/php') in ${d.ruta}:${linea(x)}`);
      return false;
    }
    if (x.once && cargadas.has(r)) return true;
    return carga(r, d);
  }

  /* ---------- llamadas ---------- */
  function llama(x: Rama, d: Donde): Valor {
    const args = (x.arguments ?? []) as Rama[];
    if (args.some((y) => y.kind === "variadicplaceholder")) return undefined;
    if (!esRama(x.what) || x.what.kind !== "name") { valor(x.what, d); lista(args, d); pintaDudoso(d); return undefined; }
    const escrito = String(x.what.name).replace(/^\\/, ""), n = escrito.toLowerCase(), suya = funciones.get(n);
    /** Un argumento por referencia queda definido, con un valor que no se sabe. */
    const suelta = (y: Rama): void => cada(y, (z) => { const k = clave(z); if (k) definidas.add(k); if (z.kind === "variable") { if (SUPER.has(String(z.name)) && z === y) cambiadas.add(String(z.name)); d.vars.delete(String(z.name)); } });
    if (CAMBIAN.has(n)) { if (n === "extract" || /parse_str/.test(n)) d.vars.clear(); args.forEach(suelta); return undefined; }
    if (suya) {
      const ps = suya.nodo.arguments as Rama[], claros = !args.some((y) => y.kind === "spread" || y.kind === "namedargument"), vars = new Map<string, Valor>();
      const vs = args.map((y, i) => { if (!ps[Math.min(i, ps.length - 1)]?.byref) return valor(y, d); suelta(y); return undefined; });
      ps.forEach((p, i) => { const v = !claros || p.variadic || p.byref ? undefined : i < vs.length ? vs[i] : valor(p.value, { ...d, vars: new Map() }); if (v !== undefined) vars.set(nombreDe(p), v); });
      return entra(suya.nodo, suya.ruta, d, vars);
    }
    const vs = lista(args, d), s = texto(vs[0]), uno = (f: (t: string) => string): Valor => (s === undefined ? undefined : f(s));
    switch (n) {
      case "add_action": case "add_filter": engancha(args, vs, d); return true;
      case "defined": return vs[0] !== undefined && constantes.has(String(vs[0])) ? true : undefined;
      case "define": if (typeof vs[0] === "string" && !constantes.has(vs[0])) constantes.set(vs[0], vs[1]); return true;
      case "is_admin": return e.esAdmin;
      case "function_exists": return s !== undefined && funciones.has(s.toLowerCase()) ? true : undefined;
      case "get_template_directory": case "get_stylesheet_directory": return e.tema;
      case "get_theme_file_path": case "get_parent_theme_file_path": return vs.length ? uno((t) => `${e.tema}/${t.replace(/^\//, "")}`) : e.tema;
      case "plugin_dir_path": return uno((t) => `${padreDe(t)}/`);
      case "trailingslashit": return uno((t) => `${t.replace(/\/+$/, "")}/`);
      case "untrailingslashit": return uno((t) => t.replace(/\/+$/, ""));
      case "dirname": return vs.length === 1 ? uno(padreDe) : undefined;
      case "trim": return vs.length === 1 ? uno((t) => t.trim()) : undefined;
      case "_e": sale(s, d); return undefined;
      case "esc_html_e": case "esc_attr_e": sale(uno(escapa), d); return undefined;
      case "locate_template": case "load_template": incierto = true; pintaDudoso(d); return undefined;
      case "wp_die": throw new Corte("duda");
    }
    if (/^remove_(all_)?(action|filter)s?$/.test(n)) { quita(vs); return undefined; }
    if (ESCAPA.has(n)) return uno(escapa);
    if (IGUAL.has(n)) return s;
    if (!incierto && !escrito.includes("\\") && !dudosas.has(n) && !existeFuncion(n)) throw new Fallo("Fatal error", `Uncaught Error: Call to undefined function ${escrito}() in ${d.ruta}:${linea(x)}`);
    if (!CALLADAS.test(n)) pintaDudoso(d);
    return undefined;
  }
  function entra(nodo: Rama, ruta: string, d: Donde, vars = new Map<string, Valor>()): Valor {
    if (d.hondo > 12) { pintaDudoso(d); return undefined; }
    const dentro: Donde = { ...d, ruta, vars, hondo: d.hondo + 1 };
    try {
      if (nodo.kind === "arrowfunc") return valor(nodo.body, dentro);
      ejecuta(nodo.body, dentro);
      return null;
    } catch (c) {
      if (!(c instanceof Corte) || c.que === "exit") throw c;
      if (c.que === "duda") pintaDudoso(d);
      return c.valor;
    }
  }
  function engancha(args: Rama[], vs: Valor[], d: Donde): void {
    const [gancho, nombre] = vs, f = args[1];
    if (typeof gancho !== "string" || !SIN_PINTAR.test(gancho)) a.pintores = true;
    if (typeof gancho !== "string" || !f) return;
    if (f.kind === "closure" || f.kind === "arrowfunc") enganchadas.push({ gancho, nodo: f, ruta: d.ruta });
    else if (typeof nombre === "string") enganchadas.push({ gancho, nombre, ruta: d.ruta });
  }
  function quita([gancho, nombre]: Valor[]): void {
    if (typeof gancho !== "string" || typeof nombre !== "string") { ganchosDudosos = true; return; }
    for (let i = enganchadas.length - 1; i >= 0; i--) if (enganchadas[i]!.gancho === gancho && enganchadas[i]!.nombre?.toLowerCase() === nombre.toLowerCase()) enganchadas.splice(i, 1);
  }

  /* ---------- sentencias ---------- */
  function ejecuta(x: unknown, d: Donde): void {
    if (Array.isArray(x)) { for (const y of x) ejecuta(y, d); return; }
    if (!esRama(x)) return;
    switch (x.kind) {
      case "block": case "namespace": case "declare": ejecuta(x.children, d); return;
      case "expressionstatement": valor(x.expression, d); return;
      case "echo": for (const y of x.expressions as Rama[]) sale(valor(y, d), d); return;
      case "inline": sale(String(x.value), d); return;
      case "return": throw new Corte("return", x.expr ? valor(x.expr, d) : null);
      case "if": { const t = valor(x.test, d); if (t === undefined) duda([x.body, x.alternate], d); else ejecuta(t ? x.body : x.alternate, d); return; }
      case "for": {
        lista(x.init, d);
        // Dentro del bucle las variables cambian en cada vuelta.
        cada([x.init, x.body], (y) => { if (y.kind === "assign" && esRama(y.left) && y.left.kind === "variable") d.vars.delete(String(y.left.name)); });
        lista(x.test, d);
        const n = vueltas(x);
        if (n) ejecuta(x.body, { ...d, veces: d.veces * n }); else duda([x.body, x.increment], d);
        return;
      }
      case "foreach": valor(x.source, d); duda(x.body, d); return;
      case "while": case "switch": valor(x.test, d); duda(x.body, d); return;
      case "do": duda([x.body, x.test], d); return;
      case "try": duda([x.body, x.catches, x.always], d); return;
      case "static": case "global": case "unset": cada([x.variables, x.items], (y) => { if (y.kind === "variable") d.vars.delete(String(y.name)); }); return;
      case "constantstatement": for (const c of x.constants as Rama[]) constantes.set(nombreDe(c), valor(c.value, d)); return;
      case "class": case "interface": case "trait": case "enum": quizas(x.body, { ...d, gancho: null, vars: new Map() }); return;
      case "function": case "usegroup": case "noop": return;
      default: duda(x, d);
    }
  }
  /** Vueltas de un for de los de contar, for ( $i = 0; $i < 240; $i++ ), o 0 si no está claro. */
  function vueltas(x: Rama): number {
    const [i] = x.init as Rama[], [t] = x.test as Rama[], [s] = x.increment as Rama[], num = (n: unknown): number => (esRama(n) && n.kind === "number" ? Number(n.value) : NaN);
    if (i?.kind !== "assign" || t?.kind !== "bin" || !["<", "<="].includes(String(t.type)) || !["post", "pre"].includes(s?.kind ?? "") || s!.type !== "+") return 0;
    const n = num(t.right) - num(i.right) + (t.type === "<=" ? 1 : 0);
    let salta = false;
    cada(x.body, (y) => { if (["break", "continue", "return"].includes(y.kind)) salta = true; });
    return n > 0 && !salta ? n : 0;
  }

  /* ---------- archivos ---------- */
  function carga(ruta: string, desde: Donde | null): Valor {
    const codigo = e.lee(ruta);
    if (codigo === null) return undefined;
    cargadas.add(ruta);
    a.cargados.push(codigo);
    const mal = revisaPhp(codigo), raiz = arbol(codigo);
    if (mal) throw new Fallo(...diceError(mal, ruta));
    if (!raiz) { incierto = true; return undefined; }
    for (const [, n] of codigo.matchAll(/function_exists\s*\(\s*['"](\w+)['"]/g)) dudosas.add(n!.toLowerCase());
    const hijos = raiz.children as Rama[], arriba = new Set(hijos.filter((h) => h.kind === "function"));
    // Las funciones del primer nivel existen desde que se lee el archivo; las demás, quizá.
    for (const f of arriba) {
      const n = nombreDe(f).toLowerCase(), ya = funciones.get(n);
      if (ya) throw new Fallo("Fatal error", `Cannot redeclare ${nombreDe(f)}() (previously declared in ${ya.ruta}:${ya.linea}) in ${ruta} on line ${linea(f)}`);
      funciones.set(n, { nodo: f, ruta, linea: linea(f) });
    }
    cada(raiz, (n) => {
      if (n.kind === "function" && !arriba.has(n)) dudosas.add(nombreDe(n).toLowerCase());
      const k = n.kind === "assign" || n.kind === "assignref" ? clave(n.left) : null;
      if (k) asignaciones.push([n.left as Rama, k]);
    });
    const d: Donde = desde ? { ...desde, ruta } : { ruta, vars: new Map(), gancho: null, veces: 1, hondo: 0, callado: false };
    try { ejecuta(hijos, d); } catch (c) {
      if (!(c instanceof Corte) || c.que === "exit") throw c;
      // Quizá el resto del archivo no se ejecuta: lo que fuera a cargar o a enganchar no se sabe.
      if (c.que === "duda") { incierto = true; pintaDudoso(d); return undefined; }
      return c.valor;
    }
    return 1;
  }

  for (const [k, v] of [["ABSPATH", `${e.raiz}/`], ["WPINC", "wp-includes"], ["WP_CONTENT_DIR", `${e.raiz}/wp-content`], ["WP_PLUGIN_DIR", `${e.raiz}/wp-content/plugins`], ["TEMPLATEPATH", e.tema], ["STYLESHEETPATH", e.tema], ["DIRECTORY_SEPARATOR", "/"], ["PHP_EOL", "\n"]] as const) constantes.set(k, v);
  try {
    for (const f of e.archivos) if (!cargadas.has(f)) carga(f, null);
    for (const gancho of e.ganchos) for (let i = 0; i < enganchadas.length; i++) {
      const h = enganchadas[i]!;
      if (h.gancho !== gancho) continue;
      const d: Donde = { ruta: h.ruta, vars: new Map(), gancho, veces: 1, hondo: 1, callado: false }, n = (h.nombre ?? "").replace(/^\\/, "").toLowerCase(), suya = funciones.get(n);
      if (h.nodo) entra(h.nodo, h.ruta, d);
      else if (suya) entra(suya.nodo, suya.ruta, d);
      else if (existeFuncion(n)) continue;
      else if (!incierto && !ganchosDudosos && /^\w+$/.test(n) && !dudosas.has(n)) throw new Fallo("Fatal error", `Uncaught TypeError: call_user_func_array(): Argument #1 ($callback) must be a valid callback, function "${h.nombre}" not found or invalid function name in ${e.raiz}/wp-includes/class-wp-hook.php:324`);
      else pintaDudoso(d);
    }
  } catch (c) {
    if (c instanceof Fallo) a.fallo = { clase: c.clase, mensaje: c.mensaje };
    else if (!(c instanceof Corte)) throw c;
  }
  if (incierto) a.pintores = true;
  // Si el código cambia qué se avisa o dónde se apunta, no se afirma ningún aviso.
  if (/\b(error_reporting|set_error_handler)\s*\(|\bini_set\s*\(\s*['"](log_errors|error_log|error_reporting)/.test(a.cargados.map(activoPhp).join("\n"))) a.avisos = [];
  // Si la clave se define en algún sitio que quizá se ejecute, se comprueba con isset o se cambia $_GET entero, no se afirma nada.
  const quiza = new Set(asignaciones.filter(([n]) => !asignadas.has(n)).map(([, k]) => k));
  a.avisos = a.avisos.filter((_, i) => { const k = claves[i]!, [grupo, nombre] = k.split(" "); return !quiza.has(k) && !cambiadas.has(grupo!) && !a.cargados.some((c) => new RegExp(`(isset|empty|array_key_exists|filter_has_var)\\s*\\([^;]*['"]${nombre}['"]`).test(c)); });
  return a;
}
