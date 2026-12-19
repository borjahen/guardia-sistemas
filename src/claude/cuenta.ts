import { leeDato } from "../motor/almacen";
import { creaCodigo, iguales, leeCodigo, miCopia, recoge, type Copia } from "../motor/juntar";
import { alGuardar, normaliza, ponerseAlDia } from "../motor/progreso";
import { codigoDe, pideDocumento, type Documento, type Foto } from "./permisos";

/**
 * Copia del progreso en la cuenta. En el documento va siempre el progreso entero ya juntado con lo que había. Si dos
 * dispositivos escriben a la vez, gana uno y el otro lo ve, le añade lo suyo y vuelve a escribir: no se pierde nada.
 */
export type Sitio = "conectando" | "espera" | "cuenta" | "reintento" | "lleno" | "dispositivo" | "ninguno";
const TEXTO: Record<Sitio, string> = {
  conectando: "Conectando con tu cuenta. De momento, el progreso se guarda en este dispositivo.",
  espera: "Tu cuenta tarda en contestar. De momento, el progreso se guarda en este dispositivo; si contesta, se juntará solo.",
  cuenta: "Progreso guardado en tu cuenta de Claude: sigue en el móvil o en el PC. Las partidas a medias se quedan en cada dispositivo.",
  reintento: "Ahora mismo no se puede guardar en tu cuenta. El progreso está guardado en este dispositivo y se subirá más tarde.",
  lleno: "El progreso ya no cabe en tu cuenta. Sigue guardado en este dispositivo; puedes llevarlo a otro con «Pasar mi progreso».",
  dispositivo: "Progreso guardado en este dispositivo: esta vista no da acceso a tu cuenta. Puedes llevarlo a otro con «Pasar mi progreso».",
  ninguno: "Aquí no se puede guardar, ni en tu cuenta ni en este dispositivo: el progreso se perderá al cerrar. Cópialo antes con «Pasar mi progreso».",
};
const ESPERA = 1500, SIN_RESPUESTA = 10_000;
/** Esperas entre reintentos. Al acabarse, no se insiste hasta que el jugador siga jugando o vuelva la conexión. */
const PASAJERO = [3000, 15_000, 60_000], SATURADA = [30_000, 120_000, 300_000];
/** Errores que repetir no arregla. Los demás, y los códigos nuevos, se tratan como pasajeros. */
const SIN_ARREGLO = new Set(["invalid_argument", "transform_error", "quota_exceeded", "not_granted", "revoked", "capability_disabled", "capability_removed"]);

/* ---------- lo que se escribe en el documento ---------- */
/** Un documento admite 256 KiB. Hasta HOLGADO va en claro, como siempre; a partir de ahí, comprimido. */
export const LIMITE = 256 * 1024, HOLGADO = 180_000;
export const pesa = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;
/** El documento de una copia, o null si no cabe ni comprimido. */
export async function escribeRemoto(c: Copia): Promise<Record<string, unknown> | null> {
  const claro = { v: 1, aparato: c.aparato, datos: JSON.stringify(c.estado) };
  if (pesa(claro) <= HOLGADO) return claro;
  const junto = { v: 2, aparato: c.aparato, codigo: await creaCodigo(c) };
  return pesa(junto) < LIMITE - 1024 ? junto : null;
}
/** null: está estropeado. «ajeno»: hay algo que esta versión o este navegador no sabe leer, y no se debe pisar. */
export async function leeRemoto(v: unknown): Promise<Copia | null | "ajeno"> {
  const x = v as { v?: unknown; aparato?: unknown; datos?: unknown; codigo?: unknown } | null;
  if (typeof x?.v === "number" && x.v > 1) return (x.v === 2 && typeof x.codigo === "string" && (await leeCodigo(x.codigo))) || "ajeno";
  if (typeof x?.aparato !== "string" || !/^[a-z0-9]{6,20}$/.test(x.aparato) || typeof x.datos !== "string") return null;
  try { return { aparato: x.aparato, estado: normaliza(JSON.parse(x.datos)) }; } catch { return null; }
}

