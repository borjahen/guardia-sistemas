import { leeDato, ponDato, quitaDato } from "../motor/almacen";
import { tituloExplicacion } from "../motor/ensenanza";
import { cierraAveria, estado } from "../motor/progreso";
import { esc } from "../motor/util";
import { apuntaEvidencias, AVERIAS, hecha, pasoActual as pasoDe, pasosHechos, ponAlDia, type Averia, type Revision } from "../terminal/averias";
import { guardaEditor } from "../terminal/comandos/texto";
import { completa, sugerencias } from "../terminal/completar";
import { horaReloj, nuevaSesion, pasaTiempo, type Maquina, type Sesion } from "../terminal/maquina";
import type { Efecto, Trozo } from "../terminal/proceso";
import { ejecuta, prompt } from "../terminal/shell";
import { solucionHTML } from "./chuleta";
import { abreEditor, cierraEditor, conectaEditor, editorAbierto } from "./editor";
import { abreExplicacion, abreManual, manualAbierto } from "./manual";
import { abrePanel, cierraPanel, conectaPanel, panelAbierto } from "./panel-dns";
import { $, anuncia, mostrar, vista } from "./vistas";

export type ModoAveria = "guiada" | "solo";

interface Linea { tipo: "orden" | "1" | "2" | "sim" | "nota"; texto: string; prompt?: string }
/** Todo lo que hace falta para seguir la avería después de salir o recargar. */
interface Partida {
  id: string;
  modo: ModoAveria;
  /** Estaba en pantalla: al recargar se vuelve directamente a ella. */
  abierta: boolean;
  m: Maquina;
  s: Sesion;
  pantalla: Linea[];
  /** Pistas vistas en cada paso. */
  pistas: number[];
  /** Diagnósticos que ya se han visto, paso a paso. */
  vistas: boolean[];
  revision: Revision | null;
}

/** Cada avería guarda su propia partida. La primera versión solo tenía una para todas, en la clave sin id. */
const CLAVE_UNICA = "guardia.averia.v1";
const clave = (id: string): string => `${CLAVE_UNICA}.${id}`;
const MAX_LINEAS = 400;
const XP_GUIADA = 40, XP_SOLO = 80;
/** En solitario, cada pista pedida resta un poco, con un mínimo. */
const XP_POR_PISTA = 5, XP_MINIMA = 45;
const COMUNES = ["sudo", "ls", "cd", "cat", "tail", "grep", "nano"];
const TECLAS = ["Intro", "Tab", "↑", "↓", "/", "-", "|", "~", ".", "*", ">", '"', "⌫"];

let P: Partida | null = null;
let a: Averia;
let alSalir = (): void => {}, alVerChuleta = (): void => {};
let indice = 0, borrador = "", plegada = false, cerrando = false;

const entrada = (): HTMLInputElement => $<HTMLInputElement>("#tIn");
const tactil = (): boolean => matchMedia("(pointer:coarse)").matches;
const enfoca = (): void => { if (!tactil()) entrada().focus({ preventScroll: true }); };

/* ---------- abrir, guardar y reanudar ---------- */
function leeGuardada(id: string): Partida | null {
  try {
    const g = JSON.parse(leeDato(clave(id)) ?? "null") as Partida | null, av = AVERIAS.find((x) => x.id === id);
    if (!g || g.id !== id || !av || g.m?.raiz?.tipo !== "carpeta" || !Array.isArray(g.pantalla) || !Array.isArray(g.s?.historial) || g.pistas?.length !== av.pasos.length) return null;
    g.m = ponAlDia(g.m);
    if (g.vistas?.length !== av.pasos.length) g.vistas = repasa(av, g.s.historial);
    // Se comprueba que el estado guardado se puede usar antes de ofrecerlo.
    av.revisa(structuredClone(g.m));
    return g;
  } catch { return null; }
}
/** Diagnósticos de una partida de la primera versión, que no los guardaba: se repiten sus órdenes en un servidor nuevo. */
function repasa(av: Averia, historial: readonly string[]): boolean[] {
  const m = av.prepara(), s = nuevaSesion();
  let vistas = av.pasos.map(() => false);
  for (const l of historial) vistas = apuntaEvidencias(av, m, vistas, hecha(l, s, ejecuta(m, s, l)));
  return vistas;
}
/** Pasa la partida de la primera versión a su sitio nuevo. */
export function traeDeLaPrimeraVersion(): void {
  const t = leeDato(CLAVE_UNICA);
  if (t === null) return;
  try {
    const id = (JSON.parse(t) as { id?: unknown }).id;
    if (typeof id === "string" && (leeDato(clave(id)) !== null || !ponDato(clave(id), t))) return;
  } catch { /* no se puede leer: no hay nada que conservar */ }
  quitaDato(CLAVE_UNICA);
}
function guarda(): void { if (P) ponDato(clave(P.id), JSON.stringify(P)); }

