import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { desglosa, fichasDeReto, partesSobrantes } from "../src/motor/desglose";
import { RETO } from "../src/motor/indice";
import * as progreso from "../src/motor/progreso";
import { rondaDiaria, rondaLeccion, simulacro } from "../src/motor/sesiones";
import { aIP, aNumero, difusion, generaSubred, mascaraTexto, red } from "../src/motor/subredes";

beforeEach(() => {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
  progreso.cargar();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("subredes", () => {
  it("calcula red, difusión y máscara", () => {
    const ip = aNumero([192, 168, 10, 77]);
    expect([aIP(red(ip, 26)), aIP(difusion(ip, 26)), mascaraTexto(26)]).toEqual(["192.168.10.64", "192.168.10.127", "255.255.255.192"]);
  });
  it("genera preguntas con opciones distintas y la correcta fuera de las falsas", () => {
    for (let i = 0; i < 400; i++) {
      const s = generaSubred();
      expect(s.falsas.length).toBeGreaterThan(0);
      expect(new Set([s.correcta, ...s.falsas]).size).toBe(s.falsas.length + 1);
    }
  });
});

describe("repaso espaciado y progreso", () => {
  it("acertar aleja el repaso y fallar lo trae de vuelta", () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 10, 12) });
    progreso.registra("lx1-01", true, 15);
    expect(progreso.estado.retos["lx1-01"]).toMatchObject({ caja: 1, toca: "2026-01-11" });
    vi.setSystemTime(new Date(2026, 0, 11, 12));
    progreso.registra("lx1-01", true, 15);
    expect(progreso.estado.retos["lx1-01"]).toMatchObject({ caja: 2, toca: "2026-01-14" });
    progreso.registra("lx1-01", false, 0);
    expect(progreso.estado.retos["lx1-01"]).toMatchObject({ caja: 0, toca: "2026-01-11", fallos: 1 });
  });
  it("los días practicados se suman y no bajan al faltar días", () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 10, 12) });
    progreso.registra("lx1-01", true, 15);
    vi.setSystemTime(new Date(2026, 2, 1, 12));
    expect(progreso.diasPracticados()).toBe(1);
    progreso.registra("lx1-02", true, 15);
    expect(progreso.diasPracticados()).toBe(2);
  });
  it("se conserva al volver a cargar y sobrevive a datos rotos", () => {
    progreso.registra("lx1-01", true, 15);
    progreso.cargar();
    expect(progreso.xpTotal()).toBe(15);
    localStorage.setItem("guardia.progreso.v1", "{no es json");
    progreso.cargar();
    expect(progreso.xpTotal()).toBe(0);
    expect(progreso.normaliza({ retos: { a: 3, b: { caja: 99, xp: "x" } }, dias: { ayer: 2 } })).toMatchObject({ retos: { b: { caja: 5, xp: 0 } }, dias: {} });
  });
});

describe("rondas", () => {
  it("la guardia diaria tiene 10 retos sin repetir y la lección los trae todos", () => {
    const d = rondaDiaria();
    expect(d).toHaveLength(10);
    expect(new Set(d.map((t) => (typeof t === "string" ? t : "s"))).size).toBe(10);
    expect(rondaLeccion("lx1")).toHaveLength(10);
    expect(rondaLeccion("rd4")).toHaveLength(10);
  });
  it("el simulacro son 20 preguntas tipo test o de subredes", () => {
    const s = simulacro();
    expect(s).toHaveLength(20);
    for (const t of s) expect(typeof t === "string" ? RETO.get(t)!.reto.tipo : t.tipo).toMatch(/^(test|subred)$/);
  });
});

describe("desglose de comandos", () => {
  it("explica opciones, valores y tuberías", () => {
    const p = desglosa(["sudo", "find", "/var/log", "-size", "+100M", "2>/dev/null", "|", "sort", "-h"], "lx");
    expect(p.map((x) => x.clase)).toEqual(["cmd", "cmd", "arg", "opt", "val", "op", "op", "cmd", "opt"]);
    expect(p[4]!.texto).toBe("Tamaño: más de 100 MiB.");
  });
  it("señala lo que sobra en la respuesta del jugador", () => {
    expect(partesSobrantes(["rm", "-f", "x"], ["rm", "-r", "x"], "lx").map((p) => p.tok)).toEqual(["-f"]);
  });
  it("antes de responder no chiva fichas que no están a la vista", () => {
    const r = RETO.get("lx5-12")!.reto;
    expect(fichasDeReto(r, { despues: false, visible: [] })).toEqual([]);
    expect(fichasDeReto(r, { despues: true })).toContain("kill");
  });
});
