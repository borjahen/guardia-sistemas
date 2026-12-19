import { creaCodigo, leeCodigo, recoge } from "../motor/juntar";
import { xpTotal } from "../motor/progreso";
import { $ } from "./vistas";

/** Llevar el progreso de una edición a otra con un código que se copia y se pega. */
export function conectaPasar(repinta: () => void): void {
  const d = $<HTMLDialogElement>("#pasar"), mio = $<HTMLTextAreaElement>("#pasMio"), suyo = $<HTMLTextAreaElement>("#pasSuyo"), dice = (t: string): void => { $("#pasDice").textContent = t; };
  const pinta = async (): Promise<void> => { mio.value = await creaCodigo(); };
  $("#bPasar").addEventListener("click", () => { dice(""); suyo.value = ""; void pinta(); d.showModal(); });
  $("#pasX").addEventListener("click", () => d.close());
  $("#pasCopia").addEventListener("click", async () => {
    mio.select();
    // Dentro de un marco, el portapapeles puede estar bloqueado: queda el método antiguo y, si no, copiarlo a mano.
    let bien = false;
    try { await navigator.clipboard.writeText(mio.value); bien = true; } catch { try { bien = document.execCommand("copy"); } catch { /* tampoco */ } }
    dice(bien ? "Copiado. Ahora abre la otra edición, entra en «Pasar mi progreso» y pégalo en el paso 2." : "No se ha podido copiar solo. El código está seleccionado: cópialo con Ctrl+C o manteniendo el dedo encima.");
  });
  $("#pasJunta").addEventListener("click", async () => {
    if (!suyo.value.trim()) { dice("Pega antes el código en el cuadro."); suyo.focus(); return; }
    const copia = await leeCodigo(suyo.value);
    if (!copia) { dice("Ese código está incompleto o estropeado. Tu progreso sigue como estaba. Vuelve a copiarlo entero, desde GUARDIA1 hasta el final."); return; }
    const antes = xpTotal(), { cambia, guardado } = recoge(copia, false);
    suyo.value = "";
    repinta();
    void pinta();
    const gana = xpTotal() - antes;
    dice(!cambia ? "Ya lo tenías todo: no había nada nuevo que añadir." : `Hecho: los dos progresos están juntos${gana > 0 ? ` y sumas ${gana} XP` : ""}.${guardado ? "" : " Ojo: este navegador no deja guardar, así que se perderá al cerrar."}`);
  });
}
