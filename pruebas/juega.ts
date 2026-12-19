import { apuntaEvidencias, AVERIAS, hecha, pasosHechos } from "../src/terminal/averias";
import { nuevaSesion, type Maquina } from "../src/terminal/maquina";
import { ejecuta } from "../src/terminal/shell";

export const av = (id: string) => AVERIAS.find((x) => x.id === id)!;
/** Empieza una avería y ejecuta las órdenes dadas, como haría el juego. */
export function juega(id: string, ...ordenes: string[]) {
  const a = av(id), m: Maquina = a.prepara(), s = nuevaSesion();
  let vistas: boolean[] = [];
  const sh = (linea: string): string => {
    const r = ejecuta(m, s, linea);
    vistas = apuntaEvidencias(a, m, vistas, hecha(linea, s, r));
    return r.trozos.map((t) => t.texto).join("");
  };
  ordenes.forEach(sh);
  return { m, s, sh, revisa: () => a.revisa(m), pasos: () => pasosHechos(a, m, vistas), vistas: () => vistas };
}
