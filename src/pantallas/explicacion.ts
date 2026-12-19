import { FICHAS } from "../contenido/fichas";
import { AREAS, nombreFicha } from "../motor/desglose";
import { areaExplicacion, esIdea, explicacion, tituloExplicacion } from "../motor/ensenanza";
import { esc } from "../motor/util";

const PROMPT_CORTO = { lx: "$", ps: "PS>", cmd: "C:\\>", az: "$" } as const;

/** Presentación de un comando: qué hace, para qué sirve en el trabajo, un ejemplo con su salida y qué mirar. */
export function explicacionHTML(k: string): string {
  const e = explicacion(k);
  if (!e) return "";
  const a = areaExplicacion(k), idea = esIdea(k), concepto = k.startsWith("concepto:");
  const consola = e.ejemplo.map(([c, s]) => `<div class="ln">${concepto ? `<b>${esc(c)}</b>` : `<span class="pr">${esc(PROMPT_CORTO[a])}</span>${esc(c)}`}</div>${s ? `<pre>${esc(s)}</pre>` : ""}`).join("");
  return `<article class="expl">
    <header><h3>${idea ? esc(tituloExplicacion(k)) : `<code>${esc(tituloExplicacion(k))}</code>`}</h3><span class="tg">${concepto ? "Antes de empezar la lección" : esc(AREAS[a])}</span></header>
    <h4>${concepto ? "Qué es" : "Qué hace"}</h4><p>${esc(e.hace)}</p>
    <h4>Para qué lo usarás</h4><p>${esc(e.trabajo)}</p>
    <h4>Un ejemplo</h4><div class="term${concepto ? " esquema" : ""}">${consola}</div>
    <h4>Qué mirar</h4><p>${esc(e.mirar)}</p>${e.siglas ? `
    <h4>Palabras de esta lección</h4><dl class="siglas">${e.siglas.map(([s, t]) => `<div><dt>${esc(s)}</dt><dd>${esc(t)}</dd></div>`).join("")}</dl>` : ""}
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
