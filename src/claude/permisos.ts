/**
 * Lo que la página de Claude ofrece en window.claude, con la misma forma que usa el juego original: use("sample"),
 * use("user") y use("db"). Cualquiera puede faltar, venir a null o fallar más tarde, al usarla.
 */
export type Sample = (texto: string, opciones?: { modelTier?: string }) => Promise<{ text?: string } | string>;
interface Usuario { id: () => Promise<string | null> | string | null }
interface Foto { exists: boolean; data: () => unknown; metadata?: { fromCache?: boolean } }
export interface Documento { set: (v: unknown) => Promise<unknown>; onSnapshot: (bien: (s: Foto) => void, mal: (e: unknown) => void) => unknown }
interface Base { doc: (ruta: string) => Documento }

async function usa<T>(nombre: string): Promise<T | null> {
  try { return ((await (window as { claude?: { use?: (n: string) => Promise<T | null> } }).claude?.use?.(nombre)) ?? null); } catch { return null; }
}
export const pideSample = (): Promise<Sample | null> => usa<Sample>("sample");
/** El documento de este jugador, en un sitio distinto al del juego original («…/progreso»). */
export async function pideDocumento(): Promise<Documento | null> {
  const [u, d] = await Promise.all([usa<Usuario>("user"), usa<Base>("db")]);
  if (!u || !d) return null;
  try { const id = await u.id(); return id ? d.doc(`data/users/${id}/guardia-terminal`) : null; } catch { return null; }
}
export const codigoDe = (e: unknown): string => (e && typeof e === "object" && "code" in e ? String(e.code) : "");
/** Errores después de los que no sirve de nada insistir: la función no está en esta vista. */
export const SIN_FUNCION = new Set(["capability_disabled", "capability_removed", "revoked"]);
