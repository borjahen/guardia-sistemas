import { fechaLs, fechaStat } from "../maquina";
import { NoSimulado, opciones, type Comando, type Proceso } from "../proceso";
import { casaGlob } from "../expresiones";
import { borra, bytesDe, coloca, comparaNombres, creaCarpeta, duplica, ErrorFs, escribe, existe, libre, lista, modoTexto, nombreDe, normaliza, ocupa, puede, quitable, real, recorre, resuelve, siguenAbiertos, une, type Nodo } from "../vfs";

export const ruta = (p: Proceso, r: string): string => normaliza(r, p.s.cwd);
/** Ejecuta algo con cada argumento y escribe el fallo de cada uno sin parar los demás, como hacen los comandos reales. */
export function cadaUno(p: Proceso, cosas: readonly string[], fn: (x: string) => void, queja: (x: string, e: ErrorFs) => string): number {
  let codigo = 0;
  for (const x of cosas) {
    try { fn(x); } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(queja(x, e));
      codigo = 1;
    }
  }
  return codigo;
}
export function faltan(p: Proceso, nombre: string, que = "falta un operando"): number {
  p.err(`${nombre}: ${que}\nPruebe '${nombre} --help' para más información.`);
  return 1;
}
export const legible = (b: number): string => {
  if (b < 1024) return String(b);
  let v = b, i = -1;
  while (v >= 1024) { v /= 1024; i++; }
  const r = v < 10 ? Math.ceil(v * 10) / 10 : Math.ceil(v);
  return `${r < 10 ? r.toFixed(1).replace(".", ",") : r}${"KMGT"[i]}`;
};
const entreComillas = (n: string): string => (/[\s'"\\$*?[\]()&;|<>]/.test(n) ? `'${n}'` : n);

const ls: Comando = (p) => {
  const { o, resto } = opciones("ls", p.args, "laAhRtrSd1Fi", { "--all": "a", "--almost-all": "A", "--human-readable": "h", "--recursive": "R", "--reverse": "r", "--directory": "d", "--color": "1x" });
  const largo = o.has("l"), objetivos = resto.length ? resto : ["."];
  let codigo = 0;
  const anchura = (fs: string[][], i: number): number => Math.max(0, ...fs.map((f) => f[i]!.length));
  const pinta = (es: [string, Nodo][], total: boolean): void => {
    const orden = [...es];
    if (o.has("t")) orden.sort((a, b) => b[1].fecha - a[1].fecha);
    if (o.has("S")) orden.sort((a, b) => bytesDe(b[1]) - bytesDe(a[1]));
    if (o.has("r")) orden.reverse();
    const nombre = ([n, x]: [string, Nodo]): string => entreComillas(n) + (o.has("F") && x.tipo === "carpeta" ? "/" : "");
    if (!largo) {
      if (!orden.length) return;
      p.sal(orden.map(nombre).join(o.has("1") || !p.pantalla ? "\n" : "  "));
      return;
    }
    if (total) p.sal(`total ${orden.reduce((a, [, n]) => a + (n.tipo === "enlace" ? 0 : Math.ceil(bytesDe(n) / 4096) * 4), 0)}`);
    const filas = orden.map(([n, x]) => [modoTexto(x), String(x.tipo === "carpeta" ? 2 + Object.values(x.hijos).filter((h) => h.tipo === "carpeta").length : 1), x.dueno, x.grupo, o.has("h") ? legible(bytesDe(x)) : String(bytesDe(x)), fechaLs(x.fecha, p.m.ahora), nombre([n, x]) + (x.tipo === "enlace" ? ` -> ${x.destino}` : "")]);
    const w = [1, 2, 3, 4].map((i) => anchura(filas, i));
    for (const f of filas) p.sal(`${f[0]} ${f[1]!.padStart(w[0]!)} ${f[2]!.padEnd(w[1]!)} ${f[3]!.padEnd(w[2]!)} ${f[4]!.padStart(w[3]!)} ${f[5]} ${f[6]}`);
  };
  const carpeta = (r: string, rotulo: string, conRotulo: boolean): void => {
    let es: [string, Nodo][];
    try { es = lista(p.m, p.usuario, ruta(p, r)); } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(`ls: no se puede abrir el directorio '${rotulo}': ${e.message}`);
      codigo = 2;
      return;
    }
    const n = resuelve(p.m, p.usuario, ruta(p, r)).nodo;
    if (n.tipo === "carpeta" && n.peso && !Object.keys(n.hijos).length) {
      if (conRotulo) return;
      throw new NoSimulado(`«${rotulo}» es una carpeta del propio sistema (${legible(n.peso)}): este simulador cuenta lo que ocupa, pero no incluye lo que lleva dentro.`);
    }
    if (conRotulo) p.sal(`${rotulo}:`);
    const dentro = es.filter(([n]) => o.has("a") || o.has("A") || !n.startsWith("."));
    const aqui = resuelve(p.m, p.usuario, ruta(p, r));
    const puntos: [string, Nodo][] = o.has("a") ? [[".", aqui.nodo], ["..", resuelve(p.m, "root", normaliza("..", aqui.ruta)).nodo]] : [];
    pinta([...puntos, ...dentro], true);
    if (o.has("R")) for (const [n, x] of dentro) if (x.tipo === "carpeta") { p.sal(""); carpeta(une(r, n), une(rotulo, n), true); }
  };
  const sueltos: [string, Nodo][] = [], carpetas: string[] = [];
  for (const x of objetivos) {
    try {
      const n = resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: largo || o.has("d") }).nodo;
      if (n.tipo === "carpeta" && !o.has("d")) carpetas.push(x);
      else if (n.tipo === "enlace" && x.endsWith("/") && !o.has("d")) carpetas.push(x);
      else sueltos.push([x, n]);
    } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(`ls: no se puede acceder a '${x}': ${e.message}`);
      codigo = 2;
    }
  }
  if (sueltos.length) pinta(sueltos, false);
  carpetas.forEach((c, i) => { if (i || sueltos.length) p.sal(""); carpeta(c, c, objetivos.length > 1 || o.has("R")); });
  return codigo;
};

