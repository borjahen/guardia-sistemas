/**
 * Lo que la página de Claude ofrece en window.claude, reducido a lo que usa el juego. El resumen de la documentación,
 * con los códigos de error y los límites, está en INTERFAZ.md. Cualquier función puede faltar, venir a null (a veces
 * después de un minuto) o fallar más tarde, al usarla.
 */
export interface OpcionesSample { modelTier?: "default" | "complex" | "quick"; cache?: boolean; signal?: AbortSignal; onText?: (u: { text: string; delta: string }) => void }
export type Sample = (texto: string, opciones?: OpcionesSample) => Promise<{ text: string; truncated: boolean }>;
interface Usuario { id: () => Promise<string | null> }
export interface Foto { exists: boolean; data: () => unknown; metadata: { fromCache: boolean; hasPendingWrites: boolean } }
export interface Documento { set: (v: Record<string, unknown>) => Promise<void>; onSnapshot: (bien: (s: Foto) => void, mal: (e: unknown) => void) => () => void }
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
