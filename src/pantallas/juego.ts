import type { PasoCaso, Reto, RetoCaso, RetoComando, RetoOrden, RetoParejas, RetoTest, Shell } from "../contenido/tipos";
import { ajustaAyuda, nivelDe, NIVELES, QUE_AYUDA, type Nivel } from "../motor/ayuda";
import { fichasDeReto, nombreFicha } from "../motor/desglose";
import { comandosDeReto, CONCEPTO_SUBREDES, conoce, esIdea, faltanPorVer, marcaConocido } from "../motor/ensenanza";
import { formaValida } from "../motor/equivalentes";
import { fichasDeComando, RETO, ZONA } from "../motor/indice";
import { leeDato, ponDato, quitaDato } from "../motor/almacen";
import { propina, registra } from "../motor/progreso";
import { MODOS, type Modo, type Turno } from "../motor/sesiones";
import { bitsHTML, generaSubred, type RetoSubred } from "../motor/subredes";
import { baraja, dos, esc } from "../motor/util";
import { correccion } from "./correccion";
import { explicacionHTML, recordatorioHTML } from "./explicacion";
import { abreManual, cierraManual, manualAbierto } from "./manual";
import { pregunta, preguntando } from "./pregunta";
import { pintaResultado } from "./resultado";
import { $, anuncia, mostrar, vista } from "./vistas";

export type RetoEnJuego = Reto | RetoSubred;

export interface Respuesta {
  reto: RetoEnJuego;
  bien: boolean;
  enBlanco: boolean;
  /** Primera vez que sale en la ronda: es la que cuenta. */
  primera: boolean;
  dada: string;
}

export interface Partida {
  modo: Modo;
  /** Zona o lección de la ronda, para poder repetirla. */
  arg: string | null;
  turnos: Turno[];
  i: number;
  respuestas: Respuesta[];
  xp: number;
  vistos: string[];
  inicio: number;
  consultas: number;
  /** El turno `i` ya está respondido y apuntado: al recargar se pasa al siguiente. */
  respondido: boolean;
}

interface Opcion { texto: string; bien: boolean; blanco?: boolean }
type Lado = "L" | "R";

/** Lo que pasa en el reto que está en pantalla. */
interface Mano {
  cerrado: boolean;
  pista: boolean;
  opciones: Opcion[];
  elegida: number | null;
  orden: number[];
  puestas: number[];
  izquierda: number[];
  derecha: number[];
  unidas: number[];
  fallos: number;
  marcada: { lado: Lado; i: number } | null;
  paso: number;
  casoLimpio: boolean;
  quedanPasos: boolean;
}

const TIPOS: Record<RetoEnJuego["tipo"], string> = { test: "Elige la respuesta", comando: "Construye el comando", orden: "Ordena los pasos", parejas: "Empareja", caso: "Caso de soporte", subred: "Subredes" };
const XP: Record<RetoEnJuego["tipo"], number> = { test: 10, comando: 15, orden: 15, parejas: 15, caso: 25, subred: 10 };
export const PROMPT: Record<Shell, string> = { lx: "admin@srv01:~$", ps: "PS C:\\>", cmd: "C:\\>", az: "admin@Azure:~$" };
const COLORES = ["#7fe0b5", "#ffd166", "#6cc3ff", "#ff8a73", "#c9a7ff", "#9be15d"];
const MINUTOS_SIMULACRO = 24;
const CLAVE_PARTIDA = "guardia.partida.v1";

let P: Partida | null = null;
let A: Mano;
let reloj: ReturnType<typeof setInterval> | undefined;
let alSalir: () => void = () => {};
/** Explicación en pantalla, si el reto todavía está esperando a que se enseñe un comando. */
let ensenando: string | null = null;

const area = (): HTMLElement => $("#pArea");
/**
 * Repintar destruye el botón pulsado y el foco se perdería. Después se devuelve al mismo botón o, si ya no se puede
 * usar, al siguiente de su clase; sin más fichas, a «Comprobar».
 */
function sinPerderElFoco(pinta: () => void): void {
  const b = document.activeElement instanceof HTMLButtonElement && area().contains(document.activeElement) ? document.activeElement : null;
  const clase = b?.classList[0], igual = b ? Object.entries(b.dataset).map(([k, v]) => `[data-${k}="${v}"]`).join("") : "";
  const indice = b && clase ? [...area().querySelectorAll(`.${clase}`)].indexOf(b) : -1;
  pinta();
  if (!b || document.activeElement !== document.body) return;
  const libres = (s: string): HTMLButtonElement[] => [...area().querySelectorAll<HTMLButtonElement>(s)].filter((x) => !x.disabled);
  const mismos = clase ? [...area().querySelectorAll<HTMLButtonElement>(`.${clase}`)] : [];
  const destino = (clase && igual ? libres(`.${clase}${igual}`)[0] : b.id ? libres(`#${b.id}`)[0] : undefined)
    ?? mismos.slice(indice).find((x) => !x.disabled) ?? mismos.find((x) => !x.disabled) ?? libres(".chip, .oitem, .mi")[0]
    ?? (boton("#pCheck").disabled || boton("#pCheck").hidden ? undefined : boton("#pCheck"));
  destino?.focus({ preventScroll: true });
}
const boton = (s: string): HTMLButtonElement => $<HTMLButtonElement>(s);
const esExamen = (): boolean => P?.modo === "simulacro";

