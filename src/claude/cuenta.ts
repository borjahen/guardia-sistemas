import { leeDato } from "../motor/almacen";
import { iguales, miCopia, recoge, type Copia } from "../motor/juntar";
import { alGuardar, normaliza, ponerseAlDia } from "../motor/progreso";
import { codigoDe, pideDocumento, SIN_FUNCION, type Documento } from "./permisos";

/**
 * Copia del progreso en la cuenta. En el documento va siempre el progreso entero ya juntado con lo que había. Si dos
 * dispositivos escriben a la vez, gana uno y el otro lo ve, le añade lo suyo y vuelve a escribir: no se pierde nada.
 */
export type Sitio = "conectando" | "cuenta" | "dispositivo" | "ninguno";
const TEXTO: Record<Sitio, string> = {
  conectando: "Conectando con tu cuenta. De momento, el progreso se guarda en este dispositivo.",
  cuenta: "Progreso guardado en tu cuenta de Claude: sigue en el móvil o en el PC. Las partidas a medias se quedan en cada dispositivo.",
  dispositivo: "Progreso guardado en este dispositivo: esta vista no da acceso a tu cuenta. Puedes llevarlo a otro con «Pasar mi progreso».",
  ninguno: "Aquí no se puede guardar, ni en tu cuenta ni en este dispositivo: el progreso se perderá al cerrar. Cópialo antes con «Pasar mi progreso».",
};
const ESPERA = 1500, REINTENTO = 6000;

export function leeRemoto(v: unknown): Copia | null {
  const x = v as { aparato?: unknown; datos?: unknown } | null;
  if (typeof x?.aparato !== "string" || !/^[a-z0-9]{6,20}$/.test(x.aparato) || typeof x.datos !== "string") return null;
  try { return { aparato: x.aparato, estado: normaliza(JSON.parse(x.datos)) }; } catch { return null; }
}

export async function conectaCuenta(dice: (texto: string, sitio: Sitio) => void, repinta: () => void): Promise<void> {
  const sitio = (s: Sitio): void => dice(TEXTO[s], s);
  const enElDispositivo = (): Sitio => (leeDato("guardia.progreso.v1") === null ? "ninguno" : "dispositivo");
  let doc: Documento | null = null, remoto: Copia | null = null, listo = false, escribiendo = false, pendiente: ReturnType<typeof setTimeout> | undefined;
  const local = (): void => { doc = null; clearTimeout(pendiente); sitio(enElDispositivo()); };
  const programa = (ms: number): void => { clearTimeout(pendiente); if (doc && listo) pendiente = setTimeout(() => void sube(), ms); };

  async function sube(): Promise<void> {
    if (!doc || !listo) return;
    if (escribiendo) { programa(ESPERA); return; }
    ponerseAlDia();
    const mia = structuredClone(miCopia());
    if (remoto && iguales(mia, remoto)) return;
    escribiendo = true;
    try {
      await doc.set({ v: 1, aparato: mia.aparato, datos: JSON.stringify(mia.estado) });
      remoto = mia;
      sitio("cuenta");
    } catch (e) {
      const c = codigoDe(e);
      if (SIN_FUNCION.has(c) || ["invalid_argument", "quota_exceeded", "not_granted"].includes(c)) local(); else programa(REINTENTO);
    } finally { escribiendo = false; }
  }

  sitio("conectando");
  doc = await pideDocumento();
  if (!doc) { local(); return; }
  try {
    doc.onSnapshot((s) => {
      if (!doc) return;
      const llega = s.exists ? leeRemoto(s.data()) : null;
      if (llega) { remoto = llega; if (recoge(llega).cambia) repinta(); }
      // Lo que sale de la caché puede ser viejo: no se escribe nada hasta saber qué hay de verdad en la cuenta.
      if (s.metadata?.fromCache) return;
      if (!s.exists) remoto = null;
      if (!listo) { listo = true; sitio("cuenta"); }
      programa(0);
    }, local);
  } catch { local(); return; }
  alGuardar(() => programa(ESPERA));
  document.addEventListener("visibilitychange", () => { if (document.hidden) void sube(); });
  addEventListener("online", () => programa(0));
}
