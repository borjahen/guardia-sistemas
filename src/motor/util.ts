const ENTIDADES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const esc = (s: unknown): string => String(s ?? "").replace(/[&<>"']/g, (c) => ENTIDADES[c]!);
export const aleatorio = (a: number, b: number): number => a + Math.floor(Math.random() * (b - a + 1));
export const elige = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

export function baraja<T>(a: readonly T[]): T[] {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

export const dos = (n: number): string => String(n).padStart(2, "0");
export const fechaISO = (d: Date): string => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
export const hoy = (): string => fechaISO(new Date());
export function sumaDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split("-").map(Number) as [number, number, number];
  return fechaISO(new Date(y, m - 1, d + n));
}

export const porcentaje = (v: number): string => `${Math.round(v * 100)}\u00a0%`;
export const mayuscula = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s);
export const conPunto = (s: string): string => (/[.!?»]$/.test(s) ? s : s + ".");
export const iguales = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