function actual(): RetoEnJuego {
  const t = P!.turnos[P!.i]!;
  return typeof t === "string" ? RETO.get(t)!.reto : t;
}

/* ---------- la ronda ---------- */
export function empieza(modo: Modo, turnos: Turno[], arg: string | null = null): void {
  if (!turnos.length) return;
  P = { modo, arg, turnos, i: 0, respuestas: [], xp: 0, vistos: [], inicio: Date.now(), consultas: 0, respondido: false };
  abrePartida();
}

function abrePartida(): void {
  jugada = { modo: P!.modo, arg: P!.arg };
  mostrar("play");
  clearInterval(reloj);
  $("#pTimer").hidden = true;
  if (__CLAUDE__) document.body.classList.toggle("en-examen", esExamen());
  if (esExamen()) arrancaReloj();
  pintaReto();
}

function guardaPartida(): void {
  // Sin almacenamiento, la ronda solo vive en esta pestaña.
  if (P) ponDato(CLAVE_PARTIDA, JSON.stringify({ ...P, respuestas: P.respuestas.map((r) => ({ ...r, reto: r.reto.tipo === "subred" ? r.reto : r.reto.id })) }));
  else quitaDato(CLAVE_PARTIDA);
}

/** Continúa la ronda que quedó a medias al recargar o cerrar. */
export function reanuda(): boolean {
  try {
    const g = JSON.parse(leeDato(CLAVE_PARTIDA) ?? "null");
    if (!g || !MODOS.includes(g.modo) || !Array.isArray(g.turnos) || !Array.isArray(g.respuestas)) return false;
    const vale = (t: Turno): boolean => (typeof t === "string" ? RETO.has(t) : t?.tipo === "subred");
    if (!g.turnos.length || !g.turnos.every(vale) || !(g.i >= 0 && g.i < g.turnos.length)) return false;
    if (!g.respuestas.every((r: { reto: Turno } | null) => r && vale(r.reto))) return false;
    // Una ronda guardada por otra versión puede no traer todos los campos.
    const num = (x: unknown, si: number): number => (typeof x === "number" && Number.isFinite(x) ? x : si);
    P = { modo: g.modo, arg: typeof g.arg === "string" ? g.arg : null, turnos: g.turnos, i: g.i, xp: num(g.xp, 0), inicio: num(g.inicio, Date.now()), consultas: num(g.consultas, 0), vistos: Array.isArray(g.vistos) ? g.vistos : [], respondido: g.respondido === true, respuestas: g.respuestas.map((r: { reto: Turno }) => ({ ...r, reto: typeof r.reto === "string" ? RETO.get(r.reto)!.reto : r.reto })) };
  } catch { return false; }
  if ((P.modo === "zona" || P.modo === "leccion") && !P.arg) { P = null; return false; }
  if (P.respondido) {
    P.respondido = false;
    P.i++;
    if (P.i >= P.turnos.length) { termina(); return true; }
  }
  abrePartida();
  return true;
}
let jugada: { modo: Modo; arg: string | null } | null = null;
/** Modo de la última ronda abierta, para poder repetirla aunque ya haya terminado. */
export const modoEnJuego = (): { modo: Modo; arg: string | null } | null => jugada;

function arrancaReloj(): void {
  const tic = (): void => {
    if (!P || !esExamen()) { clearInterval(reloj); return; }
    const queda = Math.max(0, MINUTOS_SIMULACRO * 60_000 - (Date.now() - P.inicio));
    $("#pTimer").hidden = false;
    $("#pTimer").textContent = `${Math.floor(queda / 60_000)}:${dos(Math.floor(queda / 1000) % 60)}`;
    if (!queda) termina();
  };
  reloj = setInterval(tic, 1000);
  tic();
}

export function abandona(): void {
  clearInterval(reloj);
  ensenando = null;
  P = null;
  guardaPartida();
  alSalir();
}

/** Con respuestas ya dadas, salir se confirma: la ronda se pierde (lo respondido sigue apuntado). */
export async function pideSalir(): Promise<void> {
  if (P?.respuestas.length && !(await pregunta(esExamen() ? "¿Dejar el simulacro?" : "¿Dejar la ronda?", "Lo que ya has respondido queda apuntado, pero la ronda no se podrá continuar.", "Salir", "Seguir jugando"))) return;
  if (P) abandona();
}

