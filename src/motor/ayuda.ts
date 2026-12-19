import { estado, guardar, ponerseAlDia, type Tema } from "./progreso";

/** Cuánta ayuda se da en un tema: 0 guiado, 1 con apoyo, 2 solo. */
export type Nivel = 0 | 1 | 2;
export const NIVELES = ["Guiado", "Con apoyo", "Solo"] as const;
export const QUE_AYUDA = [
  "Con recordatorio a la vista, menos opciones y el primer paso dado.",
  "El recordatorio y la pista están ahí si los pides.",
  "Sin recordatorio ni pista. El manual sigue disponible, como en el trabajo.",
] as const;

/**
 * Aciertos sin pista, sin ningún fallo en medio, para subir desde cada nivel; y fallos seguidos para bajar. Acertar
 * con pista ni suma ni rompe la racha: pedir ayuda no se castiga.
 */
const PARA_SUBIR = [3, 4];
const PARA_BAJAR = 2;

const NUEVO: Tema = { nivel: 0, bien: 0, mal: 0 };
export const nivelDe = (tema: string): Nivel => (estado.temas[tema]?.nivel ?? 0) as Nivel;

/** Apunta un resultado y ajusta la ayuda del tema. Devuelve hacia dónde ha cambiado, si lo ha hecho. */
export function ajustaAyuda(tema: string, bien: boolean, conPista: boolean): "sube" | "baja" | null {
  ponerseAlDia();
  const t: Tema = { ...(estado.temas[tema] ?? NUEVO) };
  let cambio: "sube" | "baja" | null = null;
  if (bien) {
    t.mal = 0;
    if (!conPista) t.bien++;
    if (t.nivel < 2 && t.bien >= PARA_SUBIR[t.nivel]!) { t.nivel++; t.bien = 0; cambio = "sube"; }
  } else {
    t.bien = 0;
    t.mal++;
    if (t.mal >= PARA_BAJAR) { t.mal = 0; if (t.nivel > 0) { t.nivel--; cambio = "baja"; } }
  }
  t.t = Date.now();
  estado.temas[tema] = t;
  guardar();
  return cambio;
}