const cd: Comando = (p) => {
  if (p.conSudo) { p.err("sudo: cd: orden no encontrada\nsudo: «cd» es una orden interna de la shell y no se puede ejecutar directamente."); return 1; }
  if (p.args.length > 1) { p.err("bash: cd: demasiados argumentos"); return 1; }
  const a = p.args[0] ?? p.m.cuentas[p.s.usuario]!.casa, destino = a === "-" ? p.s.anterior : ruta(p, a);
  try {
    const r = resuelve(p.m, p.usuario, destino);
    if (r.nodo.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
    if (!puede(p.m, p.usuario, r.nodo, "x")) throw new ErrorFs("EACCES");
    p.s.anterior = p.s.cwd;
    p.s.cwd = destino;
    if (a === "-") p.sal(destino);
    return 0;
  } catch (e) {
    if (!(e instanceof ErrorFs)) throw e;
    p.err(`bash: cd: ${a}: ${e.message}`);
    return 1;
  }
};

const mkdir: Comando = (p) => {
  const { o, resto } = opciones("mkdir", p.args, "pv", { "--parents": "p", "--verbose": "v" });
  if (!resto.length) return faltan(p, "mkdir");
  const crea = (r: string, dicho: string): void => { creaCarpeta(p.m, p.usuario, r, p.m.ahora); if (o.has("v")) p.sal(`mkdir: se ha creado el directorio '${dicho}'`); };
  return cadaUno(p, resto, (x) => {
    if (!o.has("p")) { crea(ruta(p, x), x); return; }
    let r = "";
    for (const parte of ruta(p, x).split("/").filter(Boolean)) {
      r += `/${parte}`;
      if (!existe(p.m, "root", r)) crea(r, r);
      else if (resuelve(p.m, p.usuario, r).nodo.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
    }
  }, (x, e) => `mkdir: no se puede crear el directorio «${x}»: ${e.message}`);
};

const touch: Comando = (p) => {
  const { resto } = opciones("touch", p.args, "cam");
  if (!resto.length) return faltan(p, "touch", "falta un archivo como operando");
  return cadaUno(p, resto, (x) => {
    const r = ruta(p, x);
    if (!existe(p.m, p.usuario, r)) { escribe(p.m, p.usuario, r, "", p.m.ahora); return; }
    const n = resuelve(p.m, p.usuario, r).nodo;
    if (n.dueno !== p.usuario && !puede(p.m, p.usuario, n, "w")) throw new ErrorFs("EACCES");
    n.fecha = p.m.ahora;
  }, (x, e) => `touch: no se puede efectuar \`touch' sobre '${x}': ${e.message}`);
};

const rm: Comando = (p) => {
  const { o, resto } = opciones("rm", p.args, "rRfvd", { "--recursive": "r", "--force": "f", "--verbose": "v" });
  if (!resto.length) return o.has("f") ? 0 : faltan(p, "rm");
  const recursivo = o.has("r") || o.has("R");
  return cadaUno(p, resto, (x) => {
    const r = ruta(p, x);
    if (r === "/") throw new NoSimulado("Borrar la raíz del sistema destruiría el servidor. El rm real también se niega sin una opción expresa; aquí no se simula.");
    if (o.has("f") && !existe(p.m, p.usuario, r) && !enlaceRoto(p, r)) return;
    const n = resuelve(p.m, p.usuario, r, { sinSeguir: true }).nodo;
    if (n.tipo === "carpeta" && !recursivo) throw new ErrorFs("EISDIR");
    borra(p.m, p.usuario, r, p.m.ahora);
    if (o.has("v")) p.sal(`'${x}' borrado`);
  }, (x, e) => `rm: no se puede borrar '${x}': ${e.message}`);
};

const UNIDADES: Record<string, number> = { "": 1, K: 1024, M: 1024 ** 2, G: 1024 ** 3, KB: 1000, MB: 1e6, GB: 1e9 };
const truncate: Comando = (p) => {
  const { o, resto } = opciones("truncate", p.args, "s:cr:o", { "--size": "s", "--no-create": "c" });
  if (o.has("r") || o.has("o")) throw new NoSimulado("De truncate, este simulador incluye -s y -c.");
  if (!o.has("s")) return faltan(p, "truncate", "debe especificar o bien «--size» o bien «--reference»");
  if (!resto.length) return faltan(p, "truncate", "falta un archivo como argumento");
  const t = o.get("s")!.match(/^([-+<>/%]?)(\d+)([KMG]B?)?$/);
  if (!t) { p.err(`truncate: Número inválido: «${o.get("s")}»`); return 1; }
  if (t[1]) throw new NoSimulado("De truncate -s, este simulador incluye un tamaño fijo, como 0 o 10M.");
  const bytes = Number(t[2]) * UNIDADES[t[3] ?? ""]!;
  return cadaUno(p, resto, (x) => {
    const r = ruta(p, x);
    if (!existe(p.m, p.usuario, r)) { if (o.has("c")) return; escribe(p.m, p.usuario, r, "", p.m.ahora); }
    const n = resuelve(p.m, p.usuario, r).nodo;
    if (n.tipo !== "archivo") throw new ErrorFs("EISDIR");
    if (!puede(p.m, p.usuario, n, "w")) throw new ErrorFs("EACCES");
    if (bytes) throw new NoSimulado("Dejar un archivo a medias con truncate existe en Linux, pero este simulador solo incluye vaciarlo: truncate -s 0.");
    escribe(p.m, p.usuario, r, "", p.m.ahora);
  }, (x, e) => `truncate: no se puede abrir '${x}' para escritura: ${e.message}`);
};
const enlaceRoto = (p: Proceso, r: string): boolean => { try { return resuelve(p.m, p.usuario, r, { sinSeguir: true }).nodo.tipo === "enlace"; } catch { return false; } };

const rmdir: Comando = (p) => {
  const { resto } = opciones("rmdir", p.args, "");
  if (!resto.length) return faltan(p, "rmdir");
  return cadaUno(p, resto, (x) => {
    const n = resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: true }).nodo;
    if (n.tipo !== "carpeta") throw new ErrorFs("ENOTDIR");
    if (Object.keys(n.hijos).length) throw new ErrorFs("ENOTEMPTY");
    borra(p.m, p.usuario, ruta(p, x), p.m.ahora);
  }, (x, e) => `rmdir: fallo al borrar '${x}': ${e.message}`);
};