function termina(): void {
  clearInterval(reloj);
  const p = P;
  if (!p) return;
  jugada = { modo: p.modo, arg: p.arg };
  P = null;
  guardaPartida();
  pintaResultado(p);
  mostrar("done");
}

function siguiente(): void {
  if (!P || ensenando) return;
  if (A.quedanPasos) {
    A.quedanPasos = false;
    A.paso++;
    cierraHoja();
    pintaPaso(actual() as RetoCaso);
    enfocaReto();
    $("#pBody").scrollTop = 0;
    return;
  }
  P.i++;
  P.respondido = false;
  if (P.i >= P.turnos.length) termina(); else pintaReto();
}

/* ---------- enseñar antes de preguntar ---------- */
function pintaExplicacion(k: string, faltan: number): void {
  ensenando = k;
  cierraHoja();
  for (const s of ["#pHint", "#pRec", "#pNivel"]) $(s).hidden = true;
  $("#pKind").textContent = faltan > 1 ? `Antes del reto · quedan ${faltan} explicaciones` : "Antes del reto";
  $("#pQ").hidden = true;
  area().innerHTML = explicacionHTML(k);
  $("#pMan").hidden = esIdea(k);
  $("#pKnow").hidden = false;
  const ok = boton("#pCheck");
  ok.hidden = false;
  ok.disabled = false;
  ok.textContent = faltan > 1 ? "Entendido" : k.startsWith("concepto:") ? "Entendido, a practicar" : "Entendido, a usarlo";
  $("#pBody").scrollTop = 0;
}
function cierraExplicacion(como: "visto" | "sabido"): void {
  marcaConocido(ensenando!, como);
  ensenando = null;
  pintaReto();
}

/** Tema del que depende la ayuda: la lección. Las subredes sueltas cuentan para la suya. */
const temaDe = (r: RetoEnJuego): string => (r.tipo === "subred" ? "rd4" : RETO.get(r.id)!.leccion.id);
const nivel = (): Nivel => (esExamen() ? 2 : nivelDe(temaDe(actual())));

function pintaAyuda(r: RetoEnJuego): void {
  const n = nivel(), chapa = $("#pNivel"), caja = $("#pRec");
  chapa.hidden = esExamen();
  chapa.textContent = NIVELES[n];
  chapa.title = QUE_AYUDA[n];
  // En las preguntas el recordatorio habla de todo lo que se ve, no solo de la respuesta, para no chivarla.
  const ks = n === 2 || r.tipo === "subred" ? [] : r.tipo === "comando" ? comandosDeReto(r).filter((k) => !k.startsWith("concepto:")) : fichasAhora();
  caja.hidden = !ks.length;
  caja.innerHTML = ks.length ? recordatorioHTML(ks.slice(0, 4), n === 0) : "";
}

/* ---------- pintar un reto ---------- */
function pintaReto(): void {
  if (!P) return;
  guardaPartida();
  const r = actual(), examen = esExamen();
  ensenando = null;
  A = { cerrado: false, pista: false, opciones: [], elegida: null, orden: [], puestas: [], izquierda: [], derecha: [], unidas: [], fallos: 0, marcada: null, paso: 0, casoLimpio: true, quedanPasos: false };
  const zona = r.tipo === "subred" ? ZONA.get("rd")! : RETO.get(r.id)!.zona;
  document.documentElement.style.setProperty("--zc", zona.color);
  cierraHoja();
  $("#pFill").style.width = `${(P.i / P.turnos.length) * 100}%`;
  $("#pCount").textContent = `${P.i + 1}/${P.turnos.length}`;
  $("#pKind").textContent = `${zona.nombre} · ${examen ? "Simulacro" : TIPOS[r.tipo]}`;
  $("#pQ").textContent = r.tipo === "subred" && !examen ? r.corto : r.enunciado;
  if (!examen) {
    const faltan = r.tipo === "subred" ? CONCEPTO_SUBREDES.filter((k) => !conoce(k)) : faltanPorVer(r);
    if (faltan.length) { pintaExplicacion(faltan[0]!, faltan.length); enfocaReto(); return; }
  }
  const guiado = nivel() === 0;
  $("#pKnow").hidden = true;
  $("#pQ").hidden = r.tipo === "caso";
  $("#pHint").hidden = r.tipo === "caso" || nivel() === 2;
  boton("#pHint").disabled = false;
  const ok = boton("#pCheck");
  ok.hidden = r.tipo === "parejas";
  ok.disabled = true;
  ok.textContent = "Comprobar";
  switch (r.tipo) {
    case "test": A.opciones = creaOpciones(r); pintaOpciones(); break;
    case "subred": pintaSubred(r); break;
    case "comando": {
      // Guiado: menos trampas y la primera ficha puesta.
      const buenas = r.validos[0]!.length, indices = fichasDeComando(r).map((_, i) => i);
      A.orden = baraja(guiado ? [...indices.slice(0, buenas), ...baraja(indices.slice(buenas)).slice(0, 2)] : indices);
      if (guiado && buenas > 1) ponSiguienteFicha(r); else pintaTerminal(r);
      break;
    }
    case "orden":
      do A.orden = baraja(r.pasos.map((_, i) => i)); while (A.orden.every((v, i) => v === i));
      if (guiado && r.pasos.length > 3) ponSiguientePaso(r); else pintaOrden(r);
      break;
    case "parejas":
      A.izquierda = baraja(r.parejas.map((_, i) => i));
      A.derecha = baraja(r.parejas.map((_, i) => i));
      if (guiado && r.parejas.length > 3) uneUna(r); else pintaParejas(r);
      break;
    case "caso": pintaPaso(r); break;
  }
  ajustaBotonManual();
  pintaAyuda(r);
  $("#pBody").scrollTop = 0;
  enfocaReto();
}

