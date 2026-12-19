import { codigoDe, SIN_FUNCION, type Sample } from "./permisos";

/** Cómo acaba una pregunta. `quitar`: en esta vista no se puede preguntar; el botón desaparece. */
export type Fin = { bien: true; texto: string } | { bien: false; mensaje: string; reintentar: boolean; quitar?: boolean };

const mal = (mensaje: string, reintentar: boolean, quitar = false): Fin => ({ bien: false, mensaje, reintentar, ...(quitar ? { quitar } : {}) });
export const CANCELADA = Symbol("cancelada");
const ESPERA_MAXIMA = 90_000;

export function explicaError(e: unknown, conRed = navigator.onLine !== false): Fin {
  const c = codigoDe(e);
  if (c === "not_granted") return mal("Claude no tiene permiso para contestar aquí. El juego funciona igual sin él; si cambias de idea, vuelve a intentarlo y acepta el permiso.", true);
  if (SIN_FUNCION.has(c)) return mal("En esta vista no se puede preguntar a Claude. El juego funciona igual sin él.", false, true);
  if (c === "rate_limited" || c === "quota_exceeded") return mal("Has llegado al límite de uso de Claude por ahora. Tu pregunta sigue en el cuadro: prueba dentro de un rato.", false);
  if (!conRed || /network|offline|unavailable/.test(c)) return mal("No hay conexión con Claude. Comprueba tu Internet y vuelve a intentarlo.", true);
  if (c === "vacia") return mal("Claude no ha contestado nada. Vuelve a intentarlo.", true);
  if (c === "tarda") return mal("Claude está tardando demasiado. Vuelve a intentarlo.", true);
  return mal("No he podido traer la respuesta. Vuelve a intentarlo.", true);
}

/**
 * Pregunta a Claude. La página no ofrece forma de parar una consulta ya enviada: al cancelar se deja de esperar y lo
 * que llegue después se tira.
 */
export async function llama(sample: Sample, texto: string, corte: AbortSignal): Promise<Fin | typeof CANCELADA> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const parada = new Promise<typeof CANCELADA>((ok) => { if (corte.aborted) ok(CANCELADA); corte.addEventListener("abort", () => ok(CANCELADA), { once: true }); });
  const tarde = new Promise<never>((_, no) => { reloj = setTimeout(() => no({ code: "tarda" }), ESPERA_MAXIMA); });
  try {
    const r = await Promise.race([sample(texto, { modelTier: "default" }), parada, tarde]);
    if (r === CANCELADA || corte.aborted) return CANCELADA;
    const t = (typeof r === "string" ? r : typeof r?.text === "string" ? r.text : "").trim();
    if (!t) throw { code: "vacia" };
    return { bien: true, texto: t };
  } catch (e) { return corte.aborted ? CANCELADA : explicaError(e); } finally { clearTimeout(reloj); }
}
