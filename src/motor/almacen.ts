/** Acceso a localStorage sin excepciones: el navegador puede bloquearlo, vaciarlo o quedarse sin espacio. */
export function leeDato(clave: string): string | null {
  try { return localStorage.getItem(clave); } catch { return null; }
}
/** Devuelve false si no se ha podido guardar. */
export function ponDato(clave: string, valor: string): boolean {
  try { localStorage.setItem(clave, valor); return true; } catch { return false; }
}
export function quitaDato(clave: string): void {
  try { localStorage.removeItem(clave); } catch { /* bloqueado: tampoco había nada guardado */ }
}
