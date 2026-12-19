import { FICHAS } from "../contenido/fichas";
import type { Shell } from "../contenido/tipos";
import { AREAS, nombreFicha } from "../motor/desglose";
import { explicacion, marcaConocido } from "../motor/ensenanza";
import { clavesManual, datosMan, datosTldr, ordenPlataformas, type ManOriginal, type PaginasTldr, type Plataforma } from "../motor/manual";
import { esc } from "../motor/util";
import { explicacionHTML } from "./explicacion";
import { $, fondoInerte } from "./vistas";

const PLATAFORMAS: Record<Plataforma, string> = { c: "común", l: "Linux", w: "Windows" };

/* ---------- ficha completa, estilo man ---------- */
const definicion = (codigo: string, texto: string, clase = ""): string => `<div class="${clase}"><dt><code>${esc(codigo)}</code></dt><dd>${esc(texto)}</dd></div>`;

function filasOpciones(opciones: Record<string, string>, marca: Set<string>, area: Shell): string {
  const bajas = new Set([...marca].map((x) => x.toLowerCase()));
  return Object.entries(opciones).map(([k, t]) => {
    const f = k.split(" ")[0]!;
    return definicion(k, t, marca.has(f) || (area !== "lx" && bajas.has(f.toLowerCase())) ? "hl" : "");
  }).join("");
}

export function fichaHTML(k: string, marcas: readonly string[] = []): string {
  const e = FICHAS[k];
  if (!e) return "";
  const hl = new Set(marcas), nombre = nombreFicha(k), pide = (e.ayuda ?? "").split(" · ")[0];
  const prompt = e.area === "ps" ? "PS C:\\>" : e.area === "cmd" ? "C:\\>" : "$";
  let h = `<div class="mp">`;
  if (pide) h += `<p class="mask"><span class="pr">${esc(prompt)}</span> ${esc(pide)}</p>`;
  h += `<h4><code>${esc(nombre)}</code> <span>${esc(e.resumen)}</span></h4><p class="mtag">${esc(AREAS[e.area])}</p>`;
  h += `<h5>Sintaxis</h5><pre class="msyn">${esc(e.sintaxis)}</pre><p class="mhint">Cómo leerla: [ ] opcional · … se puede repetir · MAYÚSCULAS o &lt;Tipo&gt;: lo sustituyes tú · a | b: una u otra · { }: elige una</p>`;
  if (e.funcionamiento) h += `<h5>Cómo funciona</h5><p>${esc(e.funcionamiento)}</p>`;
  if (e.subcomandos) {
    h += `<h5>Subcomandos</h5><dl class="mopt">`;
    for (const [s, v] of Object.entries(e.subcomandos)) {
      const on = hl.has(s) ? "hl" : "";
      if (typeof v === "string") { h += definicion(s, v, on); continue; }
      h += definicion(s, v.resumen, on);
      for (const [ss, vv] of Object.entries(v.subcomandos ?? {})) h += definicion(`${s} ${ss}`, vv, `sub${on && hl.has(ss) ? " hl" : ""}`);
    }
    h += `</dl>`;
    for (const [s, v] of Object.entries(e.subcomandos)) if (typeof v === "object" && v.opciones) h += `<h5>Opciones de ${esc(`${nombre} ${s}`)}</h5><dl class="mopt">${filasOpciones(v.opciones, hl, e.area)}</dl>`;
  }
  if (e.opciones) h += `<h5>Opciones</h5><dl class="mopt">${filasOpciones(e.opciones, hl, e.area)}</dl>`;
  if (e.valores) h += `<h5>Valores con significado</h5><dl class="mopt">${Object.entries(e.valores).map(([v, t]) => definicion(v, t, hl.has(v) ? "hl" : "")).join("")}</dl>`;
  if (e.ejemplos) h += `<h5>Ejemplos</h5><ul class="mex">${e.ejemplos.map(([c, n]) => `<li><code>${esc(c)}</code><span>${esc(n)}</span></li>`).join("")}</ul>`;
  if (e.ojo) h += `<h5>Ojo</h5><p>${esc(e.ojo)}</p>`;
  if (e.ayuda) h += `<p class="mmore">Ayuda real en la terminal: ${e.ayuda.split(" · ").map((x) => `<code>${esc(x)}</code>`).join(" · ")}</p>`;
  if (e.sintaxis !== "—") {
    if (e.area === "lx") {
      // -la también resalta -l y -a en la página original.
      const sueltas = [...hl].flatMap((t) => (/^-[A-Za-z]{2,}$/.test(t) ? [t, ...[...t.slice(1)].map((c) => `-${c}`)] : [t]));
      h += `<div class="mrslot" data-k="${esc(k)}" data-hl="${esc(sueltas.join(" "))}"></div>`;
    }
    h += `<div class="tlslot" data-n="${esc(nombre.toLowerCase())}" data-a="${e.area}"></div>`;
  }
  return h + `</div>`;
}

