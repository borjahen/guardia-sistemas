import { ponRegistro, quitaRegistro, type Registro, type TipoDns, valorDe } from "../terminal/dns";
import type { Maquina } from "../terminal/maquina";
import { horaReloj } from "../terminal/maquina";
import { esc } from "../motor/util";
import { abreExplicacion } from "./manual";
import { $, fondoInerte } from "./vistas";

/** Panel de DNS como el de cualquier proveedor de dominios. Se abre desde la avería y cambia la misma partida. */
interface Abierto {
  zona: string;
  m: Maquina;
  /** IP que ya han salido en la terminal: se pueden tocar en vez de escribirlas. */
  vistas: () => string[];
  cambia: () => void;
  adelanta: () => void;
  cierra: () => void;
}
let A: Abierto | null = null;
/** Registro que se está editando: su id, 0 si es nuevo o null si ninguno. */
let editando: number | null = null;
let seguro: number | null = null, mensaje = "";

const TTL: [number, string][] = [[300, "5 minutos"], [3600, "1 hora"], [14400, "4 horas"], [86400, "1 día"]];
const TIPOS: TipoDns[] = ["A", "CNAME", "MX"];
const cuanto = (s: number): string => TTL.find(([n]) => n === s)?.[1] ?? `${s} s`;
export const panelAbierto = (): boolean => A !== null;
export const enPanel = (): { zona: string; m: Maquina } | null => A && { zona: A.zona, m: A.m };

export function abrePanel(o: Abierto): void {
  A = o;
  editando = seguro = null;
  mensaje = "";
  $("#dns").hidden = false;
  fondoInerte($("#dns"), true);
  pinta();
  $("#dnsX").focus();
}
export function cierraPanel(): void {
  const c = A?.cierra;
  A = null;
  $("#dns").hidden = true;
  fondoInerte($("#dns"), false);
  c?.();
}

function formulario(r: Registro | null): string {
  const tipo = r?.tipo ?? "A", ips = A!.vistas();
  return `<form class="dform" data-id="${r?.id ?? 0}">
    <div class="dcampos">
      <label>Tipo<select name="tipo"${r ? " disabled" : ""}>${TIPOS.map((t) => `<option${t === tipo ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <label>Nombre<input name="nombre" value="${esc(r?.nombre ?? "")}" placeholder="@ o www" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
      <label class="dvalor">Valor<input name="valor" value="${esc(r ? valorDe(r) : "")}" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off"></label>
      <label>TTL<select name="ttl">${TTL.map(([n, t]) => `<option value="${n}"${n === (r?.ttl ?? 3600) ? " selected" : ""}>${t}</option>`).join("")}</select></label>
    </div>
    ${ips.length ? `<div class="expls"><small>IP que has visto en la terminal</small>${ips.map((ip) => `<button type="button" class="chipm" data-ip="${esc(ip)}">${esc(ip)}</button>`).join("")}</div>` : ""}
    <p class="falta" role="alert">${esc(mensaje)}</p>
    <div class="dbots"><button class="btn primary" type="submit">Guardar</button><button class="btn" type="button" data-d="cancela">Cancelar</button></div></form>`;
}
function fila(r: Registro): string {
  if (editando === r.id) return `<li class="dreg">${formulario(r)}</li>`;
  return `<li class="dreg"><b class="dtipo">${r.tipo}</b><span class="dnom"><small>Nombre</small>${esc(r.nombre)}</span><span class="dval"><small>Valor</small>${esc(valorDe(r))}</span><span class="dttl"><small>TTL</small>${cuanto(r.ttl)}</span>
    <span class="dbots"><button class="btn" data-d="edita" data-id="${r.id}" aria-label="Editar el registro ${r.tipo} de ${esc(r.nombre)}">Editar</button><button class="btn" data-d="borra" data-id="${r.id}" aria-label="${seguro === r.id ? "Confirmar: borrar" : "Borrar"} el registro ${r.tipo} de ${esc(r.nombre)}">${seguro === r.id ? "¿Seguro? Borrar" : "Borrar"}</button></span></li>`;
}
function pinta(): void {
  const { m, zona } = A!, d = m.dns!;
  $("#dnsT").textContent = zona;
  $("#dnsCuerpo").innerHTML = `<p>Es el panel de la empresa donde está registrado el dominio. Lo que guardes aquí lo contestan al momento sus servidores de nombres, ns1.dominios.example y ns2.dominios.example. Los demás DNS se enteran cuando acaba el TTL.</p>
    <ul class="dregs">${d.zonas[zona]!.map(fila).join("")}</ul>
    ${editando === 0 ? `<div class="dreg">${formulario(null)}</div>` : `<button class="btn" data-d="nuevo">Añadir un registro</button>`}
    <p><b>@</b> es el propio dominio, ${esc(zona)}.</p>
    <div class="expls"><small>¿Qué es cada cosa?</small>${[["op:registro-a", "Registro A"], ["op:cname", "CNAME"], ["op:mx", "MX"], ["op:ttl", "TTL"]].map(([k, t]) => `<button class="chipm" data-e="${k}">${t}</button>`).join("")}</div>
    ${d.cambios.length ? `<h3>Últimos cambios</h3><ul class="dcambios">${d.cambios.slice(0, 8).map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
    <div class="dtiempo"><span>Son las ${horaReloj(m.ahora).slice(0, 5)} en el servidor.</span><button class="btn" data-d="adelanta">Adelantar una hora</button></div>`;
}

export function conectaPanel(): void {
  const caja = $("#dns");
  $("#dnsX").addEventListener("click", cierraPanel);
  caja.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !A) return;
    if (b.dataset.e) { abreExplicacion(b.dataset.e); return; }
    if (b.dataset.ip) { const i = b.closest("form")!.querySelector<HTMLInputElement>("[name=valor]")!; i.value = b.dataset.ip; i.focus(); return; }
    const id = Number(b.dataset.id), antes = seguro;
    if (!b.dataset.d) return;
    mensaje = "";
    seguro = null;
    switch (b.dataset.d) {
      case "edita": editando = id; break;
      case "nuevo": editando = 0; break;
      case "cancela": editando = null; break;
      case "borra": if (antes === id) { quitaRegistro(A.m.dns!, A.zona, id); editando = null; A.cambia(); } else seguro = id; break;
      case "adelanta": A.adelanta(); break;
    }
    pinta();
    // El foco no se pierde al repintar.
    (caja.querySelector<HTMLElement>(b.dataset.d === "borra" && seguro !== null ? `[data-d="borra"][data-id="${id}"]` : b.dataset.d === "adelanta" ? '[data-d="adelanta"]' : ".dform [name=valor]") ?? $("#dnsX")).focus({ preventScroll: true });
  });
  caja.addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target as HTMLFormElement, dato = (n: string): string => (f.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement).value, id = Number(f.dataset.id);
    const mal = ponRegistro(A!.m.dns!, A!.zona, { tipo: dato("tipo") as TipoDns, nombre: dato("nombre"), valor: dato("valor"), ttl: Number(dato("ttl")) }, id || undefined);
    if (mal) { f.querySelector(".falta")!.textContent = mal; return; }
    editando = null;
    mensaje = "";
    A!.cambia();
    pinta();
    $("#dnsX").focus({ preventScroll: true });
  });
  caja.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key !== "Escape") return;
    if (editando !== null) { editando = null; pinta(); $("#dnsX").focus(); } else cierraPanel();
  });
}
