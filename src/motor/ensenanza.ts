import { CONCEPTOS } from "../contenido/conceptos";
import { EXPLICACIONES } from "../contenido/explicaciones";
import { FICHAS } from "../contenido/fichas";
import { MUESTRAS } from "../contenido/muestras";
import type { Explicacion, Reto, Shell } from "../contenido/tipos";
import { buscaFicha, fichasEnTexto, nombreFicha } from "./desglose";
import { estado, guardar, ponerseAlDia } from "./progreso";
import { conPunto, mayuscula } from "./util";

const REDIRECCIONES = new Set([">", ">>", "2>", "2>/dev/null", "&>", "<"]);

/** Comandos e ideas que se usan al escribir una línea. */
export function comandosDeLinea(tokens: readonly string[], area: Shell): string[] {
  const sale = new Set<string>();
  let esperaComando = true;
  for (const t of tokens) {
    if (t === "|") { sale.add(area === "ps" ? "op:ps-tuberia" : "op:tuberia"); esperaComando = true; continue; }
    if (t === "&&" || t === "{") { esperaComando = true; continue; }
    if (REDIRECCIONES.has(t)) { sale.add("op:redireccion"); continue; }
    if (!esperaComando) continue;
    sale.add(t.startsWith("./") ? "op:script" : (buscaFicha(t, area) ?? t));
    esperaComando = t === "sudo";
  }
  return [...sale];
}

/**
 * Lo que hay que haber visto para poder responder: los comandos de la solución y, en las preguntas, los que
 * nombran el enunciado y la respuesta correcta. Los de las opciones falsas no cuentan, porque avisarían de que lo son.
 */
export function comandosDeReto(r: Reto): string[] {
  let sale: string[];
  switch (r.tipo) {
    case "comando": sale = comandosDeLinea(r.validos[0]!, r.shell ?? "lx"); break;
    case "test": sale = fichasEnTexto(`${r.enunciado} ${r.correcta}`); break;
    case "orden": sale = fichasEnTexto(`${r.enunciado} ${r.pasos.join(" ")}`); break;
    case "parejas": sale = fichasEnTexto(`${r.enunciado} ${r.parejas.flat().join(" ")}`); break;
    case "caso": {
      const t = r.pasos.map((p) => `${p.pregunta} ${p.correcta}`).join(" ");
      sale = [...fichasEnTexto(t), ...(t.includes(" | ") ? ["op:tuberia"] : [])];
      break;
    }
  }
  // La idea de la lección va delante de sus comandos. El id del reto empieza por el de su lección.
  const leccion = r.id.slice(0, r.id.lastIndexOf("-"));
  return [...new Set([...(CONCEPTOS[leccion] ? [`concepto:${leccion}`] : []), ...sale, ...(r.requiere ?? [])])];
}

/** Las dos primeras frases: lo justo para presentar un comando. El resto está en el manual. */
const resumen = (t: string): string => t.split(/(?<=[.!?»])\s+(?=[A-ZÁÉÍÓÚÑ«¿])/).slice(0, 2).join(" ");

export function explicacion(k: string): Explicacion | null {
  if (k.startsWith("concepto:")) return CONCEPTOS[k.slice(9)] ?? null;
  if (EXPLICACIONES[k]) return EXPLICACIONES[k];
  const m = MUESTRAS[k], f = FICHAS[k];
  if (!m) return null;
  if (m.hace) return { ...m, hace: m.hace };
  return f ? { ...m, hace: [mayuscula(conPunto(f.resumen)), f.funcionamiento ? resumen(f.funcionamiento) : ""].filter(Boolean).join(" ") } : null;
}
export const tituloExplicacion = (k: string): string => explicacion(k)?.titulo ?? nombreFicha(k);
/** Ideas y conceptos: no son un comando y no tienen ficha en el manual. */
export const esIdea = (k: string): boolean => k.startsWith("op:") || k.startsWith("concepto:");
/** Lo que hay que haber visto antes de calcular cualquier subred. */
export const CONCEPTO_SUBREDES = ["concepto:rd4"];
export const areaExplicacion = (k: string): Shell => FICHAS[k]?.area ?? (k === "op:ps-tuberia" ? "ps" : "lx");

/* ---------- qué conoce ya el jugador ---------- */
export const conoce = (k: string): boolean => Object.hasOwn(estado.conocidos, k);

export function marcaConocido(k: string, como: "visto" | "sabido"): void {
  ponerseAlDia();
  if (conoce(k)) return;
  estado.conocidos[k] = como;
  guardar();
}

/** Explicaciones que faltan por enseñar antes de este reto. */
export const faltanPorVer = (r: Reto): string[] => comandosDeReto(r).filter((k) => !conoce(k));

/**
 * Ordena unos retos para que cada comando nuevo se use nada más presentarlo: en cada hueco va el reto que menos
 * explicaciones nuevas necesita, y a igualdad, primero los que se responden usando lo que se acaba de ver.
 */
export function ordenaParaEnsenar(retos: readonly Reto[]): Reto[] {
  const quedan = [...retos], vistos = new Set<string>(), sale: Reto[] = [];
  let recientes: string[] = [];
  while (quedan.length) {
    let mejor = 0, puntos = Infinity;
    quedan.forEach((r, i) => {
      const usa = comandosDeReto(r), nuevos = usa.filter((k) => !conoce(k) && !vistos.has(k)).length;
      // Los retos sin comandos van detrás: una lección nueva empieza enseñando algo.
      const p = (usa.length ? nuevos * 10 : 11) - (usa.some((k) => recientes.includes(k)) ? 5 : 0) - (r.tipo === "comando" ? 1 : 0);
      if (p < puntos) { puntos = p; mejor = i; }
    });
    const [r] = quedan.splice(mejor, 1);
    recientes = comandosDeReto(r!).filter((k) => !conoce(k) && !vistos.has(k));
    recientes.forEach((k) => vistos.add(k));
    sale.push(r!);
  }
  return sale;
}
