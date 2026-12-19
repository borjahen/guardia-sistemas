import { NoSimulado } from "./proceso";

/**
 * Las expresiones regulares de JavaScript no se pueden interrumpir, y algunas tardan siglos: (a+)+$ con treinta letras
 * ya bloquea la pestaña. El grep de verdad no tiene ese problema. Aquí se calcula antes lo que costaría y, si es
 * demasiado, se dice en vez de probarlo.
 */
const no = (): never => { throw new NoSimulado("Con esa expresión, la búsqueda podría no acabar nunca en este simulador. En un servidor real funcionaría. Prueba con una más sencilla."); };

/** Un grupo que se repite y lleva dentro otra repetición, o alternativas que pueden empezar igual. */
export function enrevesada(fuente: string): boolean {
  const pila: { dentro: boolean; ramas: string[] }[] = [];
  for (let i = 0; i < fuente.length; i++) {
    const c = fuente[i]!, g = pila.at(-1);
    if (c === "\\") { i++; continue; }
    if (c === "[") { while (++i < fuente.length && fuente[i] !== "]") if (fuente[i] === "\\") i++; continue; }
    if (c === "(") { const salto = /^\(\?(?:[:=!]|<[=!])/.exec(fuente.slice(i, i + 4))?.[0].length ?? 1; i += salto - 1; pila.push({ dentro: false, ramas: [fuente[i + 1] ?? ""] }); continue; }
    if (c === "|") { g?.ramas.push(fuente[i + 1] ?? ""); continue; }
    if (c === ")") {
      const fin = pila.pop(), repite = /^(?:[*+]|\{\d+(?:,\d*)?\})/.test(fuente.slice(i + 1, i + 12)), fuera = pila.at(-1);
      if (repite && fin && (fin.dentro || (fin.ramas.length > 1 && (new Set(fin.ramas).size < fin.ramas.length || fin.ramas.some((r) => !/[\w/ -]/.test(r)))))) return true;
      if (fuera && (repite || fin?.dentro)) fuera.dentro = true;
      continue;
    }
    if (g && (c === "*" || c === "+" || (c === "{" && /^\{\d/.test(fuente.slice(i, i + 2))))) g.dentro = true;
  }
  return false;
}
/** Veces que habría que probar, como mucho, en una línea: cada repetición sin tope se combina con las demás. */
function coste(fuente: string, linea: string): number {
  let total = linea.length;
  for (const [, , sigue] of fuente.matchAll(/(\\.|\[(?:\\.|[^\]\\])*\]|[^\\[()*+?{}|])(?:[*+]|\{\d*,\d*\})\??(.?)/g)) total *= sigue && /[\w<>"'=:;,/ -]/.test(sigue) ? linea.split(sigue).length : linea.length;
  return total;
}
/** Prueba una expresión solo si puede acabar en un tiempo razonable. */
export function comprueba(re: RegExp, linea: string): void {
  if (linea.length > 300 && coste(re.source, linea) > 3e8) no();
}
export function vigila(re: RegExp): RegExp { if (re.source.length > 2000 || enrevesada(re.source)) no(); return re; }

/** Encaja un nombre con los comodines de la shell: *, ?, [abc] y \x. Tarda siempre poco, tenga los asteriscos que tenga. */
export function casaGlob(patron: string, nombre: string, sinMayusculas = false): boolean {
  const piezas: (string | RegExp | null)[] = [];
  for (let i = 0; i < patron.length; i++) {
    const c = patron[i]!;
    if (c === "*") { if (piezas.at(-1) !== null) piezas.push(null); } else if (c === "?") piezas.push(/[^]/);
    else if (c === "\\" && i + 1 < patron.length) piezas.push(patron[++i]!);
    else if (c === "[") {
      const m = /^\[([!^]?)((?:\]|[^\]])[^\]]*)\]/.exec(patron.slice(i, i + 200));
      if (!m) { piezas.push(c); continue; }
      try { piezas.push(new RegExp(`[${m[1] ? "^" : ""}${m[2]!.replace(/[\\\]^]/g, "\\$&")}]`, sinMayusculas ? "i" : "")); } catch { piezas.push(c); continue; }
      i += m[0].length - 1;
    } else piezas.push(c);
  }
  const igual = (p: string | RegExp, c: string): boolean => (typeof p === "string" ? p === c || (sinMayusculas && p.toLowerCase() === c.toLowerCase()) : p.test(c));
  let i = 0, j = 0, marca = -1, desde = 0;
  while (j < nombre.length) {
    const p = piezas[i];
    if (p === null) { marca = i++; desde = j; } else if (p !== undefined && igual(p, nombre[j]!)) { i++; j++; } else if (marca >= 0) { i = marca + 1; j = ++desde; } else return false;
  }
  while (piezas[i] === null) i++;
  return i === piezas.length;
}
