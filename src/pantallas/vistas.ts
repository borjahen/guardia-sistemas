export const $ = <T extends HTMLElement = HTMLElement>(s: string): T => {
  const el = document.querySelector<T>(s);
  if (!el) throw new Error(`Falta en la página: ${s}`);
  return el;
};

const VISTAS = ["home", "zone", "play", "done", "manual", "averias", "chuleta", "previa", "term"] as const;
export type Vista = (typeof VISTAS)[number];

let actual: Vista = "home";
export const vista = (): Vista => actual;

export function mostrar(v: Vista): void {
  for (const s of VISTAS) $(`#${s}`).hidden = s !== v;
  $("#man").hidden = true;
  actual = v;
  if (!["play", "previa", "term"].includes(v)) window.scrollTo(0, 0);
  // Una entrada propia en el historial: el botón «atrás» del móvil vuelve a la sala en vez de cerrar el juego.
  if (v !== "home" && !history.state?.guardia) history.pushState({ guardia: true }, "");
}
