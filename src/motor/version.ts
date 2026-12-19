/**
 * Versiones nuevas del juego. La que llega espera a que el jugador la pida: recargar sola podría pillarlo a mitad de
 * un reto o con el editor abierto. Si no la pide, entra al cerrar el juego.
 *
 * El service worker es común a todas las pestañas: al activar la versión nueva en una, cambia también en las demás.
 * Esas no se recargan solas, porque pueden tener texto sin guardar: lo hacen al volver a la sala.
 */
let pedida = false, cambiada = false;

export function vigilaVersiones(avisa: () => void, enLaSala: () => boolean): void {
  const sw = navigator.serviceWorker;
  if (!sw || !import.meta.env.PROD) return;
  // En la primera visita también cambia de manos, pero la página ya es la buena.
  let tenia = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    if (!tenia) { tenia = true; return; }
    cambiada = true;
    if (pedida || enLaSala()) location.reload();
  });
  void sw.register("./sw.js", { scope: "./" }).then((r) => {
    const mira = (): void => { if (r.waiting && sw.controller) avisa(); };
    mira();
    r.addEventListener("updatefound", () => r.installing?.addEventListener("statechange", mira));
  }, () => { /* sin service worker el juego funciona igual, pero solo con conexión */ });
}
export async function ponVersionNueva(): Promise<void> {
  pedida = true;
  const r = await navigator.serviceWorker.getRegistration();
  if (r?.waiting) r.waiting.postMessage({ type: "SKIP_WAITING" }); else location.reload();
}
/** Otra pestaña ha puesto la versión nueva: esta sigue con la antigua hasta que se pueda recargar sin perder nada. */
export const versionCambiada = (): boolean => cambiada;
