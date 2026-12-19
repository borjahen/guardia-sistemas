import { comprueba, vigila } from "../expresiones";
import { NoSimulado, opciones, type Comando, type Proceso } from "../proceso";
import { bytesDe, ErrorFs, escribe, exigeSitio, ocupa, leeArchivo, normaliza, padreDe, puede, resuelve, une, type Archivo, type Nodo } from "../vfs";
import { cadaUno, legible, ruta } from "./archivos";

/** Texto de un archivo; un binario simulado no se vuelca, se avisa. */
function texto(p: Proceso, x: string, final = false): string {
  const n: Archivo = leeArchivo(p.m, p.usuario, ruta(p, x));
  if (n.oculto && !final) throw new NoSimulado(enorme(x, n));
  if (n.binario) throw new NoSimulado(`«${x}» es un archivo binario (${n.binario.clase.split(",")[0]}): en una terminal real verías caracteres sin sentido. Compruébalo con file.`);
  return n.texto;
}
const enorme = (x: string, n: Archivo): string => bytesDe(n) < 100 * 1024 ** 2
  ? `De «${x}», que ocupa ${legible(bytesDe(n))}, este simulador solo guarda el final. Míralo con tail.`
  : `«${x}» ocupa ${legible(bytesDe(n))}: recorrerlo entero tardaría muchos minutos y aquí no se incluye. Para ver qué se está escribiendo, mira solo el final con tail.`;
const lineas = (t: string): string[] => { const l = t.split("\n"); if (l.at(-1) === "") l.pop(); return l; };

/** Lee los archivos indicados o la entrada. Escribe el error de los que fallen. */
function fuentes(p: Proceso, nombre: string, archivos: string[], queja: (x: string, e: ErrorFs) => string = (x, e) => `${nombre}: ${x}: ${e.message}`, final = false): { hay: { nombre: string; texto: string }[]; codigo: number } {
  if (!archivos.length) {
    if (p.entrada === null) throw new NoSimulado(`${nombre} sin archivo se queda esperando a que escribas. En un servidor saldrías con Ctrl+C; aquí, dile qué archivo leer.`);
    return { hay: [{ nombre: "(entrada estándar)", texto: p.entrada }], codigo: 0 };
  }
  const hay: { nombre: string; texto: string }[] = [];
  const codigo = cadaUno(p, archivos, (x) => hay.push({ nombre: x, texto: x === "-" ? (p.entrada ?? "") : texto(p, x, final) }), queja);
  return { hay, codigo };
}

const cat: Comando = (p) => {
  const { o, resto } = opciones("cat", p.args, "nA", { "--number": "n", "--show-all": "A" });
  let linea = 0;
  const vuelca = (t: string): void => {
    if (o.has("A")) t = t.replace(/\t/g, "^I").replace(/\r/g, "^M").replace(/\n/g, "$\n");
    if (o.has("n")) t = lineas(t).map((l) => `${String(++linea).padStart(6)}\t${l}\n`).join("");
    if (t) p.escribe(t);
  };
  if (!resto.length) { const { hay } = fuentes(p, "cat", resto); vuelca(hay[0]!.texto); return 0; }
  // Archivo a archivo: si uno falla, el error sale en su sitio, entre los demás.
  return cadaUno(p, resto, (x) => vuelca(x === "-" ? (p.entrada ?? "") : texto(p, x)), (x, e) => `cat: ${x}: ${e.message}`);
};

