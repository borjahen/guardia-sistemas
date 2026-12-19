import { esc } from "../motor/util";
import { $, fondoInerte } from "./vistas";

/** Editor sencillo con la pinta de nano. También enseña, en solo lectura, lo que se abre con less. */
interface Abierto {
  titulo: string;
  original: string;
  /** null si es un visor. Devuelve el error al guardar, si lo hay. */
  guarda: ((texto: string) => string | null) | null;
  cierra: () => void;
}
let A: Abierto | null = null;
let preguntando = false;

const txt = (): HTMLTextAreaElement => $<HTMLTextAreaElement>("#edTxt");
const mensaje = (t: string): void => { $("#edMsg").textContent = t; };
const cambiado = (): boolean => !!A?.guarda && txt().value !== A.original;
export const editorAbierto = (): boolean => A !== null;
/** Lo que se está leyendo o editando, con la línea del cursor. */
export const enEditor = (): { titulo: string; texto: string; linea: number; soloLectura: boolean; sinGuardar: boolean } | null =>
  A && { titulo: A.titulo, texto: txt().value, linea: txt().value.slice(0, txt().selectionStart).split("\n").length, soloLectura: !A.guarda, sinGuardar: cambiado() };

export function abreEditor(o: { titulo: string; texto: string; aviso?: string; linea?: number; guarda: Abierto["guarda"]; cierra: () => void }): void {
  A = { titulo: o.titulo, original: o.texto, guarda: o.guarda, cierra: o.cierra };
  preguntando = false;
  const t = txt();
  t.value = o.texto;
  t.readOnly = !o.guarda;
  $("#ed").classList.toggle("edvisor", !o.guarda);
  $("#edTeclas").hidden = !o.guarda;
  $("#ed").hidden = false;
  fondoInerte($("#ed"), true);
  $("#edT").textContent = o.guarda ? `GNU nano 7.2 · ${o.titulo}` : o.titulo;
  mensaje(o.aviso ?? "");
  pintaPie();
  const linea = Math.min(o.linea ?? 1, o.texto.split("\n").length), inicio = o.texto.split("\n").slice(0, linea - 1).join("\n").length + (linea > 1 ? 1 : 0);
  t.setSelectionRange(inicio, inicio);
  t.focus({ preventScroll: true });
  t.scrollLeft = 0;
  t.scrollTop = (linea - 1) * (t.scrollHeight / t.value.split("\n").length) - t.clientHeight / 3;
  numeros();
}

function numeros(): void {
  const t = txt(), n = t.value.split("\n").length, linea = t.value.slice(0, t.selectionStart).split("\n").length;
  $("#edNum").textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n");
  $("#edNum").scrollTop = t.scrollTop;
  $("#edPos").textContent = A?.guarda ? `línea ${linea} de ${n}${cambiado() ? " · modificado" : ""}` : `${n} líneas`;
}

const boton = (id: string, t: string, tecla: string, primario = false): string => `<button type="button" class="btn${primario ? " primary" : ""}" id="${id}">${esc(t)}<small>${tecla}</small></button>`;
function pintaPie(): void {
  const pie = $("#edPie");
  if (preguntando) {
    mensaje("Has cambiado el archivo. ¿Guardar antes de salir?");
    pie.innerHTML = boton("edSi", "Sí, guardar", "S", true) + boton("edNo", "No", "N") + boton("edCan", "Seguir editando", "Esc");
    $("#edSi").addEventListener("click", () => { if (guarda()) sal(); else { preguntando = false; pintaPie(); } });
    $("#edNo").addEventListener("click", sal);
    $("#edCan").addEventListener("click", () => { preguntando = false; mensaje(""); pintaPie(); txt().focus(); });
    return;
  }
  pie.innerHTML = A?.guarda ? boton("edOk", "Guardar", "Ctrl+O", true) + boton("edX", "Salir", "Ctrl+X") : boton("edX", "Cerrar", "q", true);
  if (A?.guarda) $("#edOk").addEventListener("click", () => { guarda(); txt().focus(); });
  $("#edX").addEventListener("click", pideSalir);
}

function guarda(): boolean {
  if (!A?.guarda) return false;
  const t = txt().value, error = A.guarda(t);
  if (error) { mensaje(`Error al escribir ${A.titulo}: ${error}${error === "Permiso denegado" ? ". Sal y ábrelo con sudo nano." : ""}`); return false; }
  A.original = t;
  const n = t.split("\n").length - (t.endsWith("\n") ? 1 : 0);
  mensaje(`Guardado: ${n} ${n === 1 ? "línea escrita" : "líneas escritas"}`);
  numeros();
  return true;
}
/** Cierra el editor; si hay cambios sin guardar, pregunta antes. */
export function pideSalir(): void {
  if (!A || preguntando) return;
  if (!cambiado()) { sal(); return; }
  preguntando = true;
  pintaPie();
  $("#edSi").focus();
}
function sal(): void {
  const c = A?.cierra;
  cierraEditor();
  c?.();
}
export function cierraEditor(): void {
  A = null;
  preguntando = false;
  $("#ed").hidden = true;
  fondoInerte($("#ed"), false);
}

/** Escribe en el cursor sin perder la posibilidad de deshacer. */
function inserta(s: string): void {
  const t = txt();
  t.focus({ preventScroll: true });
  if (!document.execCommand("insertText", false, s)) t.setRangeText(s, t.selectionStart, t.selectionEnd, "end");
  numeros();
}
function mueve(d: number): void {
  const t = txt(), p = Math.max(0, Math.min(t.value.length, t.selectionStart + d));
  t.focus({ preventScroll: true });
  t.setSelectionRange(p, p);
  numeros();
}

export function conectaEditor(): void {
  const t = txt();
  t.addEventListener("input", () => { if (!preguntando) mensaje(""); numeros(); });
  t.addEventListener("scroll", () => { $("#edNum").scrollTop = t.scrollTop; });
  for (const e of ["keyup", "click"]) t.addEventListener(e, numeros);
  $("#edTeclas").innerHTML = ["←", "→", ";", "'", '"', "{", "}", "(", ")", "#", "/", "$", "↵"].map((x) => `<button type="button" data-t="${esc(x)}">${esc(x)}</button>`).join("");
  // Sin esto, tocar una ficha quitaría el foco al texto y escondería el teclado.
  $("#edTeclas").addEventListener("mousedown", (e) => e.preventDefault());
  $("#edTeclas").addEventListener("click", (e) => {
    const k = (e.target as HTMLElement).closest<HTMLElement>("button")?.dataset.t;
    if (!k || !A?.guarda) return;
    if (k === "←") mueve(-1); else if (k === "→") mueve(1); else inserta(k === "↵" ? "\n" : k);
  });
  $("#ed").addEventListener("keydown", (e) => {
    e.stopPropagation();
    const k = e.key.toLowerCase();
    if (preguntando) {
      const b = { s: "#edSi", n: "#edNo", escape: "#edCan" }[k];
      if (b) { e.preventDefault(); $(b).click(); }
      return;
    }
    if (!A?.guarda) { if (k === "q" || k === "escape") { e.preventDefault(); sal(); } return; }
    if (e.ctrlKey && (k === "o" || k === "s")) { e.preventDefault(); guarda(); }
    else if (e.ctrlKey && k === "x" && t.selectionStart === t.selectionEnd) { e.preventDefault(); pideSalir(); }
    else if (k === "tab" && !e.shiftKey && e.target === t) { e.preventDefault(); inserta("    "); }
    // Escape saca el foco del texto: si no, Tab no dejaría salir a quien navega con teclado.
    else if (k === "escape") $("#edX").focus();
  });
}