/** Textos que el jugador tiene delante, en su orden barajado. */
function aLaVista(r: Reto): string[] {
  switch (r.tipo) {
    case "test": case "caso": return A.opciones.map((o) => o.texto);
    case "comando": { const f = fichasDeComando(r); return A.orden.map((i) => f[i]!); }
    case "orden": return A.orden.map((i) => r.pasos[i]!);
    case "parejas": return [...A.izquierda.map((i) => r.parejas[i]![0]), ...A.derecha.map((i) => r.parejas[i]![1])];
  }
}
function fichasAhora(): string[] {
  const r = actual();
  return r.tipo === "subred" ? [] : fichasDeReto(r, { despues: A.cerrado, paso: A.paso, visible: aLaVista(r) });
}
const marcasAhora = (): string[] => { const r = actual(); return r.tipo === "comando" ? fichasDeComando(r) : []; };
function ajustaBotonManual(): void { $("#pMan").hidden = esExamen() || !fichasAhora().length; }

function consultaManual(primera?: string): void {
  if (!P) return;
  P.consultas++;
  abreManual(fichasAhora(), marcasAhora(), { primera, contexto: "Consultarlo no resta XP: es lo que harás en el trabajo." });
}

/* opciones: tipo test, subredes y casos */
function creaOpciones(r: Pick<RetoTest, "correcta" | "falsas">): Opcion[] {
  // Guiado: una opción falsa menos.
  const falsas = nivel() === 0 && r.falsas.length > 2 ? baraja(r.falsas).slice(0, 2) : r.falsas;
  const o: Opcion[] = baraja([{ texto: r.correcta, bien: true }, ...falsas.map((texto) => ({ texto, bien: false }))]);
  if (esExamen()) o.push({ texto: "Dejar en blanco (no resta)", bien: false, blanco: true });
  return o;
}
const opcionesHTML = (): string => `<div class="opts" role="group" aria-label="Opciones">${A.opciones.map((o, i) => `<button class="opt${o.blanco ? " blank" : ""}" data-i="${i}" aria-pressed="false"><span class="n">${i + 1}</span><span>${esc(o.texto)}</span></button>`).join("")}</div>`;
const botonesOpcion = (): HTMLButtonElement[] => [...area().querySelectorAll<HTMLButtonElement>(".opt")];

function pintaOpciones(antes = "", despues = ""): void {
  area().innerHTML = antes + opcionesHTML() + despues;
  for (const b of botonesOpcion()) b.addEventListener("click", () => {
    if (A.cerrado) return;
    A.elegida = Number(b.dataset.i);
    for (const x of botonesOpcion()) { x.classList.toggle("sel", x === b); x.setAttribute("aria-pressed", String(x === b)); }
    boton("#pCheck").disabled = false;
  });
}
function corrigeOpciones(): void {
  for (const b of botonesOpcion()) {
    const i = Number(b.dataset.i);
    b.disabled = true;
    // El signo acompaña al color: acierto y fallo no se distinguen solo por él.
    const marca = (clase: string, signo: string, dice: string): void => { b.classList.add(clase); b.querySelector(".n")!.innerHTML = `${signo}<span class="oculto"> ${dice}: </span>`; };
    if (A.opciones[i]!.bien) marca("good", "✓", "Respuesta correcta");
    else if (i === A.elegida) marca("bad", "✗", "Tu respuesta, incorrecta");
  }
}