const trozo = (nombre: "head" | "tail"): Comando => (p) => {
  const args = p.args.flatMap((a) => (/^-\d+$/.test(a) ? ["-n", a.slice(1)] : [a]));
  const { o, resto } = opciones(nombre, args, nombre === "tail" ? "n:c:fFq" : "n:c:q", { "--lines": "n", ...(nombre === "tail" ? { "--follow": "f" } : {}) });
  if (o.has("c")) throw new NoSimulado(`Este simulador no incluye la opción «-c» de ${nombre}: usa -n para pedir líneas.`);
  const v = o.get("n") ?? "10";
  if (!/^[+-]?\d+$/.test(v)) { p.err(`${nombre}: número inválido de líneas: «${v}»`); return 1; }
  const n = Math.abs(Number(v));
  const { hay, codigo } = fuentes(p, nombre, resto, (x, e) => (e.codigo === "EISDIR" ? `${nombre}: error al leer '${x}': ${e.message}` : `${nombre}: no se puede abrir '${x}' para lectura: ${e.message}`), nombre === "tail");
  for (const h of hay) { const a = h.nombre.startsWith("(") ? null : leeArchivo(p.m, p.usuario, ruta(p, h.nombre)); if (a?.oculto && (v.startsWith("+") || n > lineas(h.texto).length)) throw new NoSimulado(`De «${h.nombre}», que ocupa ${legible(bytesDe(a))}, este simulador solo guarda las últimas ${lineas(h.texto).length} líneas. Pide menos con -n.`); }
  hay.forEach((h, i) => {
    if (hay.length > 1 && !o.has("q")) p.sal(`${i ? "\n" : ""}==> ${h.nombre} <==`);
    const l = lineas(h.texto);
    const s = nombre === "head" ? (v.startsWith("-") ? l.slice(0, -n) : l.slice(0, n)) : v.startsWith("+") ? l.slice(Math.max(0, n - 1)) : n ? l.slice(-n) : [];
    if (s.length) p.sal(s.join("\n"));
  });
  if ((o.has("f") || o.has("F")) && hay.length) throw new NoSimulado("En un servidor real, tail -f se quedaría esperando líneas nuevas hasta que pulsaras Ctrl+C. Aquí enseña las últimas y termina: provoca el fallo y vuelve a lanzarlo.");
  return codigo;
};

/** Expresión de grep o sed pasada a JavaScript. En la sintaxis básica, + ? | ( ) { } son literales salvo con barra. */
function expresion(patron: string, o: { extendida: boolean; fija?: boolean; ignora?: boolean; palabra?: boolean; global?: boolean }): RegExp {
  let t = patron;
  if (o.fija) t = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  else if (!o.extendida) t = t.replace(/\\([+?|(){}])|([+?|(){}])/g, (_, esc: string, lit: string) => (esc ?? `\\${lit}`));
  t = t.replace(/\[\[:(\w+):\]\]/g, (x, c: string) => ({ space: "\\s", digit: "\\d", alpha: "[A-Za-z]", alnum: "[A-Za-z0-9]", upper: "[A-Z]", lower: "[a-z]" })[c] ?? x);
  if (o.palabra) t = `\\b(?:${t})\\b`;
  return vigila(new RegExp(t, (o.ignora ? "i" : "") + (o.global ? "g" : "")));
}