/** Destino real de cp y mv: si es una carpeta, dentro y con el mismo nombre. */
function destinoDe(p: Proceso, origen: string, destino: string): string {
  const d = ruta(p, destino);
  try { return resuelve(p.m, p.usuario, d).nodo.tipo === "carpeta" ? une(d, nombreDe(ruta(p, origen))) : d; } catch (e) {
    if (destino.endsWith("/")) throw e;
    return d;
  }
}
const esCarpeta = (p: Proceso, r: string): boolean => { try { return resuelve(p.m, p.usuario, ruta(p, r)).nodo.tipo === "carpeta"; } catch { return false; } };

const cp: Comando = (p) => {
  const { o, resto } = opciones("cp", p.args, "rRapvfn", { "--recursive": "r", "--archive": "a", "--verbose": "v", "--force": "f", "--no-clobber": "n" });
  if (!resto.length) return faltan(p, "cp", "falta un archivo como argumento");
  if (resto.length < 2) return faltan(p, "cp", `falta el archivo de destino después de '${resto[0]}'`);
  const destino = resto.pop()!, recursivo = o.has("r") || o.has("R") || o.has("a"), conserva = o.has("a") || o.has("p");
  if (resto.length > 1 && !esCarpeta(p, destino)) { p.err(`cp: el objetivo '${destino}': No es un directorio`); return 1; }
  let codigo = 0;
  for (const x of resto) {
    let n: Nodo, d: string;
    try { n = resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: o.has("a") }).nodo; } catch (e) { p.err(`cp: no se puede efectuar \`stat' sobre '${x}': ${(e as Error).message}`); codigo = 1; continue; }
    if (n.tipo === "carpeta" && !recursivo) { p.err(`cp: -r no especificado; se omite el directorio '${x}'`); codigo = 1; continue; }
    if (n.tipo !== "enlace" && [...recorre(n, "")].some(([, h]) => !puede(p.m, p.usuario, h, "r"))) { p.err(`cp: no se puede abrir '${x}' para lectura: Permiso denegado`); codigo = 1; continue; }
    try {
      d = destinoDe(p, x, destino);
      if (existe(p.m, p.usuario, d)) {
        const ya = resuelve(p.m, p.usuario, d).nodo;
        if (ya === n) { p.err(`cp: '${x}' y '${destino}' son el mismo archivo`); codigo = 1; continue; }
        if (o.has("n")) continue;
        // Al sobrescribir un archivo, el que ya estaba conserva su dueño y sus permisos.
        if (n.tipo === "archivo" && ya.tipo === "archivo") {
          escribe(p.m, p.usuario, d, n.texto, p.m.ahora);
          const mas = ocupa(n) - ocupa(ya);
          if (mas > libre(p.m, p.usuario)) { p.err(`cp: error al escribir en '${d}': No queda espacio en el dispositivo`); codigo = 1; continue; }
          if (n.binario) ya.binario = { ...n.binario };
          if (n.oculto) ya.oculto = n.oculto;
          if (conserva && p.usuario === "root") Object.assign(ya, { dueno: n.dueno, grupo: n.grupo, modo: n.modo, fecha: n.fecha });
        } else if (n.tipo === "carpeta" && ya.tipo === "carpeta") mezcla(p, n, ya, conserva);
        else throw new ErrorFs(ya.tipo === "carpeta" ? "EISDIR" : "ENOTDIR");
      } else {
        const copia = duplica(p.m, p.usuario, n, p.m.ahora, conserva), kib = [...recorre(copia, "")].reduce((t, [, x]) => t + ocupa(x), 0);
        if (kib > libre(p.m, p.usuario)) {
          if (copia.tipo === "archivo") { copia.texto = ""; delete copia.oculto; delete copia.binario; coloca(p.m, p.usuario, d, copia, p.m.ahora); }
          p.err(`cp: error al escribir en '${d}': No queda espacio en el dispositivo`);
          codigo = 1;
          continue;
        }
        coloca(p.m, p.usuario, d, copia, p.m.ahora);
      }
      if (o.has("v")) p.sal(`'${x}' -> '${d}'`);
    } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(`cp: no se puede crear el fichero regular '${destino}': ${e.message}`);
      codigo = 1;
    }
  }
  return codigo;
};
function mezcla(p: Proceso, de: Extract<Nodo, { tipo: "carpeta" }>, a: Extract<Nodo, { tipo: "carpeta" }>, conserva: boolean): void {
  for (const [k, h] of Object.entries(de.hijos)) {
    const ya = a.hijos[k];
    if (h.tipo === "carpeta" && ya?.tipo === "carpeta") mezcla(p, h, ya, conserva);
    else if (!puede(p.m, p.usuario, ya ?? a, "w")) throw new ErrorFs("EACCES");
    else if (h.tipo === "archivo" && ya?.tipo === "archivo" && !conserva) Object.assign(ya, { texto: h.texto, fecha: p.m.ahora });
    else a.hijos[k] = duplica(p.m, p.usuario, h, p.m.ahora, conserva);
  }
}

