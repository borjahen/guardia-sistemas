import "./estilos/index.css";
import { registerSW } from "virtual:pwa-register";
import { leeDato } from "./motor/almacen";
import { cargar, guardar, ponerseAlDia } from "./motor/progreso";
import { rondaDiaria, rondaFallos, rondaLeccion, rondaSubredes, rondaZona, simulacro, type Modo, type Turno } from "./motor/sesiones";
import { pintaInicio } from "./pantallas/inicio";
import { conectaJuego, empieza, modoEnJuego, pideSalir, reanuda } from "./pantallas/juego";
import { conectaManual, pintaManual } from "./pantallas/manual";
import { $, mostrar, retieneAtras, vista } from "./pantallas/vistas";
import { abreZona, pintaZona, zonaAbierta } from "./pantallas/zona";

let origen: "home" | "zone" = "home";
let ultima: { modo: Modo; arg: string | null } = { modo: "diaria", arg: null };

function irASala(): void { pintaInicio(); mostrar("home"); }
function volver(): void {
  if (origen === "zone" && zonaAbierta()) { pintaZona(); mostrar("zone"); } else irASala();
}

const RONDAS: Record<Modo, (arg: string | null) => Turno[]> = {
  diaria: rondaDiaria,
  fallos: rondaFallos,
  simulacro,
  subredes: rondaSubredes,
  zona: (z) => rondaZona(z!),
  leccion: (l) => rondaLeccion(l!),
};
function juega(modo: Modo, arg: string | null = null): void {
  const desde = vista();
  if (desde === "home" || desde === "zone") origen = desde;
  ultima = { modo, arg };
  const turnos = RONDAS[modo](arg);
  if (turnos.length) empieza(modo, turnos, arg); else irASala();
}

/** La terminal va en su propio trozo: solo se carga al usarla (el service worker la deja lista sin conexión). */
async function conTerminal(fn: (t: typeof import("./pantallas/averias")) => void): Promise<void> {
  const t = await import("./pantallas/averias");
  t.conectaAverias();
  fn(t);
}

function conecta(): void {
  const clic = (s: string, fn: () => void): void => $(s).addEventListener("click", fn);
  clic("#bDaily", () => juega("diaria"));
  clic("#bFails", () => juega("fallos"));
  clic("#bSubnet", () => juega("subredes"));
  clic("#bExam", () => juega("simulacro"));
  clic("#bMan", () => { pintaManual(); mostrar("manual"); });
  clic("#bAverias", () => void conTerminal((t) => t.abreAverias()));
  clic("#bChuleta", () => void conTerminal((t) => t.abreChuleta()));
  for (const b of ["#aBack", "#cBack"]) clic(b, irASala);
  clic("#mBack", irASala);
  clic("#zBack", irASala);
  clic("#zAll", () => juega("zona", zonaAbierta()));
  clic("#zSub", () => juega("subredes"));
  clic("#dAgain", () => juega(ultima.modo, ultima.arg));
  clic("#dHome", volver);
  $("#racks").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".rack"); if (b) abreZona(b.dataset.z!); });
  $("#lessons").addEventListener("click", (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>(".les"); if (b) juega("leccion", b.dataset.l!); });
  addEventListener("popstate", () => {
    if (vista() === "play") {
      // Mientras se pregunta si salir, la entrada del historial tiene que seguir ahí.
      origen = "home";
      retieneAtras();
      void pideSalir();
    } else if (vista() === "term") void conTerminal((t) => { if (t.atrasEnAveria()) irASala(); else retieneAtras(); });
    else if (vista() !== "home") irASala();
  });
  // Otra pestaña ha guardado algo: se recoge y, si se está viendo el progreso, se repinta.
  const repasa = (): void => { if (ponerseAlDia()) { if (vista() === "home") pintaInicio(); else if (vista() === "zone") pintaZona(); } };
  addEventListener("storage", repasa);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) repasa(); });
  conectaManual();
  conectaJuego(volver);
}

cargar();
conecta();
$("#sync").textContent = guardar() ? "Progreso guardado en este dispositivo." : "Este navegador no deja guardar datos: el progreso se perderá al cerrar.";
pintaInicio();
if (reanuda()) ultima = modoEnJuego()!;
else {
  mostrar("home");
  if (["", ".error500", ".permisos", ".servicio"].some((x) => leeDato(`guardia.averia.v1${x}`)?.includes('"abierta":true'))) void conTerminal((t) => t.reanudaAveria());
}
// Pide al navegador que no borre el progreso si anda justo de espacio.
void navigator.storage?.persist?.();

/**
 * Una versión nueva espera a que el jugador la pida: recargar sola podría pillarlo a mitad de un reto o con el editor
 * abierto. Si no pulsa, entra al cerrar el juego.
 */
let pedida = false;
const actualiza = registerSW({ immediate: true, onNeedRefresh: () => { $("#nueva").hidden = false; } });
$("#nuevaB").addEventListener("click", () => {
  pedida = true;
  $<HTMLButtonElement>("#nuevaB").disabled = true;
  void actualiza(true);
});
// En la primera visita el plugin cambia de versión pero no recarga: de eso se encarga esto.
navigator.serviceWorker?.addEventListener("controllerchange", () => { if (pedida) location.reload(); });
