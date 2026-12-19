import { beforeEach, describe, expect, it, vi } from "vitest";
import { RETO, LECCION } from "../src/motor/indice";
import * as p from "../src/motor/progreso";
import { rondaDiaria } from "../src/motor/sesiones";
import { generaSubred } from "../src/motor/subredes";
import { hoy } from "../src/motor/util";
import { progresoVacio } from "./almacen";

const CLAVE = "guardia.progreso.v1";
const guardado = (): p.Estado => JSON.parse(localStorage.getItem(CLAVE)!) as p.Estado;
beforeEach(progresoVacio);

describe("dos pestañas (X-01)", () => {
  it("se recoge lo que guardó la otra antes de escribir", () => {
    p.registra("rd1-01", true, 10);
    // La otra pestaña cierra una avería y apunta una nota.
    const otra = guardado();
    otra.averias.permisos = { solo: 80 };
    otra.chuleta.push({ averia: "permisos", modo: "solo", comando: "chown", porque: "era de root", fecha: hoy() });
    otra.conocidos.ls = "visto";
    localStorage.setItem(CLAVE, JSON.stringify(otra));
    p.registra("rd1-02", true, 10);
    expect(guardado()).toMatchObject({ averias: { permisos: { solo: 80 } }, conocidos: { ls: "visto" }, retos: { "rd1-01": {}, "rd1-02": {} } });
    expect(guardado().chuleta).toHaveLength(1);
  });
  it("borrar una nota borra esa, aunque la otra pestaña haya añadido otra", () => {
    p.cierraAveria({ averia: "permisos", modo: "solo", comando: "a", porque: "una" }, 1);
    const otra = guardado();
    otra.chuleta.unshift({ averia: "servicio", modo: "solo", comando: "b", porque: "dos", fecha: hoy() });
    localStorage.setItem(CLAVE, JSON.stringify(otra));
    p.borraNota(0);
    expect(guardado().chuleta.map((n) => n.comando)).toEqual(["b"]);
  });
});

describe("guardar cuando el navegador no deja", () => {
  it("cerrar una avería sin poder guardar no la da por cerrada (X-04)", () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
    expect(p.cierraAveria({ averia: "permisos", modo: "solo", comando: "a", porque: "b" }, 80)).toBeNull();
    expect(p.estado.chuleta).toEqual([]);
    expect(p.estado.averias).toEqual({});
  });
  it("sin almacenamiento se juega igual, en memoria (X-35)", () => {
    vi.stubGlobal("localStorage", { getItem() { throw new DOMException("No", "SecurityError"); }, setItem() { throw new DOMException("No", "SecurityError"); } });
    p.cargar();
    p.registra("rd1-01", true, 10);
    p.registra("rd1-02", true, 10);
    expect(p.xpTotal()).toBe(20);
  });
});

it("lo recién fallado sale en «Repasar fallos» aunque estuviera dominado, y se va al acertarlo (G-14)", () => {
  p.estado.retos["rd1-01"] = { caja: 4, aciertos: 4, fallos: 0, xp: 40, toca: "2026-01-01" };
  p.registra("rd1-01", false, 0);
  expect(p.fallosPendientes()).toEqual(["rd1-01"]);
  p.cargar();
  expect(p.fallosPendientes()).toEqual(["rd1-01"]);
  p.registra("rd1-01", true, 10);
  expect(p.fallosPendientes()).toEqual([]);
});

describe("subredes en la guardia diaria", () => {
  const conLeccion = (): void => LECCION.get("rd4")!.retos.forEach((r) => p.registra(r.id, true, 1));
  it("no entran hasta pasar por su lección (X-38, C-10)", () => {
    for (let i = 0; i < 30; i++) expect(rondaDiaria().every((t) => typeof t === "string")).toBe(true);
    conLeccion();
    expect(rondaDiaria().filter((t) => typeof t !== "string")).toHaveLength(1);
  });
  it("no le quitan el sitio a un repaso (X-33)", () => {
    conLeccion();
    p.registra("rd1-01", false, 0);
    for (let i = 0; i < 300; i++) { const r = rondaDiaria(); expect(r).toContain("rd1-01"); expect(r).toHaveLength(10); }
  });
});
it("la pregunta de máscara siempre tiene cuatro opciones (G-20)", () => {
  for (let i = 0; i < 400; i++) expect(generaSubred("mascara").falsas).toHaveLength(3);
});
it("el progreso de la versión publicada se lee entero", () => {
  const viejo = { version: 1, retos: { "lx1-01": { caja: 3, aciertos: 3, fallos: 1, xp: 30, toca: "2026-12-25" } }, dias: { "2026-12-18": 12 }, conocidos: { ls: "visto", php: "sabido" }, temas: { lx1: { nivel: 1, bien: 2, mal: 0 } }, averias: { error500: { guiada: 40 } }, chuleta: [{ averia: "error500", modo: "guiada", comando: "nano", porque: "punto y coma", fecha: "2026-12-18" }] };
  expect(p.normaliza(viejo)).toEqual(viejo);
  expect(RETO.has("lx1-01")).toBe(true);
});
