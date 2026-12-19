import { consulta, limpiaNombre, NOMBRES, RESOLUTOR, type Consulta } from "../dns";
import { fechaDig } from "../maquina";
import { NoSimulado, type Comando, type Proceso } from "../proceso";
import { existe, lee } from "../vfs";

/** Comandos que preguntan al DNS. Van directos al servidor de /etc/resolv.conf, sin mirar /etc/hosts. */
const TIPOS = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "ANY", "PTR", "SRV"], INCLUIDOS = ["A", "AAAA", "CNAME", "MX", "NS"];
interface Servidor { nombre: string; ip: string; directo: boolean }
function servidorDe(p: Proceso, pedido: string | undefined): Servidor | null {
  const x = pedido ?? (existe(p.m, p.usuario, "/etc/resolv.conf") ? /^\s*nameserver\s+(\S+)/m.exec(lee(p.m, p.usuario, "/etc/resolv.conf"))?.[1] : undefined);
  if (!x) throw new NoSimulado(`/etc/resolv.conf no dice a qué servidor DNS preguntar. El de este servidor es ${RESOLUTOR}.`);
  const n = limpiaNombre(x), ip = NOMBRES[n] ?? n;
  if (ip === RESOLUTOR) return { nombre: x, ip: RESOLUTOR, directo: false };
  if (/^ns\d/.test(Object.entries(NOMBRES).find(([, v]) => v === ip)?.[0] ?? "")) return { nombre: n, ip, directo: true };
  if (/^[\d.]+$/.test(n)) throw new NoSimulado(`Este simulador no incluye el servidor DNS ${x}. Están el que usa este servidor (${RESOLUTOR}) y los que mandan en el dominio: búscalos con el tipo NS.`);
  return null;
}
function pregunta(p: Proceso, nombre: string, tipo: string, s: Servidor): Consulta {
  if (TIPOS.includes(tipo) && !INCLUIDOS.includes(tipo)) throw new NoSimulado(`Los registros ${tipo} existen, pero este simulador no los incluye. Están ${INCLUIDOS.join(", ")}.`);
  const c = consulta(p.m, nombre, tipo, s.directo);
  if (!c) throw new NoSimulado(`El DNS de este simulador solo conoce los dominios de los clientes: ${Object.keys(p.m.dns!.zonas).join(", ")}.`);
  return c;
}
const punto = (f: { tipo: string; valor: string }): string => (f.tipo === "A" || f.tipo === "AAAA" ? f.valor : `${f.valor}.`);
/** Columnas de dig: separadas con tabuladores hasta la columna 24. */
const columna = (n: string): string => n + "\t".repeat(Math.max(1, 3 - Math.floor(n.length / 8)));

const dig: Comando = (p) => {
  let servidor: string | undefined, tipo = "", nombre = "";
  const mas = new Set<string>();
  for (let i = 0; i < p.args.length; i++) {
    const a = p.args[i]!;
    if (a.startsWith("@")) servidor = a.slice(1);
    else if (a.startsWith("+")) { if (!["+short", "+noall", "+answer"].includes(a)) throw new NoSimulado(`De dig, este simulador incluye +short y +noall +answer, no «${a}».`); mas.add(a); }
    else if (a === "-t") tipo = (p.args[++i] ?? "").toUpperCase();
    else if (a.startsWith("-")) throw new NoSimulado(`Este simulador no incluye la opción «${a}» de dig.`);
    else if (TIPOS.includes(a.toUpperCase())) tipo = a.toUpperCase();
    else nombre = a;
  }
  if (!nombre) throw new NoSimulado("dig sin nombre pregunta por los servidores raíz de Internet, que este simulador no incluye. Dile un dominio.");
  tipo ||= "A";
  const s = servidorDe(p, servidor);
  if (!s) { p.err(`dig: couldn't get address for '${servidor}': not found`); return 10; }
  const c = pregunta(p, nombre, tipo, s), fila = (f: Consulta["filas"][number]): string => `${columna(`${f.nombre}.`)}${f.ttl}\tIN\t${f.tipo}\t${punto(f)}`;
  if (mas.has("+short")) { if (c.filas.length) p.sal(c.filas.map(punto).join("\n")); return 0; }
  if (mas.has("+noall")) { if (mas.has("+answer") && c.filas.length) p.sal(c.filas.map(fila).join("\n")); return 0; }
  const id = 10_000 + ((p.m.ahora / 1000 + p.m.peticiones * 7) % 50_000 | 0), n = limpiaNombre(nombre);
  p.sal([
    "", `; <<>> DiG 9.18.39-0ubuntu0.24.04.7-Ubuntu <<>> ${p.args.join(" ")}`, ...(servidor ? ["; (1 server found)"] : []), ";; global options: +cmd", ";; Got answer:",
    `;; ->>HEADER<<- opcode: QUERY, status: ${c.estado}, id: ${id}`,
    `;; flags: qr ${s.directo ? "aa rd" : "rd ra"}; QUERY: 1, ANSWER: ${c.filas.length}, AUTHORITY: 0, ADDITIONAL: 1`, ...(s.directo ? [";; WARNING: recursion requested but not available"] : []),
    "", ";; OPT PSEUDOSECTION:", `; EDNS: version: 0, flags:; udp: ${s.directo ? 1232 : 65494}`, ";; QUESTION SECTION:", `;${columna(`${n}.`).replace(/\t$/, "")}\tIN\t${tipo}`,
    ...(c.filas.length ? ["", ";; ANSWER SECTION:", ...c.filas.map(fila)] : []),
    "", `;; Query time: ${s.directo ? 18 : 0} msec`, `;; SERVER: ${s.ip}#53(${s.nombre}) (UDP)`, `;; WHEN: ${fechaDig(p.m.ahora)}`, `;; MSG SIZE  rcvd: ${44 + n.length + c.filas.reduce((t, f) => t + (f.tipo === "A" ? 16 : 14 + f.valor.length), 0)}`, "",
  ].join("\n"));
  return 0;
};

