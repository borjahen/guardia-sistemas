import { describe, expect, it } from "vitest";
import { ZONAS } from "../src/contenido/zonas";

interface Pregunta { id: string; correcta: string; falsas: string[] }
const preguntas = (zona: string): Pregunta[] =>
  ZONAS.find((z) => z.id === zona)!.lecciones.flatMap((l) => l.retos).flatMap((r): Pregunta[] =>
    r.tipo === "test" ? [r] : r.tipo === "caso" ? r.pasos.map((p, i) => ({ id: `${r.id}[${i + 1}]`, correcta: p.correcta, falsas: p.falsas })) : []);

const largo = (s: string): number => [...s].length;
const TOPE = 0.4;

describe.each(["lx", "rd"])("opciones de la zona %s: no se adivinan por la longitud", (zona) => {
  const ps = preguntas(zona);
  const masLarga = ps.filter((p) => p.falsas.every((f) => largo(p.correcta) > largo(f)));
  const masCorta = ps.filter((p) => p.falsas.every((f) => largo(p.correcta) < largo(f)));

  it(`la correcta no es la más larga en más del ${TOPE * 100} %`, () => {
    expect(masLarga.length / ps.length, masLarga.map((p) => p.id).join(", ")).toBeLessThanOrEqual(TOPE);
  });
  it(`la correcta no es la más corta en más del ${TOPE * 100} %`, () => {
    expect(masCorta.length / ps.length, masCorta.map((p) => p.id).join(", ")).toBeLessThanOrEqual(TOPE);
  });
  it("las opciones de una misma pregunta tienen longitudes parecidas", () => {
    for (const p of ps) {
      const media = p.falsas.reduce((a, f) => a + largo(f), 0) / p.falsas.length;
      if (Math.max(largo(p.correcta), media) < 25) continue; // valores cortos: IP, puertos, comandos
      expect(largo(p.correcta) / media, p.id).toBeGreaterThan(0.7);
      expect(largo(p.correcta) / media, p.id).toBeLessThan(1.3);
    }
  });
});
