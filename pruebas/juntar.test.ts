import { beforeEach, describe, expect, it } from "vitest";
import { ajustaAyuda } from "../src/motor/ayuda";
import { marcaConocido } from "../src/motor/ensenanza";
import { creaCodigo, iguales, junta, leeCodigo, recoge, type Copia } from "../src/motor/juntar";
import * as p from "../src/motor/progreso";
import { hoy } from "../src/motor/util";
import { progresoVacio } from "./almacen";

beforeEach(progresoVacio);
/** Un dispositivo con su propio almacenamiento. Se juega «en él» dentro de `en`. */
function dispositivo(aparato: string) {
  let guardado = p.normaliza(null);
  return {
    en(fn: () => void) { p.pon(structuredClone(guardado)); fn(); guardado = structuredClone(p.estado); return this; },
    copia: (): Copia => ({ aparato, estado: structuredClone(guardado) }),
    recibe(c: Copia, conBorradas = true) { guardado = junta({ aparato, estado: guardado }, c, conBorradas); return this; },
  };
}
const nota = (comando: string) => ({ averia: "permisos", modo: "solo" as const, comando, porque: "porque sí, por el dueño" });

describe("juntar el progreso de dos dispositivos", () => {
  it("lo jugado en los dos se suma, aunque sea el mismo reto y el mismo día", () => {
    const pc = dispositivo("aparatopc"), movil = dispositivo("aparatomovil");
    pc.en(() => { p.registra("lx1-01", true, 10); p.registra("lx1-02", false, 0); marcaConocido("ls", "visto"); p.cierraAveria(nota("a"), 80); });
    movil.en(() => { p.registra("lx1-01", true, 10); marcaConocido("cd", "sabido"); ajustaAyuda("lx1", true, false); p.cierraAveria({ ...nota("b"), averia: "error500" }, 80); });
    pc.recibe(movil.copia());
    const e = pc.copia().estado;
    expect(e.retos["lx1-01"]).toMatchObject({ aciertos: 2, xp: 20 });
    expect(e.retos["lx1-02"]).toMatchObject({ fallos: 1 });
    expect(e.dias[hoy()]).toBe(5);
    expect(e.conocidos).toEqual({ ls: "visto", cd: "sabido" });
    expect(e.temas.lx1).toMatchObject({ bien: 1 });
    expect(e.averias).toEqual({ permisos: { solo: 80 }, error500: { solo: 80 } });
    expect(e.chuleta.map((n) => n.comando).sort()).toEqual(["a", "b"]);
  });
  it("recibir lo mismo muchas veces no suma de más, y los dos acaban iguales", () => {
    const a = dispositivo("aaaaaaaa"), b = dispositivo("bbbbbbbb"), c = dispositivo("cccccccc");
    for (let v = 0; v < 12; v++) {
      const d = [a, b, c][v % 3]!;
      d.en(() => { p.registra(`lx1-0${1 + (v % 4)}`, v % 5 !== 0, 10); ajustaAyuda("lx1", v % 2 === 0, false); if (v % 4 === 0) p.cierraAveria(nota(`n${v}`), 1); });
      if (v % 2) [a, b, c][(v + 1) % 3]!.recibe(d.copia());
    }
    const total = (x: Copia): number => Object.values(x.estado.retos).reduce((s, r) => s + r.aciertos + r.fallos, 0);
    for (let i = 0; i < 3; i++) for (const [x, y] of [[a, b], [b, c], [c, a], [a, c], [c, b], [b, a]] as const) x.recibe(y.copia());
    expect([total(a.copia()), total(b.copia()), total(c.copia())]).toEqual([12, 12, 12]);
    expect(a.copia().estado.dias[hoy()]).toBe(12 + 3);
    expect(iguales(a.copia(), b.copia()) && iguales(b.copia(), c.copia())).toBe(true);
  });
  it("del reto manda el último intento", () => {
    const a = dispositivo("aaaaaaaa"), b = dispositivo("bbbbbbbb");
    a.en(() => { p.registra("lx1-01", true, 10); p.estado.retos["lx1-01"]!.t = 1000; });
    b.en(() => { p.registra("lx1-01", false, 0); p.estado.retos["lx1-01"]!.t = 2000; });
    for (const e of [a.recibe(b.copia()).copia().estado, b.recibe(a.copia()).copia().estado]) expect(e.retos["lx1-01"]).toMatchObject({ caja: 0, fallado: true, aciertos: 1, fallos: 1 });
  });
  it("una nota borrada no vuelve desde la cuenta, pero un código no borra notas", () => {
    const a = dispositivo("aaaaaaaa"), b = dispositivo("bbbbbbbb");
    a.en(() => p.cierraAveria(nota("x"), 1));
    b.recibe(a.copia());
    b.en(() => p.borraNota(0));
    expect(a.recibe(b.copia(), false).copia().estado.chuleta).toHaveLength(1);
    expect(b.recibe(a.copia()).copia().estado.chuleta).toHaveLength(0);
    expect(a.recibe(b.copia()).copia().estado.chuleta).toHaveLength(0);
  });
  it("el progreso guardado por la versión publicada se junta sin perder nada", () => {
    const viejo = p.normaliza({ version: 1, retos: { "lx1-01": { caja: 3, aciertos: 3, fallos: 1, xp: 30, toca: "2026-12-25" } }, dias: { "2026-12-18": 12 }, conocidos: { ls: "visto" }, temas: { lx1: { nivel: 1, bien: 2, mal: 0 } }, averias: { error500: { guiada: 40 } }, chuleta: [{ averia: "error500", modo: "guiada", comando: "nano", porque: "punto y coma", fecha: "2026-12-18" }] });
    const e = junta({ aparato: "nuevooooo", estado: p.normaliza(null) }, { aparato: "viejoooooo", estado: viejo });
    expect(e).toMatchObject({ retos: viejo.retos, dias: viejo.dias, conocidos: viejo.conocidos, temas: viejo.temas, averias: viejo.averias, chuleta: viejo.chuleta });
  });
});

