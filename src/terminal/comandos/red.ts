import { ANTIGUO, direcciones, zonaDe } from "../dns";
import { fechaHttp, IP_PRIVADA, IP_PUBLICA, type Maquina } from "../maquina";
import { NoSimulado, opciones, type Comando } from "../proceso";
import { ErrorFs, escribe, lee } from "../vfs";
import { motivo, pide, type Respuesta } from "../web";
import { ruta } from "./archivos";

/** Nombres que el servidor resuelve a sí mismo, según /etc/hosts. */
const suya = (ip: string): boolean => /^127\.|^::1$/.test(ip) || ip === IP_PUBLICA || ip === IP_PRIVADA;
function esLocal(m: Maquina, nombre: string): boolean {
  if (suya(nombre)) return true;
  try { return lee(m, "root", "/etc/hosts").split("\n").some((l) => { const [ip, ...ns] = l.replace(/#.*/, "").trim().split(/\s+/); return suya(ip ?? "") && ns.includes(nombre); }); } catch { return false; }
}

const curl: Comando = (p) => {
  const { o, resto } = opciones("curl", p.args, "IisSLkfgo:H:w:r:", { "--resolve": "r", "--head": "I", "--include": "i", "--silent": "s", "--show-error": "S", "--location": "L", "--insecure": "k", "--output": "o", "--header": "H", "--write-out": "w" });
  if (!resto.length) { p.err("curl: (2) no URL specified\ncurl: try 'curl --help' or 'curl --manual' for more information"); return 2; }
  const cabecera = o.get("H")?.match(/^host:\s*(.+)$/i)?.[1];
  let codigo = 0;
  for (let url of resto) {
    for (let saltos = 0; ; saltos++) {
      const u = url.match(/^(?:(https?):\/\/)?([^/:?]+)(?::(\d+))?([/?].*)?$/i);
      if (!u) { p.err(`curl: (3) URL rejected: Malformed input to a URL function`); codigo = 3; break; }
      const esquema = (u[1] ?? "http").toLowerCase(), nombre = u[2]!, puerto = Number(u[3] ?? (esquema === "https" ? 443 : 80));
      const fijada = o.get("r")?.split(":"), ip = fijada && fijada[0] === nombre && Number(fijada[1]) === puerto ? fijada[2]! : esLocal(p.m, nombre) ? nombre : (p.m.dns && zonaDe(p.m.dns, nombre) ? (direcciones(p.m, nombre)[0] ?? "") : nombre);
      if (!ip) { p.err(`curl: (6) Could not resolve host: ${nombre}`); codigo = 6; break; }
      if (ip === ANTIGUO) {
        const cuerpo = paginaAntigua(cabecera ?? nombre);
        if (o.has("I") || o.has("i")) p.sal(`HTTP/1.1 200 OK\nDate: ${fechaHttp(p.m.ahora)}\nServer: Apache\nContent-Type: text/html; charset=UTF-8\n`);
        if (!o.has("I") && !o.has("o")) p.escribe(cuerpo);
        if (o.has("w")) p.escribe(formato(o.get("w")!, 200));
        break;
      }
      if (!esLocal(p.m, ip)) {
        if (!nombre.includes(".")) { p.err(`curl: (6) Could not resolve host: ${nombre}`); codigo = 6; break; }
        throw new NoSimulado(`Este servidor simulado no incluye el resto de Internet, así que no puede pedir «${nombre}». Prueba con las webs que aloja: están en /etc/hosts.`);
      }
      const r: Respuesta | null = pide(p.m, { nombre: cabecera ?? nombre, puerto, ruta: u[4] ?? "/", metodo: o.has("I") ? "HEAD" : "GET" });
      if (!r) {
        if (!o.has("s") || o.has("S")) p.err(`curl: (7) Failed to connect to ${nombre} port ${puerto} after 0 ms: Couldn't connect to server`);
        codigo = 7;
        if (o.has("w")) p.escribe(formato(o.get("w")!, 0));
        break;
      }
      if (o.has("I") || o.has("i")) p.sal(`HTTP/1.1 ${r.codigo} ${motivo(r.codigo)}\n${r.cabeceras.map(([k, v]) => `${k}: ${v}`).join("\n")}\n`);
      if (r.grande && !o.has("I")) throw new NoSimulado("Ese archivo es enorme: descargarlo entero tardaría muchos minutos, y este simulador no lo incluye. Con -I ves cuánto ocupa.");
      const destino = r.cabeceras.find(([k]) => k === "Location")?.[1];
      if (o.has("L") && destino) {
        if (saltos >= 10) { p.err("curl: (47) Maximum (10) redirects followed"); codigo = 47; break; }
        url = destino;
        continue;
      }
      if (o.has("f") && r.codigo >= 400) { p.err(`curl: (22) The requested URL returned error: ${r.codigo}`); codigo = 22; break; }
      if (!o.has("I") && r.cuerpo) {
        if (!o.has("o")) p.escribe(r.cuerpo.replace(/\r/g, ""));
        else if (o.get("o") !== "/dev/null") {
          try { escribe(p.m, p.usuario, ruta(p, o.get("o")!), r.cuerpo, p.m.ahora); } catch (e) { if (!(e instanceof ErrorFs)) throw e; p.err(`curl: (23) Failure writing output to destination`); codigo = 23; }
        }
      }
      if (o.has("w")) p.escribe(formato(o.get("w")!, r.codigo));
      break;
    }
  }
  return codigo;
};
/** La web que sigue en el hosting de antes. */
export const paginaAntigua = (nombre: string): string => `<!DOCTYPE html>\n<html lang="es">\n<head><title>Panadería Sol - Horario de verano</title></head>\n<body>\n<h1>Panadería Sol: horario de verano</h1>\n<!-- ${nombre} en hosting-antiguo -->\n</body>\n</html>\n`;
function formato(f: string, codigo: number): string {
  return f.replace(/\\n/g, "\n").replace(/%\{(\w+)\}/g, (_, v: string) => {
    if (v !== "http_code" && v !== "response_code") throw new NoSimulado(`De curl -w, este simulador incluye %{http_code}.`);
    return String(codigo).padStart(3, "0");
  });
}

/** ip a, ip -br a y parecidos. */
const ip: Comando = (p) => {
  const breve = p.args.includes("-br") || p.args.includes("-brief"), solo4 = p.args.includes("-4"), resto = p.args.filter((a) => !["-br", "-brief", "-4", "-c", "show"].includes(a));
  if (resto.length !== 1 || !/^a(d|dd|ddr|ddre|ddres|ddress)?$/.test(resto[0]!)) throw new NoSimulado("De ip, este simulador incluye las direcciones: ip a, ip -br a e ip -4 a.");
  const redes: [string, string, string, string, string][] = [["lo", "UNKNOWN", "127.0.0.1/8", "::1/128", "00:00:00:00:00:00"], ["eth0", "UP", `${IP_PUBLICA}/24`, "fe80::5054:ff:fe3a:910c/64", "52:54:00:3a:91:0c"], ["eth1", "UP", `${IP_PRIVADA}/24`, "fe80::5054:ff:fe77:2e41/64", "52:54:00:77:2e:41"]];
  if (breve) { for (const [n, e, v4, v6] of redes) p.sal(`${n.padEnd(16)} ${e.padEnd(14)} ${v4}${solo4 ? "" : ` ${v6}`} `); return 0; }
  redes.forEach(([n, e, v4, v6, mac], i) => {
    const lo = n === "lo";
    p.sal(`${i + 1}: ${n}: <${lo ? "LOOPBACK" : "BROADCAST,MULTICAST"},UP,LOWER_UP> mtu ${lo ? 65536 : 1500} qdisc ${lo ? "noqueue" : "fq_codel"} state ${e} group default qlen 1000`);
    if (!solo4) p.sal(`    link/${lo ? "loopback" : "ether"} ${mac} brd ${lo ? mac : "ff:ff:ff:ff:ff:ff"}`);
    p.sal(`    inet ${v4} ${lo ? "" : `brd ${v4.replace(/\d+\/24$/, "255")} `}scope ${lo ? "host lo" : `global ${n}`}\n       valid_lft forever preferred_lft forever`);
    if (!solo4) p.sal(`    inet6 ${v6} scope ${lo ? "host noprefixroute" : "link"} \n       valid_lft forever preferred_lft forever`);
  });
  return 0;
};

export const RED: Record<string, Comando> = { curl, ip };