/* ---------- extractos reales de las páginas man de Ubuntu 24.04 (en inglés) ---------- */
function manOriginalHTML(m: ManOriginal, hl: Set<string>): string {
  const ayudaBash = m.src.startsWith("help"), opciones = Object.entries(m.o);
  let pre: string;
  if (ayudaBash) pre = `${esc(m.s[0])}\n    ${esc(m.n.replace(/^\S+ - /, ""))}`;
  else {
    pre = `NAME\n    ${esc(m.n)}\n`;
    if (m.s.length) pre += `\nSYNOPSIS\n${m.s.map((l) => "    " + esc(l)).join("\n")}\n`;
    if (opciones.length) pre += "\nOPTIONS\n" + opciones.map(([f, o]) => {
      const t = `    ${esc(o.h)}${o.d ? `\n        ${esc(o.d)}` : ""}`;
      return hl.has(f) ? `<mark>${t}</mark>` : t;
    }).join("\n\n");
  }
  return `<div class="mreal"><h5>Manual original <span>en inglés, como sale en la terminal</span></h5><p class="mask"><span class="pr">$</span> ${esc(m.src)}</p><pre class="mman">${pre}</pre><p class="tlsrc">Extracto real de ${ayudaBash ? "la ayuda de bash" : "la página de manual de Ubuntu 24.04"}${!ayudaBash && opciones.length ? ". De la lista de opciones solo se muestran las que explica esta ficha" : ""}.</p></div>`;
}

/* ---------- ejemplos de la comunidad tldr ---------- */
const huecos = (c: string): string => esc(c).replace(/\{\{\[([^\]|]+)\|[^\]]+\]\}\}/g, '<b class="tlo">$1</b>').replace(/\{\{(.+?)\}\}/g, "<var>$1</var>");
const conCodigo = (t: string): string => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>");
const ATRIBUCION = `<p class="tlsrc">Fuente: <a href="https://github.com/tldr-pages/tldr" target="_blank" rel="noopener">tldr-pages</a>, licencia <a href="https://creativecommons.org/licenses/by/4.0/deed.es" target="_blank" rel="noopener">CC BY 4.0</a>, adaptado al formato del juego.</p>`;

function tldrHTML(nombre: string, paginas: PaginasTldr, area: Shell, todas: boolean): string {
  const orden = ordenPlataformas(area).filter((p) => paginas[p]);
  return (todas ? orden : orden.slice(0, 1)).map((p) => {
    const v = paginas[p]!;
    const enlace = v.u && /^https:\/\//.test(v.u) ? ` Más información: <a href="${esc(v.u)}" target="_blank" rel="noopener">${esc(v.u.replace(/^https:\/\//, "").replace(/\/$/, ""))}</a>` : "";
    return `<div class="tl"><h5>Ejemplos de la comunidad <span>tldr · ${esc(nombre)} · ${PLATAFORMAS[p]}${v.es ? "" : " · en inglés"}</span></h5>${v.d ? `<p>${conCodigo(v.d)}</p>` : ""}<ul class="mex tlx">${v.x.map(([d, c]) => `<li><span>${conCodigo(d)}</span><code>${huecos(c)}</code></li>`).join("")}</ul><p class="mmore">En <var>amarillo</var>, lo que sustituyes tú; en <b class="tlo">azul</b>, opciones en su forma corta (casi todas tienen también una larga, con dos guiones).${enlace}</p></div>`;
  }).join("") + ATRIBUCION;
}

