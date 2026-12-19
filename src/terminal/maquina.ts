import { dos } from "../motor/util";
import type { Sitio } from "./nginx";
import { anexa, resuelve, type Disco } from "./vfs";
import type { Dns } from "./dns";

export interface Apunte {
  t: number;
  /** Unidad de systemd a la que pertenece. */
  unidad: string;
  programa: string;
  pid: number;
  texto: string;
  /** Prioridad de syslog: 3 error, 4 aviso, 6 información. */
  prioridad: number;
}

export interface Servicio {
  descripcion: string;
  documentacion: string[];
  estado: "active" | "inactive" | "failed";
  desde: number;
  habilitado: boolean;
  pid: number;
  /** Procesos que se ven en `ps` y en el árbol de `systemctl status` mientras está activo. */
  procesos: { pid: number; usuario: string; orden: string }[];
  puertos: { puerto: number; direccion: string; nombre: string }[];
  memoria: string;
  /** Unidad .socket que lo arranca con la primera conexión, como SSH en Ubuntu 24.04. */
  porSocket?: string;
  /** PID del último intento de arranque que falló. */
  pidFallo?: number;
  duracion?: number;
}

/** Estado completo del servidor simulado. Es JSON puro: se guarda y se recupera tal cual. */
export interface Maquina extends Disco {
  nombre: string;
  ahora: number;
  arranque: number;
  siguientePid: number;
  peticiones: number;
  servicios: Record<string, Servicio>;
  journal: Apunte[];
  /** Configuración que nginx tiene cargada: la del último arranque o recarga, no la que hay en el disco. */
  nginxCargado: Sitio[];
  /** Procesos que no son de ningún servicio, como los que alguien deja en marcha. */
  sueltos?: { pid: number; usuario: string; orden: string; desde: number }[];
  /** Registros de los dominios y lo que recuerda de ellos el DNS que usa este servidor. */
  dns?: Dns;
  /** Raíz de cada WordPress → tema activo, que en realidad se guarda en su base de datos. */
  temas: Record<string, string>;
}

/** Estado de la shell del jugador. */
export interface Sesion {
  usuario: string;
  cwd: string;
  anterior: string;
  salida: number;
  historial: string[];
  /** Usuarios a los que se vuelve con `exit` tras un `sudo -i`. */
  pila: { usuario: string; cwd: string }[];
}

export const nuevaSesion = (usuario = "admin", cwd = "/home/admin"): Sesion => ({ usuario, cwd, anterior: cwd, salida: 0, historial: [], pila: [] });

export const nuevoPid = (m: Maquina): number => (m.siguientePid += 3);
export const pasaTiempo = (m: Maquina, segundos: number): void => void (m.ahora += segundos * 1000);

/* ---------- fechas, en UTC como suele estar un servidor ---------- */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DIAS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

const dia = (d: Date): string => `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}`;
const hora = (d: Date): string => `${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:${dos(d.getUTCSeconds())}`;