const grep: Comando = (p) => {
  const { o, resto } = opciones("grep", p.args, "ivcrRnElwFqshHoe:A:B:C:m:", { "--ignore-case": "i", "--invert-match": "v", "--count": "c", "--recursive": "r", "--line-number": "n", "--extended-regexp": "E", "--files-with-matches": "l", "--word-regexp": "w", "--fixed-strings": "F", "--quiet": "q", "--color": "s", "--include": "I" });
  if (o.has("I")) throw new NoSimulado("Este simulador no incluye la opción «--include» de grep. Puedes decirle la carpeta concreta en la que buscar.");
  const patron = o.get("e") ?? resto.shift();
  if (patron === undefined) { p.err("Modo de empleo: grep [OPCIÓN]... PATRONES [FICHERO]...\nPruebe 'grep --help' para más información."); return 2; }
  let re: RegExp;
  try { re = expresion(patron, { extendida: o.has("E"), fija: o.has("F"), ignora: o.has("i"), palabra: o.has("w") }); } catch (e) { if (e instanceof NoSimulado) throw e; p.err("grep: la expresión regular no es válida"); return 2; }
  const recursivo = o.has("r") || o.has("R");
  let codigo = 1, fallo = false;
  const fuente: { nombre: string | null; texto: string }[] = [];
  const queja = (x: string, e: string): void => { fallo = true; if (!o.has("s") || p.args.some((a) => a.startsWith("--color"))) p.err(`grep: ${x}: ${e}`); };
  if (!resto.length && !recursivo) {
    if (p.entrada === null) throw new NoSimulado("grep sin archivo se queda esperando a que escribas. Dile en qué archivo buscar, o pásale la salida de otro comando con |.");
    fuente.push({ nombre: null, texto: p.entrada });
  }
  const varios = resto.length > 1 || recursivo;
  for (const x of resto.length ? resto : recursivo ? ["."] : []) {
    const mete = (r: string, n: Nodo): void => {
      if (n.tipo === "enlace") { if (o.has("R")) try { mete(r, resuelve(p.m, p.usuario, ruta(p, r)).nodo); } catch { /* enlace roto */ } return; }
      if (n.tipo === "carpeta") {
        if (!puede(p.m, p.usuario, n, "r") || !puede(p.m, p.usuario, n, "x")) { queja(r, "Permiso denegado"); return; }
        for (const [k, h] of Object.entries(n.hijos)) mete(!resto.length && r === "." ? k : une(r, k), h);
      } else if (!puede(p.m, p.usuario, n, "r")) queja(r, "Permiso denegado");
      else if (n.oculto) throw new NoSimulado(enorme(r, n));
      else if (!n.binario) fuente.push({ nombre: varios || o.has("H") ? r : null, texto: n.texto });
    };
    try {
      const n = resuelve(p.m, p.usuario, ruta(p, x)).nodo;
      if (n.tipo === "carpeta" && !recursivo) { queja(x, "Es un directorio"); continue; }
      mete(x, n);
    } catch (e) { if (!(e instanceof ErrorFs)) throw e; queja(x, e.message); }
  }
  const antes = Number(o.get("B") ?? o.get("C") ?? 0), despues = Number(o.get("A") ?? o.get("C") ?? 0), tope = Number(o.get("m") ?? Infinity);
  for (const f of fuente) {
    const ls = lineas(f.texto);
    for (const l of ls) comprueba(re, l);
    const si = ls.flatMap((l, i) => (re.test(l) !== o.has("v") ? [i] : [])).slice(0, tope);
    if (si.length) codigo = 0;
    const pre = f.nombre !== null && !o.has("h") ? f.nombre : null;
    if (o.has("q")) continue;
    if (o.has("l")) { if (si.length) p.sal(f.nombre ?? resto[0] ?? "(entrada estándar)"); continue; }
    if (o.has("c")) { p.sal(`${pre !== null ? `${pre}:` : ""}${si.length}`); continue; }
    if (o.has("o")) { for (const i of si) for (const x of ls[i]!.matchAll(new RegExp(re, `${re.flags}g`))) p.sal(`${pre !== null ? `${pre}:` : ""}${o.has("n") ? `${i + 1}:` : ""}${x[0]}`); continue; }
    const ve = new Set(si.flatMap((i) => Array.from({ length: antes + despues + 1 }, (_, k) => i - antes + k)).filter((i) => i >= 0 && i < ls.length));
    let previa = -1;
    for (const i of [...ve].sort((a, b) => a - b)) {
      if ((antes || despues) && previa >= 0 && i > previa + 1) p.sal("--");
      const s = si.includes(i) ? ":" : "-";
      p.sal(`${pre !== null ? pre + s : ""}${o.has("n") ? `${i + 1}${s}` : ""}${ls[i]}`);
      previa = i;
    }
  }
  return fallo ? 2 : codigo;
};