/** Rellena los huecos que dependen de los archivos de datos del manual. */
export async function rellenaFicha(raiz: HTMLElement): Promise<void> {
  for (const hueco of raiz.querySelectorAll<HTMLElement>(".mrslot:not([data-done])")) {
    hueco.dataset.done = "1";
    void datosMan().then((j) => {
      const m = j?.cmds[hueco.dataset.k!];
      hueco.innerHTML = m ? manOriginalHTML(m, new Set(hueco.dataset.hl!.split(" ").filter(Boolean))) : "";
    });
  }
  for (const hueco of raiz.querySelectorAll<HTMLElement>(".tlslot:not([data-done])")) {
    hueco.dataset.done = "1";
    void datosTldr().then((j) => {
      const p = j?.pages[hueco.dataset.n!];
      hueco.innerHTML = p ? tldrHTML(hueco.dataset.n!, p, hueco.dataset.a as Shell, false) : "";
    });
  }
}

/* ---------- panel de manual, encima de un reto ---------- */
let abierta: { clave: string; tarjeta: boolean } | null = null;
/** Ficha o explicación abierta en el panel. */
export const enManual = (): { clave: string; tarjeta: boolean } | null => (manualAbierto() ? abierta : null);
let claves: readonly string[] = [], marcas: readonly string[] = [], focoPrevio: HTMLElement | null = null;

export function abreManual(ks: readonly string[], hl: readonly string[] = [], opts: { primera?: string; contexto?: string } = {}): void {
  if (!ks.length) return;
  claves = ks;
  marcas = hl;
  abrePanel(opts.contexto ?? "");
  ensenaFicha(opts.primera ?? ks[0]!);
}

function ensenaFicha(k: string): void {
  abierta = { clave: k, tarjeta: false };
  $("#manTabs").innerHTML = claves.map((x) => `<button class="mtab${x === k ? " on" : ""}" data-k="${esc(x)}">${esc(nombreFicha(x))}</button>`).join("");
  $("#manTabs").hidden = claves.length < 2;
  const cuerpo = $("#manBody");
  cuerpo.innerHTML = (marcas.length ? `<p class="mlit">Resaltado: lo que aparece en este reto.</p>` : "") + fichaHTML(k, marcas);
  cuerpo.scrollTop = 0;
  void rellenaFicha(cuerpo);
}

/** Explicación de un comando en el mismo panel, sin salir de donde se está. Cuenta como vista. */
export function abreExplicacion(k: string): void {
  if (!explicacion(k)) return;
  abierta = { clave: k, tarjeta: true };
  claves = [k];
  marcas = [];
  abrePanel("");
  $("#manTabs").hidden = true;
  $("#manBody").innerHTML = `<div class="mp">${explicacionHTML(k)}</div>`;
  $("#manBody").scrollTop = 0;
  marcaConocido(k, "visto");
}

function abrePanel(contexto: string): void {
  focoPrevio = document.activeElement as HTMLElement | null;
  $("#man").hidden = false;
  fondoInerte($("#man"), true);
  $("#manCtx").textContent = contexto;
  setTimeout(() => $("#manX").focus({ preventScroll: true }), 30);
}

export const manualAbierto = (): boolean => !$("#man").hidden;
export function cierraManual(): void {
  $("#man").hidden = true;
  fondoInerte($("#man"), false);
  if (focoPrevio?.isConnected) focoPrevio.focus({ preventScroll: true });
}

/* ---------- vista «Manual de bolsillo» ---------- */
let filtro: Shell | "todo" = "todo";
const busqueda = (): string => $<HTMLInputElement>("#mSearch").value.trim().toLowerCase();

export function pintaManual(): void {
  const q = busqueda();
  const texto = (k: string): string => { const f = FICHAS[k]!; return [nombreFicha(k), f.resumen, f.funcionamiento ?? "", ...Object.keys(f.opciones ?? {})].join(" ").toLowerCase(); };
  const cerca = (k: string): number => { const n = nombreFicha(k).toLowerCase(); return !q ? 0 : n === q ? -2 : n.startsWith(q) ? -1 : 0; };
  const lista = clavesManual().filter((k) => (filtro === "todo" || FICHAS[k]!.area === filtro) && (!q || texto(k).includes(q)))
    .sort((a, b) => cerca(a) - cerca(b) || nombreFicha(a).localeCompare(nombreFicha(b), "es", { sensitivity: "base" }));
  $("#mFil").innerHTML = [["todo", "Todo"], ...Object.entries(AREAS)].map(([k, n]) => `<button class="fchip${filtro === k ? " on" : ""}" aria-pressed="${filtro === k}" data-f="${k}">${esc(n)}</button>`).join("");
  $("#mCount").textContent = `${lista.length} ${lista.length === 1 ? "ficha" : "fichas"}`;
  $("#mList").innerHTML = lista.length
    ? lista.map((k) => `<details class="ment" data-k="${esc(k)}"><summary><code>${esc(nombreFicha(k))}</code><span>${esc(FICHAS[k]!.resumen)}</span><i class="tg">${esc(AREAS[FICHAS[k]!.area])}</i></summary><div></div></details>`).join("")
    : `<p style="color:var(--mute)">No hay fichas con «${esc(q)}».</p>`;
  void pintaTldr(q);
}

