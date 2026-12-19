import { FICHAS } from "../../contenido/fichas";
import { EN_LINUX, UNIDADES_EN_LINUX } from "../conocidos";
import { fechaDate, fechaJournal, fechaNginx, fechaSystemd, haceCuanto, horaReloj, IP_PRIVADA, IP_PUBLICA, nuevoPid, type Apunte, type Maquina } from "../maquina";
import { analizaConfiguracion, ErrorNginx } from "../nginx";
import { diceError, revisaPhp } from "../php";
import { NoSimulado, opciones, type Comando, type Proceso } from "../proceso";
import { activo, arranca, completo, ordenPrevia, para, programa, puertosAbiertos, recarga, unidadDe } from "../servicios";
import { ErrorFs, lee, libre, real, resuelve, usado } from "../vfs";
import { COMANDOS } from "./index";
import { legible, ruta } from "./archivos";
import { procesos, reiniciaServidor } from "./procesos";

/* ---------- systemctl ---------- */
const esRoot = (p: Proceso): boolean => p.usuario === "root";
const puedeLeerJournal = (p: Proceso): boolean => esRoot(p) || p.m.cuentas[p.usuario]!.grupos.some((g) => g === "adm" || g === "systemd-journal");
export const lineaJournal = (m: Maquina, a: Apunte): string => `${fechaJournal(a.t)} ${m.nombre} ${a.programa}[${a.pid}]: ${a.texto}`;

function estado(p: Proceso, u: string, lineas: number): number {
  const s = p.m.servicios[u]!, m = p.m, vivo = s.estado === "active";
  const marca = vivo ? "●" : s.estado === "failed" ? "×" : "○";
  const socket = u.endsWith(".socket");
  const l = [`${marca} ${completo(u)} - ${s.descripcion}`, `     Loaded: loaded (/usr/lib/systemd/system/${completo(u)}; ${s.habilitado ? "enabled" : "disabled"}; preset: enabled)`];
  // Si no ha arrancado desde que se encendió el servidor, no hay fecha que dar.
  const hace = s.desde ? ` since ${fechaSystemd(s.desde)}; ${haceCuanto(m.ahora - s.desde)}` : "";
  l.push(`     Active: ${vivo ? "active (running)" : s.estado === "failed" ? "failed (Result: exit-code)" : "inactive (dead)"}${hace}`);
  if (socket) l.push(`   Triggers: ● ${completo(u.replace(".socket", ""))}`, "     Listen: 0.0.0.0:22 (Stream)", "             [::]:22 (Stream)");
  if (s.porSocket) l.push(`TriggeredBy: ${activo(m, s.porSocket) ? "●" : "○"} ${s.porSocket}`);
  s.documentacion.forEach((d, i) => l.push(`${i ? "             " : "       Docs: "}${d}`));
  if (s.estado === "failed") l.push(`    Process: ${s.pidFallo} ExecStartPre=${ordenPrevia(u)} (code=exited, status=1/FAILURE)`, "        CPU: 12ms");
  if (vivo && !socket) {
    l.push(`   Main PID: ${s.pid} (${programa(s.procesos[0]?.orden ?? u)})`, `      Tasks: ${s.procesos.length} (limit: 4558)`, `     Memory: ${s.memoria} (peak: ${s.memoria})`, "        CPU: 1.204s", `     CGroup: /system.slice/${completo(u)}`);
    s.procesos.forEach((x, i) => l.push(`             ${i === s.procesos.length - 1 ? "└" : "├"}─${x.pid} ${JSON.stringify(x.orden).replace(/^"|"$/g, /:/.test(x.orden) ? '"' : "")}`));
  }
  p.sal(l.join("\n"));
  if (puedeLeerJournal(p)) {
    // Solo lo apuntado desde que se encendió el servidor.
    const j = m.journal.filter((a) => a.unidad === u && a.t >= m.arranque).slice(lineas ? -lineas : Infinity);
    if (j.length) p.sal(`\n${j.map((a) => lineaJournal(m, a)).join("\n")}`);
  } else p.sal("\nWarning: some journal files were not opened due to insufficient permissions.");
  return vivo ? 0 : 3;
}