/** 18-Dec-2026 10:12:01 UTC, como la escribe PHP en sus registros */
export const fechaPhp = (t: number): string => { const d = new Date(t); return `${dos(d.getUTCDate())}-${MESES_EN[d.getUTCMonth()]}-${d.getUTCFullYear()} ${hora(d)} UTC`; };
/** Fri Dec 18 10:12:01 UTC 2026, como la escribe dig */
export const fechaDig = (t: number): string => { const d = new Date(t); return `${DIAS_EN[d.getUTCDay()]} ${MESES_EN[d.getUTCMonth()]} ${dos(d.getUTCDate())} ${hora(d)} UTC ${d.getUTCFullYear()}`; };
/** dic 18 10:12:01 */
export const fechaJournal = (t: number): string => { const d = new Date(t); return `${MESES[d.getUTCMonth()]} ${dos(d.getUTCDate())} ${hora(d)}`; };
/** dic 18 10:12, o dic 18  2025 si es de otro año */
export function fechaLs(t: number, ahora: number): string {
  const d = new Date(t), dd = String(d.getUTCDate()).padStart(2);
  return Math.abs(ahora - t) > 180 * 86400e3 ? `${MESES[d.getUTCMonth()]} ${dd}  ${d.getUTCFullYear()}` : `${MESES[d.getUTCMonth()]} ${dd} ${hora(d).slice(0, 5)}`;
}
/** Fri 2026-12-18 10:12:01 UTC */
export const fechaSystemd = (t: number): string => { const d = new Date(t); return `${DIAS_EN[d.getUTCDay()]} ${dia(d)} ${hora(d)} UTC`; };
/** 2026/12/18 10:12:01 */
export const fechaNginx = (t: number): string => { const d = new Date(t); return `${dia(d).replaceAll("-", "/")} ${hora(d)}`; };
/** 18/Dec/2026:10:12:01 +0000 */
export const fechaAcceso = (t: number): string => { const d = new Date(t); return `${dos(d.getUTCDate())}/${MESES_EN[d.getUTCMonth()]}/${d.getUTCFullYear()}:${hora(d)} +0000`; };
/** Fri, 18 Dec 2026 10:12:01 GMT */
export const fechaHttp = (t: number): string => { const d = new Date(t); return `${DIAS_EN[d.getUTCDay()]}, ${dos(d.getUTCDate())} ${MESES_EN[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hora(d)} GMT`; };
/** vie 18 dic 2026 10:12:01 UTC */
export const fechaDate = (t: number): string => { const d = new Date(t); return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()} ${hora(d)} UTC`; };
export const fechaStat = (t: number): string => { const d = new Date(t); return `${dia(d)} ${hora(d)}.000000000 +0000`; };
export const horaReloj = (t: number): string => hora(new Date(t));
export const anyoMes = (t: number): string => { const d = new Date(t); return `${d.getUTCFullYear()}/${dos(d.getUTCMonth() + 1)}`; };

/** 12min, 2h 5min, 3 days: como lo abrevia systemd. */
export function haceCuanto(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d >= 2) return `${d} days ago`;
  if (d) return `1 day ${h % 24}h ago`;
  if (h) return `${h}h ${m % 60}min ago`;
  if (m) return `${m}min${m < 10 && s % 60 ? ` ${s % 60}s` : ""} ago`;
  return `${s}s ago`;
}

/* ---------- registros ---------- */
/** Apunta en el journal y, como hace rsyslog en Ubuntu, también en /var/log/syslog. */
export function apunta(m: Maquina, unidad: string, programa: string, pid: number, texto: string, prioridad = 6, t = m.ahora): void {
  m.journal.push({ t, unidad, programa, pid, texto, prioridad });
  anota(m, "/var/log/syslog", `${new Date(t).toISOString().replace("Z", "000+00:00")} ${m.nombre} ${programa}[${pid}]: ${texto}\n`, "syslog", "syslog");
}
/**
 * Añade una línea a un registro que un servicio tiene abierto. Escribe en el archivo que abrió, aunque lo hayan movido
 * o borrado después. Si no queda sitio para su usuario, la línea se pierde, como pasa de verdad.
 */
export function anota(m: Maquina, ruta: string, linea: string, quien = "nginx", usuario = "www-data"): void {
  const suyo = (a: { quien: string; como: string }): boolean => a.quien === quien && a.como === ruta;
  const borrado = m.borrados?.find((b) => b.por.some(suyo));
  if (borrado) { anexa(m, usuario, borrado.nodo, linea, m.ahora); return; }
  try {
    const n = resuelve(m, "root", m.abiertos?.find(suyo)?.ruta ?? ruta).nodo;
    if (n.tipo !== "archivo") return;
    anexa(m, usuario, n, linea, m.ahora);
    // De un registro muy largo solo se guarda el final, para que la partida quepa en el navegador.
    if (n.texto.length > 400_000) { const corte = n.texto.indexOf("\n", n.texto.length - 200_000) + 1; n.oculto = (n.oculto ?? 0) + new TextEncoder().encode(n.texto.slice(0, corte)).length; n.texto = n.texto.slice(corte); }
  } catch { /* el registro ya no está */ }
}

/** La de las tres bases de datos, que es inventada. */
export const CLAVE_BD = "simulada-no-es-real";

/* ---------- direcciones del servidor ---------- */
export const IP_PUBLICA = "203.0.113.20", IP_PRIVADA = "10.0.0.5";
