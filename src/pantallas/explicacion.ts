import { FICHAS } from "../contenido/fichas";
import { AREAS, nombreFicha } from "../motor/desglose";
import { areaExplicacion, explicacion, tituloExplicacion } from "../motor/ensenanza";
import { esc } from "../motor/util";

const PROMPT_CORTO = { lx: "$", ps: "PS>", cmd: "C:\\>", az: "$" } as const;

/** Presentación de un comando: qué hace, para qué sirve en el trabajo, un ejemplo con su salida y qué mirar. */
export function explicacionHTML(k: string): string {
  const e = explicacion(k);
  if (!e) return "";
  const a = areaExplicacion(k), idea = k.startsWith("op:");
  const consola = e.ejemplo.map(([c, s]) => `<div class="ln"><span class="pr">${esc(PROMPT_CORTO[a])}</span>${esc(c)}</div>${s ? `<pre>${esc(s)}</pre>` : ""}`).join("");
  return `<article class="expl">
    <header><h3>${idea ? esc(tituloExplicacion(k)) : `<code>${esc(tituloExplicacion(k))}</code>`}</h3><span class="tg">${esc(AREAS[a])}</span></header>
    <h4>Qué hace</h4><p>${esc(e.hace)}</p>
    <h4>Para qué lo usarás</h4><p>${esc(e.trabajo)}</p>
    <h4>Un ejemplo</h4><div class="term">${consola}</div>
    <h4>Qué mirar</h4><p>${esc(e.mirar)}</p>
  </article>`;
}

/** Recordatorio breve mientras se responde. Abierto en «Guiado» y plegado en «Con apoyo». */
export function recordatorioHTML(ks: readonly string[], abierto: boolean): string {
  const fila = (k: string): string => {
    const f = FICHAS[k];
    return f && f.sintaxis !== "—"
      ? `<li><code>${esc(f.sintaxis)}</code><span>${esc(nombreFicha(k))}: ${esc(f.resumen)}</span></li>`
      : `<li><span>${esc(explicacion(k)?.hace ?? f?.funcionamiento ?? "")}</span></li>`;
  };
  return `<details class="rec"${abierto ? " open" : ""}><summary>Recordatorio</summary><ul>${ks.map(fila).join("")}</ul></details>`;
}