describe("pasar el progreso con un código", () => {
  it("va y vuelve, y pegarlo dos veces no suma dos veces", async () => {
    p.registra("lx1-01", true, 10);
    const otra: Copia = { aparato: "laotraaaa", estado: p.normaliza({ retos: { "lx1-01": { caja: 1, aciertos: 1, fallos: 0, xp: 10, toca: "" } }, dias: { "2026-12-01": 4 } }) }, codigo = await creaCodigo(otra);
    expect(codigo).toMatch(/^GUARDIA1\.z\./);
    const leido = await leeCodigo(`  ${codigo.slice(0, 40)}\n${codigo.slice(40)} `);
    expect(recoge(leido!, false)).toEqual({ cambia: true, guardado: true });
    expect(p.estado.retos["lx1-01"]).toMatchObject({ aciertos: 2, xp: 20 });
    expect(recoge(leido!, false).cambia).toBe(false);
    expect(p.xpTotal()).toBe(20);
  });
  it("un código estropeado no toca nada", async () => {
    p.registra("lx1-01", true, 10);
    const antes = JSON.stringify(p.estado), bueno = await creaCodigo();
    for (const c of ["", "hola", "GUARDIA1", bueno.slice(0, -5), bueno.slice(5), bueno.replace(/.$/, (x) => (x === "A" ? "B" : "A")), `${bueno}.x`, "GUARDIA1.p.0000000.e30", "{}", '{"retos":1}']) expect(await leeCodigo(c), c.slice(0, 20)).toBeNull();
    expect(JSON.stringify(p.estado)).toBe(antes);
  });
  it("datos raros dentro de un código válido se limpian", async () => {
    const raro = { aparato: "raroraro", estado: JSON.parse('{"retos":{"__proto__":{"xp":9},"lx1-01":{"xp":"mucho","caja":99}},"dias":{"ayer":3},"chuleta":[1,{"averia":"x"}],"partes":{"p":{"retos":{"a":5,"b":[1]},"dias":null}}}') } as Copia;
    const leido = (await leeCodigo(await creaCodigo(raro)))!;
    expect(leido.estado).toMatchObject({ retos: { "lx1-01": { caja: 5, xp: 0 } }, dias: {}, chuleta: [] });
    expect(Object.getPrototypeOf(leido.estado.retos)).toBe(Object.prototype);
    expect(() => recoge(leido, false)).not.toThrow();
  });
});