/** systemd añade .service si no se dice el tipo de unidad. */
const conSufijo = (x: string): string => (/\.(service|socket|timer|target|mount|path|slice)$/.test(x) ? x : `${x}.service`);
/** Un servicio de cualquier Ubuntu que aquí no está: se dice, en vez de responder que no existe. */
function siExiste(m: Maquina, x: string): void {
  const u = x.replace(/\.(service|socket|timer)$/, "");
  if (!unidadDe(m, x) && UNIDADES_EN_LINUX.has(u)) throw new NoSimulado(`El servicio «${u}» existe en Linux, pero este simulador no lo incluye.`);
}
const CAMBIAN = new Set(["start", "stop", "restart", "reload", "enable", "disable", "try-restart", "reload-or-restart", "reset-failed", "daemon-reload"]);
const systemctl: Comando = (p) => {
  const { o, resto } = opciones("systemctl", p.args, "ln:qa", { "--no-pager": "P", "--lines": "n", "--full": "l", "--quiet": "q", "--now": "N", "--failed": "F", "--type": "T:", "--all": "a", "--state": "S" });
  if (o.has("F")) return enumera(p, (s) => s.estado === "failed");
  if (o.has("S")) throw new NoSimulado("Este simulador no incluye --state de systemctl: usa systemctl --failed.");
  const [accion = "list-units", ...us] = resto, m = p.m;
  us.forEach((x) => siExiste(m, x));
  if (accion === "list-units") return enumera(p, (s) => s.estado !== "inactive" || o.has("a"));
  if (["status", "is-active", "is-enabled", "is-failed", "cat", "show"].includes(accion)) {
    if (accion === "cat" || accion === "show") throw new NoSimulado(`«systemctl ${accion}» existe en Linux, pero este simulador no lo incluye. Prueba con systemctl status.`);
    if (!us.length) { if (accion === "status") throw new NoSimulado("systemctl status sin nombre enseña todo el sistema; aquí, dile qué servicio: systemctl status nginx."); p.err("Too few arguments."); return 1; }
    let codigo = 0;
    const lineas = Number(o.get("n") ?? 10), sal = (t: string): void => { if (!o.has("q")) p.sal(t); };
    us.forEach((x, i) => {
      const u = unidadDe(m, x);
      if (accion === "status") {
        if (i) p.sal("");
        if (!u) { p.err(`Unit ${conSufijo(x)} could not be found.`); codigo = 4; } else codigo = estado(p, u, lineas) || codigo;
      } else if (accion === "is-enabled") {
        if (!u) { p.err(`Failed to get unit file state for ${x}.service: No such file or directory`); codigo = 1; } else { sal(m.servicios[u]!.habilitado ? "enabled" : "disabled"); if (!m.servicios[u]!.habilitado) codigo = 1; }
      } else { const e = u ? m.servicios[u]!.estado : "inactive"; sal(e); if (accion === "is-failed" ? e !== "failed" : e !== "active") codigo = accion === "is-failed" ? 1 : 3; }
    });
    return codigo;
  }
  if (accion === "reboot") { if (!esRoot(p)) { p.err("Call to Reboot failed: Interactive authentication required."); return 1; } return reiniciaServidor(p); }
  if (!CAMBIAN.has(accion)) {
    if (["kill", "mask", "unmask", "edit", "list-unit-files", "list-dependencies", "poweroff", "isolate", "set-property", "list-timers", "list-sockets", "halt", "suspend"].includes(accion)) throw new NoSimulado(`«systemctl ${accion}» existe en Linux, pero este simulador no lo incluye.`);
    p.err(`Unknown command verb '${accion}'.`);
    return 1;
  }
  if (accion === "daemon-reload" || (accion === "reset-failed" && !us.length)) { if (!esRoot(p)) return sinPermiso(p, "reload daemon", ""); if (accion === "reset-failed") for (const s of Object.values(m.servicios)) if (s.estado === "failed") s.estado = "inactive"; return 0; }
  if (!us.length) { p.err("Too few arguments."); return 1; }
  if (!esRoot(p)) return sinPermiso(p, accion, us[0]!);
  let codigo = 0;
  for (const x of us) {
    const u = unidadDe(m, x), n = u ? completo(u) : conSufijo(x);
    if (!u) { p.err(accion === "enable" || accion === "disable" ? `Failed to ${accion} unit: Unit file ${n} does not exist.` : `Failed to ${accion} ${n}: Unit ${n} not found.`); codigo = 5; continue; }
    const s = m.servicios[u]!;
    const fallo = (que = "Job"): void => { p.err(`${que} for ${n} failed because the control process exited with error code.\nSee "systemctl status ${n}" and "journalctl -xeu ${n}" for details.`); codigo = 1; };
    if (accion === "enable" || accion === "disable") {
      const cambia = s.habilitado !== (accion === "enable");
      p.err(`Synchronizing state of ${n} with SysV service script with /usr/lib/systemd/systemd-sysv-install.\nExecuting: /usr/lib/systemd/systemd-sysv-install ${accion} ${u}`);
      if (cambia) p.err(accion === "enable" ? `Created symlink /etc/systemd/system/multi-user.target.wants/${n} → /usr/lib/systemd/system/${n}.` : `Removed "/etc/systemd/system/multi-user.target.wants/${n}".`);
      s.habilitado = accion === "enable";
      if (o.has("N")) { if (accion === "enable") { if (!arranca(m, u)) fallo(); } else para(m, u); }
    } else if (accion === "reset-failed") { if (s.estado === "failed") s.estado = "inactive"; }
    else if (accion === "stop") {
      para(m, u);
      if (s.porSocket && activo(m, s.porSocket)) p.err(`Stopping '${n}', but its triggering units are still active:\n${s.porSocket}`);
    }
    else if (accion === "start") { if (!arranca(m, u)) fallo(); }
    else if (accion === "reload") {
      if (u === "mysql" || u === "cron") { p.err(`Failed to reload ${n}: Job type reload is not applicable for unit ${n}.`); codigo = 1; } else if (s.estado !== "active") { p.err(`${n} is not active, cannot reload.`); codigo = 1; } else if (!recarga(m, u)) fallo();
    } else if (accion === "reload-or-restart" && s.estado === "active") { if (!recarga(m, u)) fallo(); }
    else if (accion !== "try-restart" || s.estado === "active") { para(m, u); if (!arranca(m, u)) fallo(); }
  }
  return codigo;
};
function sinPermiso(p: Proceso, accion: string, x: string): number {
  const n = x && conSufijo(x);
  p.err(`Failed to ${accion}${n ? ` ${n}` : ""}: Interactive authentication required.${n ? `\nSee system logs and 'systemctl status ${n}' for details.` : ""}`);
  return 1;
}
function enumera(p: Proceso, cual: (s: Maquina["servicios"][string]) => boolean): number {
  const filas = Object.entries(p.m.servicios).filter(([, s]) => cual(s)).sort(([a], [b]) => a.localeCompare(b));
  const w = Math.max(4, ...filas.map(([u]) => u.length + 8)), cab = (t: string): string => t.padEnd(w);
  p.sal(`  ${cab("UNIT")} LOAD   ACTIVE   SUB     DESCRIPTION`);
  for (const [u, s] of filas) p.sal(`${s.estado === "failed" ? "●" : " "} ${cab(completo(u))} loaded ${s.estado.padEnd(8)} ${{ active: "running", inactive: "dead   ", failed: "failed " }[s.estado]} ${s.descripcion}`);
  p.sal(`\n${filas.length ? "Legend: LOAD   → Reflects whether the unit definition was properly loaded.\n        ACTIVE → The high-level unit activation state, i.e. generalization of SUB.\n        SUB    → The low-level unit activation state, values depend on unit type.\n\n" : ""}${filas.length} loaded units listed.`);
  return 0;
}

