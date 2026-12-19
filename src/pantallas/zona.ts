import { nivelDe, NIVELES } from "../motor/ayuda";
import { ZONA } from "../motor/indice";
import { avanceLeccion, claseLed, dominioZona } from "../motor/progreso";
import { esc, porcentaje } from "../motor/util";
import { $, mostrar } from "./vistas";

let abierta: string | null = null;
export const zonaAbierta = (): string | null => abierta;

export function abreZona(id: string): void {
  abierta = id;
  pintaZona();
  mostrar("zone");
}

export function pintaZona(): void {
  const z = abierta ? ZONA.get(abierta) : undefined;
  if (!z) return;
  document.documentElement.style.setProperty("--zc", z.color);
  $("#zName").textContent = z.nombre;
  $("#zWhat").textContent = z.porque;
  $("#zM").textContent = `${porcentaje(dominioZona(z))} dominado`;
  $("#zGuide").innerHTML = [["Paso", z.paso], ["Qué hacer", z.que], ["Recurso", z.recurso]].map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("");
  $("#zSub").hidden = z.id !== "rd";
  $("#lessons").innerHTML = z.lecciones.map((l) => {
    const a = avanceLeccion(l), led = claseLed(a);
    const txt = !a.vistos ? "Sin empezar" : led === "s3" ? "Dominada" : porcentaje(a.dominio);
    return `<li><button class="les" data-l="${l.id}"><i class="led ${led}"></i><b>${esc(l.nombre)}</b><span class="st">${txt}<br>${a.vistos ? NIVELES[nivelDe(l.id)] : `${a.total} retos`}</span><small>${esc(l.descripcion)}</small><span class="bar"><i style="width:${Math.round(a.dominio * 100)}%"></i></span></button></li>`;
  }).join("");
}