const mv: Comando = (p) => {
  const { o, resto } = opciones("mv", p.args, "vfn", { "--verbose": "v", "--force": "f" });
  if (!resto.length) return faltan(p, "mv", "falta un archivo como argumento");
  if (resto.length < 2) return faltan(p, "mv", `falta el archivo de destino después de '${resto[0]}'`);
  const destino = resto.pop()!;
  if (resto.length > 1 && !esCarpeta(p, destino)) { p.err(`mv: el objetivo '${destino}': No es un directorio`); return 1; }
  let codigo = 0;
  for (const x of resto) {
    try { resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: true }); } catch (e) { p.err(`mv: no se puede efectuar \`stat' sobre '${x}': ${(e as Error).message}`); codigo = 1; continue; }
    try {
      const de = ruta(p, x), d = destinoDe(p, x, destino), n = resuelve(p.m, p.usuario, de, { sinSeguir: true }).nodo;
      if (d === de) { p.err(`mv: '${x}' y '${destino}' son el mismo archivo`); codigo = 1; continue; }
      if (d.startsWith(`${de}/`)) { p.err(`mv: no se puede mover '${x}' a un subdirectorio de sí mismo, '${d}'`); codigo = 1; continue; }
      if (o.has("n") && existe(p.m, p.usuario, d)) continue;
      const padre = resuelve(p.m, p.usuario, normaliza("..", de)).nodo;
      if (!puede(p.m, p.usuario, padre, "w")) throw new ErrorFs("EACCES");
      if (padre.tipo === "carpeta") quitable(p.usuario, padre, n);
      // Como rename(2): una carpeta solo puede ocupar el sitio de otra vacía.
      const ya = existe(p.m, p.usuario, d) ? resuelve(p.m, p.usuario, d, { sinSeguir: true }).nodo : null;
      if (ya?.tipo === "carpeta" && n.tipo !== "carpeta") { p.err(`mv: no se puede sobrescribir el directorio '${d}' con '${x}', que no es un directorio`); codigo = 1; continue; }
      if (ya && ya.tipo !== "carpeta" && n.tipo === "carpeta") { p.err(`mv: no se puede sobrescribir '${d}', que no es un directorio, con el directorio '${x}'`); codigo = 1; continue; }
      if (ya?.tipo === "carpeta" && Object.keys(ya.hijos).length) { p.err(`mv: no se puede sobrescribir '${d}': El directorio no está vacío`); codigo = 1; continue; }
      const desde = real(p.m, p.usuario, de);
      coloca(p.m, p.usuario, d, n, p.m.ahora);
      siguenAbiertos(p.m, desde, real(p.m, p.usuario, d));
      if (padre.tipo === "carpeta") { delete padre.hijos[nombreDe(de)]; padre.fecha = p.m.ahora; }
      if (o.has("v")) p.sal(`renombrado '${x}' -> '${d}'`);
    } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(`mv: no se puede mover '${x}' a '${destino}': ${e.message}`);
      codigo = 1;
    }
  }
  return codigo;
};

