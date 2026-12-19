export const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
  const el = document.querySelector<T>(s);
  if (!el) throw new Error(`Falta en la página: ${s}`);
  return el;
};

const VISTAS = ["home", "zone", "play", "done", "manual", "averias", "chuleta", "previa", "term"] as const;
export type Vista = (typeof VISTAS)[number];

let actual: Vista = "home";
export const vista = (): Vista => actual;

/** Con un diálogo abierto, lo de detrás no recibe foco ni toques. */
export function fondoInerte(dialogo: HTMLElement, si: boolean): void {
  for (const h of dialogo.parentElement!.children) if (h !== dialogo && h instanceof HTMLElement && h.tagName !== "SCRIPT" && h.id !== "anuncio" && h.id !== "pregunta" && !(__CLAUDE__ && h.id === "chat")) h.inert = si;
}
/** Para lectores de pantalla: dice algo sin mover el foco. */
export function anuncia(texto: string): void {
  const a = $("#anuncio");
  a.textContent = "";
  setTimeout(() => { a.textContent = texto; }, 60);
}
/** Entrada propia en el historial, para que Atrás no cierre el juego. */
export function retieneAtras(): void { try { if (!history.state?.guardia) history.pushState({ guardia: true }, ""); } catch { /* en un marco aislado no se puede: «atrás» no pasa por el juego */ } }

export function mostrar(v: Vista): void {
  for (const s of VISTAS) $(`#${s}`).hidden = s !== v;
  if (!$("#man").hidden) { $("#man").hidden = true; fondoInerte($("#man"), false); }
  if (v !== actual) {
    // El foco pasa al título de lo que se abre. El juego y la terminal colocan el suyo.
    const t = $(`#${v}`).querySelector<HTMLElement>(v === "home" ? "h1" : "h2");
    if (t && v !== "play" && v !== "term") { t.tabIndex = -1; t.focus({ preventScroll: true }); }
  }
  actual = v;
  if (!["play", "previa", "term"].includes(v)) window.scrollTo(0, 0);
  // Una entrada propia en el historial: el botón «atrás» del móvil vuelve a la sala en vez de cerrar el juego.
  if (v !== "home") retieneAtras();
}
