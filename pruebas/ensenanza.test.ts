import { beforeEach, describe, expect, it } from "vitest";
import { EXPLICACIONES } from "../src/contenido/explicaciones";
import { ajustaAyuda, nivelDe } from "../src/motor/ayuda";
import { buscaFicha } from "../src/motor/desglose";
import { comandosDeReto, conoce, explicacion, faltanPorVer, marcaConocido } from "../src/motor/ensenanza";
import { LECCION, RETO, RETOS } from "../src/motor/indice";
import { cargar } from "../src/motor/progreso";
import { rondaDiaria, rondaLeccion } from "../src/motor/sesiones";
import { progresoVacio } from "./almacen";

beforeEach(progresoVacio);

describe("enseñar antes de preguntar", () => {
  it("cada comando evaluado tiene su explicación completa", () => {
    const evaluados = new Set(RETOS.flatMap((u) => comandosDeReto(u.reto)));
    expect(evaluados.size).toBeGreaterThan(80);
    for (const k of evaluados) {
      const e = explicacion(k);
      expect(e, `falta la explicación de ${k}`).not.toBeNull();
      for (const t of [e!.hace, e!.trabajo, e!.mirar]) expect(t.length, k).toBeGreaterThan(20);
      expect(e!.ejemplo.length, k).toBeGreaterThan(0);
    }
  });

  it("todo reto de construir un comando exige haber visto ese comando", () => {
    for (const { reto: r } of RETOS) {
      if (r.tipo !== "comando") continue;
      const primero = r.validos[0]![0]!;
      const clave = primero.startsWith("./") ? "op:script" : buscaFicha(primero, r.shell ?? "lx");
      expect(comandosDeReto(r), r.id).toContain(clave);
    }
  });

  it("Linux básico está escrito a mano", () => {
    for (const l of ["lx1", "lx2", "lx4", "lx5"]) expect(LECCION.has(l)).toBe(true);
    for (const k of ["ls", "cd", "cat", "less", "tail", "journalctl", "grep", "find", "chmod", "chown", "sudo", "systemctl"]) expect(EXPLICACIONES[k], k).toBeDefined();
  });

  it("el ejemplo de la explicación no es la respuesta de ningún reto", () => {
    const ejemplos = new Set(Object.keys(EXPLICACIONES).concat(RETOS.flatMap((u) => comandosDeReto(u.reto))).flatMap((k) => explicacion(k)!.ejemplo.map(([c]) => c)));
    const repetidos = RETOS.flatMap(({ reto: r }) => (r.tipo === "comando" && r.validos.some((v) => ejemplos.has(v.join(" "))) ? [r.id] : []));
    expect(repetidos).toEqual([]);
  });

  it("lo visto o saltado no se vuelve a enseñar y se conserva", () => {
    const r = RETO.get("lx5-06")!.reto;
    expect(faltanPorVer(r)).toEqual(["du", "op:tuberia", "sort"]);
    marcaConocido("du", "visto");
    marcaConocido("sort", "sabido");
    cargar();
    expect(faltanPorVer(r)).toEqual(["op:tuberia"]);
  });

  it("en una lección, las explicaciones llegan de pocas en pocas, justo antes del reto que las usa", () => {
    for (const id of ["lx1", "lx2", "lx5", "win5"]) {
      const vistos = new Set<string>();
      for (const t of rondaLeccion(id)) {
        const usa = comandosDeReto(RETO.get(t as string)!.reto);
        const nuevos = usa.filter((k) => !vistos.has(k));
        expect(nuevos.length, `${id}: ${String(t)}`).toBeLessThanOrEqual(RETO.get(t as string)!.reto.tipo === "caso" ? 5 : 3);
        nuevos.forEach((k) => vistos.add(k));
      }
    }
  });

  it("una guardia diaria no amontona explicaciones nuevas", () => {
    for (let i = 0; i < 20; i++) {
      const nuevas = new Set(rondaDiaria().flatMap((t) => (typeof t === "string" ? comandosDeReto(RETO.get(t)!.reto) : [])).filter((k) => !conoce(k)));
      expect(nuevas.size).toBeLessThanOrEqual(5);
    }
  });
});

describe("la ayuda se retira por pasos", () => {
  it("sube con aciertos seguidos sin pista y baja al fallar varias veces", () => {
    const t = "lx1";
    expect(nivelDe(t)).toBe(0);
    ajustaAyuda(t, true, true);
    expect([ajustaAyuda(t, true, false), ajustaAyuda(t, true, false), ajustaAyuda(t, true, false)]).toEqual([null, null, "sube"]);
    for (let i = 0; i < 3; i++) ajustaAyuda(t, true, false);
    expect(ajustaAyuda(t, true, false)).toBe("sube");
    expect(nivelDe(t)).toBe(2);
    expect(ajustaAyuda(t, false, false)).toBeNull();
    expect(ajustaAyuda(t, false, false)).toBe("baja");
    expect(nivelDe(t)).toBe(1);
  });
  it("cada tema lleva su propio nivel", () => {
    for (let i = 0; i < 3; i++) ajustaAyuda("lx1", true, false);
    expect([nivelDe("lx1"), nivelDe("lx2")]).toEqual([1, 0]);
  });
});
