import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analiza } from "../src/terminal/php-ejecucion";
import { revisaPhp } from "../src/terminal/php";

/**
 * Comparación con PHP 8.3.6 de Ubuntu 24.04. `datos/php83.json` tiene archivos de las averías y miles de variantes con
 * un cambio: [base, dónde, cuántas letras se quitan, qué se mete, error de `php -l`, línea]. Sin error, PHP las
 * ejecuta enteras. Es una muestra de las que se compararon.
 */
type Caso = [base: number, donde: number, quita: number, mete: string, error?: string, linea?: number];
const { bases, casos } = JSON.parse(readFileSync("pruebas/datos/php83.json", "utf8")) as { bases: [string, string][]; casos: Caso[] };
const texto = ([b, i, q, m]: Caso): string => bases[b]![1].slice(0, i) + m + bases[b]![1].slice(i + q);
const GANCHOS = ["plugins_loaded", "after_setup_theme", "init", "wp_enqueue_scripts", "wp_head", "wp_body_open", "wp_footer"];
const corre = (tipo: string, c: string) => { const f = tipo === "config" ? "/w/wp-config.php" : "/w/wp-content/x.php"; return analiza({ archivos: [f], ganchos: tipo === "config" ? [] : GANCHOS, lee: (r) => (r === f ? c : null), raiz: "/w", tema: "/w/wp-content/t", esAdmin: false }); };

describe("como PHP 8.3", () => {
  it("hay variantes de los dos tipos", () => { expect(casos.filter((c) => c.length > 4).length).toBeGreaterThan(1000); expect(casos.filter((c) => c.length === 4).length).toBeGreaterThan(800); });
  it("las que PHP no puede leer dan el mismo mensaje, en la misma línea", () => {
    for (const c of casos) if (c.length > 4) { const e = revisaPhp(texto(c)); expect(e && [e.mensaje, e.linea], texto(c)).toEqual([c[4], c[5]]); }
  });
  it("las que PHP ejecuta no se rechazan nunca", () => {
    for (const c of casos) if (c.length === 4) { const t = texto(c); expect(revisaPhp(t), t).toBeNull(); expect(corre(bases[c[0]]![0], t).fallo, t).toBeNull(); }
  });
});