function pintaSubred(r: RetoSubred): void {
  A.opciones = creaOpciones(r);
  // En el simulacro no hay ayudas: ni la IP en grande ni la vista en binario.
  if (esExamen()) { pintaOpciones(); return; }
  if (nivel() === 2) { pintaOpciones(`<p class="subip">${esc(r.grande)}</p>`); return; }
  pintaOpciones(`<p class="subip">${esc(r.grande)}</p>`, `<div class="tools"><span>¿Atascado? Mira los bits.</span><button id="bitsB" aria-expanded="false">Ver en binario</button></div><div id="bitsV" hidden>${bitsHTML(r.ip, r.prefijo, r.clase)}</div>`);
  $("#bitsB").addEventListener("click", () => {
    const v = $("#bitsV");
    v.hidden = !v.hidden;
    $("#bitsB").setAttribute("aria-expanded", String(!v.hidden));
    $("#bitsB").textContent = v.hidden ? "Ver en binario" : "Ocultar binario";
  });
  if (nivel() === 0) $("#bitsB").click();
}

/* construir un comando con fichas */
const construido = (r: RetoComando): string[] => { const f = fichasDeComando(r); return A.puestas.map((i) => f[i]!); };
function pintaTerminal(r: RetoComando): void {
  const f = fichasDeComando(r);
  area().innerHTML = `<div class="term">${r.contexto ? `<pre>${esc(r.contexto)}</pre>` : ""}<div class="cl"><span class="pr">${esc(PROMPT[r.shell ?? "lx"])}</span>${A.puestas.map((pi, k) => `<button class="tk" data-k="${k}" aria-label="Quitar ${esc(f[pi])}">${esc(f[pi])}</button>`).join("")}<i class="cur"></i></div></div>
    <div class="tools"><span>Toca las fichas en orden. Toca una del terminal para quitarla.</span><button id="tClr"${A.puestas.length ? "" : " disabled"}>Borrar</button></div>
    <div class="pool">${A.orden.map((pi) => `<button class="chip" data-p="${pi}"${A.puestas.includes(pi) ? " disabled" : ""}>${esc(f[pi])}</button>`).join("")}</div>`;
  const cambia = (fn: () => void) => () => { if (A.cerrado) return; fn(); sinPerderElFoco(() => pintaTerminal(r)); };
  area().querySelectorAll<HTMLElement>(".chip").forEach((b) => b.addEventListener("click", cambia(() => A.puestas.push(Number(b.dataset.p)))));
  area().querySelectorAll<HTMLElement>(".tk").forEach((b) => b.addEventListener("click", cambia(() => A.puestas.splice(Number(b.dataset.k), 1))));
  $("#tClr").addEventListener("click", cambia(() => { A.puestas = []; }));
  boton("#pCheck").disabled = !A.puestas.length || A.cerrado;
}

/* ordenar pasos */
function pintaOrden(r: RetoOrden): void {
  area().innerHTML = `<div class="slots">${A.puestas.map((oi, k) => `<button class="slot" data-k="${k}">${esc(r.pasos[oi])}</button>`).join("")}</div>
    <div class="opool">${A.orden.map((oi) => `<button class="oitem" data-o="${oi}"${A.puestas.includes(oi) ? " disabled" : ""}>${esc(r.pasos[oi])}</button>`).join("")}</div>`;
  const cambia = (fn: () => void) => () => { if (A.cerrado) return; fn(); sinPerderElFoco(() => pintaOrden(r)); };
  area().querySelectorAll<HTMLElement>(".oitem").forEach((b) => b.addEventListener("click", cambia(() => A.puestas.push(Number(b.dataset.o)))));
  area().querySelectorAll<HTMLElement>(".slot").forEach((b) => b.addEventListener("click", cambia(() => A.puestas.splice(Number(b.dataset.k), 1))));
  boton("#pCheck").disabled = A.puestas.length !== r.pasos.length || A.cerrado;
}

