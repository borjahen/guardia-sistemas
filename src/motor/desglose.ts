import { FICHAS, OPERADORES } from "../contenido/fichas";
import type { Ficha, Reto, RetoComando, Shell, Subcomando } from "../contenido/tipos";
import { fichasDeComando } from "./indice";
import { conPunto, mayuscula } from "./util";

export const AREAS: Record<Shell, string> = { lx: "Linux", cmd: "Windows cmd", ps: "PowerShell y AD", az: "Azure CLI" };
export const nombreFicha = (k: string): string => FICHAS[k]?.nombre ?? k;

type Nodo = Pick<Ficha, "opciones" | "valores" | "argumentos"> & { subcomandos?: Record<string, string | Subcomando> };

interface Opcion {
  flag: string;
  texto: string;
  llevaValor: boolean;
  marcador: string;
}

export type ClaseParte = "cmd" | "sub" | "opt" | "val" | "arg" | "op";
export interface Parte {
  tok: string;
  clase: ClaseParte;
  texto: string;
}

/** Ficha del manual que corresponde a un comando en una shell. */
export function buscaFicha(tok: string | undefined, area: Shell): string | null {
  if (!tok) return null;
  if (FICHAS[`${area}:${tok}`]) return `${area}:${tok}`;
  return Object.hasOwn(FICHAS, tok) ? tok : null;
}

const cacheOpciones = new WeakMap<object, Map<string, Opcion>>();
function opcionesDe(nodo: Nodo): Map<string, Opcion> {
  let m = cacheOpciones.get(nodo);
  if (!m) {
    m = new Map();
    for (const [k, texto] of Object.entries(nodo.opciones ?? {})) {
      const [flag, ...resto] = k.split(" ") as [string, ...string[]];
      m.set(flag, { flag, texto, llevaValor: resto.length > 0, marcador: resto.join(" ") });
    }
    cacheOpciones.set(nodo, m);
  }
  return m;
}

function buscaOpcion(cadena: Nodo[], tok: string, area: Shell): Opcion | null {
  for (const nodo of [...cadena].reverse()) {
    const m = opcionesDe(nodo);
    const exacta = m.get(tok);
    if (exacta) return exacta;
    // PowerShell no distingue mayúsculas en los parámetros.
    if (area === "ps") for (const o of m.values()) if (o.flag.toLowerCase() === tok.toLowerCase()) return o;
  }
  return null;
}

function buscaValor(cadena: Nodo[], tok: string): string | null {
  for (const nodo of [...cadena].reverse()) if (nodo.valores && Object.hasOwn(nodo.valores, tok)) return nodo.valores[tok]!;
  return null;
}

function adivina(t: string): string {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(t)) return "dirección IP";
  if (/^https?:\/\//.test(t)) return "URL";
  if (t.includes("@") && t.includes(":")) return "destino remoto (usuario@servidor:ruta)";
  if (t.includes("@")) return "usuario@servidor";
  if (t.startsWith("/")) return "ruta absoluta";
  if (/^[\w.-]+:[\w.-]+$/.test(t)) return "usuario:grupo";
  if (/^\d+$/.test(t)) return "número";
  return "argumento";
}