const wc: Comando = (p) => {
  const { o, resto } = opciones("wc", p.args, "lwcm", { "--lines": "l", "--words": "w", "--bytes": "c", "--chars": "m" });
  const { hay, codigo } = fuentes(p, "wc", resto);
  const todo = !o.size, filas = hay.map((h) => {
    const n = [h.texto.split("\n").length - 1, h.texto.split(/\s+/).filter(Boolean).length, [...h.texto].length, new TextEncoder().encode(h.texto).length];
    return { n: n.filter((_, i) => (todo ? i !== 2 : o.has("lwmc"[i]!))), nombre: resto.length ? h.nombre : "" };
  });
  if (filas.length > 1) filas.push({ n: filas[0]!.n.map((_, i) => filas.reduce((a, f) => a + f.n[i]!, 0)), nombre: "total" });
  const ancho = filas.length === 1 && filas[0]!.n.length === 1 ? 1 : resto.length ? Math.max(...filas.flatMap((f) => f.n.map((x) => String(x).length))) : 7;
  for (const f of filas) p.sal(`${f.n.map((x) => String(x).padStart(ancho)).join(" ")}${f.nombre ? ` ${f.nombre}` : ""}`);
  return codigo;
};

const UNIDAD: Record<string, number> = { K: 1, M: 2, G: 3, T: 4 };
const sort: Comando = (p) => {
  const { o, resto } = opciones("sort", p.args, "nhrut:k:", { "--numeric-sort": "n", "--human-numeric-sort": "h", "--reverse": "r", "--unique": "u", "--key": "k", "--field-separator": "t" });
  const { hay, codigo } = fuentes(p, "sort", resto, (x, e) => `sort: no se puede leer: ${x}: ${e.message}`);
  const col = o.has("k") ? parseInt(o.get("k")!, 10) : 0, sep = o.get("t") ?? /\s+/;
  const clave = (l: string): string => (col ? (l.trim().split(sep).slice(col - 1).join(" ")) : l);
  const num = (t: string): number => parseFloat(t.trim().replace(",", ".")) || 0;
  const hum = (t: string): number => { const x = t.trim().match(/^([\d.,]+)([KMGT]?)/i); return x ? num(x[1]!) + (UNIDAD[x[2]!.toUpperCase()] ?? 0) * 1e6 : 0; };
  const numerico = o.has("n") || /n/.test(o.get("k") ?? ""), humano = o.has("h") || /h/.test(o.get("k") ?? "");
  let ls = lineas(hay.map((h) => h.texto).join("")).sort((a, b) => (humano ? hum(clave(a)) - hum(clave(b)) : numerico ? num(clave(a)) - num(clave(b)) : 0) || clave(a).localeCompare(clave(b), "es"));
  if (o.has("r") || /r/.test(o.get("k") ?? "")) ls.reverse();
  if (o.has("u")) ls = [...new Set(ls)];
  if (ls.length) p.sal(ls.join("\n"));
  return codigo;
};

const uniq: Comando = (p) => {
  const { o, resto } = opciones("uniq", p.args, "cdu", { "--count": "c", "--repeated": "d", "--unique": "u" });
  const { hay, codigo } = fuentes(p, "uniq", resto.slice(0, 1));
  const grupos: { l: string; n: number }[] = [];
  for (const l of lineas(hay.map((h) => h.texto).join(""))) { const u = grupos.at(-1); if (u?.l === l) u.n++; else grupos.push({ l, n: 1 }); }
  for (const g of grupos) if ((!o.has("d") || g.n > 1) && (!o.has("u") || g.n === 1)) p.sal(o.has("c") ? `${String(g.n).padStart(7)} ${g.l}` : g.l);
  return codigo;
};

const cut: Comando = (p) => {
  const { o, resto } = opciones("cut", p.args, "d:f:s", { "--delimiter": "d", "--fields": "f" });
  if (!o.has("f")) { p.err("cut: se debe indicar una lista de bytes, caracteres o campos\nPruebe 'cut --help' para más información."); return 1; }
  const { hay, codigo } = fuentes(p, "cut", resto);
  const sep = o.get("d") ?? "\t", quiere = (i: number): boolean => o.get("f")!.split(",").some((r) => { const [a, b] = r.includes("-") ? r.split("-") : [r, r]; return i >= Number(a || 1) && i <= Number(b || Infinity); });
  for (const l of lineas(hay.map((h) => h.texto).join(""))) { if (!l.includes(sep)) { if (!o.has("s")) p.sal(l); } else p.sal(l.split(sep).filter((_, i) => quiere(i + 1)).join(sep)); }
  return codigo;
};