/* emparejar */
function pintaParejas(r: RetoParejas): void {
  const celda = (lado: Lado, i: number): string => {
    const d = A.unidas.indexOf(i), sel = A.marcada?.lado === lado && A.marcada.i === i;
    return `<button class="mi${lado === "L" ? " k" : ""}${d >= 0 ? " done" : ""}${sel ? " sel" : ""}" data-s="${lado}" data-i="${i}" aria-pressed="${sel}"${d >= 0 ? " disabled" : ""}>${d >= 0 ? `<span class="pc" style="background:${COLORES[d % COLORES.length]}"><span class="oculto">Pareja </span>${d + 1}</span>` : ""}${esc(r.parejas[i]![lado === "L" ? 0 : 1])}</button>`;
  };
  area().innerHTML = `<div class="mgrid"><div class="mcol">${A.izquierda.map((i) => celda("L", i)).join("")}</div><div class="mcol">${A.derecha.map((i) => celda("R", i)).join("")}</div></div><p class="tools"><span>Toca uno de cada columna para unirlos.${A.fallos ? ` Fallos: ${A.fallos}.` : ""}</span></p>`;
  area().querySelectorAll<HTMLElement>(".mi").forEach((b) => b.addEventListener("click", () => tocaPareja(r, b.dataset.s as Lado, Number(b.dataset.i))));
}
function tocaPareja(r: RetoParejas, lado: Lado, i: number): void {
  if (A.cerrado) return;
  const otra = A.marcada;
  const repinta = (): void => sinPerderElFoco(() => pintaParejas(r));
  if (!otra || otra.lado === lado) { A.marcada = { lado, i }; repinta(); return; }
  A.marcada = null;
  if (otra.i === i) { A.unidas.push(i); repinta(); anuncia(`Unidas: ${r.parejas[i]!.join(", ")}.`); if (A.unidas.length === r.parejas.length) comprueba(); return; }
  A.fallos++;
  repinta();
  anuncia("No son pareja.");
  area().querySelectorAll(`.mi[data-s="${lado}"][data-i="${i}"], .mi[data-s="${otra.lado}"][data-i="${otra.i}"]`).forEach((b) => b.classList.add("bad"));
  vibra();
}

/* casos de soporte, paso a paso */
const pasoActual = (r: RetoCaso): PasoCaso => r.pasos[A.paso]!;
function pintaPaso(r: RetoCaso): void {
  const s = pasoActual(r);
  A.opciones = creaOpciones(s);
  A.elegida = null;
  A.cerrado = false;
  pintaOpciones(`<div class="ticket"><div class="th"><span>Ticket</span>Paso ${A.paso + 1} de ${r.pasos.length}</div><b>${esc(r.enunciado)}</b><p>${esc(r.ticket)}</p><div class="dots">${r.pasos.map((_, i) => `<i class="${i < A.paso ? "d" : i === A.paso ? "c" : ""}"></i>`).join("")}</div></div><p class="sq">${esc(s.pregunta)}</p>`);
  boton("#pCheck").disabled = true;
  ajustaBotonManual();
  pintaAyuda(r);
}

/* ---------- pista ---------- */
function quitaFalsas(cuantas: number): void {
  for (const b of baraja(botonesOpcion().filter((x) => !x.disabled && !A.opciones[Number(x.dataset.i)]!.bien)).slice(0, cuantas)) {
    b.classList.add("gone");
    b.classList.remove("sel");
    b.disabled = true;
    if (A.elegida === Number(b.dataset.i)) { A.elegida = null; boton("#pCheck").disabled = true; }
  }
}
function ponSiguienteFicha(r: RetoComando): void {
  const f = fichasDeComando(r), bueno = r.validos[0]!;
  let k = 0;
  while (k < A.puestas.length && f[A.puestas[k]!] === bueno[k]) k++;
  A.puestas = A.puestas.slice(0, k);
  const i = f.findIndex((t, idx) => t === bueno[k] && !A.puestas.includes(idx));
  if (i >= 0) A.puestas.push(i);
  pintaTerminal(r);
}
function ponSiguientePaso(r: RetoOrden): void {
  let k = 0;
  while (k < A.puestas.length && A.puestas[k] === k) k++;
  A.puestas = A.puestas.slice(0, k);
  if (k < r.pasos.length) A.puestas.push(k);
  pintaOrden(r);
}
function uneUna(r: RetoParejas): void {
  A.unidas.push(r.parejas.findIndex((_, n) => !A.unidas.includes(n)));
  A.marcada = null;
  pintaParejas(r);
  if (A.unidas.length === r.parejas.length) comprueba();
}
function pista(): void {
  const r = actual();
  if (A.cerrado || A.pista) return;
  A.pista = true;
  boton("#pHint").disabled = true;
  if (r.tipo === "test" || r.tipo === "subred") quitaFalsas(Math.max(1, A.opciones.length - 2));
  else if (r.tipo === "comando") ponSiguienteFicha(r);
  else if (r.tipo === "orden") ponSiguientePaso(r);
  else if (r.tipo === "parejas") uneUna(r);
}

/* ---------- corregir ---------- */
function comprueba(): void {
  if (ensenando) { cierraExplicacion("visto"); return; }
  if (!P || A.cerrado) return;
  const r = actual();
  switch (r.tipo) {
    case "test": case "subred": {
      if (A.elegida === null) return;
      const o = A.opciones[A.elegida]!;
      corrigeOpciones();
      // Ya respondida, la vista en binario puede enseñarlo todo.
      const bits = area().querySelector("#bitsV");
      if (r.tipo === "subred" && bits) bits.innerHTML = bitsHTML(r.ip, r.prefijo);
      cierra(o.bien, !!o.blanco);
      break;
    }
    case "comando": cierra(formaValida(r, construido(r)) !== null); break;
    case "orden": if (A.puestas.length === r.pasos.length) cierra(A.puestas.every((v, i) => v === i)); break;
    case "parejas": cierra(A.fallos === 0); break;
    case "caso": compruebaPaso(r); break;
  }
}

