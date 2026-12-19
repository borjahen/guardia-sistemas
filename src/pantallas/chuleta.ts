import { borraNota, estado, type Nota } from "../motor/progreso";
import { esc } from "../motor/util";
import { AVERIAS, type Averia } from "../terminal/averias";
import { $ } from "./vistas";

export const solucionHTML = (a: Averia): string => `<ol class="sol">${a.solucion.map((s) => `<li>${s.panel ? `<b>${esc(s.orden)}</b>` : `<code>${esc(s.orden)}</code>`}<span>${esc(s.nota)}</span></li>`).join("")}</ol><p>${esc(a.porque)}</p><p>${esc(a.alternativas)}</p>`;

export function pintaChuleta(): void {
  const nota = (n: Nota, i: number): string => {
    const a = AVERIAS.find((x) => x.id === n.averia);
    if (!a) return "";
    return `<article class="nota"><h3>${esc(a.nombre)}</h3><p><code>${esc(n.comando)}</code></p><p>${esc(n.porque)}</p>
      <details><summary>Solución de referencia</summary><div class="cierre">${solucionHTML(a)}</div></details>
      <div class="pie"><span>${n.modo === "solo" ? "En solitario" : "Con guía"}</span><button class="enl" data-i="${i}">Borrar nota</button></div></article>`;
  };
  $("#chLista").innerHTML = estado.chuleta.map(nota).join("") || `<p>Todavía está vacía. Cuando cierres una avería, apuntarás aquí qué comando la resolvió y por qué.</p>`;
}

export function conectaChuleta(): void {
  $("#chLista").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
    if (!b) return;
    // Dos toques para borrar: lo escrito no se puede recuperar.
    if (b.dataset.seguro) { borraNota(Number(b.dataset.i)); pintaChuleta(); } else { b.dataset.seguro = "1"; b.textContent = "Toca otra vez para borrarla"; }
  });
}
