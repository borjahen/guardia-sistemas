import { comandosDeReto, conoce, ordenaParaEnsenar } from "./ensenanza";
import { LECCION, RETO, RETOS } from "./indice";
import { estado, fallosPendientes, repasosDeHoy, zonasQueTocan } from "./progreso";
import { generaSubred, type RetoSubred } from "./subredes";
import { aleatorio, baraja, elige, hoy } from "./util";

/** Explicaciones nuevas que caben en una guardia sin que deje de ser práctica. */
const MAX_NUEVAS = 5;

/** Un reto del temario por su id, o uno de subredes ya generado. */
export type Turno = string | RetoSubred;
export const MODOS = ["diaria", "fallos", "simulacro", "subredes", "zona", "leccion"] as const;
export type Modo = (typeof MODOS)[number];

export const TAM_RONDA = 10;

/** Baraja y después coloca juntos cada comando nuevo y los retos que lo usan. */
const enOrden = (ids: readonly string[]): string[] => ordenaParaEnsenar(baraja(ids).map((id) => RETO.get(id)!.reto)).map((r) => r.id);

/** Las subredes sueltas entran en la guardia cuando ya se ha pasado por toda su lección. */
const subredesVistas = (): boolean => LECCION.get("rd4")!.retos.every((r) => estado.retos[r.id]);

export function rondaDiaria(): Turno[] {
  const sale: string[] = [], porVer = new Set<string>(), toca = zonasQueTocan();
  // La subred tiene su hueco reservado: no puede quitarle el sitio a un repaso.
  const conSubred = toca.includes("rd") && subredesVistas();
  const cabe = (id: string): boolean => new Set([...porVer, ...comandosDeReto(RETO.get(id)!.reto).filter((k) => !conoce(k))]).size <= MAX_NUEVAS;
  const pon = (id: string): void => {
    if (sale.length >= TAM_RONDA - (conSubred ? 1 : 0) || sale.includes(id) || !cabe(id)) return;
    sale.push(id);
    for (const k of comandosDeReto(RETO.get(id)!.reto)) if (!conoce(k)) porVer.add(k);
  };
  const repasos = repasosDeHoy();
  const nuevos = (z: string): string[] => RETOS.filter((u) => u.zona.id === z && !estado.retos[u.reto.id] && u.reto.tipo !== "caso").map((u) => u.reto.id);
  repasos.slice(0, 5).forEach(pon);
  nuevos("lx").slice(0, 2).forEach(pon);
  toca.forEach((z) => nuevos(z).slice(0, toca.length > 1 ? 2 : 4).forEach(pon));
  nuevos("sec").slice(0, 1).forEach(pon);
  repasos.slice(5).forEach(pon);
  for (const z of ["lx", "rd", "win", "inf", "az", "sec"]) nuevos(z).forEach(pon);
  baraja(RETOS.filter((u) => u.reto.tipo !== "caso")).forEach((u) => pon(u.reto.id));
  const turnos: Turno[] = enOrden(sale);
  if (conSubred) turnos.splice(aleatorio(0, turnos.length), 0, generaSubred());
  return turnos;
}

export function rondaZona(z: string): Turno[] {
  const t = hoy();
  const puntos = (id: string): number => {
    const r = estado.retos[id];
    return !r ? 1 + Math.random() : r.toca <= t ? 2 + (5 - r.caja) + Math.random() : Math.random();
  };
  const orden = RETOS.filter((u) => u.zona.id === z).map((u) => ({ u, p: puntos(u.reto.id) })).sort((a, b) => b.p - a.p);
  const sale: string[] = [];
  let casos = 0;
  for (const { u } of orden) {
    if (sale.length >= TAM_RONDA) break;
    if (u.reto.tipo === "caso" && casos++) continue;
    sale.push(u.reto.id);
  }
  const turnos: Turno[] = enOrden(sale);
  if (z === "rd") { turnos.pop(); turnos.push(generaSubred()); }
  return turnos;
}

export function rondaLeccion(id: string): Turno[] {
  const l = LECCION.get(id)!;
  const casos = l.retos.filter((r) => r.tipo === "caso").map((r) => r.id);
  const turnos: Turno[] = [...enOrden(l.retos.filter((r) => r.tipo !== "caso").map((r) => r.id)), ...casos];
  if (l.subredes) for (let i = 0; i < 4; i++) turnos.splice(aleatorio(0, turnos.length), 0, generaSubred());
  return turnos;
}

export const rondaFallos = (): Turno[] => enOrden(baraja(fallosPendientes()).slice(0, 12));
export const rondaSubredes = (): Turno[] => Array.from({ length: TAM_RONDA }, () => generaSubred());

export function simulacro(): Turno[] {
  const test: Turno[] = baraja(RETOS.filter((u) => u.reto.tipo === "test")).slice(0, 17).map((u) => u.reto.id);
  for (let i = 0; i < 3; i++) test.push(generaSubred(elige(["red", "difusion", "hosts", "mascara"])));
  return baraja(test);
}