const ln: Comando = (p) => {
  const { o, resto } = opciones("ln", p.args, "sfv", { "--symbolic": "s", "--force": "f" });
  if (!o.has("s")) throw new NoSimulado("Los enlaces duros (ln sin -s) existen en Linux, pero este simulador solo incluye los simbólicos: ln -s DESTINO NOMBRE.");
  if (!resto.length) return faltan(p, "ln", "falta un archivo como argumento");
  const [destino, donde = nombreDe(resto[0]!)] = resto as [string, string?];
  return cadaUno(p, [donde], () => {
    let r = ruta(p, donde);
    if (esCarpeta(p, donde)) r = une(r, nombreDe(destino));
    if (o.has("f") && enlaceRoto(p, r)) borra(p.m, p.usuario, r, p.m.ahora);
    if (existe(p.m, "root", r) || enlaceRoto(p, r)) throw new ErrorFs("EEXIST");
    coloca(p.m, p.usuario, r, { tipo: "enlace", destino, dueno: p.usuario, grupo: p.usuario, modo: 0o777, fecha: p.m.ahora }, p.m.ahora);
  }, (x, e) => `ln: fallo al crear el enlace simbólico '${x}': ${e.message}`);
};

const stat: Comando = (p) => {
  const { o, resto } = opciones("stat", p.args, "c:", { "--format": "c" });
  if (!resto.length) return faltan(p, "stat");
  return cadaUno(p, resto, (x) => {
    const n = resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: true }).nodo;
    const octal = n.modo.toString(8).padStart(4, "0"), uid = p.m.cuentas[n.dueno]?.uid ?? 0, gid = p.m.grupos[n.grupo] ?? 0;
    if (o.has("c")) {
      const datos: Record<string, string> = { a: octal.replace(/^0/, ""), A: modoTexto(n), U: n.dueno, G: n.grupo, n: x, s: String(bytesDe(n)), u: String(uid), g: String(gid), y: fechaStat(n.fecha) };
      p.sal(o.get("c")!.replace(/%(.)/g, (_, c: string) => { if (!(c in datos)) throw new NoSimulado(`Este simulador no incluye el formato %${c} de stat.`); return datos[c]!; }));
      return;
    }
    const clase = n.tipo === "carpeta" ? "directorio" : n.tipo === "enlace" ? "enlace simbólico" : bytesDe(n) ? "fichero regular" : "fichero regular vacío";
    p.sal(`  Fichero: ${x}${n.tipo === "enlace" ? ` -> ${n.destino}` : ""}\n  Tamaño: ${String(bytesDe(n)).padEnd(10)}\tBloques: ${Math.ceil(bytesDe(n) / 4096) * 8}          Bloque E/S: 4096   ${clase}\nAcceso: (${octal}/${modoTexto(n)})  Uid: (${String(uid).padStart(5)}/${n.dueno.padStart(8)})   Gid: (${String(gid).padStart(5)}/${n.grupo.padStart(8)})\nModificación: ${fechaStat(n.fecha)}`);
  }, (x, e) => `stat: no se puede efectuar \`statx' sobre '${x}': ${e.message}`);
};