/* ---------- conexión ---------- */
export async function conectaCuenta(dice: (texto: string, sitio: Sitio) => void, repinta: () => void): Promise<void> {
  const sitio = (s: Sitio): void => dice(TEXTO[s], s);
  let doc: Documento | null = null, remoto: Copia | null = null, listo = false, escribiendo = false, otraVez = false;
  let pendiente: ReturnType<typeof setTimeout> | undefined, fallos = 0, noAntes = 0, saturada = false, cortes = 0, cola = Promise.resolve();
  const aqui = (s: Sitio): void => sitio(leeDato("guardia.progreso.v1") === null ? "ninguno" : s);
  const local = (s: Sitio = "dispositivo"): void => { doc = null; listo = false; clearTimeout(pendiente); clearTimeout(aviso); aqui(s); };
  const programa = (ms: number): void => { clearTimeout(pendiente); if (doc && listo) pendiente = setTimeout(() => void sube(), Math.max(ms, noAntes - Date.now())); };
  const alAzar = (ms: number): number => ms * (1 + Math.random() / 3);

  async function sube(): Promise<void> {
    if (!doc || !listo) return;
    // Una escritura cada vez.
    if (escribiendo) { otraVez = true; return; }
    ponerseAlDia();
    const mia = structuredClone(miCopia());
    if (remoto && iguales(mia, remoto)) { fallos = 0; sitio("cuenta"); return; }
    escribiendo = true;
    try {
      const v = await escribeRemoto(mia);
      if (!v) { local("lleno"); return; }
      await doc?.set(v);
      if (!doc) return;
      remoto = mia;
      fallos = noAntes = 0;
      sitio("cuenta");
    } catch (e) { noSube(codigoDe(e)); } finally {
      escribiendo = false;
      if (otraVez) { otraVez = false; programa(ESPERA); }
    }
  }
  function noSube(c: string): void {
    if (!doc) return;
    if (SIN_ARREGLO.has(c)) { local(c === "quota_exceeded" ? "lleno" : "dispositivo"); return; }
    saturada = c === "resource_exhausted";
    const esperas = saturada ? SATURADA : PASAJERO, ms = alAzar(esperas[Math.min(fallos, esperas.length - 1)]!);
    noAntes = Date.now() + ms;
    aqui("reintento");
    if (fallos++ < esperas.length) programa(ms);
  }

  async function recibe(s: Foto): Promise<void> {
    // Lo que esta misma página acaba de escribir y la cuenta aún no ha confirmado no dice nada nuevo.
    if (!doc || s.metadata.hasPendingWrites) return;
    const llega = s.exists ? await leeRemoto(s.data()) : null;
    if (!doc) return;
    if (llega === "ajeno") { local(); return; }
    if (llega && recoge(llega).cambia) repinta();
    // Lo que sale de la caché puede ser viejo: no se escribe nada hasta saber qué hay de verdad en la cuenta.
    if (s.metadata.fromCache) return;
    remoto = llega;
    cortes = 0;
    clearTimeout(aviso);
    listo = true;
    programa(0);
  }
  function escucha(): void {
    if (!doc) return;
    try { doc.onSnapshot((s) => { cola = cola.then(() => recibe(s)).catch(() => {}); }, seCorta); } catch { local(); }
  }
  /** Tras un error, la escucha no vuelve sola: si es pasajero, se abre otra. Sin escuchar no se escribe. */
  function seCorta(e: unknown): void {
    if (!doc) return;
    const c = codigoDe(e), esperas = c === "resource_exhausted" ? SATURADA : PASAJERO;
    clearTimeout(aviso);
    if (SIN_ARREGLO.has(c) || cortes >= esperas.length) { local(); return; }
    listo = false;
    clearTimeout(pendiente);
    aqui("reintento");
    setTimeout(escucha, alAzar(esperas[cortes++]!));
  }

  sitio("conectando");
  const aviso = setTimeout(() => aqui("espera"), SIN_RESPUESTA);
  doc = await pideDocumento();
  if (!doc) { local(); return; }
  alGuardar(() => programa(ESPERA));
  document.addEventListener("visibilitychange", () => { if (document.hidden && Date.now() >= noAntes) void sube(); });
  addEventListener("online", () => { if (!saturada) fallos = noAntes = 0; programa(0); });
  escucha();
}
