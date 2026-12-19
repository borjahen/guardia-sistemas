import { beforeEach, describe, expect, it } from "vitest";
import { CONCEPTOS } from "../src/contenido/conceptos";
import type { RetoComando } from "../src/contenido/tipos";
import { comandosDeReto, CONCEPTO_SUBREDES, explicacion, marcaConocido, faltanPorVer } from "../src/motor/ensenanza";
import { formaValida, ORDEN_FIJO, otrosOrdenes, salidaDe } from "../src/motor/equivalentes";
import { LECCION, RETO, RETOS } from "../src/motor/indice";
import { aIP, bitsHTML, explicaSubred, generaSubred } from "../src/motor/subredes";
import { progresoVacio } from "./almacen";

beforeEach(progresoVacio);
const comando = (id: string): RetoComando => RETO.get(id)!.reto as RetoComando;
const COMANDOS = RETOS.flatMap(({ reto }) => (reto.tipo === "comando" ? [reto] : []));

describe("formas válidas (C-07, X-20)", () => {
  it.each([
    ["lx2-05", "sudo grep -r PermitRootLogin /etc 2>/dev/null"], ["lx2-06", `find ~ -name "*.sh" -type f`], ["lx5-11", "sudo apt install htop -y"],
    ["lx6-05", "ping 8.8.8.8 -c 4"], ["lx6-09", "curl https://example.com -I"], ["lx2-03", "grep error -i /var/log/syslog"], ["lx1-03", `less "notas del servidor.txt"`],
    ["lx5-02", "sudo service nginx restart"], ["lx5-01", "service ssh status"],
  ])("%s acepta %s", (id, linea) => {
    const r = comando(id), toks = linea.match(/"[^"]*"|\S+/g)!;
    expect(formaValida(r, toks)).not.toBeNull();
    // Y se puede montar con las fichas que se ofrecen.
    const hay = [...r.validos[0]!, ...r.trampas];
    for (const t of toks) expect(hay, t).toContain(t);
  });
  it.each([["lx4-04", "chown -R www-data:www-data /srv/web"], ["lx6-03", "ss -tulpn"], ["lx6-10", "sudo ufw allow 22"], ["lx1-08", "x"]])("%s no acepta %s (X-17, X-37)", (id, linea) => {
    const r = RETO.get(id)!.reto;
    if (r.tipo === "comando") expect(formaValida(r, linea.split(" "))).toBeNull();
  });

  /**
   * Todos los cambios de orden que parecen equivalentes y el juego rechaza. Si un reto nuevo añade alguno, este test
   * falla y hay que decidir: o vale, o se apunta aquí con su motivo en motor/equivalentes.ts.
   */
  it("los órdenes que se rechazan están decididos uno a uno", () => {
    const rechaza: Record<string, string[]> = {};
    for (const r of COMANDOS) {
      const todos = new Set(r.validos.flatMap((v) => otrosOrdenes(v, r.shell ?? "lx", true)).map((v) => v.join(" ")));
      const no = [...todos].filter((l) => formaValida(r, l.match(/"[^"]*"|'[^']*'|\S+/g)!) === null);
      if (no.length) rechaza[r.id] = no.map((l) => l.split(" ")[l.startsWith("sudo") ? 1 : 0]!).filter((x, i, a) => a.indexOf(x) === i).concat(`${no.length}`);
    }
    expect(rechaza).toEqual({
      "lx0-08": ["which", "1"], // which python3 -a
      "lx2-01": ["find", "5"], // la carpeta va delante de las condiciones
      "lx2-02": ["find", "16"],
      "lx2-06": ["find", "5"],
      "lx5-09": ["tar", "2"], // tar /etc -czf …
      "win5-04": ["Get-Service", "1"], // Where-Object -eq 'Stopped' Status
    });
    expect(Object.keys(ORDEN_FIJO)).toEqual(["which", "tar", "Where-Object"]);
  });
});

describe("la salida es la del comando que se ha escrito (C-14, X-19)", () => {
  it("cada variante tiene la suya o ninguna", () => {
    expect(salidaDe(comando("lx2-07"), ["cat", "usuarios.txt", "|", "wc", "-l"])).toBe("57");
    expect(salidaDe(comando("lx6-04"), ["nslookup", "example.com"])).toContain("Non-authoritative answer");
    expect(salidaDe(comando("lx4-06"), ["sudo", "adduser", "luis"])).toBeNull();
    expect(salidaDe(comando("lx4-08"), ["id", "ana"])).toMatch(/^uid=/);
  });
  it("las que comparten salida con la de referencia usan otro comando a propósito", () => {
    const nombre = (v: readonly string[]): string => v.filter((t) => t !== "sudo")[0]!;
    const comparten = COMANDOS.flatMap((r) => r.validos.slice(1).filter((v) => nombre(v) !== nombre(r.validos[0]!) && r.salida && r.salidas?.[v.join(" ")] === undefined).map((v) => `${r.id} ${v.join(" ")}`));
    expect(comparten.sort()).toEqual([
      "lx0-02 man -f tar", "lx0-03 man -k compress", "lx0-07 cd --help", `lx1-03 less "notas del servidor.txt"`, "lx2-03 cat /var/log/syslog | grep -i error", "lx3-02 cat clave.b64 | base64 -d",
      "lx3-03 tr 'A-Za-z' 'N-ZA-Mn-za-m' < secreto.txt", "lx5-01 service ssh status", "lx5-01 sudo service ssh status", "win0-02 help Get-Service -Full", "win0-06 Get-Command ls", "win5-02 man Get-ADUser -Examples",
    ].sort());
  });
});

describe("conceptos antes de la primera pregunta (C-10, X-38)", () => {
  it("cada lección de Redes y Seguridad tiene su tarjeta, completa y con siglas", () => {
    expect(Object.keys(CONCEPTOS)).toEqual([...LECCION.keys()].filter((l) => /^(rd|sec)/.test(l)));
    for (const [k, c] of Object.entries(CONCEPTOS)) {
      for (const t of [c.hace, c.trabajo, c.mirar]) expect(t.length, k).toBeGreaterThan(15);
      expect(c.siglas!.length, k).toBeGreaterThan(2);
      // Los esquemas caben en un móvil de 390 px sin desplazarse.
      for (const l of c.ejemplo.flatMap(([, t]) => t.split("\n"))) expect(l.length, `${k}: ${l}`).toBeLessThanOrEqual(44);
    }
  });
  it("sale antes que los comandos del reto, y una sola vez", () => {
    expect(faltanPorVer(RETO.get("rd1-01")!.reto)).toEqual(["concepto:rd1"]);
    expect(faltanPorVer(RETO.get("sec3-02")!.reto)[0]).toBe("concepto:sec3");
    marcaConocido("concepto:rd1", "visto");
    expect(faltanPorVer(RETO.get("rd1-02")!.reto)).toEqual([]);
    expect(CONCEPTO_SUBREDES).toEqual(["concepto:rd4"]);
  });
  it("define las siglas que usan los retos de la lección", () => {
    // Palabras en mayúsculas que no son siglas por explicar: nombres, comandos o cosas ya definidas en su propio reto.
    const NO = new Set(["PC", "ID", "TTL", "CISCO", "DENEGAR", "SQL", "XP", "UU", "HTTP", "IPV4", "IPV6", "DC", "WET", "UTC", "LISTEN", "OSI/TCP", "RJ45", "SRV01"]);
    for (const l of [...LECCION.values()].filter((x) => CONCEPTOS[x.id])) {
      const texto = l.retos.flatMap((r) => (r.tipo === "test" ? [r.enunciado, r.correcta] : r.tipo === "caso" ? r.pasos.flatMap((p) => [p.pregunta, p.correcta]) : [r.enunciado])).join(" ");
      const c = CONCEPTOS[l.id]!, define = JSON.stringify(c).toUpperCase();
      const faltan = [...new Set(texto.match(/\b[A-Z][A-Z0-9]{1,}\b/g) ?? [])].filter((s) => !NO.has(s) && !define.includes(s));
      expect(faltan, l.id).toEqual([]);
    }
  });
  it("el ejemplo resuelto de subredes es correcto", () => {
    const t = CONCEPTOS.rd4!.ejemplo[0]![1];
    const s = explicaSubred({ ...generaSubred("red"), ip: 0xc0a8014d, prefijo: 26, ip2: null });
    for (const x of ["192.168.1.64", "192.168.1.127", "255.255.255.192"]) { expect(t).toContain(x); expect(s).toContain(x); }
    const u = explicaSubred({ ...generaSubred("red"), ip: 0x0a000905, prefijo: 22, ip2: null });
    for (const x of ["10.0.8.0", "10.0.11.255"]) { expect(CONCEPTOS.rd4!.mirar).toContain(x); expect(u).toContain(x); }
  });
  it("--help, la c de -size y las tuberías de los casos se explican (C-10, X-36)", () => {
    expect(comandosDeReto(RETO.get("lx0-04")!.reto)).toContain("op:ayuda");
    expect(explicacion("find")!.mirar).toContain("c son bytes");
    for (const id of ["lx7-01", "sec6-02"]) expect(comandosDeReto(RETO.get(id)!.reto)).toContain("op:tuberia");
  });
});

it("la vista en binario no enseña lo que se pregunta (G-02)", () => {
  for (let i = 0; i < 300; i++) {
    const s = generaSubred(), texto = bitsHTML(s.ip, s.prefijo, s.clase).replace(/<[^>]+>/g, " ");
    if (s.clase !== "misma" && s.clase !== "hosts" && s.correcta !== aIP(s.ip)) expect(texto.split(/\s+/), s.clase).not.toContain(s.correcta);
  }
});

it("la salida de grep solo tiene líneas que grep devolvería (X-18)", () => {
  const ls = comando("lx2-03").salida!.split("\n");
  for (const l of ls) expect(l).toMatch(/error/i);
  expect(ls.some((l) => /error/.test(l))).toBe(true);
});
it("cp no propone dejar una copia de wp-config.php dentro de la web (X-16)", () => {
  expect(explicacion("cp")!.ejemplo.map(([c]) => c)).toEqual(["cp wp-config.php ~/wp-config.copia.php", "ls ~"]);
});
