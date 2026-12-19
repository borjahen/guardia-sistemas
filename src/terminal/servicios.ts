import { analizaConfiguracion, ErrorNginx } from "./nginx";
import { apunta, fechaNginx, nuevoPid, type Maquina, type Servicio } from "./maquina";
import { existe } from "./vfs";

/** Nombre de la unidad tal como la conoce systemd («nginx» → «nginx.service»), o null si no existe. */
export function unidadDe(m: Maquina, nombre: string): string | null {
  const u = nombre.replace(/\.service$/, "");
  const alias: Record<string, string> = { sshd: "ssh", mysqld: "mysql" };
  const n = alias[u] ?? u;
  return Object.hasOwn(m.servicios, n) ? n : null;
}
export const activo = (m: Maquina, u: string): boolean => m.servicios[u]?.estado === "active";

/** Qué impide arrancar un servicio, o null si puede. nginx valida su configuración con `nginx -t` antes de arrancar. */
function impedimento(m: Maquina, u: string): string[] | null {
  if (u !== "nginx") return null;
  try { m.nginxCargado = analizaConfiguracion(m, "root"); return null; } catch (e) {
    if (!(e instanceof ErrorNginx)) throw e;
    return [e.message, "nginx: configuration file /etc/nginx/nginx.conf test failed"];
  }
}
const ARRANQUE: Record<string, string> = { nginx: "/usr/sbin/nginx -t -q -g daemon on; master_process on;" };
export const ordenPrevia = (u: string): string => ARRANQUE[u] ?? "";

const di = (m: Maquina, u: string, texto: string, prioridad = 6): void => apunta(m, u, "systemd", 1, texto, prioridad);
const titulo = (u: string, s: Servicio): string => `${u}.service - ${s.descripcion}`;

export function arranca(m: Maquina, u: string): boolean {
  const s = m.servicios[u]!;
  if (s.estado === "active") return true;
  di(m, u, `Starting ${titulo(u, s)}...`);
  const cargadoAntes = m.nginxCargado;
  const fallo = impedimento(m, u);
  if (fallo) {
    m.nginxCargado = cargadoAntes;
    const pid = nuevoPid(m);
    apunta(m, u, u, pid, `${fechaNginx(m.ahora)} [emerg] ${pid}#${pid}: ${fallo[0]}`, 3);
    apunta(m, u, u, pid, fallo[1]!, 3);
    di(m, u, `${u}.service: Control process exited, code=exited, status=1/FAILURE`, 5);
    di(m, u, `${u}.service: Failed with result 'exit-code'.`, 4);
    di(m, u, `Failed to start ${titulo(u, s)}.`, 3);
    Object.assign(s, { estado: "failed", desde: m.ahora, pidFallo: pid });
    return false;
  }
  s.pid = nuevoPid(m);
  s.procesos = s.procesos.map((p, i) => ({ ...p, pid: i ? nuevoPid(m) : s.pid }));
  Object.assign(s, { estado: "active", desde: m.ahora });
  di(m, u, `Started ${titulo(u, s)}.`);
  return true;
}

export function para(m: Maquina, u: string): void {
  const s = m.servicios[u]!;
  if (s.estado === "failed") { s.estado = "inactive"; return; }
  if (s.estado !== "active") return;
  di(m, u, `Stopping ${titulo(u, s)}...`);
  di(m, u, `${u}.service: Deactivated successfully.`);
  di(m, u, `Stopped ${titulo(u, s)}.`);
  Object.assign(s, { estado: "inactive", duracion: m.ahora - s.desde, desde: m.ahora });
}

/** Recarga sin cortar. Si la configuración está mal, el servicio sigue con la antigua. */
export function recarga(m: Maquina, u: string): boolean {
  const s = m.servicios[u]!;
  di(m, u, `Reloading ${titulo(u, s)}...`);
  const antes = m.nginxCargado, fallo = impedimento(m, u);
  if (fallo) {
    m.nginxCargado = antes;
    const pid = nuevoPid(m);
    apunta(m, u, u, pid, `${fechaNginx(m.ahora)} [emerg] ${pid}#${pid}: ${fallo[0]}`, 3);
    di(m, u, `${u}.service: Control process exited, code=exited, status=1/FAILURE`, 5);
    di(m, u, `Reload failed for ${titulo(u, s)}.`, 3);
    return false;
  }
  di(m, u, `Reloaded ${titulo(u, s)}.`);
  return true;
}

/** Puertos que atiende cada servicio activo; los de nginx salen de su configuración cargada. */
export function puertosAbiertos(m: Maquina): { puerto: number; direccion: string; nombre: string; pid: number }[] {
  return Object.entries(m.servicios).filter(([, s]) => s.estado === "active").flatMap(([u, s]) =>
    u === "nginx"
      ? [...new Set(m.nginxCargado.flatMap((x) => x.escuchas.map((e) => e.puerto)))].filter(Boolean).map((puerto) => ({ puerto, direccion: "0.0.0.0", nombre: "nginx", pid: s.pid }))
      : s.puertos.map((p) => ({ ...p, pid: s.pid })));
}

export const SOCKET_PHP = "/run/php/php8.3-fpm.sock";
export const phpEscucha = (m: Maquina, destino: string): boolean => destino === `unix:${SOCKET_PHP}` && activo(m, "php8.3-fpm") && existe(m, "root", "/run/php");