const file: Comando = (p) => {
  const { resto } = opciones("file", p.args, "b");
  if (!resto.length) { p.err("Usage: file [-bcCdEhikLlNnprsSvzZ0] [--apple] [--extension] [--mime-encoding]\n            [--mime-type] [-e <testname>] [-F <separator>]  [-f <namefile>]\n            [-m <magicfiles>] [-P <parameter=value>] [--exclude-quiet]\n            <file> ..."); return 1; }
  const ancho = Math.max(...resto.map((r) => r.length)) + 1;
  for (const x of resto) {
    let dice: string;
    try {
      const n = resuelve(p.m, p.usuario, ruta(p, x), { sinSeguir: true }).nodo;
      if (n.tipo === "carpeta") dice = "directory";
      else if (n.tipo === "enlace") dice = `symbolic link to ${n.destino}`;
      else if (!puede(p.m, p.usuario, n, "r")) dice = "regular file, no read permission";
      else if (n.socket) dice = "socket";
      else if (n.binario) dice = n.binario.clase;
      else if (!n.texto) dice = "empty";
      else {
        const codificacion = /[^\x00-\x7f]/.test(n.texto) ? "Unicode text, UTF-8 text" : "ASCII text";
        dice = n.texto.startsWith("<?php") ? `PHP script, ${codificacion}` : /^#!.*\b(ba)?sh/.test(n.texto) ? `Bourne-Again shell script, ${codificacion} executable` : /^<!doctype html/i.test(n.texto) ? `HTML document, ${codificacion}` : codificacion;
      }
    } catch (e) { dice = `cannot open \`${x}' (${e instanceof ErrorFs && e.codigo === "EACCES" ? "Permission denied" : "No such file or directory"})`; }
    p.sal(`${`${x}:`.padEnd(ancho)} ${dice}`);
  }
  return 0;
};

