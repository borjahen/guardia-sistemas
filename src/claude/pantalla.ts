import { nombreFicha } from "../motor/desglose";
import { tituloExplicacion } from "../motor/ensenanza";
import { enPrevia } from "../pantallas/averias";
import { enEditor } from "../pantallas/editor";
import { enJuego } from "../pantallas/juego";
import { enManual } from "../pantallas/manual";
import { enPanel } from "../pantallas/panel-dns";
import { enRepaso } from "../pantallas/resultado";
import { enTerminal } from "../pantallas/terminal";
import { vista } from "../pantallas/vistas";
import { contextoAveria, contextoDns, contextoEditor, contextoFicha, contextoRepaso, contextoReto, contextoTarjeta, type Contexto } from "./contexto";

/** De qué se está hablando. `clave` cambia con la pantalla: entonces la conversación empieza de nuevo. */
export interface Asunto { clave: string; titulo: string; pendiente: boolean; contexto: () => Contexto }

/** Lo último que el jugador ha señalado en las listas donde hay varias cosas a la vez. */
let ficha: { clave: string; tldr: string | null } | null = null, repaso = 0;
export const senalaFicha = (clave: string, tldr: string | null): void => { ficha = { clave, tldr }; };
export const senalaRepaso = (i: number): void => { repaso = i; };

const junto = (a: Contexto, b: Contexto | undefined, nexo: string): Contexto => (b ? { pantalla: `${a.pantalla}\n\n${nexo}\n${b.pantalla}`, secreto: b.secreto } : a);

/** Lo que hay debajo del manual: el reto o la avería a medias. */
function fondo(): Asunto | null {
  const j = vista() === "play" ? enJuego() : null;
  if (j?.que === "tarjeta") return { clave: `tarjeta.${j.clave}`, titulo: tituloExplicacion(j.clave), pendiente: false, contexto: () => contextoTarjeta(j.clave) };
  if (j) return { clave: `reto.${j.turno}`, titulo: j.reto.enunciado, pendiente: !j.corregido, contexto: () => contextoReto(j) };
  const previa = enPrevia();
  if (previa) return { clave: `tarjeta.${previa}`, titulo: tituloExplicacion(previa), pendiente: false, contexto: () => contextoTarjeta(previa) };
  const t = enTerminal();
  if (!t) return null;
  const e = enEditor(), d = enPanel(), base = { pendiente: !t.resuelta };
  if (e) return { ...base, clave: `editor.${t.a.id}.${e.titulo}`, titulo: `${e.titulo}, en «${t.a.nombre}»`, contexto: () => contextoEditor(t, e) };
  if (d) return { ...base, clave: `dns.${t.a.id}`, titulo: `Panel de DNS, en «${t.a.nombre}»`, contexto: () => contextoDns(t, d) };
  return { ...base, clave: `averia.${t.a.id}.${t.p?.modo ?? "cerrada"}`, titulo: t.a.nombre, contexto: () => contextoAveria(t) };
}
/** Lo que el jugador tiene delante, o null si ahí no se pregunta (la sala, las listas y el simulacro). */
export function asunto(): Asunto | null {
  const man = enManual();
  if (man) {
    const f = fondo(), nombre = man.tarjeta ? tituloExplicacion(man.clave) : nombreFicha(man.clave);
    return { clave: `manual.${man.clave}|${f?.clave ?? ""}`, titulo: nombre, pendiente: !!f?.pendiente, contexto: () => junto(man.tarjeta ? contextoTarjeta(man.clave) : contextoFicha(man.clave), f?.contexto(), "Lo ha abierto sin salir de esto:") };
  }
  if (vista() === "manual" && ficha) {
    const { clave, tldr } = ficha;
    return { clave: `ficha.${clave}`, titulo: tldr === null ? nombreFicha(clave) : clave, pendiente: false, contexto: () => (tldr === null ? contextoFicha(clave) : { secreto: "", pantalla: `El jugador lee en el manual los ejemplos de la comunidad tldr sobre ${clave}:\n${tldr.slice(0, 2500)}` }) };
  }
  if (vista() === "done") {
    const r = enRepaso()[repaso];
    return r ? { clave: `repaso.${repaso}.${r.reto.enunciado}`, titulo: r.reto.enunciado, pendiente: false, contexto: () => contextoRepaso(r) } : null;
  }
  return fondo();
}
