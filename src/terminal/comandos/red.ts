import type { Maquina } from "../maquina";
import { NoSimulado, opciones, type Comando } from "../proceso";
import { ErrorFs, escribe, lee } from "../vfs";
import { motivo, pide, type Respuesta } from "../web";
import { ruta } from "./archivos";

/** Nombres que el servidor resuelve a sí mismo, según /etc/hosts. */
function esLocal(m: Maquina, nombre: string): boolean {
  if (/^127\.|^::1$|^10\.0\.0\.5$/.test(nombre)) return true;
  try { return lee(m, "root", "/etc/hosts").split("\n").some((l) => { const [ip, ...ns] = l.replace(/#.*/, "").trim().split(/\s+/); return /^127\.|^::1$|^10\.0\.0\.5$/.test(ip ?? "") && ns.includes(nombre); }); } catch { return false; }
}

const curl: Comando = (p) => {
  const { o, resto } = opciones("curl", p.args, "IisSLkfgo:H:w:", { "--head": "I", "--include": "i", "--silent": "s", "--show-error": "S", "--location": "L", "--insecure": "k", "--output": "o", "--header": "H", "--write-out": "w" });
  if (!resto.length) { p.err("curl: (2) no URL specified\ncurl: try 'curl --help' or 'curl --manual' for more information"); return 2; }
  const cabecera = o.get("H")?.match(/^host:\s*(.+)$/i)?.[1];
  let codigo = 0;
  for (let url of resto) {
    for (let saltos = 0; ; saltos++) {
      const u = url.match(/^(?:(https?):\/\/)?([^/:?]+)(?::(\d+))?([/?].*)?$/i);
      if (!u) { p.err(`curl: (3) URL rejected: Malformed input to a URL function`); codigo = 3; break; }
      const esquema = (u[1] ?? "http").toLowerCase(), nombre = u[2]!, puerto = Number(u[3] ?? (esquema === "https" ? 443 : 80));
      if (!esLocal(p.m, nombre)) {
        if (!nombre.includes(".")) { p.err(`curl: (6) Could not resolve host: ${nombre}`); codigo = 6; break; }
        throw new NoSimulado(`Este servidor simulado no tiene salida a Internet, así que no puede pedir «${nombre}». Prueba con las webs que aloja: están en /etc/hosts.`);
      }
      const r: Respuesta | null = pide(p.m, { nombre: cabecera ?? nombre, puerto, ruta: u[4] ?? "/", metodo: o.has("I") ? "HEAD" : "GET" });
      if (!r) {
        if (!o.has("s") || o.has("S")) p.err(`curl: (7) Failed to connect to ${nombre} port ${puerto} after 0 ms: Couldn't connect to server`);
        codigo = 7;
        if (o.has("w")) p.escribe(formato(o.get("w")!, 0));
        break;
      }
      if (o.has("I") || o.has("i")) p.sal(`HTTP/1.1 ${r.codigo} ${motivo(r.codigo)}\n${r.cabeceras.map(([k, v]) => `${k}: ${v}`).join("\n")}\n`);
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
function formato(f: string, codigo: number): string {
  return f.replace(/\\n/g, "\n").replace(/%\{(\w+)\}/g, (_, v: string) => {
    if (v !== "http_code" && v !== "response_code") throw new NoSimulado(`De curl -w, este simulador incluye %{http_code}.`);
    return String(codigo).padStart(3, "0");
  });
}

export const RED: Record<string, Comando> = { curl };
