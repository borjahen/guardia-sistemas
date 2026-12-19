import { COMANDOS } from "./comandos";
import type { Maquina, Sesion } from "./maquina";
import { lista, normaliza, resuelve, type Nodo } from "./vfs";

export interface Completado { linea: string; candidatos: string[] }

const ACCIONES = ["status", "start", "stop", "restart", "reload", "enable", "disable", "is-active"];
const CON_PERMISO = new Set(["sudo"]);

const comun = (xs: string[]): string => xs.reduce((a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return a.slice(0, i); });
const escapa = (n: string): string => n.replace(/([\s'"\\$*?()&;|<>])/g, "\\$1");

/** Completa la última palabra, como hace bash con Tab: lo que es común y, si hay varias opciones, la lista. */
export function completa(m: Maquina, s: Sesion, linea: string): Completado {
  const palabra = /(?:\\.|[^\s|;&<>])*$/.exec(linea)![0], antes = linea.slice(0, linea.length - palabra.length);
  const orden = antes.split(/[|;]|&&/).at(-1)!.trim().split(/\s+/).filter(Boolean);
  while (orden.length && CON_PERMISO.has(orden[0]!)) orden.shift();
  const redirige = /[<>]\s*$/.test(antes);
  let opciones: string[];
  if (!orden.length && !redirige && !palabra.includes("/")) opciones = Object.keys(COMANDOS).filter((c) => c.startsWith(palabra)).sort().map((c) => `${c} `);
  else if (orden[0] === "systemctl" && orden.length === 1) opciones = ACCIONES.filter((a) => a.startsWith(palabra)).map((a) => `${a} `);
  else if ((orden[0] === "systemctl" && orden.length >= 2) || orden.at(-1) === "-u" && orden[0] === "journalctl" || orden[0] === "service") opciones = Object.keys(m.servicios).filter((u) => u.startsWith(palabra)).sort().map((u) => `${u} `);
  else opciones = rutas(m, s, palabra, orden[0] === "cd");
  if (!opciones.length) return { linea, candidatos: [] };
  if (opciones.length === 1) return { linea: antes + opciones[0], candidatos: [] };
  const c = comun(opciones);
  return c.length > palabra.length ? { linea: antes + c, candidatos: [] } : { linea, candidatos: opciones.map((o) => o.trimEnd().replace(/^.*\/(?=.)/, "")) };
}

function rutas(m: Maquina, s: Sesion, palabra: string, soloCarpetas: boolean): string[] {
  const corte = palabra.lastIndexOf("/") + 1, base = palabra.slice(0, corte), resto = palabra.slice(corte).replace(/\\(.)/g, "$1");
  const casa = m.cuentas[s.usuario]?.casa ?? "/", carpeta = normaliza(base.replace(/^~(?=\/)/, casa) || ".", s.cwd);
  const esCarpeta = (n: Nodo, nombre: string): boolean => { if (n.tipo !== "enlace") return n.tipo === "carpeta"; try { return resuelve(m, s.usuario, `${carpeta}/${nombre}`).nodo.tipo === "carpeta"; } catch { return false; } };
  try {
    return lista(m, s.usuario, carpeta)
      .filter(([n]) => n.startsWith(resto) && (resto.startsWith(".") || !n.startsWith(".")))
      .map(([n, x]) => ({ n, dir: esCarpeta(x, n) }))
      .filter((x) => !soloCarpetas || x.dir)
      .map((x) => `${base}${escapa(x.n)}${x.dir ? "/" : " "}`);
  } catch { return []; }
}

/** Ficha tocable: lo que se lee y cómo queda la línea al tocarla. */
export interface Sugerencia { rotulo: string; linea: string }

const OPCIONES: Record<string, string[]> = {
  ls: ["-l", "-la", "-lh", "-lR", "-ld"], tail: ["-n", "-n 20"], head: ["-n 20"], grep: ["-i", "-n", "-rn", "error"], journalctl: ["-u nginx", "-n 20", "--since today"],
  systemctl: ["status", "start", "restart", "reload", "enable", "--failed"], nginx: ["-t", "-T"], php: ["-l"], curl: ["-I"], dig: ["+short", "@ns1.dominios.example", "MX"], host: [], nslookup: [], hostname: ["-I"], lsof: ["+L1"], truncate: ["-s 0"], kill: [], ip: ["a", "-br a"], chown: ["-R", "www-data:www-data"], chgrp: ["-R", "www-data"],
  chmod: ["-R", "755", "644", "u+w", "g+w"], id: ["www-data", "admin"], ps: ["aux"], ss: ["-tlpn"], sort: ["-h", "-n"], wc: ["-l"], du: ["-sh", "-h --max-depth=1"], df: ["-h"], free: ["-h"], cp: ["-r", "-a"], rm: ["-r"], stat: [], find: [". ", "-type d", "-type f", "-user root", "! -user www-data"],
};
const SIN_RUTAS = new Set(["systemctl", "journalctl", "service", "id", "groups", "whoami", "ps", "pgrep", "ss", "free", "uptime", "nginx", "curl", "history", "clear", "man", "type", "which", "dig", "host", "nslookup", "hostname", "kill", "ip", "reboot"]);

/**
 * Qué puede venir ahora: comandos al principio y, después, opciones, rutas de la avería y lo que hay en la carpeta.
 * Permite resolver una avería desde el móvil casi sin teclear.
 */
export function sugerencias(m: Maquina, s: Sesion, linea: string, pedidos: readonly string[], propias: readonly string[]): Sugerencia[] {
  // Una avería pide también ideas («op:ttl»), que se abren desde la guía pero no se escriben.
  const comandos = pedidos.filter((c) => c in COMANDOS);
  const palabra = /(?:\\.|[^\s|;&<>])*$/.exec(linea)![0], antes = linea.slice(0, linea.length - palabra.length);
  const orden = antes.split(/[|;]|&&/).at(-1)!.trim().split(/\s+/).filter(Boolean);
  const conSudo = orden[0] === "sudo";
  if (conSudo) orden.shift();
  const sale: Sugerencia[] = [], vistos = new Set<string>();
  const pon = (rotulo: string, texto = rotulo): void => {
    if (!texto.startsWith(palabra) || texto === palabra || vistos.has(rotulo)) return;
    vistos.add(rotulo);
    sale.push({ rotulo, linea: antes + texto + (/[/\s]$/.test(texto) ? "" : " ") });
  };
  if (!orden.length) {
    for (const c of comandos) if (!(conSudo && (c === "sudo" || c === "cd"))) pon(c);
    return sale;
  }
  const cmd = orden[0]!, resto = orden.slice(1);
  if (cmd === "systemctl" && resto.length) { for (const u of Object.keys(m.servicios)) pon(u); return sale; }
  for (const o of OPCIONES[cmd] ?? []) if (!resto.includes(o.split(" ")[0]!)) pon(o.trim());
  if (cmd === "curl") for (const p of propias) if (p.startsWith("http")) pon(p);
  if (["dig", "host", "nslookup"].includes(cmd)) for (const p of propias) if (/^[\w-]+(\.[\w-]+)+$/.test(p) && !resto.includes(p)) pon(p);
  // Los procesos que no son de un servicio: los únicos que tiene sentido terminar a mano.
  if (cmd === "kill") for (const x of m.sueltos ?? []) pon(String(x.pid));
  if (SIN_RUTAS.has(cmd)) { if (cmd === "man") for (const c of comandos) pon(c); return sale; }
  for (const r of rutas(m, s, palabra, cmd === "cd")) pon(r.trimEnd().replace(/^.*\/(?=.)/, ""), r.trimEnd());
  if (cmd === "cd" && !palabra) pon("..");
  for (const p of propias) if (p.startsWith("/") && !(cmd === "cd" && !p.endsWith("/"))) pon(p);
  return sale.slice(0, 30);
}
