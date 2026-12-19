import { activoPhp, arbol, diceError, esRama, existeClase, existeConstante, existeFuncion, firma, Limite, primeraLinea, revisaPhp, ultimaLinea, type Rama } from "./php";
import { normaliza, padreDe } from "./vfs";

/**
 * Recorre lo que WordPress ejecutaría en una visita: los archivos en orden, los que estos cargan y, después, las
 * funciones enganchadas. No es un intérprete: solo mira lo que se ejecuta seguro. Ante la duda (condiciones,
 * variables, clases, métodos) no afirma nada, porque rechazar código válido es peor que dejar pasar uno malo.
 */
/** Lo que se pone en la página donde iría algo que no se sabe calcular. */
export const HUECO = "<!-- Simulador: aquí va lo que pinta tu código, que este simulador no sabe calcular. -->";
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
  /** Se ha podido seguir todo. Si no, que no haya avisos no quiere decir que el código no los dé. */
  seguro: boolean;
  /** Constantes y variables globales que deja wp-config.php. Con valor undefined, existe pero no se sabe cuánto vale. */
  constantes: Map<string, Valor>;
  globales: Map<string, Valor>;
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
/** Trabajo que se deja hacer en una visita, y tamaño de un texto que se sigue calculando. */
const PASOS = 200_000, TEXTO_MAXIMO = 20_000, VUELTAS_MAXIMAS = 100_000, SITIOS = 300;

export type Valor = string | number | boolean | null | undefined;
interface Donde { ruta: string; vars: Map<string, Valor>; gancho: string | null; veces: number; hondo: number; callado: boolean; /** Variables que pueden existir en esta función, o null si no se sabe. */ hay: Set<string> | null }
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
/** Recorre una rama. Si `fn` devuelve false, no entra en lo que cuelga de ese nodo. */
function cada(x: unknown, fn: (n: Rama) => unknown): void {
  if (Array.isArray(x)) x.forEach((y) => cada(y, fn));
  else if (esRama(x) && fn(x) !== false) for (const [k, v] of Object.entries(x)) if (k !== "loc") cada(v, fn);
}
const nombreFuncion = (n: Rama): string => (esRama(n.what) && n.what.kind === "name" ? String(n.what.name).replace(/^\\/, "").replace(/^readonl_$/, "readonly") : "");
/** «_GET orden» si es $_GET['orden'], o null. */
function clave(n: unknown): string | null {
  if (!esRama(n) || n.kind !== "offsetlookup" || !esRama(n.what) || n.what.kind !== "variable" || !SUPER.has(String(n.what.name)) || !esRama(n.offset) || n.offset.kind !== "string") return null;
  return `${String(n.what.name)} ${String(n.offset.value)}`;
}

/** Seguro que no sale vacío: lleva algún trozo de texto fijo. */
const algoPinta = (x: unknown): boolean => esRama(x) && ((x.kind === "string" && /\S/.test(String(x.value))) || (x.kind === "bin" && x.type === "." && (algoPinta(x.left) || algoPinta(x.right))) || (x.kind === "encapsed" && (x.value as Rama[]).some((p) => algoPinta(p.expression))));

