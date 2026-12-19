import { conoce, explicacion, marcaConocido } from "../motor/ensenanza";
import { estado } from "../motor/progreso";
import { esc } from "../motor/util";
import { AVERIAS, type Averia } from "../terminal/averias";
import { conectaChuleta, pintaChuleta } from "./chuleta";
import { explicacionHTML } from "./explicacion";
import { editorAbierto, pideSalir } from "./editor";
import { cierraPanel, panelAbierto } from "./panel-dns";
import { abreTerminal, averiaAbierta, averiaEnCurso, cierraTerminal, conectaTerminal, reanudaTerminal, traeDeLaPrimeraVersion, type ModoAveria } from "./terminal";
import { $, mostrar, vista } from "./vistas";

export function abreAverias(): void {
  $("#avLista").innerHTML = AVERIAS.map((a) => {
    const curso = averiaEnCurso(a.id), h = estado.averias[a.id], hechas = [h?.guiada && "con guía", h?.solo && "en solitario"].filter(Boolean).join(" y "), sigue = curso !== null;
    const b = (modo: ModoAveria, t: string, primario: boolean): string => `<button class="btn${primario && !sigue ? " primary" : ""}" data-a="${a.id}" data-m="${modo}">${t}</button>`;
    return `<li><article class="av"><div class="ticket"><div class="th"><span>Ticket</span>${esc(a.ticket.de)}</div><b>${esc(a.nombre)}</b><p>${esc(a.resumen)}</p></div>
      ${hechas ? `<p class="hecha">✓ Resuelta ${hechas}</p>` : ""}
      <div class="bts">${sigue ? `<button class="btn primary" data-sigue="${a.id}">Continuar ${curso!.modo === "guiada" ? "con guía" : "en solitario"}</button>` : ""}${b("guiada", sigue ? "De cero, con guía" : "Con guía", !h?.guiada)}${b("solo", sigue ? "De cero, en solitario" : "En solitario", !!h?.guiada && !h.solo)}</div></article></li>`;
  }).join("");
  mostrar("averias");
}
export function abreChuleta(): void { pintaChuleta(); mostrar("chuleta"); }

/* ---------- explicaciones previas ---------- */
let pendientes: string[] = [], total = 0, despues: (() => void) | null = null;

function entra(a: Averia, modo: ModoAveria): void {
  pendientes = a.requiere.filter((k) => !conoce(k) && explicacion(k));
  total = pendientes.length;
  despues = () => abreTerminal(a, modo);
  avanza();
}
function avanza(): void {
  const k = pendientes[0];
  if (!k) { const f = despues; despues = null; f?.(); return; }
  if (vista() !== "previa") mostrar("previa");
  const i = total - pendientes.length;
  $("#vFill").style.width = `${(i / total) * 100}%`;
  $("#vCount").textContent = `${i + 1}/${total}`;
  $("#vArea").innerHTML = explicacionHTML(k);
  $("#vNext").textContent = pendientes.length === 1 ? "Al servidor" : "Entendido";
  $("#vTodos").hidden = pendientes.length < 2;
  $("#vBody").scrollTop = 0;
}
function conocido(como: "visto" | "sabido"): void {
  const k = pendientes.shift();
  if (k) marcaConocido(k, como);
  avanza();
}

/** Vuelve a la avería que estaba en pantalla al recargar. */
export function reanudaAveria(): boolean {
  const id = averiaAbierta();
  return id !== null && reanudaTerminal(id);
}
/** Atrás desde la terminal: con el editor abierto solo cierra el editor, preguntando si hay cambios. Devuelve si se ha salido. */
export function atrasEnAveria(): boolean {
  if (editorAbierto()) { pideSalir(); return false; }
  if (panelAbierto()) { cierraPanel(); return false; }
  cierraTerminal(false);
  return true;
}

/** Explicación previa en pantalla. */
export const enPrevia = (): string | null => (vista() === "previa" ? (pendientes[0] ?? null) : null);

let conectado = false;
export function conectaAverias(): void {
  if (conectado) return;
  conectado = true;
  traeDeLaPrimeraVersion();
  conectaTerminal(abreAverias, abreChuleta);
  conectaChuleta();
  $("#avLista").addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (b?.dataset.sigue) reanudaTerminal(b.dataset.sigue);
    else if (b?.dataset.a) entra(AVERIAS.find((a) => a.id === b.dataset.a)!, b.dataset.m as ModoAveria);
  });
  $("#vNext").addEventListener("click", () => conocido("visto"));
  $("#vKnow").addEventListener("click", () => conocido("sabido"));
  // Entrar ya no marca nada como visto: las explicaciones siguen a mano en la guía.
  $("#vYa").addEventListener("click", () => { pendientes = []; avanza(); });
  $("#vTodos").addEventListener("click", () => { pendientes.forEach((k) => marcaConocido(k, "sabido")); pendientes = []; avanza(); });
  $("#vClose").addEventListener("click", abreAverias);
  document.addEventListener("keydown", (e) => {
    if (vista() !== "previa") return;
    if (e.key === "Escape") abreAverias();
    else if (e.key === "Enter" && !(e.target as HTMLElement).closest("button")) conocido("visto");
  });
}
