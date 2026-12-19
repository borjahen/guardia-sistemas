import { aleatorio, baraja, elige } from "./util";

export type ClaseSubred = "red" | "difusion" | "primero" | "ultimo" | "hosts" | "mascara" | "misma";

/** Pregunta de subredes generada al vuelo. */
export interface RetoSubred {
  tipo: "subred";
  id: "subred";
  clase: ClaseSubred;
  ip: number;
  prefijo: number;
  ip2: number | null;
  enunciado: string;
  /** Pregunta corta, para cuando la IP se ve en grande. */
  corto: string;
  grande: string;
  correcta: string;
  falsas: string[];
  /** Vuelve a salir porque se falló otra parecida: no cuenta como nueva ni se repite más. */
  repetida?: boolean;
}

export const aNumero = (a: readonly number[]): number => a.reduce((n, o) => n * 256 + o, 0);
export const aIP = (n: number): string => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export const mascara = (p: number): number => (p ? (0xffffffff << (32 - p)) >>> 0 : 0);
export const red = (ip: number, p: number): number => (ip & mascara(p)) >>> 0;
export const difusion = (ip: number, p: number): number => (red(ip, p) | (~mascara(p) >>> 0)) >>> 0;
export const mascaraTexto = (p: number): string => aIP(mascara(p));
export const miles = (n: number): string => n.toLocaleString("es-ES");

function ipPrivada(): number {
  const r = aleatorio(0, 2);
  if (r === 0) return aNumero([10, aleatorio(0, 255), aleatorio(0, 255), aleatorio(1, 254)]);
  if (r === 1) return aNumero([172, aleatorio(16, 31), aleatorio(0, 255), aleatorio(1, 254)]);
  return aNumero([192, 168, aleatorio(0, 255), aleatorio(1, 254)]);
}

const SI = "Sí, en la misma red";
const NO = "No, en redes distintas";

export function generaSubred(pedida?: ClaseSubred): RetoSubred {
  const clase = pedida ?? elige<ClaseSubred>(["red", "difusion", "hosts", "mascara", "primero", "ultimo", "misma", "red", "difusion", "hosts"]);
  const p = elige([24, 25, 26, 26, 27, 27, 28, 28, 29, 30, 23, 22, 20, 16]);
  let ip: number;
  do ip = ipPrivada(); while (ip === red(ip, p) || ip === difusion(ip, p));
  const N = red(ip, p), B = difusion(ip, p), bloque = 2 ** (32 - p), H = bloque - 2;
  const s = `${aIP(ip)}/${p}`;
  const ips = (a: number[]): string[] => a.map((n) => n >>> 0).filter((n) => n > 0 && n < 0xffffffff).map(aIP);
  let enunciado: string, corto: string, correcta: string, falsas: string[], grande = s, ip2: number | null = null;

  switch (clase) {
    case "red":
      enunciado = `¿Cuál es la dirección de red de ${s}?`; corto = "¿Cuál es su dirección de red?";
      correcta = aIP(N); falsas = ips([N - bloque, N + bloque, (ip & 0xffffff00) >>> 0, B, N + 1]);
      break;
    case "difusion":
      enunciado = `¿Cuál es la dirección de difusión (broadcast) de ${s}?`; corto = "¿Cuál es su dirección de difusión (broadcast)?";
      correcta = aIP(B); falsas = ips([B + bloque, B - bloque, N, B - 1, (ip | 255) >>> 0]);
      break;
    case "primero":
      enunciado = `¿Cuál es el primer host válido de la red de ${s}?`; corto = "¿Cuál es el primer host válido de su red?";
      correcta = aIP(N + 1); falsas = ips([N, N + 2, B - 1, N + bloque + 1]);
      break;
    case "ultimo":
      enunciado = `¿Cuál es el último host válido de la red de ${s}?`; corto = "¿Cuál es el último host válido de su red?";
      correcta = aIP(B - 1); falsas = ips([B, B - 2, N + 1, B - bloque]);
      break;
    case "hosts":
      enunciado = `¿Cuántos equipos (hosts) caben en la red de ${s}?`; corto = "¿Cuántos equipos (hosts) caben en su red?";
      correcta = miles(H); falsas = [bloque, 2 * bloque - 2, bloque / 2 - 2, H - 1].filter((v) => v > 0).map(miles);
      break;
    case "mascara":
      enunciado = `¿Qué máscara tiene un prefijo /${p}?`; corto = "¿Qué máscara corresponde a este prefijo?"; grande = `/${p}`;
      correcta = mascaraTexto(p); falsas = [p - 1, p + 1, p + 2, p - 8, p - 2, p - 4].filter((v) => v >= 8 && v <= 30).map(mascaraTexto);
      break;
    case "misma": {
      const misma = Math.random() < 0.5;
      let o: number;
      do {
        const cerca = Math.min(bloque, 254);
        o = (misma ? N + aleatorio(1, Math.max(1, H)) : Math.random() < 0.5 ? B + aleatorio(1, cerca) : N - aleatorio(1, cerca)) >>> 0;
      } while (o === ip || (misma && (o === N || o === B)));
      ip2 = o;
      enunciado = `Con /${p}, ¿están ${aIP(ip)} y ${aIP(o)} en la misma red?`; corto = `Con /${p}, ¿están estas dos IP en la misma red?`;
      grande = `${aIP(ip)}\n${aIP(o)}`;
      correcta = red(o, p) === N ? SI : NO; falsas = [correcta === SI ? NO : SI];
      break;
    }
  }
  return { tipo: "subred", id: "subred", clase, ip, prefijo: p, ip2, enunciado, corto, grande, correcta, falsas: baraja([...new Set(falsas)].filter((v) => v !== correcta)).slice(0, 3) };
}