const du: Comando = (p) => {
  const { o, resto } = opciones("du", p.args, "shacxd:", { "--summarize": "s", "--human-readable": "h", "--max-depth": "d", "--all": "a", "--total": "c", "--one-file-system": "x" });
  const fmt = (b: number): string => (o.has("h") ? legible(b).replace(/^(\d+)$/, "$1") : String(b / 1024));
  let negado = false;
  const hondo = o.has("s") ? 0 : o.has("d") ? Number(o.get("d")) : Infinity;
  let total = 0;
  const codigo = cadaUno(p, resto.length ? resto : ["."], (x) => {
    const mide = (n: Nodo, r: string, nivel: number): number => {
      if (n.tipo === "enlace") return 0;
      if (n.tipo === "archivo") { const t = ocupa(n) * 1024; if (!nivel || (o.has("a") && nivel <= hondo)) p.sal(`${fmt(t)}\t${r}`); return t; }
      let t = ocupa(n) * 1024;
      if (!puede(p.m, p.usuario, n, "r") || !puede(p.m, p.usuario, n, "x")) { p.err(`du: no se puede leer el directorio '${r}': Permiso denegado`); negado = true; }
      else for (const [k, h] of Object.entries(n.hijos)) t += mide(h, une(r, k), nivel + 1);
      if (nivel <= hondo) p.sal(`${fmt(t)}\t${r}`);
      return t;
    };
    total += mide(resuelve(p.m, p.usuario, ruta(p, x)).nodo, x, 0);
  }, (x, e) => `du: no se puede acceder a '${x}': ${e.message}`);
  if (o.has("c")) p.sal(`${fmt(total)}\ttotal`);
  return codigo || (negado ? 1 : 0);
};