const service: Comando = (p) => {
  const [u, accion] = p.args;
  if (!u || !accion) { p.err("Usage: service < option > | --status-all | [ service_name [ command | --full-restart ] ]"); return 1; }
  siExiste(p.m, u);
  if (!unidadDe(p.m, u)) { p.err(`${u}: unrecognized service`); return 1; }
  return systemctl({ ...p, args: [accion, u] }) ?? 0;
};

/* ---------- journalctl ---------- */
function momento(p: Proceso, v: string): number | null {
  const dia = p.m.ahora - (p.m.ahora % 86400e3), rel = v.match(/^-?(\d+)\s*(s|sec|second|m|min|minute|h|hour|d|day)s?(?: ago)?$/);
  if (v === "today") return dia;
  if (v === "yesterday") return dia - 86400e3;
  if (v === "now") return p.m.ahora;
  if (rel) return p.m.ahora - Number(rel[1]) * { s: 1e3, m: 60e3, h: 3600e3, d: 86400e3 }[rel[2]![0] as "s" | "m" | "h" | "d"];
  const f = v.match(/^(?:(\d{4}-\d{2}-\d{2})(?: |$))?(?:(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!f || (!f[1] && !f[2])) return null;
  return (f[1] ? Date.parse(`${f[1]}T00:00:00Z`) : dia) + (Number(f[2] ?? 0) * 3600 + Number(f[3] ?? 0) * 60 + Number(f[4] ?? 0)) * 1000;
}
const journalctl: Comando = (p) => {
  const { o, resto } = opciones("journalctl", p.args, "u:n:p:xefrbqS:U:", { "--unit": "u", "--lines": "n", "--priority": "p", "--catalog": "x", "--pager-end": "e", "--follow": "f", "--reverse": "r", "--boot": "b", "--no-pager": "N", "--since": "S", "--until": "U" });
  if (resto.length && !(o.has("b") && resto[0] === "0")) { p.err(`Failed to add match '${resto[0]}': Invalid argument`); return 1; }
  if (!puedeLeerJournal(p)) { p.err("No journal files were opened due to insufficient permissions."); return 1; }
  let j = [...p.m.journal];
  if (o.has("u")) siExiste(p.m, o.get("u")!);
  if (o.has("u")) { const u = unidadDe(p.m, o.get("u")!); j = j.filter((a) => a.unidad === u); }
  if (o.has("b")) j = j.filter((a) => a.t >= p.m.arranque);
  for (const [k, cmp] of [["S", (a: Apunte, t: number) => a.t >= t], ["U", (a: Apunte, t: number) => a.t <= t]] as const) {
    if (!o.has(k)) continue;
    const t = momento(p, o.get(k)!);
    if (t === null) { p.err(`Failed to parse timestamp: ${o.get(k)}`); return 1; }
    j = j.filter((a) => cmp(a, t));
  }
  if (o.has("p")) {
    const niveles = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"], v = o.get("p")!, n = /^\d$/.test(v) ? Number(v) : niveles.indexOf(v === "error" ? "err" : v);
    if (n < 0) { p.err(`Unknown log level ${v}`); return 1; }
    j = j.filter((a) => a.prioridad <= n);
  }
  if (o.has("n") || o.has("f")) {
    const v = o.get("n") ?? "10";
    if (v !== "all" && !/^\d+$/.test(v)) { p.err(`Failed to parse lines '${v}'`); return 1; }
    if (v !== "all") j = Number(v) ? j.slice(-Number(v)) : [];
  }
  if (o.has("r")) j.reverse();
  p.sal(j.length ? j.map((a) => lineaJournal(p.m, a)).join("\n") : "-- No entries --");
  if (o.has("f")) throw new NoSimulado("En un servidor real, journalctl -f se quedaría esperando líneas nuevas hasta que pulsaras Ctrl+C. Aquí enseña las últimas y termina.");
  return 0;
};

/* ---------- nginx y php ---------- */
const nginx: Comando = (p) => {
  const { o, resto } = opciones("nginx", p.args, "tTvVqhs:c:g:");
  if (o.has("V")) throw new NoSimulado("nginx -V enseña también con qué opciones se compiló, y este simulador no lo incluye. Para la versión, usa nginx -v.");
  if (o.has("v")) { p.err("nginx version: nginx/1.24.0 (Ubuntu)"); return 0; }
  if (o.has("c") || o.has("g") || o.has("h") || resto.length) throw new NoSimulado("Este simulador solo incluye nginx -t, -T, -v y -s reload.");
  if (!p.args.length) throw new NoSimulado("Arrancar nginx a mano es posible en Linux, pero en Ubuntu se hace con systemctl, para que systemd sepa que está en marcha. El simulador solo incluye esa forma.");
  const pid = nuevoPid(p.m), emerg = (texto: string, grado = "emerg"): void => { p.err(`${fechaNginx(p.m.ahora)} [${grado}] ${pid}#${pid}: ${texto}`); };
  if (!esRoot(p)) {
    emerg('the "user" directive makes sense only if the master process runs with super-user privileges, ignored in /etc/nginx/nginx.conf:1', "warn");
  }
  let mal: string | null = null;
  const leidos: { ruta: string; texto: string }[] = [];
  try { analizaConfiguracion(p.m, p.usuario, leidos); } catch (e) { if (!(e instanceof ErrorNginx)) throw e; mal = e.message; }
  if (o.has("s")) {
    const orden = o.get("s")!;
    if (!["reload", "stop", "quit", "reopen"].includes(orden)) { p.err(`nginx: invalid option: "-s ${orden}"`); return 1; }
    if (mal) { emerg(mal); return 1; }
    if (!activo(p.m, "nginx")) { p.err('nginx: [error] open() "/run/nginx.pid" failed (2: No such file or directory)'); return 1; }
    if (!esRoot(p)) { emerg('open() "/run/nginx.pid" failed (13: Permission denied)'); return 1; }
    if (orden === "reload") recarga(p.m, "nginx"); else if (orden !== "reopen") para(p.m, "nginx");
    return 0;
  }
  if (mal) { emerg(mal); p.err("nginx: configuration file /etc/nginx/nginx.conf test failed"); return 1; }
  if (!esRoot(p)) { p.err("nginx: the configuration file /etc/nginx/nginx.conf syntax is ok"); emerg('open() "/run/nginx.pid" failed (13: Permission denied)'); p.err("nginx: configuration file /etc/nginx/nginx.conf test failed"); return 1; }
  if (!o.has("q")) p.err("nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful");
  if (o.has("T")) for (const f of leidos) p.sal(`# configuration file ${f.ruta}:\n${f.texto}`);
  return 0;
};

const php: Comando = (p) => {
  const { o, resto } = opciones("php", p.args, "lvmi", { "--version": "v", "--syntax-check": "l" });
  if (o.has("v")) { p.sal("PHP 8.3.6 (cli) (built: Jul 14 2026 18:30:55) (NTS)\nCopyright (c) The PHP Group\nZend Engine v4.3.6, Copyright (c) Zend Technologies\n    with Zend OPcache v8.3.6, Copyright (c), by Zend Technologies"); return 0; }
  if (!o.has("l")) throw new NoSimulado("Ejecutar código PHP existe en Linux, pero este simulador solo incluye php -l ARCHIVO, que revisa la sintaxis sin ejecutar nada.");
  if (!resto.length) throw new NoSimulado("php -l sin archivo se queda esperando a que escribas el código. Dile qué archivo revisar.");
  let codigo = 0;
  for (const x of resto) {
    let t: string;
    try { t = lee(p.m, p.usuario, ruta(p, x)); } catch (e) { if (!(e instanceof ErrorFs)) throw e; p.err(`Could not open input file: ${x}`); codigo = 1; continue; }
    const e = revisaPhp(t);
    if (!e) { p.sal(`No syntax errors detected in ${x}`); continue; }
    const [clase, mensaje] = diceError(e, x);
    p.err(`PHP ${clase}:  ${mensaje}`);
    p.sal(`Errors parsing ${x}`);
    codigo = 255;
  }
  return codigo;
};

/* ---------- procesos y recursos ---------- */
/** ps enseña la hora si el proceso es de hoy y el día si es de antes: 10:13 o dic06. */
const inicio = (m: Maquina, t: number): string => (m.ahora - t < 86400e3 ? horaReloj(t).slice(0, 5) : fechaJournal(t).slice(0, 6).replace(" ", ""));
const ps: Comando = (p) => {
  const a = p.args.join(" ").replace(/^-/, "");
  if (!a) { p.sal(`    PID TTY          TIME CMD\n   2231 pts/0    00:00:00 bash\n${String(nuevoPid(p.m)).padStart(7)} pts/0    00:00:00 ps`); return 0; }
  if (a === "ef" || a === "eF") {
    p.sal("UID          PID    PPID  C STIME TTY          TIME CMD");
    for (const x of procesos(p.m)) p.sal(`${x.usuario.padEnd(8)} ${String(x.pid).padStart(7)} ${String(x.pid === 1 ? 0 : 1).padStart(7)}  0 ${inicio(p.m, x.desde)} ?        00:00:01 ${x.orden}`);
    return 0;
  }
  if (a !== "aux" && a !== "auxf" && a !== "ax") throw new NoSimulado("De ps, este simulador incluye «ps aux» y «ps -ef», que son los que más se usan.");
  p.sal("USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND");
  for (const x of procesos(p.m)) p.sal(`${x.usuario.padEnd(8)} ${String(x.pid).padStart(7)}  0.0  0.3 ${String(55000 + (x.pid % 97) * 310).padStart(6)} ${String(5100 + (x.pid % 83) * 60).padStart(5)} ?        Ss   ${inicio(p.m, x.desde)}   0:01 ${x.orden}`);
  return 0;
};
const pgrep: Comando = (p) => {
  const { o, resto } = opciones("pgrep", p.args, "alf");
  if (!resto.length) { p.err("pgrep: no matching criteria specified\nTry `pgrep --help' for more information."); return 2; }
  // Sin -f solo mira el nombre del programa, no sus argumentos.
  const hay = procesos(p.m).filter((x) => (o.has("f") ? x.orden : programa(x.orden)).includes(resto[0]!));
  for (const x of hay) p.sal(o.has("a") ? `${x.pid} ${x.orden}` : o.has("l") ? `${x.pid} ${programa(x.orden)}` : String(x.pid));
  return hay.length ? 0 : 1;
};
const ss: Comando = (p) => {
  const { o } = opciones("ss", p.args, "tulpnaH4");
  if (!o.has("l")) throw new NoSimulado("De ss, este simulador incluye los puertos en escucha: ss -tlpn o ss -tulpn.");
  const udp = o.has("u"), conTipo = udp && o.has("t");
  // En este servidor nadie escucha por UDP: pedir solo UDP da la cabecera y nada más.
  const abiertos = udp && !o.has("t") ? [] : puertosAbiertos(p.m);
  p.sal(`${conTipo ? "Netid " : ""}State   Recv-Q  Send-Q   Local Address:Port    Peer Address:Port  Process`);
  for (const x of abiertos.sort((a, b) => a.puerto - b.puerto)) p.sal(`${conTipo ? "tcp   " : ""}LISTEN  0       511     ${`${x.direccion}:${x.puerto}`.padStart(19)}          0.0.0.0:*    ${o.has("p") && esRoot(p) ? `  users:(("${x.nombre}",pid=${x.pid},fd=6))` : ""}`);
  return 0;
};
const lista1 = (p: Proceso, r: string): void => void resuelve(p.m, p.usuario, r);
const df: Comando = (p) => {
  const { o, resto } = opciones("df", p.args, "hTi", { "--human-readable": "h", "--inodes": "i", "--print-type": "T" });
  if (o.has("i") || o.has("T")) throw new NoSimulado("De df, este simulador incluye df y df -h.");
  const total = p.m.disco!.total, gasta = usado(p.m), queda = libre(p.m, "admin"), fila = (de: string, t: number, u: number, d: number, en: string): string => {
    const uso = `${Math.ceil((u / (u + d)) * 100)}%`, t2 = (k: number): string => (k ? legible(k * 1024) : "0");
    return o.has("h") ? `${de.padEnd(14)} ${t2(t).padStart(6)} ${t2(u).padStart(6)} ${t2(d).padStart(5)} ${uso.padStart(4)} ${en}` : `${de.padEnd(14)} ${String(t).padStart(13)} ${String(u).padStart(8)} ${String(d).padStart(11)} ${uso.padStart(4)} ${en}`;
  };
  const filas: Record<string, string> = { "/": fila("/dev/sda1", total, gasta, queda, "/"), "/run": fila("tmpfs", 401_408, 1126, 400_282, "/run") };
  let codigo = 0;
  const quiere = new Set<string>();
  for (const x of resto) try { const r = real(p.m, p.usuario, ruta(p, x)); lista1(p, r); quiere.add(/^\/run(\/|$)/.test(r) ? "/run" : "/"); } catch (e) { if (!(e instanceof ErrorFs)) throw e; p.err(`df: ${x}: ${e.message}`); codigo = 1; }
  if (resto.length && !quiere.size) return 1;
  p.sal([o.has("h") ? "S.ficheros     Tamaño Usados  Disp Uso% Montado en" : "S.ficheros     bloques de 1K   Usados Disponibles Uso% Montado en", ...Object.entries(filas).filter(([k]) => !resto.length || quiere.has(k)).map(([, f]) => f)].join("\n"));
  return codigo;
};
const free: Comando = (p) => {
  const { o } = opciones("free", p.args, "hm", { "--human": "h", "--mega": "m" });
  const cab = "               total       usado       libre  compartido   búf/caché  disponible";
  p.sal(o.has("h") ? `${cab}\nMem:           3,8Gi       1,2Gi       910Mi        42Mi       1,9Gi       2,6Gi\nInter:         2,0Gi          0B       2,0Gi` : o.has("m") ? `${cab}\nMem:            3915        1228         910          42        1946        2686\nInter:          2047           0        2047` : `${cab}\nMem:         4008960     1257472      931840       43008     1992704     2751488\nInter:       2097148           0     2097148`);
  return 0;
};
const uptime: Comando = (p) => { const d = Math.floor((p.m.ahora - p.m.arranque) / 1000); p.sal(` ${horaReloj(p.m.ahora)} up ${Math.floor(d / 86400)} days, ${String(Math.floor(d / 3600) % 24).padStart(2)}:${String(Math.floor(d / 60) % 60).padStart(2, "0")},  1 user,  load average: 0,08, 0,11, 0,09`); };

/* ---------- ayuda y shell ---------- */
/** Órdenes que son parte de bash y no tienen un programa en el disco. echo y pwd tienen las dos cosas. */
const SOLO_BASH = new Set((": . alias bg bind break builtin caller cd command compgen complete compopt continue coproc declare dirs disown enable eval exec exit export fc fg function getopts hash help history jobs let local logout mapfile popd pushd read readarray readonly return set shift shopt source suspend times trap type typeset ulimit umask unalias unset wait").split(" "));
const INTERNOS = new Set([...SOLO_BASH, "echo", "pwd", "true", "false", "test", "[", "printf", "kill"]);
const dondeEsta = (c: string): string => `${["nginx", "reboot", "shutdown"].includes(c) ? "/usr/sbin" : "/usr/bin"}/${c}`;
const which: Comando = (p) => {
  let codigo = 0;
  for (const x of p.args.filter((a) => !a.startsWith("-"))) if (SOLO_BASH.has(x) || x === "ll") codigo = 1; else if (COMANDOS[x]) p.sal(dondeEsta(x)); else if (EN_LINUX.has(x)) throw new NoSimulado(`«${x}» existe en Linux, pero este simulador no lo incluye.`); else codigo = 1;
  return codigo;
};
const type: Comando = (p) => {
  let codigo = 0;
  for (const x of p.args) if (INTERNOS.has(x)) p.sal(`${x} es una orden interna del intérprete de ordenes`); else if (x === "ll") p.sal("ll es un alias de «ls -alF»"); else if (COMANDOS[x]) p.sal(`${x} es ${dondeEsta(x)}`); else if (EN_LINUX.has(x)) throw new NoSimulado(`«${x}» existe en Linux, pero este simulador no lo incluye.`); else { p.err(`bash: type: ${x}: no se encontró`); codigo = 1; }
  return codigo;
};
const man: Comando = (p) => {
  const x = p.args.filter((a) => !/^\d$/.test(a)).at(-1);
  if (!x) { p.err("¿Qué página de manual desea?\nPor ejemplo, pruebe 'man man'."); return 1; }
  if (x.startsWith("-") || p.args.some((a) => a.startsWith("-"))) throw new NoSimulado("De man, este simulador incluye «man COMANDO».");
  const f = FICHAS[x]?.area === "lx" ? x : null;
  if (!f) { if (COMANDOS[x] || EN_LINUX.has(x)) throw new NoSimulado(`«${x}» tiene manual en Linux, pero este simulador no lo incluye.`); p.err(`No existe entrada de manual para ${x}`); return 16; }
  p.efecto({ tipo: "manual", ficha: f });
  return 0;
};
const history: Comando = (p) => { p.s.historial.forEach((l, i) => p.sal(`${String(i + 1).padStart(5)}  ${l}`)); };
const hostname: Comando = (p) => {
  if (p.args[0] === "-I" && p.args.length === 1) { p.sal(`${IP_PUBLICA} ${IP_PRIVADA} `); return; }
  if (p.args.length) throw new NoSimulado("De hostname, este simulador incluye «hostname» y «hostname -I».");
  p.sal(p.m.nombre);
};
const date: Comando = (p) => { if (p.args.length) throw new NoSimulado("De date, este simulador incluye solo «date», sin formato."); p.sal(fechaDate(p.m.ahora)); };

export const SISTEMA: Record<string, Comando> = {
  systemctl, service, journalctl, nginx, php, ps, pgrep, ss, df, free, uptime, which, type, man, history, hostname, date,
  clear: (p) => p.efecto({ tipo: "limpiar" }), true: () => 0, false: () => 1,
};