export function explicaSubred(it: RetoSubred): string {
  const { ip, prefijo: p } = it, N = red(ip, p), B = difusion(ip, p);
  const mo = mascaraTexto(p).split(".").map(Number), io = aIP(ip).split(".").map(Number);
  let s = `<p>/${p} = máscara <b>${mascaraTexto(p)}</b>. Quedan ${32 - p} bits para equipos: 2<sup>${32 - p}</sup> − 2 = <b>${miles(2 ** (32 - p) - 2)}</b> hosts.</p>`;
  if (it.clase === "mascara") return s + `<p>Truco: cada octeto de la máscara vale 255 si está entero en la red, 0 si está entero en los equipos, y en el octeto partido suma 128, 64, 32, 16, 8, 4, 2, 1 según los bits de red que le toquen.</p>`;
  if (p % 8) {
    const k = Math.floor(p / 8), mv = mo[k]!, bloque = 256 - mv, inicio = Math.floor(io[k]! / bloque) * bloque;
    const lista = [inicio - bloque, inicio, inicio + bloque].filter((v) => v >= 0 && v < 256).join(", ");
    s += `<p>Manda el ${k + 1}.º octeto de la máscara (${mv}): bloque = 256 − ${mv} = <b>${bloque}</b>. Las redes van de ${bloque} en ${bloque} (… ${lista} …) y el ${io[k]} cae en la que empieza en <b>${inicio}</b>.</p>`;
  } else s += `<p>Con /${p}, los ${p / 8} primeros octetos son la red y el resto, los equipos.</p>`;
  s += `<p>Red <b>${aIP(N)}</b> · difusión <b>${aIP(B)}</b> · hosts de <b>${aIP(N + 1)}</b> a <b>${aIP(B - 1)}</b>.</p>`;
  if (it.ip2 !== null) s += `<p>${aIP(it.ip2)} pertenece a la red <b>${aIP(red(it.ip2, p))}</b>.</p>`;
  return s;
}

/** Bits de la IP y de la máscara. Mientras se pregunta (`clase`), sin la fila de la red ni lo que se pide en decimal. */
export function bitsHTML(ip: number, p: number, clase?: ClaseSubred): string {
  const fila = (rotulo: string, n: number, oculta = false): string =>
    `<div class="br"><span class="bl">${rotulo}</span><span class="bd">${oculta ? "¿?" : aIP(n)}</span><span class="bb">${Array.from({ length: 32 }, (_, i) => `<i class="${i < p ? "n" : "h"}">${(n >>> (31 - i)) & 1}</i>${i % 8 === 7 && i < 31 ? "<u></u>" : ""}`).join("")}</span></div>`;
  return `<div class="bits">${fila("IP", ip)}${fila("Máscara", mascara(p), clase === "mascara")}${clase ? "" : fila("Red", red(ip, p))}<p class="bkey"><b class="n">Amarillo</b>: bits de red (${p}). <b class="h">Gris</b>: bits de equipo (${32 - p}). La red sale de poner a 0 los bits de equipo.</p></div>`;
}
