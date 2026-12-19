import { NoSimulado, opciones, type Comando, type Proceso } from "../proceso";
import { aplicaModo, recorre, resuelve, type Nodo } from "../vfs";
import { cadaUno, faltan, lanzaOtro, ruta } from "./archivos";

/** Nodo indicado o, con -R, todo lo que cuelga de él. */
const alcance = (p: Proceso, x: string, recursivo: boolean): [string, Nodo][] => {
  const n = resuelve(p.m, p.usuario, ruta(p, x)).nodo;
  return recursivo ? [...recorre(n, x)] : [[x, n]];
};

const chmod: Comando = (p) => {
  // Un modo como -w o -x empieza por guion: no es una opción.
  const args = [...p.args], rec = args.some((a) => /^-[vfc]*R[vfc]*$/.test(a) || a === "--recursive");
  const [modo, ...resto] = args.filter((a) => !/^-[Rvfc]+$/.test(a) && a !== "--recursive" && a !== "--");
  if (modo === undefined) return faltan(p, "chmod");
  if (!resto.length) return faltan(p, "chmod", `falta un operando después de «${modo}»`);
  if (/^[1-7][0-7]{3}$/.test(modo) || /^[ugoa]*[-+=][rwxX]*[st]/.test(modo)) throw new NoSimulado("Los permisos especiales (setuid, setgid y sticky) existen en Linux, pero este simulador no los incluye. Usa tres cifras: 755.");
  if (aplicaModo(modo, 0, false) === null) return faltan(p, "chmod", `modo inválido: «${modo}»`);
  let codigo = 0;
  const fallo = cadaUno(p, resto, (x) => {
    for (const [r, n] of alcance(p, x, rec)) {
      if (n.tipo === "enlace") continue;
      if (p.usuario !== "root" && n.dueno !== p.usuario) { p.err(`chmod: cambiando los permisos de '${r}': Operación no permitida`); codigo = 1; continue; }
      n.modo = aplicaModo(modo, n.modo, n.tipo === "carpeta")!;
    }
  }, (x, e) => `chmod: no se puede acceder a '${x}': ${e.message}`);
  return codigo || fallo;
};

function cambiaDueno(p: Proceso, nombre: "chown" | "chgrp"): number {
  const { o, resto } = opciones(nombre, p.args, "Rvfch", { "--recursive": "R" });
  const quien = resto.shift();
  if (quien === undefined) return faltan(p, nombre);
  if (!resto.length) return faltan(p, nombre, `falta un operando después de «${quien}»`);
  const cuentas = p.m.cuentas, grupos = p.m.grupos;
  let [u, g] = (nombre === "chgrp" ? ["", quien] : quien.split(/[:.](?=[^:.]*$)/)) as [string, string | undefined];
  if (/^\d+$/.test(u)) u = Object.keys(cuentas).find((k) => cuentas[k]!.uid === Number(u)) ?? u;
  if (g && /^\d+$/.test(g)) g = Object.keys(grupos).find((k) => grupos[k] === Number(g)) ?? g;
  if (u && !cuentas[u]) { p.err(`chown: usuario inválido: «${quien}»`); return 1; }
  // «usuario:» sin grupo detrás significa su grupo principal.
  if (g === "" && u) g = Object.keys(grupos).find((k) => grupos[k] === cuentas[u]!.gid);
  if (g && grupos[g] === undefined) { p.err(`${nombre}: grupo inválido: «${quien}»`); return 1; }
  let codigo = 0;
  const fallo = cadaUno(p, resto, (x) => {
    for (const [r, n] of alcance(p, x, o.has("R"))) {
      const suyo = n.dueno === p.usuario, puedeGrupo = suyo && (!g || cuentas[p.usuario]!.grupos.includes(g)) && (!u || u === n.dueno);
      if (p.usuario !== "root" && !puedeGrupo) { p.err(`${nombre}: cambiando el ${nombre === "chgrp" ? "grupo" : "propietario"} de '${r}': Operación no permitida`); codigo = 1; continue; }
      if (u) n.dueno = u;
      if (g) n.grupo = g;
    }
  }, (x, e) => `${nombre}: no se puede acceder a '${x}': ${e.message}`);
  return codigo || fallo;
}