const host: Comando = (p) => {
  const args = [...p.args];
  let tipo = "";
  const i = args.indexOf("-t");
  if (i >= 0) tipo = (args.splice(i, 2)[1] ?? "").toUpperCase();
  if (args.some((a) => a.startsWith("-"))) throw new NoSimulado("De host, este simulador incluye la opción -t TIPO.");
  const [nombre, servidor] = args;
  if (!nombre) throw new NoSimulado("host necesita un nombre: host panaderia-sol.es.");
  const s = servidorDe(p, servidor), n = limpiaNombre(nombre);
  if (!s) { p.err(`host: couldn't get address for '${servidor}': not found`); return 1; }
  if (servidor) p.sal(`Using domain server:\nName: ${servidor}\nAddress: ${s.ip}#53\nAliases: \n`);
  const c = pregunta(p, n, tipo || "A", s);
  if (c.estado === "NXDOMAIN") { p.sal(`Host ${n} not found: 3(NXDOMAIN)`); return 1; }
  const frase = (f: Consulta["filas"][number]): string => ({ A: `${f.nombre} has address ${f.valor}`, CNAME: `${f.nombre} is an alias for ${f.valor}.`, MX: `${f.nombre} mail is handled by ${f.valor}.`, NS: `${f.nombre} name server ${f.valor}.` })[f.tipo] ?? "";
  if (tipo && !c.filas.some((f) => f.tipo === tipo)) { p.sal([...c.filas.map(frase), `${n} has no ${tipo} record`].join("\n")); return 1; }
  // Sin tipo, pregunta también por el correo.
  const correo = tipo ? [] : pregunta(p, n, "MX", s).filas.filter((f) => f.tipo === "MX");
  const todo = [...c.filas, ...correo];
  if (todo.length) p.sal(todo.map(frase).join("\n"));
  return 0;
};

const nslookup: Comando = (p) => {
  const args: string[] = [];
  let tipo = "A";
  for (const a of p.args) { const t = a.match(/^-(?:type|q|query|querytype)=(\w+)$/i); if (t) tipo = t[1]!.toUpperCase(); else if (a.startsWith("-")) throw new NoSimulado("De nslookup, este simulador incluye la opción -type=TIPO."); else args.push(a); }
  const [nombre, servidor] = args;
  if (!nombre) throw new NoSimulado("nslookup sin nombre abre una consola propia, que este simulador no incluye. Dile un dominio.");
  const s = servidorDe(p, servidor), n = limpiaNombre(nombre);
  if (!s) { p.err(`nslookup: couldn't get address for '${servidor}': not found`); return 1; }
  const c = pregunta(p, n, tipo, s);
  p.sal(`Server:\t\t${s.nombre}\nAddress:\t${s.ip}#53\n`);
  if (c.estado === "NXDOMAIN") { p.sal(`** server can't find ${n}: NXDOMAIN\n`); return 1; }
  if (!s.directo) p.sal("Non-authoritative answer:");
  if (!c.filas.length) { p.sal(`*** Can't find ${n}: No answer\n`); return 0; }
  p.sal(`${c.filas.map((f) => (f.tipo === "A" ? `Name:\t${f.nombre}\nAddress: ${f.valor}` : f.tipo === "CNAME" ? `${f.nombre}\tcanonical name = ${f.valor}.` : f.tipo === "MX" ? `${f.nombre}\tmail exchanger = ${f.valor}.` : `${f.nombre}\tnameserver = ${f.valor}.`)).join("\n")}\n`);
  return 0;
};

export const CONSULTAS: Record<string, Comando> = { dig, host, nslookup };
