import { $, anuncia, vista } from "../pantallas/vistas";
import { montaPregunta, type Turno } from "./contexto";
import { pinta } from "./formato";
import { CANCELADA, llama } from "./llamada";
import { asunto, senalaFicha, senalaRepaso } from "./pantalla";
import type { Sample } from "./permisos";

const BOTON = `<button type="button" class="preg" aria-haspopup="dialog">Preguntar</button>`;
const SIN_CLAUDE = "En esta vista no se puede preguntar a Claude. El juego funciona igual sin él.";
const ATAJOS = ["No entiendo esto", "Dame una pista", "Explícamelo más fácil"];
const ANCHO = "(min-width:1000px)";

let sample: Sample | null = null, clave = "", charla: Turno[] = [], corte: AbortController | null = null, ronda = 0;
let vigila: ReturnType<typeof setInterval> | undefined, quietos: HTMLElement[] = [], foco: HTMLElement | null = null;

const caja = (): HTMLElement => $("#chat");
const campo = (): HTMLTextAreaElement => $<HTMLTextAreaElement>("#chTxt");
const abierto = (): boolean => !caja().hidden;
const alLado = (): boolean => matchMedia(ANCHO).matches;

/* ---------- abrir y cerrar ---------- */
function abre(): void {
  const a = asunto();
  if (!a) return;
  if (!abierto()) foco = document.activeElement as HTMLElement | null;
  if (a.clave !== clave) empieza();
  caja().hidden = false;
  coloca();
  clearInterval(vigila);
  // La conversación va con la pantalla: si el jugador pasa a otra cosa, empieza de nuevo.
  vigila = setInterval(sigue, 250);
  if (matchMedia("(pointer:coarse)").matches) $("#chX").focus({ preventScroll: true }); else campo().focus({ preventScroll: true });
}
function cierra(): void {
  cancela();
  clearInterval(vigila);
  caja().hidden = true;
  document.body.classList.remove("con-chat");
  suelta();
  if (foco?.isConnected) foco.focus({ preventScroll: true });
}
const suelta = (): void => { for (const h of quietos) h.inert = false; quietos = []; $("#chFondo").hidden = true; };
/** En PC va a un lado y se puede seguir jugando; en el móvil tapa la pantalla y lo de debajo se queda quieto. */
function coloca(): void {
  const lado = alLado();
  document.body.classList.toggle("con-chat", lado);
  caja().setAttribute("aria-modal", String(!lado));
  suelta();
  if (lado) return;
  $("#chFondo").hidden = false;
  quietos = ([...document.body.children] as HTMLElement[]).filter((h) => h !== caja() && h.id !== "chFondo" && h.id !== "anuncio" && h.tagName !== "SCRIPT" && h.tagName !== "STYLE" && !h.inert);
  for (const h of quietos) h.inert = true;
}
function sigue(): void {
  const a = asunto();
  if (!a) { cierra(); clave = ""; return; }
  if (a.clave !== clave) { const iba = charla.length > 0 || corte; empieza(); if (iba) estado("Has cambiado de pantalla: conversación nueva."); } else atajos(a.pendiente);
}
function empieza(): void {
  // Lo que estaba escribiendo se queda; la pregunta a medias era sobre lo anterior y se tira.
  const borrador = campo().value;
  cancela();
  campo().value = borrador;
  const a = asunto()!;
  clave = a.clave;
  charla = [];
  $("#chLog").replaceChildren();
  $("#chDe").textContent = a.titulo;
  estado("");
  atajos(a.pendiente);
}
/** La pista solo tiene sentido si queda algo por resolver. */
function atajos(pendiente: boolean): void {
  for (const b of $("#chAta").querySelectorAll<HTMLButtonElement>("button")) { b.hidden = b.dataset.t === ATAJOS[1] && !pendiente; b.disabled = !!corte; }
}

