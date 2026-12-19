import { IP_PUBLICA, type Maquina } from "./maquina";

/**
 * Los dominios de los clientes: lo que dice el servidor de nombres que manda en cada uno y lo que recuerda el DNS que
 * usa este servidor, que no vuelve a preguntar hasta que pasa el TTL. Todas las direcciones son de las reservadas
 * para documentación (RFC 5737) y los nombres ajenos acaban en .example (RFC 2606).
 */
export type TipoDns = "A" | "CNAME" | "MX";
export interface Registro {
  id: number;
  /** «@» es el propio dominio; «www», www.dominio. */
  nombre: string;
  tipo: TipoDns;
  valor: string;
  prioridad?: number;
  ttl: number;
}
export interface Fila { nombre: string; tipo: string; valor: string; ttl: number }
export interface Dns {
  zonas: Record<string, Registro[]>;
  cache: Record<string, { caduca: number; filas: Fila[]; existe: boolean }>;
  siguiente: number;
  /** Lo que se ha cambiado en el panel, lo último primero, para poder deshacerlo a mano. */
  cambios: string[];
}

export const NOMBRES: Record<string, string> = { "ns1.dominios.example": "192.0.2.53", "ns2.dominios.example": "192.0.2.54", "mx.correo.example": "192.0.2.25" };
/** El hosting de antes, que sigue encendido con la web vieja. */
export const ANTIGUO = "198.51.100.24";
/** systemd-resolved, el DNS local de Ubuntu. */
export const RESOLUTOR = "127.0.0.53";
const TTL_NEGATIVO = 900;

export function dnsSano(dominios: readonly string[]): Dns {
  let id = 0;
  const zona = (): Registro[] => [
    { id: ++id, nombre: "@", tipo: "A", valor: IP_PUBLICA, ttl: 3600 },
    { id: ++id, nombre: "www", tipo: "CNAME", valor: "@", ttl: 3600 },
    { id: ++id, nombre: "@", tipo: "MX", valor: "mx.correo.example", prioridad: 10, ttl: 3600 },
  ];
  const zonas = Object.fromEntries(dominios.map((d) => [d, zona()]));
  return { zonas, cache: {}, siguiente: ++id, cambios: [] };
}

export const limpiaNombre = (n: string): string => n.toLowerCase().replace(/\.$/, "");
export const zonaDe = (d: Dns, nombre: string): string | null => Object.keys(d.zonas).find((z) => nombre === z || nombre.endsWith(`.${z}`)) ?? null;
const completo = (zona: string, n: string): string => (n === "@" ? zona : n.includes(".") ? n : `${n}.${zona}`);

interface Conjunto { filas: Fila[]; existe: boolean }
/** Lo que contesta el servidor de nombres del dominio. */
function autoridad(d: Dns, nombre: string, tipo: string): Conjunto | null {
  if (NOMBRES[nombre]) return { existe: true, filas: tipo === "A" ? [{ nombre, tipo, valor: NOMBRES[nombre]!, ttl: 86400 }] : [] };
  const zona = zonaDe(d, nombre);
  if (!zona) return null;
  const todos = d.zonas[zona]!.filter((r) => completo(zona, r.nombre) === nombre);
  if (nombre === zona && tipo === "NS") return { existe: true, filas: ["ns1", "ns2"].map((n) => ({ nombre, tipo, valor: `${n}.dominios.example`, ttl: 86400 })) };
  return { existe: nombre === zona || todos.length > 0, filas: todos.filter((r) => r.tipo === tipo).map((r) => ({ nombre, tipo, ttl: r.ttl, valor: r.tipo === "CNAME" ? completo(zona, r.valor) : r.tipo === "MX" ? `${r.prioridad ?? 10} ${r.valor}` : r.valor })) };
}

export interface Consulta { estado: "NOERROR" | "NXDOMAIN"; filas: Fila[] }
/** Resuelve un nombre. Sin `directo`, contesta el DNS local con lo que tenga guardado. null: ese dominio no está aquí. */
export function consulta(m: Maquina, pide: string, tipo = "A", directo = false): Consulta | null {
  const d = m.dns!, filas: Fila[] = [];
  const conjunto = (n: string, t: string): Conjunto | null => {
    if (directo) return autoridad(d, n, t);
    const k = `${n} ${t}`, c = d.cache[k];
    if (c && c.caduca > m.ahora) { const ttl = Math.ceil((c.caduca - m.ahora) / 1000); return { existe: c.existe, filas: c.filas.map((f) => ({ ...f, ttl })) }; }
    const a = autoridad(d, n, t);
    if (a) d.cache[k] = { ...a, caduca: m.ahora + (a.filas[0]?.ttl ?? TTL_NEGATIVO) * 1000 };
    return a;
  };
  let nombre = limpiaNombre(pide);
  for (let saltos = 0; saltos < 8; saltos++) {
    const alias = tipo === "CNAME" ? null : conjunto(nombre, "CNAME");
    if (alias?.filas.length) { filas.push(...alias.filas); nombre = alias.filas[0]!.valor; continue; }
    const c = conjunto(nombre, tipo);
    if (!c) return filas.length ? { estado: "NOERROR", filas } : null;
    filas.push(...c.filas);
    return { estado: c.existe ? "NOERROR" : "NXDOMAIN", filas };
  }
  return { estado: "NOERROR", filas };
}
/** Direcciones a las que lleva un nombre. */
export const direcciones = (m: Maquina, nombre: string, directo = false): string[] => (consulta(m, nombre, "A", directo)?.filas ?? []).filter((f) => f.tipo === "A").map((f) => f.valor);