function nota(t: string, area: Shell): string {
  let n = "";
  if (/^(["']).*\1$/.test(t)) n += t.includes("*") ? " (entre comillas para que la shell no expanda el *)" : " (entre comillas: cuenta como un solo argumento)";
  else if (t === "*" && area === "ps") n += " (* = todos)";
  else if (t.includes("*")) n += " (el * es un comodín que expande la shell)";
  if (t === "/") n += " (la raíz: todo el sistema)";
  if (t === "~") n += " (~ es tu carpeta personal)";
  if (t.startsWith("./") && t.length > 2) n += " (./ significa «en la carpeta actual»)";
  if (t === "$true" || t === "$false") n += ": " + OPERADORES[t]!.replace(/\.$/, "");
  return n;
}

const REDIRECCIONES = new Set([">", ">>", "2>", "&>", "<"]);
const UNIDAD_FIND: Record<string, string> = { c: "bytes", k: "KiB", M: "MiB", G: "GiB", "": "bloques de 512 bytes" };
const SIGNO_FIND: Record<string, string> = { "+": "más de ", "-": "menos de ", "": "exactamente " };

function textoValor(o: Opcion, tok: string, cadena: Nodo[], area: Shell): string {
  const tam = o.flag === "-size" ? tok.match(/^([+-]?)(\d+)([ckMG]?)$/) : null;
  if (tam) return `Tamaño: ${SIGNO_FIND[tam[1]!]}${tam[2]} ${UNIDAD_FIND[tam[3]!]}`;
  const kw = buscaValor(cadena, tok);
  return `Valor de ${o.flag}${o.marcador ? ` (${o.marcador.toLowerCase()})` : ""}${kw ? ": " + kw : ""}${nota(tok, area)}`;
}

/** Explica cada parte de un comando a partir de las fichas del manual. */
export function desglosa(tokens: readonly string[], area: Shell): Parte[] {
  const partes: Parte[] = [];
  const pon = (tok: string, clase: ClaseParte, texto: string): void => void partes.push({ tok, clase, texto });
  let cadena: Nodo[] = [];
  let esperaComando = true;
  let esperaValor: Opcion | null = null;
  let redireccion = false;
  let pos = 0;

  for (const tok of tokens) {
    if (REDIRECCIONES.has(tok)) { pon(tok, "op", OPERADORES[tok]!); redireccion = true; esperaValor = null; continue; }
    if (tok === "2>/dev/null") { pon(tok, "op", OPERADORES[tok]!); continue; }
    if (redireccion) { pon(tok, "arg", "Archivo de la redirección."); redireccion = false; continue; }
    if (tok === "|" || tok === "&&") {
      pon(tok, "op", OPERADORES[area === "ps" && tok === "|" ? "ps:|" : tok]!);
      esperaComando = true; cadena = []; esperaValor = null;
      continue;
    }
    if (tok === "{" || tok === "}") {
      pon(tok, "op", OPERADORES[tok]!);
      esperaValor = null;
      if (tok === "{") { esperaComando = true; cadena = []; }
      continue;
    }
    if (esperaValor) { pon(tok, "val", conPunto(textoValor(esperaValor, tok, cadena, area))); esperaValor = null; continue; }
    if (esperaComando) {
      const k = buscaFicha(tok, area);
      if (k) { pon(tok, "cmd", conPunto(mayuscula(FICHAS[k]!.resumen))); cadena = [FICHAS[k]!]; }
      else {
        pon(tok, "cmd", tok.startsWith("./") ? "Ejecuta el script de la carpeta actual. Hace falta ./ porque la carpeta actual no está en el PATH." : "Comando.");
        cadena = [];
      }
      esperaComando = tok === "sudo";
      pos = 0;
      continue;
    }
    const opcion = buscaOpcion(cadena, tok, area);
    if (opcion) { pon(tok, "opt", conPunto(mayuscula(opcion.texto))); if (opcion.llevaValor) esperaValor = opcion; continue; }
    const subs = cadena.at(-1)?.subcomandos;
    const sub = subs && pos === 0 && Object.hasOwn(subs, tok) ? subs[tok]! : null;
    if (sub) {
      pon(tok, "sub", conPunto(mayuscula(typeof sub === "string" ? sub : sub.resumen)));
      if (typeof sub === "object") cadena.push(sub);
      continue;
    }
    const valor = buscaValor(cadena, tok);
    if (valor) { pon(tok, "arg", conPunto(mayuscula(valor))); pos++; continue; }
    const op = area === "cmd" && OPERADORES["cmd:" + tok] ? "cmd:" + tok : tok;
    if (OPERADORES[op] && /^[-/]/.test(tok)) { pon(tok, "op", OPERADORES[op]); continue; }
    const args = [...cadena].reverse().find((n) => n.argumentos)?.argumentos;
    pon(tok, "arg", conPunto(mayuscula(args ? args[Math.min(pos, args.length - 1)]! : adivina(tok)) + nota(tok, area)));
    pos++;
  }
  return partes;
}

/** Partes del comando del jugador que no están en el correcto. */
export function partesSobrantes(usuario: readonly string[], correcto: readonly string[], area: Shell): Parte[] {
  const quedan = [...correcto];
  return desglosa(usuario, area).filter((p) => {
    const i = quedan.indexOf(p.tok);
    if (i < 0) return true;
    quedan.splice(i, 1);
    return false;
  });
}

/** Comandos cuyo nombre es también una palabra corriente o un servicio: no se detectan en textos. */
const AMBIGUOS = new Set(["su", "info", "host", "w", "nginx", "php", "diff"]);

/** Fichas de comandos nombradas en un texto. */
export function fichasEnTexto(texto: string): string[] {
  const salen: string[] = [];
  for (let t of texto.split(/[\s«»"'(),;¿?¡!:|]+/)) {
    t = t.replace(/[.]+$/, "");
    if (t && !AMBIGUOS.has(t) && Object.hasOwn(FICHAS, t) && !salen.includes(t)) salen.push(t);
  }
  return salen;
}

const areaDe = (r: RetoComando): Shell => r.shell ?? "lx";

/**
 * Fichas del manual que tocan a un reto. Antes de responder solo cuenta lo que se ve en pantalla, en el orden
 * en que se ve (`visible`), para no chivar la respuesta; al corregir entra también la explicación.
 */
export function fichasDeReto(r: Reto, opts: { despues: boolean; paso?: number; visible?: string[] }): string[] {
  const { despues, visible } = opts;
  if (r.tipo === "comando") {
    const toks = despues ? [...r.validos[0]!, ...fichasDeComando(r)] : (visible ?? [...fichasDeComando(r)].sort());
    return [...new Set(toks.map((t) => buscaFicha(t, areaDe(r))).filter((k) => k !== null))];
  }
  if (r.tipo === "caso") {
    const p = r.pasos[opts.paso ?? 0]!;
    const ops = [p.correcta, ...p.falsas];
    return fichasEnTexto((despues ? [p.pregunta, ...ops, p.explicacion, p.salida ?? ""] : [p.pregunta, ...(visible ?? ops.sort())]).join(" "));
  }
  const ops = r.tipo === "test" ? [r.correcta, ...r.falsas] : r.tipo === "parejas" ? r.parejas.flat() : r.pasos;
  const claves = fichasEnTexto([r.enunciado, ...(visible ?? [...ops].sort()), despues ? r.explicacion : ""].join(" "));
  if (despues && r.tipo === "test" && r.fichas) {
    for (const k of [...r.fichas].reverse()) if (FICHAS[k] && !claves.includes(k)) claves.unshift(k);
  }
  return claves;
}
