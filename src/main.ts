import "./estilos/index.css";
import { leeDato } from "./motor/almacen";
import { cargar, guardar, ponerseAlDia } from "./motor/progreso";
import { rondaDiaria, rondaFallos, rondaLeccion, rondaSubredes, rondaZona, simulacro, type Modo, type Turno } from "./motor/sesiones";
import { ponVersionNueva, versionCambiada, vigilaVersiones } from "./motor/version";
import { pintaInicio } from "./pantallas/inicio";
import { conectaJuego, empieza, modoEnJuego, pideSalir, reanuda } from "./pantallas/juego";
import { conectaManual, pintaManual } from "./pantallas/manual";
import { conectaPasar } from "./pantallas/pasar";
import { $, mostrar, retieneAtras, vista } from "./pantallas/vistas";
import { abreZona, pintaZona, zonaAbierta } from "./pantallas/zona";

let origen: "home" | "zone" = "home";
let ultima: { modo: Modo; arg: string | null } = { modo: "diaria", arg: null };

function irASala(): void {
  if (versionCambiada()) { location.reload(); return; }
  pintaInicio();
  mostrar("home");
}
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

function repintaProgreso(): void { if (vista() === "home") pintaInicio(); else if (vista() === "zone") pintaZona(); }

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
  const repasa = (): void => { if (ponerseAlDia()) repintaProgreso(); };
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
  if (["", ".error502", ".error500", ".permisos", ".servicio", ".dominio", ".disco"].some((x) => leeDato(`guardia.averia.v1${x}`)?.includes('"abierta":true'))) void conTerminal((t) => t.reanudaAveria());
}
// Pide al navegador que no borre el progreso si anda justo de espacio.
void navigator.storage?.persist?.().catch(() => {});

conectaPasar(repintaProgreso);
if (__CLAUDE__) void import("./claude/index").then((c) => c.arranca(repintaProgreso));
else {
  vigilaVersiones(() => { $("#nueva").hidden = false; }, () => vista() === "home");
  $("#nuevaB").addEventListener("click", () => {
    $<HTMLButtonElement>("#nuevaB").disabled = true;
    void ponVersionNueva();
  });
}