export const averiaEnCurso = (id: string): { modo: ModoAveria } | null => leeGuardada(id);
/** La que estaba en pantalla al recargar, si la había. */
export const averiaAbierta = (): string | null => AVERIAS.find((x) => leeGuardada(x.id)?.abierta)?.id ?? null;

export function abreTerminal(av: Averia, modo: ModoAveria): void {
  P = {
    id: av.id, modo, abierta: true, m: av.prepara(), s: nuevaSesion(), pistas: av.pasos.map(() => 0), vistas: av.pasos.map(() => false), revision: null,
    pantalla: [{ tipo: "nota", texto: "Has entrado por SSH en srv01, el servidor de las webs de clientes. Tu usuario es admin y puedes usar sudo; aquí no te pedirá contraseña." }],
  };
  monta();
}
export function reanudaTerminal(id: string): boolean {
  const g = leeGuardada(id);
  if (!g) return false;
  P = { ...g, abierta: true };
  monta();
  return true;
}

function monta(): void {
  const p = P!;
  a = AVERIAS.find((x) => x.id === p.id)!;
  cerrando = false;
  plegada = matchMedia("(max-width:860px)").matches && p.s.historial.length > 0;
  indice = p.s.historial.length;
  cierraEditor();
  if (panelAbierto()) cierraPanel();
  $("#term").classList.remove("cerrando");
  $("#tTitulo").textContent = a.nombre;
  $("#tModo").textContent = p.modo === "guiada" ? "Con guía" : "En solitario";
  entrada().value = "";
  $("#tPant").innerHTML = p.pantalla.map(lineaHTML).join("");
  mostrar("term");
  $("#tPant").scrollTop = $("#tPant").scrollHeight;
  refresca();
  enfoca();
}

/* ---------- pantalla ---------- */
function lineaHTML(l: Linea): string {
  if (l.tipo === "orden") return `<div class="or"><span class="pr">${esc(l.prompt)}</span>${esc(l.texto)}</div>`;
  if (l.tipo === "sim") return `<span class="sim"><b>Simulador:</b> ${esc(l.texto.trimEnd())}</span>`;
  if (l.tipo === "nota") return `<span class="sim">${esc(l.texto)}</span>`;
  return `<span${l.tipo === "2" ? ' class="e"' : ""}>${esc(l.texto)}</span>`;
}
function escribe(ls: Linea[]): void {
  const p = P!, pant = $("#tPant");
  p.pantalla.push(...ls);
  const sobran = p.pantalla.length - MAX_LINEAS;
  if (sobran > 0) { p.pantalla.splice(0, sobran); pant.innerHTML = p.pantalla.map(lineaHTML).join(""); } else pant.insertAdjacentHTML("beforeend", ls.map(lineaHTML).join(""));
  pant.scrollTop = pant.scrollHeight;
}
const deTrozo = (t: Trozo): Linea => ({ tipo: t.canal === "sim" ? "sim" : t.canal === 1 ? "1" : "2", texto: t.texto });

function refresca(): void {
  const p = P!;
  $("#tPrompt").innerHTML = `<bdi>${esc(prompt(p.m, p.s))}</bdi>`;
  pintaGuia();
  pintaFichas();
  guarda();
}

/* ---------- ejecutar ---------- */
function corre(linea: string): void {
  const p = P!, orden: Linea = { tipo: "orden", texto: linea, prompt: prompt(p.m, p.s) };
  const r = ejecuta(p.m, p.s, linea);
  escribe([orden, ...r.trozos.map(deTrozo)]);
  p.vistas = apuntaEvidencias(a, p.m, p.vistas, hecha(linea, p.s, r));
  indice = p.s.historial.length;
  borrador = "";
  // Cualquier orden puede haber cambiado algo: la revisión anterior ya no vale.
  p.revision = null;
  if (matchMedia("(max-width:860px)").matches) plegada = true;
  if (r.efecto) aplica(r.efecto);
  refresca();
}
function aplica(e: Efecto): void {
  const p = P!, volver = (): void => { refresca(); enfoca(); };
  switch (e.tipo) {
    case "limpiar": p.pantalla = []; $("#tPant").innerHTML = ""; break;
    case "manual": abreManual([e.ficha], [], { contexto: "En un servidor real, el manual sale en inglés." }); break;
    case "visor": abreEditor({ titulo: e.titulo, texto: e.texto, guarda: null, cierra: volver }); break;
    case "editor":
      abreEditor({
        titulo: e.ruta, texto: e.texto, linea: e.linea, cierra: volver,
        aviso: e.soloLectura ? "No tienes permiso para guardar este archivo. Puedes mirarlo; para cambiarlo, ábrelo con sudo." : e.nuevo ? "Archivo nuevo" : "",
        guarda: (t) => {
          pasaTiempo(p.m, 20);
          const error = guardaEditor(p.m, e.usuario, e.ruta, t);
          guarda();
          return error;
        },
      });
      break;
  }
}