/* ---------- preguntar ---------- */
const estado = (t: string): void => { $("#chEst").textContent = t; };
function burbuja(quien: Turno["quien"], t: string): HTMLElement {
  const b = document.createElement("div");
  b.className = `bu ${quien}`;
  if (quien === "claude") pinta(b, t); else b.textContent = t;
  $("#chLog").append(b);
  return b;
}
function ocupado(si: boolean): void {
  $("#chTrab").hidden = !si;
  $<HTMLButtonElement>("#chEnv").disabled = si;
  for (const b of $("#chAta").querySelectorAll("button")) b.disabled = si;
}
const alFinal = (): void => { const l = $("#chCuerpo"); l.scrollTop = l.scrollHeight; };

async function pregunta(texto: string, repetida = false): Promise<void> {
  const t = texto.trim(), a = asunto();
  if (!t || corte || !sample || !a) return;
  if (a.clave !== clave) empieza();
  const mia = ++ronda, control = new AbortController();
  corte = control;
  $("#chLog").querySelector(".fallo")?.remove();
  if (!repetida) burbuja("jugador", t);
  if (campo().value.trim() === t) campo().value = "";
  estado("");
  ocupado(true);
  alFinal();
  const fin = await llama(sample, montaPregunta(a.contexto(), charla, t), control.signal);
  // Cancelada o de otra pantalla: lo que llegue ya no es de aquí.
  if (mia !== ronda || fin === CANCELADA) return;
  corte = null;
  ocupado(false);
  if (fin.bien) {
    charla.push({ quien: "jugador", texto: t }, { quien: "claude", texto: fin.texto });
    const b = burbuja("claude", fin.texto);
    // Se queda a la vista el principio de la respuesta, no el final.
    $("#chCuerpo").scrollTop = b.offsetTop - 60;
    anuncia(`Claude: ${fin.texto.slice(0, 600)}`);
    return;
  }
  const f = document.createElement("div");
  f.className = "fallo";
  f.setAttribute("role", "alert");
  f.append(Object.assign(document.createElement("p"), { textContent: fin.mensaje }));
  if (fin.reintentar) {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "btn", textContent: "Reintentar" });
    b.addEventListener("click", () => void pregunta(t, true));
    f.append(b);
  } else if (!fin.quitar) devuelve();
  $("#chLog").append(f);
  if (fin.quitar) { sinClaude(); $<HTMLButtonElement>("#chEnv").disabled = true; for (const b of $("#chAta").querySelectorAll("button")) b.disabled = true; }
  alFinal();
}
/** Una pregunta que se queda sin respuesta vuelve al cuadro, para no dejarla colgada en la conversación. */
function devuelve(): void {
  const ultima = [...$("#chLog").querySelectorAll(".bu")].at(-1);
  if (!ultima?.classList.contains("jugador")) return;
  if (!campo().value) campo().value = ultima.textContent ?? "";
  ultima.remove();
}
function cancela(avisa = false): void {
  if (!corte) return;
  ronda++;
  corte.abort();
  corte = null;
  ocupado(false);
  devuelve();
  if (avisa) {
    estado("Cancelada. Tu pregunta sigue en el cuadro.");
    campo().focus({ preventScroll: true });
  }
}
function sinClaude(): void {
  sample = null;
  document.body.classList.remove("con-claude");
  $("#chNota").textContent = SIN_CLAUDE;
}

