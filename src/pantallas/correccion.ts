import type { RetoCaso } from "../contenido/tipos";
import { desglosa, partesSobrantes, type Parte } from "../motor/desglose";
import { formaValida, salidaDe } from "../motor/equivalentes";
import { explicaSubred } from "../motor/subredes";
import { esc } from "../motor/util";
import { PROMPT, type RetoEnJuego } from "./juego";

const CLASE: Record<Parte["clase"], string> = { cmd: "comando", sub: "subcomando", opt: "opción", val: "valor", arg: "argumento", op: "operador" };
export const partesHTML = (ps: Parte[]): string => `<ul class="dsg">${ps.map((p) => `<li><code>${esc(p.tok)}</code><span class="dk ${p.clase}">${CLASE[p.clase]}</span><span>${esc(p.texto)}</span></li>`).join("")}</ul>`;
const respuesta = (titulo: string, html: string): string => `<div class="ans"><small>${titulo}</small>${html}</div>`;

/** Explicación que se enseña al corregir un reto. */
export function correccion(r: Exclude<RetoEnJuego, RetoCaso>, bien: boolean, d: { construido: string[]; fallos: number; volvera: boolean }): string {
  let h = "";
  switch (r.tipo) {
    case "test": case "subred": if (!bien) h = respuesta("Respuesta correcta", esc(r.correcta)); break;
    case "comando": {
      const sh = r.shell ?? "lx", bueno = r.validos[0]!, puesto = bien ? d.construido : bueno, cmd = puesto.join(" ");
      const salida = salidaDe(r, formaValida(r, puesto) ?? bueno);
      if (!bien) h += respuesta("Comando correcto", `<code>${esc(cmd)}</code>${r.validos.length > 1 ? `<br><small style="margin-top:6px">También vale: ${r.validos.slice(1).map((o) => `<code>${esc(o.join(" "))}</code>`).join(" ")}</small>` : ""}`);
      h += `<div class="term"><div class="cl"><span class="pr">${esc(PROMPT[sh])}</span><span>${esc(cmd)}</span></div>${salida === null ? "" : `<pre>${esc(salida ?? "(sin salida: si todo va bien, muchos comandos no dicen nada)")}</pre>`}</div>`;
      h += `<h5 class="sh">Qué hace cada parte</h5>${partesHTML(desglosa(puesto, sh))}`;
      const sobran = bien ? [] : partesSobrantes(d.construido, bueno, sh);
      if (sobran.length) h += `<h5 class="sh">Lo que pusiste distinto</h5>${partesHTML(sobran)}`;
      break;
    }
    case "orden": if (!bien) h = respuesta("Orden correcto", `<ol>${r.pasos.map((t) => `<li>${esc(t)}</li>`).join("")}</ol>`); break;
    case "parejas": if (!bien) h = respuesta(`Con ${d.fallos} ${d.fallos === 1 ? "fallo" : "fallos"}. Las parejas:`, r.parejas.map(([a, b]) => `<div><b>${esc(a)}</b> → ${esc(b)}</div>`).join("")); break;
  }
  h += r.tipo === "subred" ? `<div class="ex">${explicaSubred(r)}</div>` : `<p class="ex">${esc(r.explicacion)}</p>`;
  if (!bien && d.volvera) h += `<p class="ex" style="color:var(--mute)">Te lo volveré a preguntar al final de la ronda.</p>`;
  return h;
}
