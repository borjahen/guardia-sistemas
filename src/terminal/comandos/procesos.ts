import type { Maquina } from "../maquina";
import { NoSimulado, opciones, type Comando, type Proceso } from "../proceso";
import { programa, reinicia } from "../servicios";
import { bytesDe, ErrorFs, resuelve, suelta, type Archivo } from "../vfs";
import { ruta } from "./archivos";

/** Todos los procesos que se ven: los de los servicios activos y los sueltos. */
export const procesos = (m: Maquina): { pid: number; usuario: string; orden: string; desde: number; suelto?: boolean }[] => [
  { pid: 1, usuario: "root", orden: "/sbin/init", desde: m.arranque },
  ...Object.values(m.servicios).filter((s) => s.estado === "active").flatMap((s) => s.procesos.map((x) => ({ ...x, desde: s.desde }))),
  ...(m.sueltos ?? []).map((x) => ({ ...x, suelto: true })),
].sort((a, b) => a.pid - b.pid);

/* ---------- lsof: quién tiene abierto qué ---------- */
interface Abierto { orden: string; pid: number; usuario: string; fd: string; ruta: string; nodo: Archivo; borrado: boolean }
function abiertos(m: Maquina): Abierto[] {
  const de = (quien: string): { pid: number; usuario: string; orden: string }[] => (quien.startsWith("pid:") ? (m.sueltos ?? []).filter((x) => `pid:${x.pid}` === quien) : (m.servicios[quien]?.procesos ?? []));
  // nginx pasa sus registros a los procesos que crea; los demás los abre uno solo.
  const filas = (quien: string, r: string, nodo: Archivo, borrado: boolean): Abierto[] => {
    const ps = quien === "nginx" ? de(quien) : de(quien).slice(0, 1), fd = quien.startsWith("pid:") ? "3r" : quien === "nginx" ? (r.includes("access") ? "5w" : "2w") : quien === "mysql" ? `${10 + (r.length % 40)}uW` : "2w";
    return ps.map((x) => ({ orden: programa(x.orden).slice(0, 9), pid: x.pid, usuario: x.usuario, fd, ruta: r, nodo, borrado }));
  };
  const vivos = (m.abiertos ?? []).flatMap((a) => { try { const n = resuelve(m, "root", a.ruta).nodo; return n.tipo === "archivo" ? filas(a.quien, a.ruta, n, false) : []; } catch { return []; } });
  return [...vivos, ...(m.borrados ?? []).flatMap((b) => b.por.flatMap((a) => filas(a.quien, b.ruta, b.nodo, true)))].sort((a, b) => a.pid - b.pid);
}
/** Número de nodo-i: no se guarda, pero siempre es el mismo para la misma ruta. */
const inodo = (r: string): number => 130_000 + [...r].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 900_000, 7);

const lsof: Comando = (p) => {
  const args = p.args.flatMap((a) => (a === "+L1" ? ["-Z"] : [a])), { o, resto } = opciones("lsof", args, "ZnPp:");
  if (!o.has("Z") && !o.has("p") && !resto.length && p.pantalla) throw new NoSimulado("lsof sin más enseña miles de líneas, y este simulador solo conoce los archivos de los servicios. Prueba «lsof +L1» (archivos borrados que siguen abiertos) o «lsof ARCHIVO».");
  const quiere: string[] = [];
  for (const x of resto) try { quiere.push(resuelve(p.m, p.usuario, ruta(p, x)).ruta); } catch (e) { if (!(e instanceof ErrorFs)) throw e; p.err(`lsof: status error on ${x}: ${e.codigo === "EACCES" ? "Permission denied" : "No such file or directory"}`); }
  if (resto.length && !quiere.length) return 1;
  // Sin ser root solo se ven los propios.
  const filas = abiertos(p.m).filter((f) => (p.usuario === "root" || f.usuario === p.usuario) && (!o.has("Z") || f.borrado) && (!o.has("p") || String(f.pid) === o.get("p")) && (!quiere.length || quiere.some((q) => !f.borrado && f.ruta === q)));
  if (!filas.length) return 1;
  const celdas = filas.map((f) => [f.orden, String(f.pid), f.usuario, f.fd.padStart(/uW$/.test(f.fd) ? 6 : 5), "  REG", "8,1", String(bytesDe(f.nodo)), ...(o.has("Z") ? ["0"] : []), String(inodo(f.ruta)), f.ruta + (f.borrado ? " (deleted)" : "")]);
  const cab = ["COMMAND", "PID", "USER", "  FD ", " TYPE", "DEVICE", "SIZE/OFF", ...(o.has("Z") ? ["NLINK"] : []), "NODE", "NAME"];
  const ancho = cab.map((c, i) => Math.max(c.length, ...celdas.map((f) => f[i]!.length)));
  for (const f of [cab, ...celdas]) p.sal(f.map((c, i) => (i === 0 || i === f.length - 1 ? c.padEnd(i ? 0 : ancho[0]!) : c.padStart(ancho[i]!))).join(" "));
  return 0;
};

