import { vi } from "vitest";
import { cargar } from "../src/motor/progreso";

/** localStorage en memoria y progreso a cero. */
export function progresoVacio(): void {
  const m = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v), removeItem: (k: string) => m.delete(k) });
  cargar();
}