export function analiza(e: Entorno): Analisis {
  const a: Analisis = { fallo: null, avisos: [], suelto: "", pinta: {}, pintores: false, cargados: [], seguro: true, constantes: new Map(), globales: new Map() };
  const funciones = new Map<string, Funcion>(), dudosas = new Set<string>(), cargadas = new Set<string>(), constantes = a.constantes;
  const enganchadas: { gancho: string; nodo?: Rama; nombre?: string; ruta: string }[] = [];
  /** Claves de $_GET y parecidos: las ya definidas, las asignaciones vistas y las ejecutadas. */
  const definidas = new Set<string>(), asignaciones: [Rama, string][] = [], asignadas = new Set<Rama>(), cambiadas = new Set<string>(), comprobadas = new Set<string>(), claves: string[] = [];
  /** Constantes que se definen o se miran en algún sitio: de esas no se dice que no existan. */
  const constDudosas = new Set<string>(), ambitos = new Map<Rama, Set<string> | null>();
  /** Clases declaradas en lo cargado, y si pueden aparecer otras. */
  const clasesVistas = new Set<string>();
  let sinClases = false;
  /** Mientras se lee wp-config.php, WordPress no está: solo hay lo de PHP. */
  let sinWp = false, conSettings = false;
  let incierto = false, ganchosDudosos = false, hayEspacio = false, pasos = 0;
  const paso = (): void => { if (++pasos > PASOS) throw new Limite(); };

  const salida = (gancho: string): { html: string; dudoso: boolean } => (a.pinta[gancho] ??= { html: "", dudoso: false });
  const pintaDudoso = (d: Donde): void => { if (d.gancho) salida(d.gancho).dudoso = true; };
  function sale(v: Valor, d: Donde, x?: unknown): void {
    const t = texto(v);
    if (!d.gancho) { if (a.suelto.length < TEXTO_MAXIMO) a.suelto += t ?? (algoPinta(x) ? HUECO : ""); }
    else if (t === undefined || d.veces > 1 || salida(d.gancho).html.length > TEXTO_MAXIMO) pintaDudoso(d);
    else salida(d.gancho).html += t;
  }

  /* ---------- lo que puede ejecutarse o no ---------- */
  /** Apunta lo que esa parte podría cambiar. Devuelve si podría cortar lo que viene después. */
  function quizas(x: unknown, d: Donde): boolean {
    let corta = false;
    const mira = (y: unknown): void => {
      if (Array.isArray(y)) { y.forEach(mira); return; }
      if (!esRama(y)) return;
      paso();
      if (y.kind === "include" || y.kind === "eval") incierto = true;
      if (["return", "exit", "throw"].includes(y.kind)) corta = true;
      if (["echo", "inline", "print", "call"].includes(y.kind)) pintaDudoso(d);
      if (y.kind === "assign" && esRama(y.left) && y.left.kind === "variable") cambia(String(y.left.name), d);
      if (y.kind === "call" && esRama(y.what) && y.what.kind === "name") {
        const n = String(y.what.name).replace(/^\\/, "").toLowerCase();
        if (/^add_(action|filter)$/.test(n)) {
          a.pintores = true;
          const g = (y.arguments as Rama[])[0];
          for (const x of g?.kind === "string" ? [String(g.value)] : e.ganchos) if (e.ganchos.includes(x) && !SIN_PINTAR.test(x)) salida(x).dudoso = true;
        }
        if (/^remove_/.test(n)) ganchosDudosos = true;
        if (n === "wp_die") corta = true;
        if (/^(locate_template|load_template)$/.test(n)) incierto = true;
      }
      const k = clave(y);
      if (k && !comprobadas.has(k.replace(/^\S+ /, ""))) a.seguro = false;
      const antes = corta;
      for (const [k, v] of Object.entries(y)) if (k !== "loc") mira(v);
      // Un return dentro de otra función no corta esta.
      if (["function", "closure", "arrowfunc", "class", "interface", "trait", "enum"].includes(y.kind)) corta = antes;
    };
    mira(x);
    return corta;
  }
  /** Algo que quizá se ejecute. `todo` es la sentencia entera, para saber qué variables tienen valor después. */
  const duda = (x: unknown, d: Donde, todo: unknown = x): undefined => {
    const corta = quizas(x, d), tienen = new Set(d.vars.keys());
    flujo(todo, tienen, d.callado);
    for (const n of tienen) if (!d.vars.has(n)) d.vars.set(n, undefined);
    if (corta) throw new Corte("duda");
    return undefined;
  };
  /* En `vars` están las variables que tienen valor con certeza, aunque no se sepa cuál (undefined). */
  const tiene = (n: string, d: Donde): void => { d.vars.set(n, undefined); };
  const cambia = (n: string, d: Donde): void => { if (d.vars.has(n)) tiene(n, d); };
  /** Lo que ?? mira sin quejarse. Una comparación o una cuenta a su izquierda sí avisan. */
  const calla = (n: unknown): boolean => !esRama(n) || n.kind !== "bin";
  const PROPIAS = /^(this|GLOBALS|_(GET|POST|REQUEST|COOKIE|SERVER|FILES|ENV|SESSION))$/;
  /** La variable de la que cuelga $a['b'][] o $a->b. */
  const raizDe = (x: unknown): Rama | null => { let y = x; while (esRama(y) && y.kind === "offsetlookup") y = y.what; return esRama(y) && y.kind === "variable" && typeof y.name === "string" ? y : null; };
  /**
   * Recorre en orden lo que no se sabe si se ejecuta. Si ahí se lee una variable que podría no tener valor, deja de
   * ser seguro que no haya avisos. Al salir, `t` tiene las que reciben valor se vaya por donde se vaya.
   * Devuelve true si nunca se sigue con lo de después (return, throw…).
   */
  function flujo(x: unknown, t: Set<string>, callado: boolean): boolean {
    if (Array.isArray(x)) { for (const y of x) if (flujo(y, t, callado)) return true; return false; }
    if (!esRama(x)) return false;
    paso();
    const ve = (y: unknown, u = t, c = callado): boolean => flujo(y, u, c), aparte = (y: unknown, mas: unknown = null): void => { const u = new Set(t); da(mas, u); ve(y, u); };
    const da = (y: unknown, u = t): void => cada(y, (z) => { if (z.kind !== "variable") return true; if (typeof z.name === "string") u.add(z.name); else a.seguro = false; return false; });
    /** Dos caminos: después solo es seguro lo que da valor en los dos. */
    const dos = (i: unknown, j: unknown): boolean => {
      const u = new Set(t), w = new Set(t), a1 = ve(i, u), a2 = ve(j, w);
      for (const n of a1 ? w : u) if (a1 || a2 || w.has(n)) t.add(n);
      return a1 && a2;
    };
    switch (x.kind) {
      case "variable": if (typeof x.name !== "string") { ve(x.name); if (!callado) a.seguro = false; } else if (!callado && !t.has(x.name) && !PROPIAS.test(x.name)) a.seguro = false; return false;
      case "isset": case "empty": case "silent": for (const [k, v] of Object.entries(x)) if (k !== "loc") ve(v, t, true); return false;
      case "propertylookup": case "nullsafepropertylookup": if (!callado) a.seguro = false; ve(x.what); return false;
      case "assign": case "assignref": {
        const op = String(x.operator ?? "="), r = raizDe(x.left);
        if (op !== "=" && op !== "??=") ve(x.left);
        else cada(x.left, (y) => { if (y.kind === "offsetlookup") ve(y.offset); if (y.kind === "variable" && typeof y.name !== "string") ve(y); });
        if (x.kind === "assign") ve(x.right); else da(x.right);
        if (r) t.add(String(r.name)); else if (esRama(x.left) && ["list", "array"].includes(x.left.kind)) { a.seguro = false; da(x.left); }
        return false;
      }
      case "bin": {
        const op = String(x.type);
        ve(x.left, t, callado || (op === "??" && calla(x.left)));
        if (["&&", "||", "and", "or", "??"].includes(op)) aparte(x.right); else ve(x.right);
        return false;
      }
      case "retif": ve(x.test); dos(x.trueExpr, x.falseExpr); return false;
      case "if": ve(x.test); return dos(x.body, x.alternate);
      case "foreach": ve(x.source); aparte(x.body, [x.key, x.value]); return false;
      case "while": ve(x.test); aparte(x.body); return false;
      case "for": ve(x.init); ve(x.test); aparte([x.body, x.increment]); return false;
      case "do": ve([x.body, x.test], new Set(t)); return false;
      case "switch": case "match": {
        ve(x.test);
        const ramas = x.kind === "match" ? (x.arms as Rama[]) : ((x.body as Rama).children as Rama[]);
        for (const y of ramas) aparte(x.kind === "match" ? [y.conds, y.body] : [y.test, y.body]);
        return false;
      }
      case "try": aparte(x.body); for (const c of x.catches as Rama[]) aparte(c.body, c.variable); ve(x.always); return false;
      case "static": case "global": da([x.variables, x.items]); return false;
      case "unset": for (const y of x.variables as Rama[]) if (y.kind === "variable") t.delete(String(y.name)); else { if (clave(y)) a.seguro = false; ve(y); } return false;
      case "closure": { const u = new Set((x.arguments as Rama[]).map(nombreDe)); for (const y of (x.uses as Rama[] | undefined) ?? []) { if (y.byref) t.add(nombreDe(y)); else ve(y); u.add(nombreDe(y)); } ve(x.body, u, false); return false; }
      case "arrowfunc": { const u = new Set(t); for (const y of x.arguments as Rama[]) u.add(nombreDe(y)); ve(x.body, u); return false; }
      case "function": case "class": case "interface": case "trait": case "enum": return false;
      case "call": case "new": {
        const n = x.kind === "call" ? nombreFuncion(x).toLowerCase() : "", suya = funciones.get(n), f = suya ? null : firma(n);
        if (x.kind === "call" && !n) { a.seguro = false; ve(x.what); }
        if (suya ? (suya.nodo.arguments as Rama[]).some((p) => p.byref) : f?.referencia) da(x.arguments); else ve(x.arguments);
        return false;
      }
      case "return": case "exit": case "throw": case "break": case "continue": for (const [k, v] of Object.entries(x)) if (k !== "loc") ve(v); return true;
      default: for (const [k, v] of Object.entries(x)) if (k !== "loc" && flujo(v, t, callado)) return true; return false;
    }
  }

  /* ---------- expresiones ---------- */
  const lista = (xs: unknown, d: Donde): Valor[] => (Array.isArray(xs) ? xs.map((y) => valor(y, d)) : []);
  function valor(x: unknown, d: Donde): Valor {
    if (Array.isArray(x)) { lista(x, d); return undefined; }
    if (!esRama(x)) return undefined;
    paso();
    switch (x.kind) {
      case "string": case "nowdoc": case "boolean": return x.value as Valor;
      case "number": return Number(x.value);
      case "nullkeyword": return null;
      case "variable": return variable(x, d);
      case "name": return constante(x, d);
      case "magic": return x.value === "__DIR__" ? padreDe(d.ruta) : x.value === "__FILE__" ? d.ruta : undefined;
      case "encapsed": { const ps = (x.value as Rama[]).map((p) => texto(valor(p.kind === "encapsedpart" ? p.expression : p, d))); return ps.includes(undefined) ? undefined : corto(ps.join("")); }
      case "cast": { const v = valor(x.expr, d); return x.type === "string" ? texto(v) : undefined; }
      case "unary": { const v = valor(x.what, d); if ((x.type === "-" || x.type === "+") && noSuma(x.what)) noCuadra(v, "*", 1, x, d); return x.type === "!" && v !== undefined ? !v : undefined; }
      case "silent": return valor(x.expr, { ...d, callado: true });
      case "bin": return binaria(x, d);
      case "retif": {
        const t = valor(x.test, d);
        if (t === undefined) return duda([x.trueExpr, x.falseExpr], d, x);
        return t && !x.trueExpr ? t : valor(t ? x.trueExpr : x.falseExpr, d);
      }
      case "isset": case "empty": case "function": case "class": case "interface": case "trait": case "enum": return undefined;
      case "closure": case "arrowfunc": quizas(x.body, { ...d, gancho: null, vars: new Map() }); flujo(x, new Set(d.vars.keys()), d.callado); return undefined;
      case "assign": case "assignref": return asigna(x, d);
      case "offsetlookup": {
        const k = clave(x);
        if (k) { lee(k, x, d); return undefined; }
        const v = valor(x.what, d);
        valor(x.offset, d);
        if (v === null && esRama(x.what) && x.what.kind === "variable" && noExiste(x.what, d)) avisa("Trying to access array offset on null", "", x, d);
        return undefined;
      }
      case "include": return incluye(x, d);
      case "exit": valor(x.expression, d); throw new Corte("exit");
      case "throw": throw new Corte("duda");
      case "eval": incierto = true; return undefined;
      case "match": valor(x.test, d); return duda(x.arms, d, x);
      case "pre": case "post": { const r = raizDe(x.what); valor(x.what, d); if (r) tiene(String(r.name), d); return undefined; }
      case "propertylookup": case "nullsafepropertylookup": if (!d.callado) a.seguro = false; valor(x.what, d); return undefined;
      case "print": sale(valor(x.expression, d), d); return 1;
      case "call": return llama(x, d);
      case "staticlookup": if (esRama(x.what) && x.what.kind !== "name") valor(x.what, d); return undefined;
      case "new": {
        const c = esRama(x.what) && x.what.kind === "name" ? nombreDe(x.what).replace(/^\\/, "") : "";
        if (c && !incierto && !sinClases && !hayEspacio && !clasesVistas.has(c.toLowerCase()) && !existeClase(c)) throw new Fallo("Fatal error", `Uncaught Error: Class "${c}" not found in ${d.ruta}:${linea(x)}`);
        lista(x.arguments, d);
        // Lo que hace una clase propia no se sigue.
        if (!c || clasesVistas.has(c.toLowerCase())) a.seguro = false;
        pintaDudoso(d);
        return undefined;
      }
      default: for (const [k, v] of Object.entries(x)) if (k !== "loc") valor(v, d); return undefined;
    }
  }
  const corto = (t: string): string | undefined => (t.length > TEXTO_MAXIMO ? undefined : t);
  /** Seguro que esa variable no existe ahí: no se le da valor en ningún sitio de la función. */
  const noExiste = (x: Rama, d: Donde): boolean => typeof x.name === "string" && !!d.hay && !d.hay.has(x.name) && !SUPER.has(x.name) && !/^(this|GLOBALS|_SERVER|_FILES|_ENV|_SESSION)$/.test(x.name);
  function variable(x: Rama, d: Donde): Valor {
    const n = typeof x.name === "string" ? x.name : texto(valor(x.name, d));
    if (n === undefined) { a.seguro = false; return undefined; }
    if (!noExiste({ ...x, name: n }, d)) { if (!d.callado && !d.vars.has(n) && !PROPIAS.test(n)) a.seguro = false; return d.vars.get(n); }
    avisa(`Undefined variable $${n}`, "", x, d);
    return null;
  }
  function constante(x: Rama, d: Donde): Valor {
    const n = nombreDe(x).replace(/^\\/, "");
    if (/^(true|false|null)$/i.test(n)) return n.toLowerCase() === "null" ? null : n.toLowerCase() === "true";
    if (constantes.has(n)) return constantes.get(n);
    if (!incierto && /^\w+$/.test(n) && !constDudosas.has(n) && !existeConstante(n, sinWp)) throw new Fallo("Fatal error", `Uncaught Error: Undefined constant "${n}" in ${d.ruta}:${linea(x)}`);
    return undefined;
  }
  /** Variables a las que una función puede dar valor, o null si no hay forma de saberlo. */
  function ambito(nodo: Rama): Set<string> | null {
    if (ambitos.has(nodo)) return ambitos.get(nodo)!;
    let hay: Set<string> | null = new Set((nodo.arguments as Rama[]).map(nombreDe));
    const pon = (y: unknown): void => cada(y, (z) => { paso(); if (z.kind === "variable") { if (typeof z.name === "string") hay?.add(z.name); else hay = null; } });
    for (const u of (nodo.uses as Rama[] | undefined) ?? []) pon(u);
    if (nodo.kind === "arrowfunc") hay = null;
    cada(nodo.body, (y) => {
      paso();
      if (["function", "class"].includes(y.kind)) return false;
      if (y.kind === "closure") { for (const u of (y.uses as Rama[]) ?? []) pon(u); return false; }
      if (["include", "eval", "goto"].includes(y.kind)) hay = null;
      if (y.kind === "assign" || y.kind === "assignref") { pon(y.left); if (y.kind === "assignref") pon(y.right); }
      if (["pre", "post"].includes(y.kind)) pon(y.what);
      if (y.kind === "foreach") pon([y.key, y.value, (y.source as Rama | null)?.kind === "variable" ? y.source : null]);
      if (["global", "static", "unset"].includes(y.kind)) pon([y.items, y.variables]);
      if (y.kind === "catch") pon(y.variable);
      if (y.kind === "call" || y.kind === "new") {
        const n = y.kind === "call" ? nombreFuncion(y).toLowerCase() : "", suya = funciones.get(n), f = suya ? null : firma(n);
        if (/^(extract|compact|parse_str|wp_parse_str|get_defined_vars)$/.test(n)) hay = null;
        if (suya ? (suya.nodo.arguments as Rama[]).some((p) => p.byref) : !f || f.referencia) pon(y.arguments);
      }
      return undefined;
    });
    ambitos.set(nodo, hay);
    return hay;
  }
  const noSuma = (n: unknown): boolean => esRama(n) && ["string", "nowdoc"].includes(n.kind) && !/^\s*[-+]?\.?\d/.test(String(n.value));
  function noCuadra(i: Valor, signo: string, j: Valor, x: Rama, d: Donde): never {
    const tipo = (v: Valor): string => (typeof v === "number" ? (Number.isInteger(v) ? "int" : "float") : v === null ? "null" : typeof v === "boolean" ? "bool" : "string");
    throw new Fallo("Fatal error", `Uncaught TypeError: Unsupported operand types: ${tipo(i)} ${signo} ${tipo(j)} in ${d.ruta}:${linea(x)}`);
  }
  function binaria(x: Rama, d: Donde): Valor {
    const t = String(x.type);
    if (t === "instanceof") { valor(x.left, d); return undefined; }
    if (t === "??") { if (esRama(x.left) && x.left.kind === "call") flujo(x.left, new Set(d.vars.keys()), d.callado); valor(x.left, { ...d, callado: d.callado || calla(x.left) }); return duda(x.right, d, { kind: "bin", type: "??", left: null, right: x.right }); }
    if (["&&", "||", "and", "or"].includes(t)) {
      const i = valor(x.left, d), y = t === "&&" || t === "and";
      if (i === undefined) return duda(x.right, d, { kind: "bin", type: "&&", left: null, right: x.right });
      return y === !!i ? valor(x.right, d) : !y;
    }
    const i = valor(x.left, d), j = valor(x.right, d);
    if (t === ".") { if ([x.left, x.right].some((y) => esRama(y) && (y.kind === "array" || (y.kind === "variable" && SUPER.has(String(y.name)))))) a.seguro = false; const p = texto(i), q = texto(j); return p === undefined || q === undefined ? undefined : corto(p + q); }
    // Sumar un texto que no es un número es un error en PHP 8. Con «5 euros» solo avisa.
    if (/^([-+*/%]|\*\*)$/.test(t) && (noSuma(x.left) || noSuma(x.right))) noCuadra(i, t, j, x, d);
    return undefined;
  }
  function avisa(mensaje: string, k: string, x: Rama, d: Donde): void {
    if (d.callado || a.avisos.length >= SITIOS) return;
    a.avisos.push({ mensaje, ruta: d.ruta, linea: linea(x), veces: Math.min(d.veces, VUELTAS_MAXIMAS) });
    claves.push(k);
  }
  function lee(k: string, x: Rama, d: Donde): void { if (!definidas.has(k)) avisa(`Undefined array key "${k.replace(/^\S+ /, "")}"`, k, esRama(x.offset) ? x.offset : x, d); }
  function asigna(x: Rama, d: Donde): Valor {
    const izq = x.left as Rama, op = String(x.operator ?? "="), k = clave(izq), v = op === "??=" ? duda(x.right, d) : valor(x.right, d);
    if (k) {
      if (op !== "=" && op !== "??=") lee(k, izq, d);
      asignadas.add(izq);
      definidas.add(k);
      return v;
    }
    if (izq.kind === "list" || izq.kind === "array") { a.seguro = false; cada(izq, (n) => { if (n.kind === "variable") tiene(String(n.name), d); }); return v; }
    if (izq.kind === "variable" && typeof izq.name !== "string") valor(izq.name, d);
    if (izq.kind === "offsetlookup") {
      // $fotos[] = … crea la lista si no existía.
      const r = raizDe(izq);
      cada(izq, (y) => { if (y.kind === "offsetlookup") flujo(y.offset, new Set(d.vars.keys()), d.callado); });
      if (r) tiene(String(r.name), d);
    }
    if (izq.kind !== "variable" || typeof izq.name !== "string") return v;
    if (op !== "=" && op !== "??=" && x.kind === "assign") variable(izq, d);
    if (x.kind === "assignref") { const r = raizDe(x.right); if (r) tiene(String(r.name), d); }
    const antes = texto(d.vars.get(izq.name)), q = texto(v), nuevo = x.kind !== "assign" ? undefined : op === "=" ? v : op === ".=" && antes !== undefined && q !== undefined ? corto(antes + q) : undefined;
    if (SUPER.has(izq.name)) cambiadas.add(izq.name);
    d.vars.set(izq.name, nuevo);
    return v;
  }
  function incluye(x: Rama, d: Donde): Valor {
    const t = valor(x.target, d);
    if (typeof t !== "string") { incierto = true; return undefined; }
    const rutas = (t.startsWith("/") ? [t] : /^\.\.?\//.test(t) ? [`${e.raiz}/${t}`] : [`${e.raiz}/${t}`, `${padreDe(d.ruta)}/${t}`]).map((r) => normaliza(r));
    if (rutas[0] === `${e.raiz}/wp-settings.php`) { cargaWp(); return true; }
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
    if (!esRama(x.what) || x.what.kind !== "name") { a.seguro = false; valor(x.what, d); lista(args, d); pintaDudoso(d); return undefined; }
    const escrito = nombreFuncion(x), n = escrito.toLowerCase(), suya = funciones.get(n);
    /** Un argumento por referencia queda definido, con un valor que no se sabe. */
    const suelta = (y: Rama): void => cada(y, (z) => { const k = clave(z); if (k) definidas.add(k); if (z.kind === "variable") { if (SUPER.has(String(z.name)) && z === y) cambiadas.add(String(z.name)); tiene(String(z.name), d); } });
    if (CAMBIAN.has(n)) { if (n === "extract" || /parse_str/.test(n)) for (const v of d.vars.keys()) tiene(v, d); args.forEach(suelta); return undefined; }
    if (suya) {
      const ps = suya.nodo.arguments as Rama[], pide = ps.filter((p) => !p.variadic && !p.value).length;
      if (args.length < pide && !args.some((y) => y.kind === "spread")) { lista(args, d); throw new Fallo("Fatal error", `Uncaught ArgumentCountError: Too few arguments to function ${nombreDe(suya.nodo)}(), ${args.length} passed in ${d.ruta} on line ${linea(x)} and ${pide === ps.length ? "exactly" : "at least"} ${pide} expected in ${suya.ruta}:${suya.linea}`); }
      const claros = !args.some((y) => y.kind === "spread" || y.kind === "namedargument"), vars = new Map<string, Valor>();
      const vs = args.map((y, i) => { if (!ps[Math.min(i, ps.length - 1)]?.byref) return valor(y, d); suelta(y); return undefined; });
      ps.forEach((p, i) => { const v = !claros || p.variadic || p.byref ? undefined : i < vs.length ? vs[i] : valor(p.value, { ...d, vars: new Map() }); if (v !== undefined) vars.set(nombreDe(p), v); });
      if (args.some((y) => y.kind === "array")) cada(suya.nodo.body, (y) => { if (y.kind === "bin" && y.type === ".") a.seguro = false; });
      return entra(suya.nodo, suya.ruta, d, vars);
    }
    const falta = !dudosas.has(n) && !incierto && (escrito.includes("\\") ? !hayEspacio : !existeFuncion(n, sinWp));
    if (falta) throw new Fallo("Fatal error", `Uncaught Error: Call to undefined function ${escrito}() in ${d.ruta}:${linea(x)}`);
    const vs = lista(args, d), f = firma(n);
    if (f && existeFuncion(n, sinWp) && !dudosas.has(n) && !args.some((y) => y.kind === "spread" || y.kind === "namedargument") && (args.length < f.pide || (f.dePhp && args.length > f.tiene))) {
      const cuantos = args.length < f.pide ? f.pide : f.tiene, dice = f.pide === f.tiene ? "exactly" : args.length < f.pide ? "at least" : "at most";
      if (f.dePhp) throw new Fallo("Fatal error", `Uncaught ArgumentCountError: ${n}() expects ${dice} ${cuantos} argument${cuantos === 1 ? "" : "s"}, ${args.length} given in ${d.ruta}:${linea(x)}`);
      throw new Fallo("Fatal error", `Uncaught ArgumentCountError: Too few arguments to function ${n}(), ${args.length} passed in ${d.ruta} on line ${linea(x)} and ${dice} ${f.pide} expected`);
    }
    const s = texto(vs[0]), uno = (f: (t: string) => string): Valor => (s === undefined ? undefined : f(s));
    switch (n) {
      case "add_action": case "add_filter": engancha(args, vs, d); return true;
      case "defined": return vs[0] !== undefined && constantes.has(String(vs[0])) ? true : undefined;
      case "define": if (typeof vs[0] === "string" && constantes.has(vs[0]) && d.ruta.startsWith(`${e.raiz}/wp-content/`)) avisa(`Constant ${vs[0]} already defined`, "", x, d); if (typeof vs[0] === "string" && !constantes.has(vs[0])) constantes.set(vs[0], vs[1]); return true;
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
    if (!CALLADAS.test(n)) pintaDudoso(d);
    return undefined;
  }
  function entra(nodo: Rama, ruta: string, d: Donde, vars = new Map<string, Valor>()): Valor {
    if (d.hondo > 12) { a.seguro = false; pintaDudoso(d); return undefined; }
    const dentro: Donde = { ...d, ruta, vars, hondo: d.hondo + 1, hay: ambito(nodo) };
    for (const p of [...(nodo.arguments as Rama[]), ...((nodo.uses as Rama[] | undefined) ?? [])]) if (!vars.has(nombreDe(p))) vars.set(nombreDe(p), undefined);
    try {
      if (nodo.kind === "arrowfunc") return valor(nodo.body, dentro);
      ejecuta(nodo.body, dentro);
      return null;
    } catch (c) {
      if (!(c instanceof Corte) || c.que === "exit") throw c;
      if (c.que === "duda") { a.seguro = false; pintaDudoso(d); }
      return c.valor;
    }
  }
  function engancha(args: Rama[], vs: Valor[], d: Donde): void {
    const [gancho, nombre] = vs, f = args[1];
    if (typeof gancho !== "string" || !SIN_PINTAR.test(gancho)) a.pintores = true;
    if (typeof gancho !== "string" || !f) return;
    if (f.kind === "closure" || f.kind === "arrowfunc") enganchadas.push({ gancho, nodo: f, ruta: d.ruta });
    else if (typeof nombre === "string") enganchadas.push({ gancho, nombre, ruta: d.ruta });
    else if (e.ganchos.includes(gancho)) { a.seguro = false; if (!SIN_PINTAR.test(gancho)) salida(gancho).dudoso = true; }
  }
  function quita([gancho, nombre]: Valor[]): void {
    if (typeof gancho !== "string" || typeof nombre !== "string") { ganchosDudosos = true; return; }
    for (let i = enganchadas.length - 1; i >= 0; i--) if (enganchadas[i]!.gancho === gancho && enganchadas[i]!.nombre?.toLowerCase() === nombre.toLowerCase()) enganchadas.splice(i, 1);
  }

  /* ---------- sentencias ---------- */
  function ejecuta(x: unknown, d: Donde): void {
    if (Array.isArray(x)) { for (const y of x) ejecuta(y, d); return; }
    if (!esRama(x)) return;
    paso();
    switch (x.kind) {
      case "block": case "namespace": case "declare": ejecuta(x.children, d); return;
      // Una variable sola, sin hacer nada con ella, ni siquiera se lee.
      case "expressionstatement": if (!esRama(x.expression) || x.expression.kind !== "variable") valor(x.expression, d); return;
      case "echo": for (const y of x.expressions as Rama[]) sale(valor(y, d), d, y); return;
      case "inline": sale(String(x.value), d); return;
      case "return": throw new Corte("return", x.expr ? valor(x.expr, d) : null);
      case "if": { const t = valor(x.test, d); if (t === undefined) duda([x.body, x.alternate], d, x); else ejecuta(t ? x.body : x.alternate, d); return; }
      case "for": {
        lista(x.init, d);
        // Dentro del bucle las variables cambian en cada vuelta.
        cada([x.init, x.body], (y) => { if (y.kind === "assign" && esRama(y.left) && y.left.kind === "variable") cambia(String(y.left.name), d); });
        lista(x.test, d);
        const n = vueltas(x);
        if (n) ejecuta(x.body, { ...d, veces: d.veces * n }); else duda([x.body, x.increment], d, x);
        return;
      }
      case "foreach": valor(x.source, d); duda(x.body, d, x); return;
      case "while": case "switch": valor(x.test, d); duda(x.body, d, x); return;
      case "do": duda([x.body, x.test], d, x); return;
      case "try": duda([x.body, x.catches, x.always], d, x); return;
      case "unset": { const t = new Set(d.vars.keys()); flujo(x, t, d.callado); for (const n of [...d.vars.keys()]) if (!t.has(n)) d.vars.delete(n); return; }
      case "static": case "global": cada([x.variables, x.items], (y) => { if (y.kind === "variable") tiene(String(y.name), d); }); return;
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
  /** Lo que un archivo define o comprueba en cualquier parte, se ejecute o no. */
  function mira(raiz: Rama): void {
    cada(raiz, (n) => {
      paso();
      if (n.kind === "namespace") { hayEspacio = true; cada(n, (y) => { if (y.kind === "name") constDudosas.add(nombreDe(y)); }); return; }
      if (["class", "interface", "trait", "enum"].includes(n.kind) && n.name) clasesVistas.add(nombreDe(n).toLowerCase());
      if (n.kind === "constant" && n.name) constDudosas.add(nombreDe(n));
      if (n.kind === "isset" || n.kind === "empty") cada(n, (y) => { const k = clave(y); if (k) comprobadas.add(k.replace(/^\S+ /, "")); });
      if (n.kind !== "call") return;
      const f = nombreFuncion(n).toLowerCase(), textos = (n.arguments as Rama[]).filter((y) => y.kind === "string").map((y) => String(y.value));
      if (f === "class_alias" || f === "spl_autoload_register" || f === "class_exists") sinClases = true;
      if (f === "function_exists") for (const t of textos) dudosas.add(t.toLowerCase());
      if (f === "define" || f === "defined" || f === "constant") for (const t of textos.slice(0, 1)) constDudosas.add(t);
      if (f === "array_key_exists" || f === "filter_has_var") for (const t of textos) comprobadas.add(t);
    });
  }
  /** Constantes que trae WordPress desde que wp-config.php carga wp-settings.php. */
  function cargaWp(): void {
    sinWp = false;
    conSettings = true;
    for (const [k, v] of [["WPINC", "wp-includes"], ["WP_CONTENT_DIR", `${e.raiz}/wp-content`], ["WP_PLUGIN_DIR", `${e.raiz}/wp-content/plugins`], ["TEMPLATEPATH", e.tema], ["STYLESHEETPATH", e.tema]] as const) if (!constantes.has(k)) constantes.set(k, v);
  }
  function carga(ruta: string, desde: Donde | null): Valor {
    const codigo = e.lee(ruta);
    if (codigo === null) return undefined;
    cargadas.add(ruta);
    a.cargados.push(codigo);
    const mal = revisaPhp(codigo);
    if (mal) throw new Fallo(...diceError(mal, ruta));
    const raiz = /^<\?php$/i.test(codigo.trim()) ? arbol("<?php ") : arbol(codigo);
    if (!raiz) { incierto = true; return undefined; }
    const hijos = raiz.children as Rama[], arriba = new Set(hijos.filter((h) => h.kind === "function"));
    // Las funciones del primer nivel existen desde que se lee el archivo; las demás, quizá.
    for (const f of arriba) {
      const n = nombreDe(f).toLowerCase(), ya = funciones.get(n);
      if (ya) throw new Fallo("Fatal error", `Cannot redeclare ${nombreDe(f)}() (previously declared in ${ya.ruta}:${primeraLinea(ya.nodo)}) in ${ruta} on line ${ultimaLinea(f)}`);
      funciones.set(n, { nodo: f, ruta, linea: linea(f) });
    }
    mira(raiz);
    cada(raiz, (n) => {
      paso();
      if (n.kind === "function" && !arriba.has(n)) dudosas.add(nombreDe(n).toLowerCase());
      const k = n.kind === "assign" || n.kind === "assignref" ? clave(n.left) : null;
      if (k) asignaciones.push([n.left as Rama, k]);
    });
    const d: Donde = desde ? { ...desde, ruta } : { ruta, vars: a.globales, gancho: null, veces: 1, hondo: 0, callado: false, hay: null };
    try { ejecuta(hijos, d); } catch (c) {
      if (!(c instanceof Corte) || c.que === "exit") throw c;
      // Quizá el resto del archivo no se ejecuta: lo que fuera a cargar o a enganchar no se sabe.
      if (c.que === "duda") { incierto = true; a.seguro = false; pintaDudoso(d); return undefined; }
      return c.valor;
    }
    return 1;
  }

  for (const [k, v] of [["ABSPATH", `${e.raiz}/`], ["DIRECTORY_SEPARATOR", "/"], ["PHP_EOL", "\n"]] as const) constantes.set(k, v);
  try {
    for (const f of e.archivos) { const r = arbol(e.lee(f) ?? ""); if (r) mira(r); }
    for (const f of e.archivos) {
      if (cargadas.has(f)) continue;
      sinWp = f === `${e.raiz}/wp-config.php`;
      const config = sinWp;
      if (!config && !conSettings) cargaWp();
      carga(f, null);
      // Sin la última línea de wp-config.php, WordPress no llega a cargarse y la portada falla en la primera llamada.
      if (config && !conSettings && !incierto) throw new Fallo("Fatal error", `Uncaught Error: Call to undefined function wp() in ${e.raiz}/wp-blog-header.php:${Math.max(1, (e.lee(`${e.raiz}/wp-blog-header.php`) ?? "").split("\n").findIndex((l) => /^\s*wp\(/.test(l)) + 1)}`);
    }
    for (const gancho of e.ganchos) for (let i = 0; i < enganchadas.length; i++) {
      const h = enganchadas[i]!;
      if (h.gancho !== gancho) continue;
      const d: Donde = { ruta: h.ruta, vars: new Map(), gancho, veces: 1, hondo: 1, callado: false, hay: null }, n = (h.nombre ?? "").replace(/^\\/, "").toLowerCase(), suya = funciones.get(n);
      if (h.nodo) entra(h.nodo, h.ruta, d);
      else if (suya) entra(suya.nodo, suya.ruta, d);
      else if (existeFuncion(n)) continue;
      else if (!incierto && !ganchosDudosos && !n.includes("::") && !(hayEspacio && n.includes("\\")) && !dudosas.has(n)) throw new Fallo("Fatal error", `Uncaught TypeError: call_user_func_array(): Argument #1 ($callback) must be a valid callback, function "${h.nombre}" not found or invalid function name in ${e.raiz}/wp-includes/class-wp-hook.php:324`);
      else { a.seguro = false; pintaDudoso(d); }
    }
  } catch (c) {
    if (c instanceof Fallo) a.fallo = { clase: c.clase, mensaje: c.mensaje };
    else if (c instanceof Limite || c instanceof RangeError) {
      // Demasiado largo o demasiado hondo para seguirlo: no se afirma nada.
      Object.assign(a, { fallo: null, avisos: [], suelto: "", pintores: true, seguro: false });
      for (const g of e.ganchos) salida(g).dudoso = true;
      return a;
    } else if (!(c instanceof Corte)) throw c;
  }
  if (incierto) { a.pintores = true; a.seguro = false; }
  // Si el código cambia qué se avisa o dónde se apunta, no se afirma ningún aviso.
  if (/\b(error_reporting|set_error_handler)\s*\(|\bini_set\s*\(\s*['"](log_errors|error_log|error_reporting)/.test(a.cargados.map(activoPhp).join("\n"))) { a.avisos = []; a.seguro = false; }
  // Si la clave se define en algún sitio que quizá se ejecute, se comprueba con isset o se cambia $_GET entero, no se afirma nada.
  const quiza = new Set(asignaciones.filter(([n]) => !asignadas.has(n)).map(([, k]) => k));
  const antes = a.avisos.length;
  a.avisos = a.avisos.filter((_, i) => { const k = claves[i]!, [grupo, nombre] = k.split(" "); return !k || (!quiza.has(k) && !cambiadas.has(grupo!) && !comprobadas.has(nombre!)); });
  if (a.avisos.length < antes && [...claves].some((k) => k && !comprobadas.has(k.replace(/^\S+ /, "")))) a.seguro = false;
  return a;
}
