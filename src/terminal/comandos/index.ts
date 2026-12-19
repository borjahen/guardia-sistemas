import { FICHAS } from "../../contenido/fichas";
import { NoSimulado, type Comando } from "../proceso";
import { ARCHIVOS } from "./archivos";
import { PERMISOS } from "./permisos";
import { CONSULTAS } from "./consultas";
import { PROCESOS } from "./procesos";
import { RED } from "./red";
import { SISTEMA } from "./sistema";
import { TEXTO } from "./texto";

/** Con --help se enseña la ficha del manual, que está en español; sin ficha, se dice que no está. */
const conAyuda = (nombre: string, c: Comando): Comando => (p) => {
  if (!p.args.includes("--help") || nombre === "echo" || nombre === "sudo") return c(p);
  if (FICHAS[nombre]?.area !== "lx") throw new NoSimulado(`«${nombre} --help» existe en Linux, pero este simulador no incluye esa ayuda.`);
  p.efecto({ tipo: "manual", ficha: nombre });
  return 0;
};

/** Comandos que el simulador sabe ejecutar. */
export const COMANDOS: Record<string, Comando> = Object.create(null) as Record<string, Comando>;
for (const [n, c] of Object.entries({ ...ARCHIVOS, ...TEXTO, ...PERMISOS, ...SISTEMA, ...PROCESOS, ...RED, ...CONSULTAS, ":": () => 0 })) COMANDOS[n] = conAyuda(n, c);