/* ---------- panel de DNS ---------- */
/** IP que han salido en la terminal, para poder tocarlas en vez de escribirlas. Sin las del propio equipo. */
function ipsVistas(): string[] {
  const t = P!.pantalla.filter((l) => l.tipo === "1").map((l) => l.texto).join("\n");
  return [...new Set([...t.matchAll(/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])/g)].map((x) => x[0]))].filter((ip) => !/^(127|0|255)\./.test(ip) && !/\.(0|255)$/.test(ip)).slice(-6);
}
function adelantaHora(): void {
  const p = P!;
  pasaTiempo(p.m, 3600);
  p.revision = null;
  const texto = `Ha pasado una hora: son las ${horaReloj(p.m.ahora).slice(0, 5)}.`;
  escribe([{ tipo: "nota", texto }]);
  anuncia(texto);
  refresca();
}
function panel(): void {
  const p = P!;
  abrePanel({
    zona: a.panel!, m: p.m, vistas: ipsVistas, adelanta: adelantaHora, cierra: () => { refresca(); enfoca(); },
    cambia: () => {
      pasaTiempo(p.m, 20);
      p.revision = null;
      escribe([{ tipo: "nota", texto: `Panel de DNS. ${p.m.dns!.cambios[0] ?? ""}` }]);
      refresca();
    },
  });
}

function historial(d: number): void {
  const h = P!.s.historial, i = entrada();
  if (indice === h.length) borrador = i.value;
  indice = Math.max(0, Math.min(h.length, indice + d));
  i.value = indice === h.length ? borrador : h[indice]!;
  i.setSelectionRange(i.value.length, i.value.length);
  pintaFichas();
}
function tab(): void {
  const i = entrada(), p = P!, r = completa(p.m, p.s, i.value);
  i.value = r.linea;
  if (r.candidatos.length) escribe([{ tipo: "orden", texto: i.value, prompt: prompt(p.m, p.s) }, { tipo: "1", texto: `${r.candidatos.join("  ")}\n` }]);
  pintaFichas();
}
function intro(): void {
  const i = entrada(), v = i.value, p = P!;
  i.value = "";
  if (v.trim()) corre(v);
  else escribe([{ tipo: "orden", texto: "", prompt: prompt(p.m, p.s) }]);
}

/* ---------- fichas tocables ---------- */
function pintaFichas(): void {
  const p = P!, caja = $("#tSug");
  const ss = sugerencias(p.m, p.s, entrada().value, [...new Set([...COMUNES, ...a.requiere])], a.fichas);
  caja.innerHTML = ss.map((s) => `<button type="button" data-l="${esc(s.linea)}">${esc(s.rotulo)}</button>`).join("");
  caja.scrollLeft = 0;
}
function pulsa(k: string): void {
  const i = entrada();
  if (k === "Intro") { intro(); return; }
  if (k === "Tab") { tab(); return; }
  if (k === "↑" || k === "↓") { historial(k === "↑" ? -1 : 1); return; }
  // ⌫ borra la última palabra entera; el teclado ya borra letra a letra.
  if (k === "⌫") i.value = i.value.replace(/(?:[^\s/]+\/?|\/)\s*$/, "");
  else i.value = k === "|" || k === ">" ? `${i.value.trimEnd()} ${k} ` : i.value + k;
  pintaFichas();
}

/* ---------- guía, pistas y revisión ---------- */
const pasoActual = (): number => pasoDe(a, P!.m, P!.vistas);
const pistasVistas = (i: number): number => Math.max(P!.pistas[i]!, P!.modo === "guiada" ? 1 : 0);

