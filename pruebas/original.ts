import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

/** Reto tal como está en original/index.html. */
export interface RetoOriginal { id: string; zona: string; leccion: string; t: "q" | "t" | "o" | "m" | "c"; q: string; o?: unknown[]; s?: { q: string; o: string[] }[]; ok?: (string | string[])[] }

/** Lee los retos del juego de partida, que es la referencia y no se modifica. */
export function retosOriginales(): RetoOriginal[] {
  const html = readFileSync("original/index.html", "utf8");
  const ctx: { Z?: { id: string; les: { id: string; items: RetoOriginal[] }[] }[] } = {};
  runInNewContext(html.slice(html.indexOf("const Z = ["), html.indexOf("/* ================== MANUAL")).replace("const Z", "Z"), ctx);
  return ctx.Z!.flatMap((z) => z.les.flatMap((l) => l.items.map((i, n) => ({ ...i, zona: z.id, leccion: l.id, id: `${l.id}-${String(n + 1).padStart(2, "0")}` }))));
}
