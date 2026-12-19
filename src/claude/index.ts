import "./chat.css";
import { $ } from "../pantallas/vistas";
import { conectaCuenta } from "./cuenta";
import { pideSample } from "./permisos";
import { montaPreguntar } from "./preguntar";

/** Lo que solo existe en la edición de Claude: preguntar, guardar en la cuenta y las licencias dentro del archivo. */
export function arranca(repinta: () => void): void {
  void pideSample().then(montaPreguntar);
  void conectaCuenta((t) => { $("#sync").textContent = t; }, repinta);
  licencias();
}

function licencias(): void {
  const a = document.querySelector<HTMLAnchorElement>('a[href="./licencias/LEEME.txt"]')!;
  document.body.insertAdjacentHTML("beforeend", `<dialog id="lic" class="pregunta pasar"><h3>Créditos y licencias</h3><div id="licT"></div><form method="dialog"><button class="btn primary">Cerrar</button></form></dialog>`);
  a.removeAttribute("target");
  a.addEventListener("click", async (e) => {
    e.preventDefault();
    const caja = $("#licT");
    if (!caja.firstChild) for (const [i, [nombre, texto]] of (await import("virtual:datos")).licencias.entries()) {
      const pre = Object.assign(document.createElement("pre"), { textContent: texto });
      if (!i) { caja.append(pre); continue; }
      const d = document.createElement("details");
      d.append(Object.assign(document.createElement("summary"), { textContent: nombre }), pre);
      caja.append(d);
    }
    $<HTMLDialogElement>("#lic").showModal();
  });
}