function compruebaPaso(r: RetoCaso): void {
  if (A.elegida === null) return;
  const s = pasoActual(r), bien = A.opciones[A.elegida]!.bien;
  if (!bien) A.casoLimpio = false;
  corrigeOpciones();
  const cuerpo = (bien ? "" : `<div class="ans"><small>Lo más correcto</small>${esc(s.correcta)}</div>`) + `<p class="ex">${esc(s.explicacion)}</p>` + (s.salida ? `<div class="term"><pre>${esc(s.salida)}</pre></div>` : "");
  if (A.paso < r.pasos.length - 1) {
    A.quedanPasos = true;
    A.cerrado = true;
    hoja(bien, bien ? "Bien visto" : "Así no", cuerpo);
    if (!bien) vibra();
    return;
  }
  cierra(A.casoLimpio, false, { cuerpo, ultimoBien: bien });
}

function cierra(bien: boolean, enBlanco = false, caso?: { cuerpo: string; ultimoBien: boolean }): void {
  const p = P!, r = actual(), clave = r.tipo === "subred" ? `g${p.i}` : r.id;
  const primera = r.tipo === "subred" ? !r.repetida : !p.vistos.includes(clave);
  if (primera) p.vistos.push(clave);
  A.cerrado = true;
  let xp = bien ? (primera ? XP[r.tipo] : 3) : 0;
  if (bien && A.pista) xp = Math.ceil(xp / 2);
  // Dejar en blanco en el simulacro no es fallar: no se apunta ni programa un repaso.
  if (primera && !enBlanco) xp = registra(r.id, bien, xp);
  else if (bien) propina(r.id, xp);
  p.xp += xp;
  p.respuestas.push({ reto: r, bien, enBlanco, primera, dada: loQueDijo(r) });
  p.respondido = true;
  if (esExamen()) { guardaPartida(); setTimeout(siguiente, 120); return; }
  // Lo fallado vuelve al final de la ronda (en subredes, con otros números).
  if (!bien && primera) p.turnos.push(r.tipo === "subred" ? { ...generaSubred(r.clase), repetida: true } : r.id);
  guardaPartida();
  const cambio = primera ? ajustaAyuda(temaDe(r), bien, A.pista) : null;
  const puntos = xp ? `+${xp} XP` : "";
  const aviso = cambio ? avisoNivel(r, cambio) : "";
  if (r.tipo === "caso") hoja(bien, bien ? ["Caso resuelto", puntos].filter(Boolean).join(" · ") : caso!.ultimoBien ? "Caso cerrado, con algún tropiezo" : "Así no", caso!.cuerpo + (bien ? "" : `<p class="ex">Lo repetirás al final de la ronda.</p>`) + aviso);
  else hoja(bien, bien ? `¡Bien! ${puntos}` : "No era eso", correccion(r, bien, { construido: r.tipo === "comando" ? construido(r) : [], fallos: A.fallos, volvera: primera }) + aviso);
  if (!bien) vibra();
}

function avisoNivel(r: RetoEnJuego, cambio: "sube" | "baja"): string {
  const n = nivelDe(temaDe(r)), tema = r.tipo === "subred" ? "Subredes" : RETO.get(r.id)!.leccion.nombre;
  return `<p class="aviso"><b>${esc(tema)}: ${cambio === "sube" ? "pasas a" : "vuelves a"} «${NIVELES[n]}».</b> ${QUE_AYUDA[n]}</p>`;
}

function loQueDijo(r: RetoEnJuego): string {
  if (r.tipo === "test" || r.tipo === "subred") return A.elegida === null ? "" : A.opciones[A.elegida]!.texto;
  return r.tipo === "comando" ? construido(r).join(" ") : "";
}

function cierraHoja(): void { $("#pSheet").hidden = true; $("#pBody").inert = false; }
/** Al cambiar de reto, el foco va a lo nuevo: quien usa lector de pantalla lo oye y Tab empieza en sus opciones. */
function enfocaReto(): void {
  const t = area().querySelector<HTMLElement>(".expl h3, .sq") ?? ($("#pQ").hidden ? $("#pKind") : $("#pQ"));
  t.tabIndex = -1;
  t.focus({ preventScroll: true });
}