/* ---------- el panel del proveedor del dominio ---------- */
export interface Datos { nombre: string; tipo: TipoDns; valor: string; ttl: number }
const escrito = (r: Pick<Registro, "nombre" | "tipo" | "valor" | "ttl">): string => `${r.tipo} ${r.nombre} → ${r.valor} (TTL ${r.ttl})`;

/** Por qué el panel no admite un registro, o null si vale. */
export function problema(d: Dns, zona: string, x: Datos, id?: number): string | null {
  const otros = d.zonas[zona]!.filter((r) => r.id !== id && r.nombre === x.nombre), ip = /^\d+(\.\d+){3}$/.test(x.valor);
  if (!/^(@|[a-z0-9]([a-z0-9-]*[a-z0-9])?)$/.test(x.nombre)) return "El nombre es @ para el propio dominio, o una palabra como www.";
  if (x.tipo === "A" && !(ip && x.valor.split(".").every((n) => Number(n) < 256 && String(Number(n)) === n))) return "Un registro A lleva una dirección IPv4: cuatro números de 0 a 255 separados por puntos.";
  if (x.tipo !== "A" && ip) return `Un registro ${x.tipo} lleva un nombre, no una IP.`;
  if (x.tipo !== "A" && !(x.tipo === "CNAME" && x.valor === "@") && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(x.valor)) return "Escribe un nombre completo, como servidor.dominio.es.";
  if (x.tipo === "CNAME" && x.nombre === "@") return "El propio dominio no puede ser un CNAME: ahí están también el correo y los servidores de nombres.";
  if (x.tipo === "CNAME" ? otros.length : otros.some((r) => r.tipo === "CNAME")) return `${x.nombre} ya tiene otro registro, y un CNAME no puede convivir con ninguno. Borra o edita el que hay.`;
  if (otros.some((r) => r.tipo === x.tipo && r.valor === x.valor)) return "Ese registro ya existe.";
  return null;
}
export const arregla = (x: Datos): Datos => ({ ...x, nombre: limpiaNombre(x.nombre.trim()) || "@", valor: limpiaNombre(x.valor.trim()) });
/** Guarda un registro nuevo o cambiado. Devuelve el problema, si lo hay. */
export function ponRegistro(d: Dns, zona: string, datos: Datos, id?: number): string | null {
  const x = arregla(datos);
  if (x.nombre === zona) x.nombre = "@";
  if (x.nombre.endsWith(`.${zona}`)) x.nombre = x.nombre.slice(0, -zona.length - 1);
  if (x.tipo === "CNAME" && x.valor === zona) x.valor = "@";
  const mal = problema(d, zona, x, id);
  if (mal) return mal;
  const ya = d.zonas[zona]!.find((r) => r.id === id);
  if (ya) {
    const antes = escrito(ya);
    Object.assign(ya, x);
    if (escrito(ya) !== antes) d.cambios.unshift(`Cambiado: ${antes}  ⇒  ${escrito(ya)}`);
  } else {
    d.zonas[zona]!.push({ id: d.siguiente++, ...x, ...(x.tipo === "MX" ? { prioridad: 10 } : {}) });
    d.cambios.unshift(`Añadido: ${escrito(x)}`);
  }
  return null;
}
export function quitaRegistro(d: Dns, zona: string, id: number): void {
  const r = d.zonas[zona]!.find((x) => x.id === id);
  if (!r) return;
  d.zonas[zona] = d.zonas[zona]!.filter((x) => x !== r);
  d.cambios.unshift(`Borrado: ${escrito(r)}`);
}
/** Minutos que faltan para que el DNS local vuelva a preguntar por un nombre. */
export const faltan = (m: Maquina, nombre: string): number => Math.max(0, ...Object.entries(m.dns!.cache).filter(([k]) => k.startsWith(`${nombre} `)).map(([, c]) => Math.ceil((c.caduca - m.ahora) / 60e3)));