const echo: Comando = (p) => {
  const a = [...p.args];
  let salto = true, escapes = false;
  while (a[0] && /^-[neE]+$/.test(a[0])) { const f = a.shift()!; if (f.includes("n")) salto = false; if (f.includes("e")) escapes = true; }
  let t = a.join(" ");
  if (escapes) t = t.replace(/\\(n|t|\\)/g, (_, c: string) => ({ n: "\n", t: "\t", "\\": "\\" })[c]!);
  p.escribe(t + (salto ? "\n" : ""));
};

const tee: Comando = (p) => {
  const { o, resto } = opciones("tee", p.args, "a", { "--append": "a" });
  if (p.entrada === null) throw new NoSimulado("tee necesita que le llegue algo por una tubería: COMANDO | tee archivo.");
  const t = p.entrada;
  const codigo = cadaUno(p, resto, (x) => escribe(p.m, p.usuario, ruta(p, x), t, p.m.ahora, { anade: o.has("a") }), (x, e) => `tee: ${x}: ${e.message}`);
  p.escribe(t);
  return codigo;
};

/* ---------- sed: lo justo para ver, sustituir y borrar líneas ---------- */
interface OrdenSed { desde: number | RegExp | null; hasta: number | null; que: "p" | "d" | "s"; re?: RegExp; por?: string }
function ordenesSed(guion: string, extendida: boolean): OrdenSed[] {
  const sale: OrdenSed[] = [];
  let t = guion.trim();
  const no = (): never => { throw new NoSimulado("Este simulador solo incluye de sed lo más usado: ver líneas (sed -n '10,20p'), sustituir (sed 's/antes/después/') y borrar líneas (sed '12d')."); };
  while (t) {
    const dir = t.match(/^(?:(\d+)(?:,(\d+|\$))?|\/((?:\\.|[^/])+)\/)?\s*/)!;
    t = t.slice(dir[0].length);
    const desde = dir[3] !== undefined ? expresion(dir[3].replace(/\\\//g, "/"), { extendida }) : dir[1] ? Number(dir[1]) : null;
    const hasta = dir[2] === "$" ? Infinity : dir[2] ? Number(dir[2]) : null;
    const base = { desde, hasta };
    if (t[0] === "p" || t[0] === "d") { sale.push({ ...base, que: t[0] }); t = t.slice(1); } else if (t[0] === "s" && t[1]) {
      const sep = t[1], partes: string[] = [""];
      let i = 2;
      for (; i < t.length && partes.length < 3; i++) {
        if (t[i] === "\\" && t[i + 1] === sep) { partes[partes.length - 1] += sep; i++; } else if (t[i] === "\\") { partes[partes.length - 1] += t[i]! + (t[++i] ?? ""); } else if (t[i] === sep) partes.push(""); else partes[partes.length - 1] += t[i];
      }
      if (partes.length < 3) return no();
      const fl = t.slice(i).match(/^[gI]*/)![0];
      sale.push({ ...base, que: "s", re: expresion(partes[0]!, { extendida, global: fl.includes("g"), ignora: fl.includes("I") }), por: partes[1]!.replace(/\$/g, "$$$$").replace(/(^|[^\\])&/g, "$1$$&").replace(/\\(\d)/g, "$$$1").replace(/\\n/g, "\n").replace(/\\(.)/g, "$1") });
      t = t.slice(i + fl.length);
    } else return no();
    t = t.trimStart();
    if (t && t[0] !== ";") return no();
    t = t.replace(/^;\s*/, "");
  }
  return sale;
}
const sed: Comando = (p) => {
  const guardaCopia = p.args.find((a) => /^-i.+/.test(a) || a.startsWith("--in-place="))?.replace(/^-i|^--in-place=/, "") ?? "";
  const { o, resto } = opciones("sed", p.args.map((a) => (/^-i.+/.test(a) || a.startsWith("--in-place") ? "-i" : a)), "niEre:", { "--quiet": "n", "--silent": "n" });
  const guion = o.get("e") ?? resto.shift();
  if (guion === undefined) { p.err("Uso: sed [OPCIÓN]... {guion-solo-si-no-hay-otro-guion} [fichero-entrada]..."); return 1; }
  const ordenes = ordenesSed(guion, o.has("E") || o.has("r"));
  const pasa = (t: string): string => {
    const todas = t.split("\n"), final = todas.at(-1) === "";
    if (final) todas.pop();
    const sale: string[] = [];
    todas.forEach((l0, i) => {
      let l = l0;
      for (const c of ordenes) {
        if (c.desde instanceof RegExp) comprueba(c.desde, l);
        const n = i + 1, si = c.desde === null || (c.desde instanceof RegExp ? c.desde.test(l) : c.hasta === null ? n === c.desde : n >= c.desde && n <= c.hasta);
        if (!si) continue;
        if (c.que === "d") return;
        if (c.que === "s") comprueba(c.re!, l);
        if (c.que === "p") sale.push(l); else l = l.replace(c.re!, c.por!);
      }
      if (!o.has("n")) sale.push(l);
    });
    return sale.join("\n") + (sale.length && final ? "\n" : "");
  };
  if (!o.has("i")) {
    const { hay, codigo } = fuentes(p, "sed", resto, (x, e) => `sed: no se puede leer ${x}: ${e.message}`);
    const t = pasa(hay.map((h) => h.texto).join(""));
    if (t) p.escribe(t);
    return codigo;
  }
  return cadaUno(p, resto, (x) => {
    const r = ruta(p, x), antes = texto(p, x), real = resuelve(p.m, p.usuario, r), n = real.nodo;
    // sed -i crea un archivo temporal en la carpeta y lo renombra: necesita escribir en la carpeta.
    if (!puede(p.m, p.usuario, resuelve(p.m, p.usuario, padreDe(real.ruta)).nodo, "w")) throw new ErrorFs("EACCES");
    exigeSitio(p.m, p.usuario, r, ocupa(n));
    if (guardaCopia) escribe(p.m, p.usuario, r + guardaCopia, antes, p.m.ahora);
    if (n.tipo === "archivo") { n.texto = pasa(antes); n.fecha = p.m.ahora; if (p.usuario !== "root") Object.assign(n, { dueno: p.usuario }); }
  }, (x, e) => (e.codigo === "EACCES" ? `sed: no se puede abrir el fichero temporal ${normaliza("..", ruta(p, x))}/sedQ4xT1a: ${e.message}` : `sed: no se puede leer ${x}: ${e.message}`));
};

/* ---------- diff en formato normal ---------- */
const diff: Comando = (p) => {
  const { o, resto } = opciones("diff", p.args, "uq", { "--unified": "u", "--brief": "q" });
  if (resto.length !== 2) { p.err("diff: falta un operando\ndiff: Pruebe 'diff --help' para más información."); return 2; }
  const [x, y] = resto as [string, string], { hay, codigo } = fuentes(p, "diff", [x, y]);
  if (codigo) return 2;
  const a = lineas(hay[0]!.texto), b = lineas(hay[1]!.texto);
  if (a.join("\n") === b.join("\n")) return 0;
  if (o.has("q")) { p.sal(`Los ficheros ${x} y ${y} son distintos`); return 1; }
  if (a.length * b.length > 4_000_000) throw new NoSimulado("Son archivos muy largos y distintos: compararlos enteros no cabe en este simulador. Con diff -q sabes si son iguales.");
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) t[i]![j] = a[i] === b[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
  const cambios: { i: number; j: number; q: string[]; n: string[] }[] = [];
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (i < a.length && j < b.length && a[i] === b[j]) { i++; j++; continue; }
    const c = { i, j, q: [] as string[], n: [] as string[] };
    while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i] === b[j])) if (j >= b.length || (i < a.length && t[i + 1]![j]! >= t[i]![j + 1]!)) c.q.push(a[i++]!); else c.n.push(b[j++]!);
    cambios.push(c);
  }
  if (o.has("u")) {
    p.sal(`--- ${x}\n+++ ${y}`);
    for (const c of cambios) {
      const i0 = Math.max(0, c.i - 3), j0 = Math.max(0, c.j - 3), tras = a.slice(c.i + c.q.length, c.i + c.q.length + 3), pre = a.slice(i0, c.i);
      p.sal([`@@ -${i0 + 1},${pre.length + c.q.length + tras.length} +${j0 + 1},${pre.length + c.n.length + tras.length} @@`, ...pre.map((l) => ` ${l}`), ...c.q.map((l) => `-${l}`), ...c.n.map((l) => `+${l}`), ...tras.map((l) => ` ${l}`)].join("\n"));
    }
    return 1;
  }
  const rango = (n: number, l: number): string => (l > 1 ? `${n + 1},${n + l}` : String(l ? n + 1 : n));
  for (const c of cambios) p.sal([`${rango(c.i, c.q.length)}${!c.q.length ? "a" : !c.n.length ? "d" : "c"}${rango(c.j, c.n.length)}`, ...c.q.map((l) => `< ${l}`), ...(c.q.length && c.n.length ? ["---"] : []), ...c.n.map((l) => `> ${l}`)].join("\n"));
  return 1;
};

