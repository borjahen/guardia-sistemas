/** Formato mínimo de una respuesta: párrafos, listas con guion o número, `código`, bloques ``` y **negrita**. */
export type Trozo = { tipo: "texto" | "codigo" | "negrita"; texto: string };
export type Bloque = { tipo: "parrafo"; trozos: Trozo[] } | { tipo: "lista"; numerada: boolean; filas: Trozo[][] } | { tipo: "codigo"; texto: string };

export const trozos = (t: string): Trozo[] =>
  t.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).filter(Boolean).map((x) =>
    x.length > 2 && x.startsWith("`") && x.endsWith("`") ? { tipo: "codigo", texto: x.slice(1, -1) } : x.length > 4 && x.startsWith("**") && x.endsWith("**") ? { tipo: "negrita", texto: x.slice(2, -2) } : { tipo: "texto", texto: x });

export function bloques(t: string): Bloque[] {
  const sale: Bloque[] = [], ls = t.replaceAll("\r", "").split("\n");
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]!;
    if (/^\s*```/.test(l)) {
      const dentro: string[] = [];
      while (++i < ls.length && !/^\s*```/.test(ls[i]!)) dentro.push(ls[i]!);
      sale.push({ tipo: "codigo", texto: dentro.join("\n") });
      continue;
    }
    if (!l.trim()) continue;
    const m = /^\s*(?:([-*•])|\d+[.)])\s+(.*)$/.exec(l), ultimo = sale.at(-1);
    if (m) {
      const numerada = !m[1], fila = trozos(m[2]!);
      if (ultimo?.tipo === "lista" && ultimo.numerada === numerada) ultimo.filas.push(fila); else sale.push({ tipo: "lista", numerada, filas: [fila] });
    } else sale.push({ tipo: "parrafo", trozos: trozos(l.replace(/^#{1,6}\s+/, "")) });
  }
  return sale;
}

/** Siempre con textContent: nada de lo que conteste Claude se interpreta como HTML. */
export function pinta(caja: HTMLElement, t: string): void {
  const nodo = (etiqueta: string, hijos: Trozo[]): HTMLElement => {
    const n = document.createElement(etiqueta);
    for (const h of hijos) {
      const x = h.tipo === "texto" ? document.createTextNode(h.texto) : document.createElement(h.tipo === "codigo" ? "code" : "strong");
      x.textContent = h.texto;
      n.append(x);
    }
    return n;
  };
  for (const b of bloques(t)) {
    if (b.tipo === "parrafo") caja.append(nodo("p", b.trozos));
    else if (b.tipo === "codigo") { const pre = document.createElement("pre"); pre.textContent = b.texto; caja.append(pre); }
    else { const l = document.createElement(b.numerada ? "ol" : "ul"); l.append(...b.filas.map((f) => nodo("li", f))); caja.append(l); }
  }
}