function hoja(bien: boolean, titulo: string, cuerpo: string): void {
  const s = $("#pSheet");
  s.hidden = false;
  s.scrollTop = 0;
  s.classList.toggle("ko", !bien);
  $("#sBody").innerHTML = cuerpo;
  $("#sTitle").textContent = titulo;
  $("#pBody").inert = true;
  anuncia(`${bien ? "Correcto" : "Incorrecto"}. ${titulo}. ${$("#sBody").querySelector(".ans")?.textContent ?? ""}`);
  const ks = fichasAhora();
  $("#sMore").innerHTML = ks.length ? `<small>En el manual:</small>${ks.slice(0, 6).map((k) => `<button class="chipm" data-k="${esc(k)}">${esc(nombreFicha(k))}</button>`).join("")}` : "";
  boton("#pCheck").disabled = true;
  setTimeout(() => $("#sNext").focus({ preventScroll: true }), 50);
}

function vibra(): void { try { navigator.vibrate?.(60); } catch { /* no disponible */ } }

/* ---------- eventos ---------- */
function teclado(e: KeyboardEvent): void {
  if (manualAbierto()) { if (e.key === "Escape") { e.preventDefault(); cierraManual(); } return; }
  if (vista() !== "play" || !P || preguntando() || e.ctrlKey || e.metaKey || e.altKey) return;
  const destino = e.target instanceof HTMLElement ? e.target.closest("button") : null;
  if (e.key === "Escape") { e.preventDefault(); void pideSalir(); return; }
  if (!$("#pSheet").hidden) {
    if (e.key === "Enter" && !destino?.classList.contains("chipm")) { e.preventDefault(); siguiente(); }
    return;
  }
  if (ensenando) {
    if (e.key === "Enter" && (!destino || destino.id === "pCheck")) { e.preventDefault(); cierraExplicacion("visto"); }
    return;
  }
  if (/^[1-9]$/.test(e.key)) {
    const b = botonesOpcion()[Number(e.key) - 1];
    if (b && !b.disabled) b.click();
  } else if (e.key === "Enter") {
    // Con el foco en una ficha u opción sin elegir, Intro la pulsa; en otro sitio, comprueba.
    if (destino && !destino.classList.contains("sel")) return;
    e.preventDefault();
    if (!boton("#pCheck").disabled && !boton("#pCheck").hidden) comprueba();
  } else if (e.key === "Backspace" && A.puestas.length && !A.cerrado) {
    const r = actual();
    e.preventDefault();
    A.puestas.pop();
    sinPerderElFoco(() => { if (r.tipo === "comando") pintaTerminal(r); else if (r.tipo === "orden") pintaOrden(r); });
  }
}

/* ---------- lo que hay en pantalla, para poder preguntar por ello ---------- */
export type EnJuego =
  | { que: "tarjeta"; clave: string }
  | { que: "reto"; turno: string; reto: RetoEnJuego; tema: string; corregido: boolean; bien: boolean; opciones: string[]; elegida: string; puesto: string[]; uniones: string[]; fallos: number; paso: number };
/** null fuera de una ronda y durante el simulacro, en el que no hay ayudas. */
export function enJuego(): EnJuego | null {
  if (!P || esExamen()) return null;
  if (ensenando) return { que: "tarjeta", clave: ensenando };
  const r = actual(), elegida = A.elegida === null ? undefined : A.opciones[A.elegida], corregido = A.cerrado;
  return {
    que: "reto", turno: `${P.inicio}.${P.i}.${A.paso}`, reto: r, corregido, fallos: A.fallos, paso: A.paso,
    tema: r.tipo === "subred" ? "Redes · Subredes" : `${RETO.get(r.id)!.zona.nombre} · ${RETO.get(r.id)!.leccion.nombre}`,
    bien: corregido && (r.tipo === "caso" ? !!elegida?.bien : !!P.respuestas.at(-1)?.bien),
    opciones: r.tipo === "subred" ? A.opciones.map((o) => o.texto) : aLaVista(r),
    elegida: elegida?.texto ?? "",
    puesto: r.tipo === "comando" ? construido(r) : r.tipo === "orden" ? A.puestas.map((i) => r.pasos[i]!) : [],
    uniones: r.tipo === "parejas" ? A.unidas.map((i) => r.parejas[i]!.join(" = ")) : [],
  };
}

export function conectaJuego(salir: () => void): void {
  alSalir = salir;
  $("#pCheck").addEventListener("click", comprueba);
  $("#pHint").addEventListener("click", pista);
  $("#pKnow").addEventListener("click", () => { if (ensenando) cierraExplicacion("sabido"); });
  $("#pMan").addEventListener("click", () => { if (ensenando) abreManual([ensenando]); else consultaManual(); });
  $("#sNext").addEventListener("click", siguiente);
  $("#sMore").addEventListener("click", (e) => { const c = (e.target as HTMLElement).closest<HTMLElement>(".chipm"); if (c) consultaManual(c.dataset.k); });
  $("#pClose").addEventListener("click", () => void pideSalir());
  document.addEventListener("keydown", teclado);
}