/* ---------- lo que se abre en la interfaz ---------- */
const less: Comando = (p) => {
  const { resto } = opciones("less", p.args, "NRSFXi");
  if (!resto.length && p.entrada === null) { p.err('Missing filename ("less --help" for help)'); return 1; }
  const { hay, codigo } = fuentes(p, "less", resto, (x, e) => (e.codigo === "EISDIR" ? `${x} es un directorio` : `${x}: ${e.message}`));
  if (!hay.length) return codigo;
  const t = hay.map((h) => h.texto).join("");
  if (p.pantalla) p.efecto({ tipo: "visor", titulo: resto[0] ?? "(entrada)", texto: t }); else p.escribe(t);
  return codigo;
};

const nano: Comando = (p) => {
  // +20 abre en la línea 20. -l y -w (números de línea, sin partir líneas) son ya lo normal en este editor.
  const linea = Number(p.args.find((a) => /^\+\d+$/.test(a)) ?? 1);
  const { resto } = opciones("nano", p.args.filter((a) => !/^\+\d+$/.test(a)), "lw");
  if (!p.pantalla) throw new NoSimulado("Un editor necesita la pantalla: no se puede usar dentro de una tubería.");
  if (!resto.length) throw new NoSimulado("Aquí el editor necesita saber qué archivo abrir: nano ARCHIVO.");
  const x = resto[0]!, r = ruta(p, x);
  try {
    const n = resuelve(p.m, p.usuario, r).nodo;
    if (n.tipo === "carpeta") { p.err(`nano: ${x} es un directorio`); return 1; }
    if (!puede(p.m, p.usuario, n, "r")) { p.err(`nano: error al leer ${x}: Permiso denegado`); return 1; }
    p.efecto({ tipo: "editor", ruta: r, usuario: p.usuario, texto: texto(p, x), nuevo: false, linea, soloLectura: !puede(p.m, p.usuario, n, "w") });
  } catch (e) {
    if (!(e instanceof ErrorFs)) throw e;
    if (e.codigo !== "ENOENT") { p.err(`nano: error al leer ${x}: ${e.message}`); return 1; }
    p.efecto({ tipo: "editor", ruta: r, usuario: p.usuario, texto: "", nuevo: true, linea: 1, soloLectura: false });
  }
  return 0;
};

/** Guarda lo escrito en el editor con los permisos de quien lo abrió. Devuelve el error, si lo hay. */
export function guardaEditor(m: Proceso["m"], usuario: string, r: string, t: string): string | null {
  try { escribe(m, usuario, r, t, m.ahora); return null; } catch (e) {
    if (!(e instanceof ErrorFs)) throw e;
    return e.message;
  }
}

export const TEXTO: Record<string, Comando> = { cat, head: trozo("head"), tail: trozo("tail"), grep, egrep: (p) => grep({ ...p, args: ["-E", ...p.args] }), wc, sort, uniq, cut, echo, tee, sed, diff, less, more: less, nano, pico: nano, vi: nano, vim: nano };
