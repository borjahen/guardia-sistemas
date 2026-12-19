import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FICHAS } from "../src/contenido/fichas";
import { ZONAS } from "../src/contenido/zonas";
import { explicacion } from "../src/motor/ensenanza";
import { explicacionHTML } from "../src/pantallas/explicacion";
import { fichasDeComando, RETO, RETOS } from "../src/motor/indice";
import { retosOriginales } from "./original";

const TIPO = { q: "test", t: "comando", o: "orden", m: "parejas", c: "caso" } as const;

describe("contenido", () => {
  const originales = retosOriginales();

  it("conserva los 331 retos y las 6 zonas", () => {
    expect(originales).toHaveLength(331);
    expect(RETOS).toHaveLength(331);
    expect(ZONAS.map((z) => z.id)).toEqual(["lx", "rd", "win", "inf", "az", "sec"]);
  });

  it("cada reto original sigue en su zona y lección, con su id, tipo y enunciado", () => {
    for (const o of originales) {
      const u = RETO.get(o.id);
      expect(u, o.id).toBeDefined();
      expect([u!.zona.id, u!.leccion.id, u!.reto.tipo], o.id).toEqual([o.zona, o.leccion, TIPO[o.t]]);
      expect(u!.reto.enunciado, o.id).toBe(o.q);
    }
  });

  it("los id son únicos y no dependen del texto", () => {
    expect(new Set(RETOS.map((u) => u.reto.id)).size).toBe(331);
    for (const { reto, leccion } of RETOS) expect(reto.id).toMatch(new RegExp(`^${leccion.id}-\\d{2}$`));
  });

  it("cada reto está bien formado", () => {
    for (const { reto: r } of RETOS) {
      if (r.tipo === "test") expect(new Set([r.correcta, ...r.falsas]).size, r.id).toBe(4);
      if (r.tipo === "caso") for (const p of r.pasos) expect(new Set([p.correcta, ...p.falsas]).size, r.id).toBe(4);
      if (r.tipo === "comando") {
        const hay = fichasDeComando(r);
        for (const t of r.validos[0]!) expect(hay, r.id).toContain(t);
      }
      if (r.tipo === "test") for (const k of r.fichas ?? []) expect(FICHAS[k], `${r.id}: ${k}`).toBeDefined();
    }
  });

  it("incluye los datos del manual original y de tldr", () => {
    for (const f of ["man.json", "tldr.json"]) expect(JSON.parse(readFileSync(`public/datos/${f}`, "utf8"))).toEqual(JSON.parse(readFileSync(`original/${f}`, "utf8")));
  });

  it("no quedan restos de window.claude, ni fechas de la guía, ni recursos de terceros", () => {
    const codigo = ["index.html", "src/main.ts", "src/pantallas/juego.ts", "src/pantallas/zona.ts", "src/pantallas/inicio.ts", "src/pantallas/manual.ts", "src/estilos/fuentes.css"].map((f) => readFileSync(f, "utf8")).join("\n");
    expect(codigo).not.toMatch(/window\.claude|googleapis|gstatic|Fechas en la guía|días? seguidos?/);
    expect(codigo).toContain("CC BY 4.0");
  });
});

describe("las tarjetas de programas que se quedan con la terminal", () => {
  it.each(["man", "less", "nano", "tail", "journalctl", "systemctl", "ssh"])("%s cuenta qué se abre y cómo se sale", (k) => {
    const d = explicacion(k)!.dentro!;
    expect(d.que.length).toBeGreaterThan(80);
    expect(d.salir).toMatch(/\|(q|Ctrl\+C|Ctrl\+X|exit)\|/);
    expect(explicacionHTML(k)).toContain("Para salir");
    expect(explicacionHTML(k)).not.toMatch(/\|(q|Intro|n)\|/);
  });
  it("la de man lo compara con el navegador y busca human en man ls, paso a paso", () => {
    const t = explicacionHTML("man").replace(/<[^>]+>/g, "");
    for (const x of ["pantalla completa", "Ctrl+F", "cerrar la pestaña", "man ls", "human", "--human-readable"]) expect(t).toContain(x);
    expect(explicacion("man")!.dentro!.ejemplo!.pasos.length).toBeGreaterThanOrEqual(4);
  });
  it.each(["top", "htop", "less", "man"])("la ficha de %s dice que no se pueden escribir comandos o cómo se sale", (k) => expect(FICHAS[k]!.funcionamiento).toMatch(/\bq\b/));
});

it("lo de la edición de Claude solo entra por __CLAUDE__", () => {
  for (const f of ["src/main.ts", ...["juego", "manual", "resultado", "vistas", "terminal", "averias", "editor", "panel-dns", "pasar"].map((x) => `src/pantallas/${x}.ts`)]) {
    for (const l of readFileSync(f, "utf8").split("\n").filter((x) => /claude\/|en-examen|"chat"/.test(x))) expect(l, f).toContain("__CLAUDE__");
  }
});
