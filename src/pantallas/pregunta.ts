import { $ } from "./vistas";

/**
 * Confirmación antes de perder algo. Usa el diálogo del navegador: retiene el foco, se cierra con Escape (que es
 * «no») y devuelve el foco a donde estaba.
 */
export function pregunta(titulo: string, texto: string, si: string, no: string): Promise<boolean> {
  const d = $<HTMLDialogElement>("#pregunta");
  if (d.open) return Promise.resolve(false);
  $("#qT").textContent = titulo;
  $("#qP").textContent = texto;
  $("#qSi").textContent = si;
  $("#qNo").textContent = no;
  d.returnValue = "";
  d.showModal();
  $("#qNo").focus();
  return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue === "si"), { once: true }));
}
export const preguntando = (): boolean => $<HTMLDialogElement>("#pregunta").open;
