import { analizaConfiguracion, ErrorNginx } from "./nginx";
import { apunta, fechaNginx, nuevoPid, type Maquina, type Servicio } from "./maquina";
import { borra, coloca, existe } from "./vfs";

/** Nombre de la unidad tal como la conoce systemd («nginx» → «nginx.service»), o null si no existe. */
export function unidadDe(m: Maquina, nombre: string): string | null {
  const u = nombre.replace(/\.service$/, "");
  const alias: Record<string, string> = { sshd: "ssh", mysqld: "mysql" };
  const n = alias[u] ?? u;
  return Object.hasOwn(m.servicios, n) ? n : null;
}
/** Nombre completo: «nginx.service», «ssh.socket». */
export const completo = (u: string): string => (u.endsWith(".socket") ? u : `${u}.service`);
/** Nombre del programa, como lo enseñan `systemctl status` y `pgrep`. */
export const programa = (orden: string): string => (orden === "/sbin/init" ? "systemd" : orden.startsWith("php-fpm") ? "php-fpm8.3" : orden.replace(/[ :].*$/, "").replace(/^.*\//, ""));
export const activo = (m: Maquina, u: string): boolean => m.servicios[u]?.estado === "active";

/** Qué impide arrancar un servicio, o null si puede. nginx valida su configuración con `nginx -t` antes de arrancar. */
function impedimento(m: Maquina, u: string): string[] | null {
  if (u !== "nginx") return null;
  try { m.nginxCargado = analizaConfiguracion(m, "root"); return null; } catch (e) {
    if (!(e instanceof ErrorNginx)) throw e;
    return [e.message, "nginx: configuration file /etc/nginx/nginx.conf test failed"];
  }
}
const PHP = "php8.3-fpm";
export const SOCKET_PHP = "/run/php/php8.3-fpm.sock";
export function ponSocketPhp(m: Maquina): void {
  try { coloca(m, "root", SOCKET_PHP, { tipo: "archivo", texto: "", socket: true, dueno: "www-data", grupo: "www-data", modo: 0o660, fecha: m.ahora }, m.ahora); } catch { /* sin /run/php no hay dónde crearlo */ }
}

const ARRANQUE: Record<string, string> = { nginx: "/usr/sbin/nginx -t -q -g daemon on; master_process on;" };
export const ordenPrevia = (u: string): string => ARRANQUE[u] ?? "";

const di = (m: Maquina, u: string, texto: string, prioridad = 6): void => apunta(m, u, "systemd", 1, texto, prioridad);
const titulo = (u: string, s: Servicio): string => `${completo(u)} - ${s.descripcion}`;

export function arranca(m: Maquina, u: string): boolean {
  const s = m.servicios[u]!;
  if (s.estado === "active") return true;
  if (u.endsWith(".socket")) {
    Object.assign(s, { estado: "active", desde: m.ahora });
    di(m, u, `Listening on ${titulo(u, s)}.`);
    return true;
  }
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
  if (u === PHP) ponSocketPhp(m);
  di(m, u, `Started ${titulo(u, s)}.`);
  return true;
}

export function para(m: Maquina, u: string): void {
  const s = m.servicios[u]!;
  if (s.estado === "failed") { s.estado = "inactive"; return; }
  if (s.estado !== "active") return;
  if (u.endsWith(".socket")) { Object.assign(s, { estado: "inactive", desde: m.ahora }); di(m, u, `Closed ${titulo(u, s)}.`); return; }
  if (u === PHP) try { borra(m, "root", SOCKET_PHP, m.ahora); } catch { /* ya no estaba */ }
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
  // Con SSH parado, el puerto 22 lo sigue atendiendo systemd a través de ssh.socket.
  const ssh = !activo(m, "ssh") && activo(m, "ssh.socket") ? [{ puerto: 22, direccion: "0.0.0.0", nombre: "systemd", pid: 1 }] : [];
  return ssh.concat(Object.entries(m.servicios).filter(([, s]) => s.estado === "active").flatMap(([u, s]) =>
    u === "nginx"
      ? [...new Set(m.nginxCargado.flatMap((x) => x.escuchas.map((e) => e.puerto)))].filter(Boolean).map((puerto) => ({ puerto, direccion: "0.0.0.0", nombre: "nginx", pid: s.pid }))
      : s.puertos.map((p) => ({ ...p, pid: s.pid }))));
}

export const phpEscucha = (m: Maquina, destino: string): boolean => destino === `unix:${SOCKET_PHP}` && activo(m, PHP) && existe(m, "root", SOCKET_PHP);