function revisionHTML(r: Revision): string {
  return `<div class="revis${r.limpia ? " ok" : r.bien ? " ojo" : ""}" role="status"><b>${r.limpia ? "Avería resuelta" : r.bien ? "Funciona, pero todavía no está bien cerrada" : "Todavía no"}</b><p>${esc(r.resultado)}</p>${r.avisos.map((x) => `<p>${esc(x)}</p>`).join("")}${r.limpia ? `<button class="btn primary" data-q="cerrar">Cerrar la avería</button>` : ""}</div>`;
}
function pintaGuia(): void {
  const p = P!, guia = $("#tGuia"), guiada = p.modo === "guiada", i = pasoActual(), paso = a.pasos[i], r = p.revision;
  const vistas = paso ? pistasVistas(i) : 0, quedan = paso ? paso.pistas.length - vistas : 0;
  const resumen = r ? (r.limpia ? "Avería resuelta" : r.resultado) : !paso ? "Todo listo para probarlo." : guiada ? `Paso ${i + 1}: ${paso.titulo}` : `Ticket de ${a.ticket.de}`;
  const hechos = pasosHechos(a, p.m, p.vistas), resuelta = !!r?.limpia;
  // Resuelta la avería, lo pendiente sobra: se quedan los pasos que sí se dieron, sin apuntar los que no.
  const pasos = a.pasos.map((x, k) => ({ x, clase: hechos[k] ? "ya" : k === i ? "ahora" : "" })).filter((y) => !resuelta || y.clase === "ya");
  const fichasExpl = resuelta ? [] : guiada && paso ? paso.comandos : a.requiere;
  guia.classList.toggle("plegada", plegada);
  guia.innerHTML = `<div class="tresumen"><p>${esc(resumen)}</p>${a.panel && !resuelta ? `<button class="btn" data-q="panel">DNS</button>` : ""}<button class="btn" data-q="plegar" aria-expanded="${!plegada}">${plegada ? "Ver guía" : "Ocultar"}</button></div>
    ${r ? revisionHTML(r) : ""}
    <div class="ticket"><div class="th"><span>Ticket</span>${esc(a.ticket.de)}</div><p>${esc(a.ticket.texto)}</p></div>
    ${guiada && pasos.length ? `<ol class="pasos">${pasos.map(({ x, clase }) => `<li class="${clase}">${clase === "ya" ? '<span class="oculto">Hecho: </span>' : ""}${esc(x.titulo)}</li>`).join("")}</ol>` : ""}
    ${fichasExpl.length ? `<div class="expls"><small>${guiada ? "Para este paso te ayudan" : "Comandos que puedes necesitar"}</small>${fichasExpl.map((k) => `<button class="chipm" data-e="${esc(k)}">${esc(tituloExplicacion(k))}</button>`).join("")}</div>` : ""}
    ${vistas && !resuelta ? `<div class="pistas">${paso!.pistas.slice(0, vistas).map((x) => `<p>${esc(x)}</p>`).join("")}</div>` : ""}
    <div class="tbots">
      ${a.panel && !resuelta ? `<button class="btn" data-q="panel">Abrir el panel de DNS</button><button class="btn" data-q="hora">Adelantar una hora</button>` : ""}
      ${quedan && !resuelta ? `<button class="btn" data-q="pista">${vistas ? "Otra pista" : "Dame una pista"}</button>` : ""}
      ${vistas && !quedan && !resuelta ? `<p style="color:var(--mute)">No hay más pistas para este paso. Relee la última con la terminal delante.</p>` : ""}
      <button class="btn${r?.limpia ? "" : " primary"}" data-q="probar">${esc(a.prueba)}</button>
    </div>
    <button class="enl" data-q="reiniciar">Empezar de nuevo con el servidor como estaba</button>`;
}

function accion(q: string, b: HTMLElement): void {
  const p = P!;
  switch (q) {
    case "plegar": plegada = !plegada; pintaGuia(); break;
    case "pista": {
      const i = pasoActual();
      p.pistas[i] = pistasVistas(i) + 1;
      guarda();
      pintaGuia();
      $("#tGuia .pistas p:last-child").scrollIntoView({ block: "nearest" });
      break;
    }
    case "probar":
      pasaTiempo(p.m, 30);
      p.revision = a.revisa(p.m);
      plegada = false;
      refresca();
      $("#tGuia").scrollTop = 0;
      break;
    case "panel": panel(); break;
    case "hora": adelantaHora(); break;
    case "cerrar": pintaCierre(); break;
    case "reiniciar":
      if (b.dataset.seguro) abreTerminal(a, p.modo);
      else { b.dataset.seguro = "1"; b.textContent = "Se perderá lo que has hecho. Toca otra vez para empezar de nuevo"; }
      break;
  }
}

