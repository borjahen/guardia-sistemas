import { RETO } from "../motor/indice";
import { diasPracticados, hechosHoy } from "../motor/progreso";
import { esc } from "../motor/util";
import type { Partida, RetoEnJuego } from "./juego";
import { $ } from "./vistas";

const kpi = (n: string | number, texto: string, destaca = false): string => `<div class="kpi${destaca ? " hi" : ""}"><b>${n}</b><small>${texto}</small></div>`;

function solucionCorta(r: RetoEnJuego): string {
  switch (r.tipo) {
    case "test": case "subred": return `Correcta: ${r.correcta}`;
    case "comando": return `Comando: ${r.validos[0]!.join(" ")}`;
    case "orden": return `Orden: ${r.pasos.join(" → ")}`;
    case "parejas": return r.parejas.map(([a, b]) => `${a} → ${b}`).join(" · ");
    case "caso": return r.pasos.map((s) => s.correcta).join(" → ");
  }
}

let ultima: Partida | null = null;
/** Los retos del repaso, en el orden en que salen en la lista, con lo que contestó el jugador. */
export const enRepaso = (): { reto: RetoEnJuego; dada: string; bien: boolean; contestada: boolean }[] =>
  !ultima ? [] : ultima.modo === "simulacro"
    ? ultima.turnos.map((t, i) => { const r = ultima!.respuestas[i]; return { reto: typeof t === "string" ? RETO.get(t)!.reto : t, dada: r?.dada ?? "", bien: !!r?.bien, contestada: !!r && !r.enBlanco }; })
    : ultima.respuestas.filter((r) => r.primera && !r.bien).map((r) => ({ reto: r.reto, dada: r.dada, bien: false, contestada: true }));

export function pintaResultado(p: Partida): void {
  if (__CLAUDE__) ultima = p;
  if (p.modo === "simulacro") { pintaSimulacro(p); return; }
  const primeras = p.respuestas.filter((r) => r.primera), bien = primeras.filter((r) => r.bien).length;
  const dias = diasPracticados(), hoy = hechosHoy();
  $("#dTitle").textContent = p.modo === "subredes" ? "Ronda de subredes terminada" : "Turno terminado";
  $("#dKpis").innerHTML = kpi(`+${p.xp}`, "XP ganados", true) + kpi(`${primeras.length ? Math.round((bien / primeras.length) * 100) : 0} %`, "a la primera") + kpi(dias, dias === 1 ? "día practicado" : "días practicados");
  $("#dNote").textContent = (hoy >= 10 ? "Guardia de hoy cumplida." : `Llevas ${hoy} ${hoy === 1 ? "reto" : "retos"} hoy.`) + " Lo que has fallado volverá pronto; lo que has acertado, más adelante." +
    (p.consultas ? ` Has consultado el manual ${p.consultas} ${p.consultas === 1 ? "vez" : "veces"}: bien hecho, es lo que se hace en el trabajo.` : "");
  const fallos = primeras.filter((r) => !r.bien);
  $("#dRev").innerHTML = fallos.length
    ? `<h3 style="margin-bottom:10px">Para repasar</h3><ul class="rev">${fallos.map((r) => `<li><p class="rq">${esc(r.reto.enunciado)}</p><p class="ra">${esc(solucionCorta(r.reto))}</p></li>`).join("")}</ul>`
    : `<p style="font:600 18px var(--fd);color:var(--ok)">Sin fallos a la primera.</p>`;
}

function pintaSimulacro(p: Partida): void {
  const n = p.turnos.length, bien = p.respuestas.filter((r) => r.bien).length;
  const blancas = p.respuestas.filter((r) => r.enBlanco).length + (n - p.respuestas.length), mal = n - bien - blancas;
  const nota = Math.max(0, ((bien - mal / 3) / n) * 10);
  $("#dTitle").textContent = "Simulacro terminado";
  $("#dKpis").innerHTML = kpi(nota.toFixed(1).replace(".", ","), "nota sobre 10", true) + kpi(bien, "aciertos") + kpi(`${mal} · ${blancas}`, "fallos · en blanco");
  $("#dNote").textContent = "Cada fallo resta un tercio de acierto y en blanco no resta. La penalización real la fija cada convocatoria. Tiempo de referencia: unos 72 segundos por pregunta.";
  $("#dRev").innerHTML = `<h3 style="margin-bottom:10px">Repaso</h3><ul class="rev">${p.turnos.map((t, i) => {
    const r = typeof t === "string" ? RETO.get(t)!.reto : t, res = p.respuestas[i];
    const correcta = r.tipo === "test" || r.tipo === "subred" ? r.correcta : "";
    const estado = !res ? "Sin responder" : res.enBlanco ? "En blanco" : res.bien ? "Acertada" : `Tu respuesta: ${esc(res.dada)}`;
    return `<li class="${!res || res.enBlanco ? "bl" : res.bien ? "okk" : ""}"><p class="rq">${esc(r.enunciado)}</p><p class="ra">${estado} · Correcta: <b>${esc(correcta)}</b></p></li>`;
  }).join("")}</ul>`;
}
