import { ZONAS } from "../contenido/zonas";
import { ZONA } from "../motor/indice";
import { avanceLeccion, claseLed, diasPracticados, dominioZona, estado, fallosPendientes, hechosHoy, META, rango, repasosDeHoy, RUTA, xpTotal, zonasQueTocan } from "../motor/progreso";
import { esc, porcentaje } from "../motor/util";
import { $ } from "./vistas";

const TEXTO_RUTA: Record<string, [string, string]> = {
  rd: ["Redes", "<b>Paso 1</b>: IP, subredes, DNS, DHCP, VLAN y cortafuegos, con el curso gratuito de Cisco Networking Academy."],
  win: ["Windows", "<b>Paso 2</b>: Windows Server, Active Directory, Microsoft 365 y PowerShell, en tu propio laboratorio."],
  inf: ["Infra", "<b>Paso 2b</b>: virtualización, copias y su restauración, en el mismo laboratorio que Windows."],
  az: ["Azure", "<b>Paso 3</b>: AZ-900 como primer paso y después AZ-104, la que nombran las ofertas."],
};
/** La lista de averías va en otro trozo, que solo se carga al entrar. Una prueba comprueba que coincide. */
export const AVERIAS_TOTAL = 6;
const corto = (z: string): string => TEXTO_RUTA[z]![0];

export function pintaInicio(): void {
  const xp = xpTotal(), r = rango(xp);
  $("#rank").textContent = r.nombre;
  $("#xpTxt").textContent = r.hasta ? `${xp} XP · ${r.hasta - xp} para ${r.siguiente}` : `${xp} XP · rango máximo`;
  $("#xpFill").style.width = r.hasta ? `${Math.min(100, ((xp - r.desde) / (r.hasta - r.desde)) * 100)}%` : "100%";
  const dias = diasPracticados();
  $("#streak").textContent = String(dias);
  $("#streakL").textContent = dias === 1 ? "día practicado" : "días practicados";
  const g = Math.min(hechosHoy(), 10);
  $("#goal").textContent = `${g}/10`;
  $("#goalArc").setAttribute("stroke-dasharray", `${((g / 10) * 106.8).toFixed(1)} 107`);
  $("#goalArc").style.visibility = g ? "" : "hidden";

  const toca = zonasQueTocan();
  $("#racks").innerHTML = ZONAS.map((z) => {
    const m = porcentaje(dominioZona(z)), ahora = toca.includes(z.id);
    return `<div class="rk">${ahora ? '<span class="tag" aria-hidden="true">Ahora</span>' : ""}<button class="rack${ahora ? " hot" : ""}" data-z="${z.id}" style="--zc:${z.color}" aria-label="${esc(z.nombre)}: ${m} dominado${ahora ? ", toca ahora" : ""}">
      <span class="plate">${esc(z.rotulo ?? z.nombre)}</span>
      <span class="units">${z.lecciones.map((l) => `<span class="u"><i class="led ${claseLed(avanceLeccion(l))}"></i><i class="sl"></i></span>`).join("")}</span>
      <span class="rfoot"><span>${esc(z.pie ?? z.paso)}</span><b>${m}</b></span>
    </button></div>`;
  }).join("");

  $("#nowT").textContent = `Ahora toca: ${toca.map(corto).join(" e ")}`;
  const siguiente = RUTA[RUTA.findIndex((x) => x.includes(toca[0]!)) + 1];
  const llevas = toca.map((z) => `<b>${porcentaje(dominioZona(ZONA.get(z)!))}</b>${toca.length > 1 ? ` en ${corto(z)}` : ""}`).join(" y ");
  $("#nowP").innerHTML = `${toca.map((z) => TEXTO_RUTA[z]![1]).join(" ")} Llevas ${llevas}${siguiente ? `; al llegar al ${Math.round(META * 100)}\u00a0% pasarás a ${siguiente.map(corto).join(" e ")}` : ""}. Sin prisa: avanza con tu progreso, no con fechas.`;

  const n = Object.keys(estado.averias).length, notas = estado.chuleta.length;
  $("#averiasS").textContent = n ? `${n} de ${AVERIAS_TOTAL} resueltas` : "Seis avisos de clientes: entra en el servidor y arréglalos";
  $("#chuletaS").textContent = notas ? `${notas} ${notas === 1 ? "nota tuya" : "notas tuyas"}: qué lo arregló y por qué` : "Lo que apuntas al cerrar cada avería";
  const repasos = repasosDeHoy().length;
  $("#dailyS").textContent = repasos ? `10 retos: ${Math.min(repasos, 5)} ${repasos === 1 ? "repaso" : "repasos"} y temas nuevos` : "10 retos: temas nuevos de lo que toca y algo de Linux";
  const f = fallosPendientes().length;
  $("#failsS").textContent = f ? `${f} ${f === 1 ? "reto pendiente" : "retos pendientes"} de afianzar` : "Sin fallos pendientes. Así se hace.";
  $<HTMLButtonElement>("#bFails").disabled = !f;
}