/* ---------- kill ---------- */
const SEÑALES: Record<string, string> = { "1": "HUP", "2": "INT", "9": "KILL", "15": "TERM" };
/** Termina un proceso suelto. Los de los servicios los lleva systemd. */
function termina(p: Proceso, pid: number, señal: string): "bien" | "no existe" | "no permitido" {
  const x = procesos(p.m).find((y) => y.pid === pid);
  if (!x) return "no existe";
  if (p.usuario !== "root" && x.usuario !== p.usuario) return "no permitido";
  if (!x.suelto) throw new NoSimulado("Ese proceso es de un servicio. Se puede parar con kill, pero systemd no se entera bien de lo que pasa: para eso está systemctl, y es lo único que incluye este simulador.");
  if (!["TERM", "KILL", "INT", "HUP"].includes(señal)) throw new NoSimulado(`Este simulador no incluye la señal ${señal}: usa kill PID o kill -9 PID.`);
  p.m.sueltos = p.m.sueltos!.filter((y) => y.pid !== pid);
  suelta(p.m, `pid:${pid}`);
  return "bien";
}
function señalDe(args: string[]): string {
  const i = args.findIndex((a) => /^-./.test(a));
  if (i < 0) return "TERM";
  const [a] = args.splice(i, 1), v = a === "-s" || a === "-n" ? (args.splice(i, 1)[0] ?? "") : a!.slice(1);
  return SEÑALES[v] ?? v.toUpperCase().replace(/^SIG/, "");
}
const kill: Comando = (p) => {
  const args = [...p.args];
  if (args[0] === "-l") throw new NoSimulado("«kill -l» lista las señales, pero este simulador no lo incluye. Las que más se usan son TERM (15), la normal, y KILL (9).");
  const señal = señalDe(args), yo = p.conSudo ? "kill" : "bash: kill";
  if (!args.length) throw new NoSimulado("kill necesita saber qué proceso terminar: kill PID. El número sale en ps aux o en lsof.");
  let codigo = 0;
  for (const x of args) {
    if (!/^\d+$/.test(x)) { p.err(`${yo}: ${x}: los argumentos deben ser IDs de procesos o trabajos`); codigo = 1; continue; }
    const r = termina(p, Number(x), señal);
    if (r !== "bien") { p.err(`${yo}: (${x}) - ${r === "no existe" ? "No existe el proceso" : "Operación no permitida"}`); codigo = 1; }
  }
  return codigo;
};
const pkill: Comando = (p) => {
  const args = p.args.filter((a) => a !== "-f"), señal = señalDe(args), patron = args[0];
  if (!patron) { p.err("pkill: no se especificó un criterio de búsqueda\nPruebe «pkill --help» para más información."); return 2; }
  const hay = procesos(p.m).filter((x) => (p.args.includes("-f") ? x.orden : programa(x.orden)).includes(patron));
  let codigo = hay.length ? 0 : 1;
  for (const x of hay) if (termina(p, x.pid, señal) === "no permitido") { p.err(`pkill: no se pudo matar el pid ${x.pid}: Operación no permitida`); codigo = 1; }
  return codigo;
};

/* ---------- reiniciar el servidor ---------- */
export function reiniciaServidor(p: Proceso): never {
  reinicia(p.m);
  Object.assign(p.s, { usuario: "admin", cwd: "/home/admin", anterior: "/home/admin", pila: [] });
  throw new NoSimulado("El servidor se ha reiniciado: la conexión se ha cortado y, un minuto después, has vuelto a entrar por SSH. Solo han arrancado los servicios que estaban en «enabled».");
}
const reboot: Comando = (p) => {
  if (p.args.some((a) => !["-r", "now", "-f"].includes(a))) throw new NoSimulado("De esto, este simulador incluye «reboot» y «shutdown -r now».");
  if (p.usuario !== "root") { p.err("Call to Reboot failed: Interactive authentication required."); return 1; }
  return reiniciaServidor(p);
};
const shutdown: Comando = (p) => { if (!p.args.includes("-r")) throw new NoSimulado("Apagar el servidor te dejaría fuera: no hay nadie al lado para volver a encenderlo. Este simulador solo incluye «shutdown -r now», que lo reinicia."); return reboot(p); };

export const PROCESOS: Record<string, Comando> = { lsof, kill, pkill, reboot, shutdown };