async function pintaTldr(q: string): Promise<void> {
  const caja = $("#mTl");
  if (q.length < 2) {
    caja.innerHTML = `<p class="tlnote">¿Buscas un comando que no está aquí? Escríbelo en el buscador: además de estas fichas hay unos 200 comandos de sistemas, redes, Windows, PowerShell y Azure con ejemplos de la comunidad tldr, la mayoría en español.</p>${ATRIBUCION}`;
    return;
  }
  caja.innerHTML = `<p class="dwait">Buscando en tldr…</p>`;
  const j = await datosTldr();
  if (busqueda() !== q) return;
  if (!j) { caja.innerHTML = `<p class="dwait">No se han podido cargar los comandos de tldr.</p>`; return; }
  const plats: Plataforma[] = { lx: "lc", cmd: "wc", ps: "wc", az: "c", todo: "clw" }[filtro].split("") as Plataforma[];
  const propias = new Set(Object.keys(FICHAS).map((k) => nombreFicha(k).toLowerCase()));
  const cerca = (n: string): number => (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3);
  const sale = Object.entries(j.pages).map(([n, vs]) => {
    const f = vs.c ?? vs.l ?? vs.w;
    return { n, vs, d: ((f?.d ?? "").split(/(?<=[.!?])\s/)[0] ?? "").slice(0, 110) };
  }).filter(({ n, vs, d }) => !propias.has(n) && plats.some((p) => vs[p]) && (filtro !== "az" || n.startsWith("az")) && (n.includes(q) || d.toLowerCase().includes(q)))
    .sort((a, b) => cerca(a.n) - cerca(b.n) || a.n.localeCompare(b.n));
  caja.innerHTML = `<h3 class="tlh">Más comandos de la comunidad (tldr) <span>${sale.length} ${sale.length === 1 ? "resultado" : "resultados"}${sale.length > 40 ? "; se muestran 40" : ""}</span></h3>` +
    (sale.slice(0, 40).map(({ n, vs, d }) => {
      const p = (["c", "l", "w"] as const).filter((x) => vs[x]);
      return `<details class="ment" data-n="${esc(n)}"><summary><code>${esc(n)}</code><span>${esc(d)}</span><i class="tg">${p.map((x) => PLATAFORMAS[x]).join(" · ")}${p.some((x) => vs[x]!.es) ? "" : " · inglés"}</i></summary><div></div></details>`;
    }).join("") || `<p style="color:var(--mute)">Ningún comando de tldr coincide.</p>`) + ATRIBUCION;
}

export function conectaManual(): void {
  $("#manTabs").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".mtab"); if (b) ensenaFicha(b.dataset.k!); });
  $("#manX").addEventListener("click", cierraManual);
  $("#mList").addEventListener("toggle", (e) => {
    const d = e.target as HTMLDetailsElement, hueco = d.lastElementChild as HTMLElement;
    if (d.open && !hueco.innerHTML) { hueco.innerHTML = fichaHTML(d.dataset.k!); void rellenaFicha(hueco); }
  }, true);
  $("#mTl").addEventListener("toggle", (e) => {
    const d = e.target as HTMLDetailsElement, hueco = d.lastElementChild as HTMLElement;
    if (d.open && !hueco.innerHTML) void datosTldr().then((j) => { hueco.innerHTML = tldrHTML(d.dataset.n!, j?.pages[d.dataset.n!] ?? {}, filtro === "todo" ? "lx" : filtro, true); });
  }, true);
  $("#mFil").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".fchip"); if (b) { filtro = b.dataset.f as Shell | "todo"; pintaManual(); } });
  $("#mSearch").addEventListener("input", pintaManual);
  $("#mHow").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".hk"); if (b) abreManual([b.dataset.k!]); });
}