const sudo: Comando = (p) => {
  const args = [...p.args];
  let usuario = "root", entra = false;
  while (args[0]?.startsWith("-")) {
    const a = args.shift()!;
    if (a === "--") break;
    if (a === "-u" || a === "--user") usuario = args.shift() ?? "";
    else if (a.startsWith("-u")) usuario = a.slice(2);
    else if (a === "-i" || a === "-s") entra = true;
    else if (a === "-n" || a === "-E" || a === "-H") continue;
    else if (a === "-l") { p.sal(`El usuario ${p.usuario} puede ejecutar los siguientes comandos en ${p.m.nombre}:\n    (ALL : ALL) NOPASSWD: ALL`); return 0; }
    else throw new NoSimulado(`Este simulador no incluye la opción «${a}» de sudo.`);
  }
  if (!p.m.cuentas[usuario]) { p.err(`sudo: usuario desconocido: ${usuario}\nsudo: error al inicializar el complemento de políticas sudoers_policy`); return 1; }
  const yo = p.m.cuentas[p.usuario]!;
  if (p.usuario !== "root" && !yo.grupos.includes("sudo")) { p.err(`${p.usuario} no está en el fichero sudoers.`); return 1; }
  if (!args.length && !entra) { p.err("uso: sudo -h | -K | -k | -V\nuso: sudo [-ABbEHnPS] [-u usuario] [VAR=valor] [-i | -s] [orden [argumento ...]]"); return 1; }
  if (entra || (args[0] === "bash" && args.length === 1) || (args[0] === "su" && (args.length === 1 || (args.length === 2 && args[1] === "-")))) {
    p.s.pila.push({ usuario: p.s.usuario, cwd: p.s.cwd });
    p.s.usuario = usuario;
    if (p.args.includes("-i") || args[1] === "-") p.s.cwd = p.m.cuentas[usuario]!.casa;
    return 0;
  }
  const [orden, ...resto] = args as [string, ...string[]];
  return lanzaOtro({ ...p, usuario, conSudo: true }, orden, resto);
};

const exit: Comando = (p) => {
  const v = p.s.pila.pop();
  if (!v) throw new NoSimulado("Con exit cerrarías la conexión con el servidor. Para salir de la avería usa el botón de la pantalla.");
  Object.assign(p.s, { usuario: v.usuario, cwd: v.cwd });
  p.sal("exit");
};

const id: Comando = (p) => {
  const { o, resto } = opciones("id", p.args, "ungG");
  const u = resto[0] ?? p.usuario, c = p.m.cuentas[u];
  if (!c) { p.err(`id: «${u}»: no existe ese usuario`); return 1; }
  const principal = Object.keys(p.m.grupos).find((g) => p.m.grupos[g] === c.gid)!, g = (x: string): string => `${p.m.grupos[x]}(${x})`;
  if (o.has("u")) p.sal(o.has("n") ? u : String(c.uid));
  else if (o.has("g")) p.sal(o.has("n") ? principal : String(c.gid));
  else if (o.has("G")) p.sal(c.grupos.map((x) => (o.has("n") ? x : p.m.grupos[x])).join(" "));
  else p.sal(`uid=${c.uid}(${u}) gid=${g(principal)} grupos=${c.grupos.map(g).join(",")}`);
  return 0;
};
const groups: Comando = (p) => {
  const u = p.args[0], c = p.m.cuentas[u ?? p.usuario];
  if (!c) { p.err(`groups: «${u}»: no existe ese usuario`); return 1; }
  p.sal(`${u ? `${u} : ` : ""}${c.grupos.join(" ")}`);
  return 0;
};

export const PERMISOS: Record<string, Comando> = {
  chmod, chown: (p) => cambiaDueno(p, "chown"), chgrp: (p) => cambiaDueno(p, "chgrp"), sudo, exit, logout: exit, id, groups,
  whoami: (p) => p.sal(p.usuario),
};
