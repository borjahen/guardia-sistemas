import { codigoDe, type Sample } from "./permisos";

/**
 * Cómo acaba una pregunta. `cortada`: la respuesta se quedó a medias por su longitud. Si falla, `parcial` es lo que
 * había llegado y se puede dejar a la vista. `cierra`: en esta visita ya no se puede preguntar, y el botón se queda
 * para explicarlo («explica») o desaparece («quita»).
 */
export type Fallo = { bien: false; mensaje: string; reintentar: boolean; cierra?: "explica" | "quita"; parcial?: string };
export type Fin = { bien: true; texto: string; cortada: boolean } | Fallo;
export const CANCELADA = Symbol("cancelada");

const NO_ADMITIDA = "Claude no ha admitido esta consulta, y repetirla igual no sirve. Prueba a preguntarlo de otra forma.";
const VACIA = "Claude no ha contestado nada. Prueba a preguntar algo más concreto.";
const NO_AQUI = "En esta vista no se puede preguntar a Claude. El juego funciona igual sin él.";
/** Los códigos documentados en los que pulsar «Reintentar» no arregla nada. */
const SIN_REINTENTO: Record<string, [mensaje: string, cierra?: "explica" | "quita"]> = {
  not_granted: ["Claude no tiene permiso para contestar aquí. Para activarlo, cierra el juego, vuelve a abrirlo, pregunta otra vez y acepta la ventana de permiso. Mientras tanto, el juego funciona igual.", "explica"],
  session_expired: ["Tu sesión de Claude ha caducado. Inicia sesión otra vez y vuelve a abrir el juego: tu progreso sigue guardado."],
  sampling_disabled: ["Claude no está disponible para tu cuenta. El juego funciona igual sin él.", "quita"],
  not_declared: [NO_AQUI, "quita"],
  capability_disabled: [NO_AQUI, "quita"],
  capability_removed: [NO_AQUI, "quita"],
  refused: ["Claude no ha querido contestar a esto. Prueba a preguntarlo de otra forma."],
  empty_completion: [VACIA],
  prompt_too_large: ["La consulta es demasiado larga para Claude. Prueba con una pregunta más corta."],
  queue_overflow: ["Se han juntado demasiadas preguntas a la vez. Espera un poco y vuelve a enviarla."],
  invalid_request: [NO_ADMITIDA],
  transform_error: [NO_ADMITIDA],
  // De funciones que el juego no usa: imágenes, herramientas y sample.json.
  images_unavailable: [NO_ADMITIDA],
  tools_unavailable: [NO_ADMITIDA],
  image_rejected: [NO_ADMITIDA],
  invalid_json: [NO_ADMITIDA],
};

export function explicaError(e: unknown, conRed = navigator.onLine !== false): Fallo {
  const c = codigoDe(e), x = (e ?? {}) as { text?: unknown; reason?: unknown };
  // Si Claude se niega a mitad, lo que había escrito se retira.
  const parcial = c !== "refused" && typeof x.text === "string" && x.text.trim() ? { parcial: x.text } : {};
  if (c === "rate_limited") return { bien: false, reintentar: false, mensaje: x.reason === "usage_limit" ? "Has llegado al límite de uso de tu plan de Claude. Podrás preguntar cuando se renueve." : "Van demasiadas preguntas seguidas. Espera un poco y vuelve a enviarla.", ...parcial };
  const fijo = Object.hasOwn(SIN_REINTENTO, c) ? SIN_REINTENTO[c]! : null;
  if (fijo) return { bien: false, reintentar: false, mensaje: fijo[0], ...(fijo[1] ? { cierra: fijo[1] } : {}), ...parcial };
  // upstream_error y cualquier código nuevo: un fallo pasajero.
  return { bien: false, reintentar: true, mensaje: conRed ? "No he podido traer la respuesta. Vuelve a intentarlo." : "No hay conexión con Claude. Comprueba tu Internet y vuelve a intentarlo.", ...parcial };
}

/** Sin nada nuevo en este tiempo, se avisa. Lo normal son de 5 a 60 segundos hasta la primera palabra. */
export const TARDA = 60_000;
/**
 * La página no puede saber si el jugador está todavía leyendo la ventana de permiso. Hasta que Claude contesta por
 * primera vez en la visita, no se cuenta el tiempo.
 */
let permitido = false;
export const conPermiso = (): boolean => permitido;

/** Pregunta a Claude. Cancelar con `signal` lo para de verdad. No hay límite de tiempo propio: solo se avisa. */
export async function llama(sample: Sample, texto: string, signal: AbortSignal, alLlegar: (todo: string) => void, alTardar: () => void): Promise<Fin | typeof CANCELADA> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const cuenta = (): void => { clearTimeout(reloj); if (permitido) reloj = setTimeout(alTardar, TARDA); };
  cuenta();
  try {
    const r = await sample(texto, { modelTier: "default", cache: false, signal, onText: ({ text }) => { if (signal.aborted) return; permitido = true; cuenta(); alLlegar(text); } });
    if (signal.aborted) return CANCELADA;
    permitido = true;
    return r.text.trim() ? { bien: true, texto: r.text, cortada: r.truncated } : { bien: false, mensaje: VACIA, reintentar: false };
  } catch (e) { return signal.aborted ? CANCELADA : explicaError(e); } finally { clearTimeout(reloj); }
}