/* ---------- find ---------- */
const find: Comando = (p) => {
  const args = [...p.args], donde: string[] = [];
  while (args.length && !/^[-!(]/.test(args[0]!)) donde.push(args.shift()!);
  if (!donde.length) donde.push(".");
  type Prueba = (r: string, n: Nodo) => boolean;
  const pruebas: Prueba[] = [];
  let maximo = Infinity, minimo = 0, accion = false, codigo = 0, niega = false;
  const juntos: { orden: string[]; rutas: string[] }[] = [];
  const pon = (f: Prueba): void => { const n = niega; niega = false; pruebas.push(n ? (r, x) => !f(r, x) : f); };
  const comodin = (t: string, i: string): { test: (n: string) => boolean } => ({ test: (n) => casaGlob(t, n, i === "i") });
  while (args.length) {
    const a = args.shift()!;
    const v = (): string => { const x = args.shift(); if (x === undefined) throw new FaltaArg(a); return x; };
    switch (a) {
      case "-name": { const re = comodin(v(), ""); pon((r) => re.test(nombreDe(r) || r)); break; }
      case "-iname": { const re = comodin(v(), "i"); pon((r) => re.test(nombreDe(r) || r)); break; }
      case "-path": { const re = comodin(v(), ""); pon((r) => re.test(r)); break; }
      case "-type": { const t = { f: "archivo", d: "carpeta", l: "enlace" }[v()]; if (!t) { p.err("find: argumento desconocido para -type"); return 1; } pon((_, n) => n.tipo === t); break; }
      case "-user": { const u = v(); if (!p.m.cuentas[u]) { p.err(`find: '${u}' no es el nombre de un usuario conocido`); return 1; } pon((_, n) => n.dueno === u); break; }
      case "-group": { const g = v(); if (p.m.grupos[g] === undefined) { p.err(`find: '${g}' no es el nombre de un grupo existente`); return 1; } pon((_, n) => n.grupo === g); break; }
      case "-size": {
        const t = v().match(/^([+-]?)(\d+)([ckMGb]?)$/);
        if (!t) { p.err("find: tipo de -size no válido"); return 1; }
        const u = { c: 1, k: 1024, M: 1048576, G: 1073741824, b: 512, "": 512 }[t[3]!]!, q = Number(t[2]);
        pon((_, n) => { const b = Math.ceil(bytesDe(n) / u); return t[1] === "+" ? b > q : t[1] === "-" ? b < q : b === q; });
        break;
      }
      case "-mtime": case "-mmin": {
        const t = v().match(/^([+-]?)(\d+)$/);
        if (!t) { p.err(`find: argumento no válido para \`${a}'`); return 1; }
        const u = a === "-mtime" ? 86400e3 : 60e3, q = Number(t[2]);
        pon((_, n) => { const d = Math.floor((p.m.ahora - n.fecha) / u); return t[1] === "+" ? d > q : t[1] === "-" ? d < q : d === q; });
        break;
      }
      case "-perm": {
        const t = v().match(/^([-/]?)([0-7]{3,4})$/);
        if (!t) throw new NoSimulado("Este simulador solo incluye -perm con números: -perm 777, -perm -002 o -perm /022.");
        const b = parseInt(t[2]!, 8);
        pon((_, n) => (t[1] === "-" ? (n.modo & b) === b : t[1] === "/" ? (n.modo & b) !== 0 : n.modo === b));
        break;
      }
      case "-empty": pon((_, n) => (n.tipo === "carpeta" ? !Object.keys(n.hijos).length : !bytesDe(n))); break;
      case "-maxdepth": maximo = Number(v()); break;
      case "-mindepth": minimo = Number(v()); break;
      case "!": case "-not": niega = !niega; break;
      case "-a": case "-and": break;
      case "-print": accion = true; pon((r) => { p.sal(r); return true; }); break;
      case "-ls": accion = true; pon((r, n) => { p.sal(`${modoTexto(n)} ${n.dueno} ${n.grupo} ${bytesDe(n)} ${fechaLs(n.fecha, p.m.ahora)} ${r}`); return true; }); break;
      case "-delete": accion = true; pon((r) => { try { borra(p.m, p.usuario, ruta(p, r), p.m.ahora); return true; } catch (e) { p.err(`find: no se puede borrar '${r}': ${(e as Error).message}`); codigo = 1; return false; } }); break;
      case "-exec": {
        const orden: string[] = [];
        while (args.length && args[0] !== ";" && !(args[0] === "+" && orden.at(-1) === "{}")) orden.push(args.shift()!);
        const fin = args.shift();
        if (!fin || !orden.length) { p.err("find: falta un argumento para `-exec'"); return 1; }
        accion = true;
        const corre = (o: string[]): number => lanzador(p, o[0]!, o.slice(1));
        if (fin === "+") { const j = { orden: orden.slice(0, -1), rutas: [] as string[] }; juntos.push(j); pon((r) => { j.rutas.push(r); return true; }); }
        else pon((r) => corre(orden.map((x) => x.replaceAll("{}", r))) === 0);
        break;
      }
      default:
        if (["-o", "-or", "(", ")", "-regex", "-newer", "-prune", "-printf", "-print0", "-nouser", "-nogroup", "-writable", "-readable", "-executable", "-ok", "-execdir", "-links", "-inum", "-xdev", "-depth", "-iregex", "-ctime", "-atime"].includes(a)) throw new NoSimulado(`«${a}» de find existe en Linux, pero este simulador no lo incluye.`);
        p.err(`find: predicado desconocido \`${a}'`);
        return 1;
    }
  }
  for (const d of donde) {
    const baja = (r: string, n: Nodo, nivel: number): void => {
      if (nivel >= minimo && pruebas.every((f) => f(r, n)) && !accion) p.sal(r);
      if (n.tipo !== "carpeta" || nivel >= maximo) return;
      if (!puede(p.m, p.usuario, n, "r") || !puede(p.m, p.usuario, n, "x")) { p.err(`find: '${r}': Permiso denegado`); codigo = 1; return; }
      for (const [k, h] of Object.entries(n.hijos).sort(([x], [y]) => comparaNombres(x, y))) baja(une(r, k), h, nivel + 1);
    };
    try { baja(d, resuelve(p.m, p.usuario, ruta(p, d), { sinSeguir: true }).nodo, 0); } catch (e) {
      if (!(e instanceof ErrorFs)) throw e;
      p.err(`find: '${d}': ${e.message}`);
      codigo = 1;
    }
  }
  for (const j of juntos) if (j.rutas.length) codigo = lanzador(p, j.orden[0]!, [...j.orden.slice(1), ...j.rutas]) || codigo;
  return codigo;
};
class FaltaArg extends ErrorFs { constructor(readonly pred: string) { super("EINVAL"); this.message = `falta un argumento para \`${pred}'`; } }

/** La shell se registra aquí para que find -exec y sudo puedan lanzar otros comandos sin importarla en círculo. */
let lanzador: (p: Proceso, nombre: string, args: string[]) => number = () => 127;
export const registraLanzador = (f: typeof lanzador): void => { lanzador = f; };
export const lanzaOtro = (p: Proceso, nombre: string, args: string[]): number => lanzador(p, nombre, args);

export const ARCHIVOS: Record<string, Comando> = {
  truncate, ls, cd, mkdir, touch, rm, rmdir, cp, mv, ln, stat, file, du, find,
  ll: (p) => ls({ ...p, args: ["-alF", ...p.args] }),
  pwd: (p) => p.sal(p.s.cwd),
};