/* ---------- cierre: qué lo resolvió y por qué ---------- */
const MIN_PORQUE = 15;
function pintaCierre(): void {
  const p = P!, usados = [...new Set([...(a.panel ? p.m.dns!.cambios.map((c) => `Panel de DNS. ${c}`) : []), ...[...p.s.historial].reverse()])].filter((l) => !/^(clear|history|exit)$/.test(l)).slice(0, 8);
  cerrando = true;
  $("#term").classList.add("cerrando");
  $("#tGuia").classList.remove("plegada");
  $("#tGuia").innerHTML = `<form class="cierre" id="cForm">
    <h2>Cierra la avería</h2>
    <p>Escríbelo con tus palabras, como una nota para ti dentro de seis meses. Se guarda en tu chuleta.</p>
    <label for="cCmd">${a.panel ? "¿Qué cambio lo resolvió?" : "¿Qué comando lo resolvió?"}</label>
    <input id="cCmd" type="text" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off">
    <div class="pool">${usados.map((l) => `<button type="button" class="chip" data-c="${esc(l)}">${esc(l)}</button>`).join("")}</div>
    <label for="cPor">¿Por qué funcionó?</label>
    <textarea id="cPor" rows="4" placeholder="La causa era… y con esto…"></textarea>
    <p class="falta" id="cFalta" role="alert"></p>
    <button class="btn primary" type="submit">Guardar en mi chuleta</button>
    <button class="btn" type="button" id="cSin" hidden>Ver la solución sin guardar la nota</button></form>`;
  $("#cSin").addEventListener("click", () => cierra($<HTMLInputElement>("#cCmd").value.trim(), $<HTMLTextAreaElement>("#cPor").value.trim(), true));
  $("#tGuia").querySelectorAll<HTMLElement>("[data-c]").forEach((b) => b.addEventListener("click", () => { $<HTMLInputElement>("#cCmd").value = b.dataset.c!; }));
  $("#cForm").addEventListener("submit", (e) => { e.preventDefault(); cierra($<HTMLInputElement>("#cCmd").value.trim(), $<HTMLTextAreaElement>("#cPor").value.trim()); });
  $("#term .tcuerpo").scrollTop = 0;
  if (!tactil()) $("#cCmd").focus();
}
function cierra(comando: string, porque: string, sinGuardar = false): void {
  const p = P!;
  if (!comando || porque.length < MIN_PORQUE) {
    $("#cFalta").textContent = comando ? "Cuenta un poco más el porqué: cuál era la causa y qué cambia el comando." : "Falta el comando. Puedes tocar uno de los que has usado.";
    $(comando ? "#cPor" : "#cCmd").focus();
    return;
  }
  const repetida = !!estado.averias[p.id]?.[p.modo], pistas = p.pistas.reduce((x, y) => x + y, 0);
  const gana = cierraAveria({ averia: p.id, modo: p.modo, comando, porque }, p.modo === "guiada" ? XP_GUIADA : Math.max(XP_MINIMA, XP_SOLO - pistas * XP_POR_PISTA));
  if (gana === null && !sinGuardar) {
    // No se borra la partida: la nota todavía no está a salvo.
    $("#cFalta").textContent = "No se ha podido guardar: el navegador no deja escribir o no queda espacio. Tu avería sigue abierta. Copia la nota, libera espacio y vuelve a intentarlo.";
    $("#cSin").hidden = false;
    return;
  }
  const xp = gana ?? 0;
  P = null;
  if (gana !== null) quitaDato(clave(a.id));
  $("#tGuia").innerHTML = `<div class="cierre"><h2>Avería cerrada</h2><p>${gana === null ? "La nota no se ha guardado: cópiala de aquí si la quieres conservar." : repetida ? "Ya la habías resuelto así, por lo que esta vez no suma XP." : `Has ganado ${xp} XP.`}${gana === null ? "" : " Tu nota está en la chuleta."}</p>
    <h3>Lo que has escrito</h3><p><code>${esc(comando)}</code></p><p>${esc(porque)}</p>
    <h3>Solución de referencia</h3>${solucionHTML(a)}
    <div class="dbtns"><button class="btn primary" id="cFin">Volver a las averías</button><button class="btn" id="cChu">Ver mi chuleta</button></div></div>`;
  $("#term .tcuerpo").scrollTop = 0;
  $("#cFin").addEventListener("click", alSalir);
  $("#cChu").addEventListener("click", alVerChuleta);
  $("#cFin").focus({ preventScroll: true });
}