/* ---------- montaje ---------- */
function ponBotones(): void {
  const b = (): HTMLElement => { const t = document.createElement("template"); t.innerHTML = BOTON; return t.content.firstElementChild as HTMLElement; };
  for (const s of ["#play .pbar", "#previa .pbar", "#term > .pbar", "#ed .edbar"]) $(s).append(b());
  $("#manX").before(b());
  $("#dnsX").before(b());
  $("#sNext").before(b());
  // En las listas, un botón en cada ficha abierta y en cada reto del repaso.
  for (const l of ["#mList", "#mTl"]) $(l).addEventListener("toggle", (e) => {
    const d = e.target as HTMLDetailsElement;
    if (d.open && d.matches(".ment") && !d.querySelector(":scope > .preg")) d.querySelector("summary")!.after(b());
  }, true);
  new MutationObserver(() => { for (const li of $("#dRev").querySelectorAll(".rev li")) if (!li.querySelector(".preg")) li.append(b()); }).observe($("#dRev"), { childList: true });
}
function senala(b: HTMLElement): void {
  const d = b.closest<HTMLElement>(".ment"), li = b.closest("#dRev li");
  if (d) senalaFicha(d.dataset.k ?? d.dataset.n!, d.dataset.k ? null : (d.lastElementChild?.textContent ?? ""));
  if (li) senalaRepaso([...li.parentElement!.children].indexOf(li));
}

export function montaPreguntar(s: Sample | null): void {
  $("#sync").parentElement!.insertAdjacentHTML("afterend", `<p id="chNota"></p>`);
  document.body.insertAdjacentHTML("beforeend", `<div id="chFondo" class="chfondo" hidden></div>
<aside id="chat" class="chat" role="dialog" aria-labelledby="chT" hidden>
  <div class="chbar"><div><b id="chT">Preguntar a Claude</b><span id="chDe"></span></div><button type="button" class="x" id="chX" aria-label="Cerrar el chat">×</button></div>
  <div class="chcuerpo" id="chCuerpo">
    <p class="chnota">Claude ve lo que tienes en esta pantalla. Cada pregunta cuenta para el límite de tu plan. Puede equivocarse: si algo no te cuadra, míralo en el manual.</p>
    <div id="chLog"></div>
    <div class="chtrab" id="chTrab" hidden><span role="status">Claude está escribiendo…</span><button type="button" class="btn" id="chCan">Cancelar</button></div>
    <p class="chest" id="chEst" role="status"></p>
  </div>
  <div class="chata" id="chAta" role="group" aria-label="Preguntas rápidas">${ATAJOS.map((t) => `<button type="button" data-t="${t}">${t}</button>`).join("")}</div>
  <form class="chform" id="chForm"><textarea id="chTxt" rows="2" maxlength="1000" enterkeyhint="send" placeholder="Escribe tu pregunta" aria-label="Tu pregunta"></textarea><button class="btn primary" id="chEnv">Enviar</button></form>
</aside>`);
  if (!s) { sinClaude(); return; }
  sample = s;
  document.body.classList.add("con-claude");
  ponBotones();
  document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>(".preg");
    if (!b) return;
    e.preventDefault();
    senala(b);
    abre();
  });
  $("#chX").addEventListener("click", cierra);
  $("#chFondo").addEventListener("click", cierra);
  $("#chCan").addEventListener("click", () => cancela(true));
  $("#chAta").addEventListener("click", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>("button")?.dataset.t; if (t) void pregunta(t); });
  $("#chForm").addEventListener("submit", (e) => { e.preventDefault(); void pregunta(campo().value); });
  // Lo que se teclea aquí no es para el juego: los números no eligen opciones ni Intro comprueba.
  caja().addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); cierra(); }
    else if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.target === campo()) { e.preventDefault(); void pregunta(campo().value); }
  });
  matchMedia(ANCHO).addEventListener("change", () => { if (abierto()) coloca(); });
  // Con el teclado del móvil abierto, la hoja sube con él.
  const vv = window.visualViewport;
  const ajusta = (): void => { const tapa = Math.max(0, innerHeight - (vv?.height ?? innerHeight) - (vv?.offsetTop ?? 0)); caja().style.bottom = tapa > 80 ? `${tapa}px` : ""; caja().style.maxHeight = tapa > 80 ? `${vv!.height - 8}px` : ""; };
  vv?.addEventListener("resize", ajusta);
  vv?.addEventListener("scroll", ajusta);
  addEventListener("popstate", () => { if (abierto() && vista() === "home") cierra(); });
}