/** Sale de la terminal. Lo hecho se guarda para continuar después. */
export function cierraTerminal(volver = true): void {
  if (P) { P.abierta = false; guarda(); P = null; }
  cierraEditor();
  if (panelAbierto()) cierraPanel();
  if (volver) alSalir();
}

/** Todo lo de la avería en pantalla, para poder preguntar por ella. `p` falta cuando ya está cerrada. */
export const enTerminal = (): { a: Averia; p: Readonly<Partida> | null; paso: number; pistas: string[]; resuelta: boolean; escribiendo: string } | null => {
  if (vista() !== "term" || !a) return null;
  const paso = P ? pasoActual() : -1;
  return { a, p: P, paso, pistas: P && paso >= 0 ? a.pasos[paso]!.pistas.slice(0, pistasVistas(paso)) : [], resuelta: !P || !!P.revision?.limpia, escribiendo: entrada().value };
};

function teclas(e: KeyboardEvent): void {
  const i = entrada();
  if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); historial(e.key === "ArrowUp" ? -1 : 1); }
  // Con la línea vacía, Tab sigue sirviendo para moverse por la página.
  else if (e.key === "Tab" && !e.shiftKey && i.value) { e.preventDefault(); tab(); }
  else if (e.ctrlKey && e.key === "l") { e.preventDefault(); corre("clear"); }
  else if (e.ctrlKey && e.key === "u") { e.preventDefault(); i.value = ""; pintaFichas(); }
  else if (e.ctrlKey && e.key === "c" && i.selectionStart === i.selectionEnd && !getSelection()?.toString()) {
    e.preventDefault();
    escribe([{ tipo: "orden", texto: `${i.value}^C`, prompt: prompt(P!.m, P!.s) }]);
    i.value = "";
    pintaFichas();
  }
}

export function conectaTerminal(salir: () => void, verChuleta: () => void): void {
  alSalir = salir;
  alVerChuleta = verChuleta;
  conectaEditor();
  conectaPanel();
  const boton = (e: Event, s: string): HTMLElement | null => (e.target as HTMLElement).closest<HTMLElement>(s);
  $("#tTeclas").innerHTML = TECLAS.map((k) => `<button type="button" data-k="${esc(k)}"${k === "Intro" ? ' class="intro"' : ""}${k === "⌫" ? ' aria-label="Borrar la última palabra"' : ""}>${esc(k)}</button>`).join("");
  $("#tForm").addEventListener("submit", (e) => { e.preventDefault(); intro(); });
  entrada().addEventListener("input", pintaFichas);
  entrada().addEventListener("keydown", teclas);
  // Las fichas no quitan el foco al campo: si el teclado está abierto, sigue abierto; si no, no se abre.
  for (const s of ["#tSug", "#tTeclas"]) $(s).addEventListener("mousedown", (e) => e.preventDefault());
  $("#tSug").addEventListener("click", (e) => { const b = boton(e, "button"); if (b) { entrada().value = b.dataset.l!; pintaFichas(); } });
  $("#tTeclas").addEventListener("click", (e) => { const b = boton(e, "button"); if (b) pulsa(b.dataset.k!); });
  $("#tGuia").addEventListener("click", (e) => { const b = boton(e, "[data-q]"); if (b && P) accion(b.dataset.q!, b); const x = boton(e, "[data-e]"); if (x) abreExplicacion(x.dataset.e!); });
  $("#tClose").addEventListener("click", () => { if (cerrando && P) monta(); else cierraTerminal(); });
  // Tocar la pantalla de la terminal lleva al campo, salvo que se esté seleccionando texto.
  $("#tPant").addEventListener("click", () => { if (!getSelection()?.toString()) entrada().focus({ preventScroll: true }); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && vista() === "term" && !manualAbierto() && !editorAbierto() && !panelAbierto() && cerrando && P) monta(); });
  // En iOS el teclado tapa la página sin cambiar su altura: se ajusta a lo que queda visible.
  const vv = window.visualViewport;
  vv?.addEventListener("resize", () => {
    const t = $("#term"), tapado = vv.height < innerHeight - 80;
    t.style.height = tapado ? `${vv.height}px` : "";
    t.style.bottom = tapado ? "auto" : "";
    $("#tPant").scrollTop = $("#tPant").scrollHeight;
  });
}
