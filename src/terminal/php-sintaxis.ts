import gramatica from "./php-gramatica.json";

/**
 * La sintaxis de PHP 8.3, con su misma gramática: las tablas salen de Zend/zend_language_parser.y de PHP 8.3.6 y el
 * lector de fichas sigue a Zend/zend_language_scanner.l. Por eso acepta lo mismo que `php -l` y da sus mismos
 * mensajes. Recorre el texto una vez, de principio a fin: no puede quedarse dando vueltas.
 *
 * This product includes PHP software, freely available from <http://www.php.net/software/>
 * Copyright (c) 1999 - 2024 The PHP Group. Licencia en public/licencias.
 */
const numeros = (t: string): Int16Array => Int16Array.from(t.split(" "), Number);
const PACT = numeros(gramatica.pact), DEFACT = numeros(gramatica.defact), PGOTO = numeros(gramatica.pgoto), DEFGOTO = numeros(gramatica.defgoto), TABLA = numeros(gramatica.tabla), COMPRUEBA = numeros(gramatica.comprueba), R1 = numeros(gramatica.r1), R2 = numeros(gramatica.r2);
const { final: FINAL, ultimo: ULTIMO, fichas: FICHAS, sinAccion: SIN_ACCION, error: ERROR_TABLA, nombres: NOMBRES } = gramatica;
const T = gramatica.simbolos as Record<string, number>;
/** Fichas con una sola forma: de «'if'» o «';'» a su número. */
const FIJAS = new Map<string, number>();
NOMBRES.forEach((n, i) => { const x = /^"?'(.+)'"?$/.exec(n)?.[1]; if (x) FIJAS.set(x === "\\\\" ? "\\" : x, i); });
const PALABRAS = new Map<string, number>([...FIJAS].filter(([k]) => /^[a-z_]+$/i.test(k) && k !== "yield from" && k !== "enum").map(([k, v]) => [k.toLowerCase(), v]));
PALABRAS.set("die", FIJAS.get("exit")!);
const SIGNOS = ["<<=", ">>=", "**=", "...", "<=>", "===", "!==", "?->", "??=", "->", "=>", "++", "--", "==", "!=", "<>", "<=", ">=", "+=", "-=", "*=", "/=", ".=", "%=", "&=", "|=", "^=", "||", "&&", "<<", ">>", "**", "??", "::"];
const FIN = 0, INVALIDA = T.T_BAD_CHARACTER!, TEXTO = T.T_ENCAPSED_AND_WHITESPACE!, VARIABLE = T.T_VARIABLE!, NOMBRE = T.T_STRING!;
/** Un signo suelto que la gramática no conoce. */
const NO_ES_FICHA = 2;
const CASTS: [RegExp, string][] = [[/^(int|integer)$/, "(int)"], [/^(double|float)$/, "(double)"], [/^(string|binary)$/, "(string)"], [/^array$/, "(array)"], [/^object$/, "(object)"], [/^(bool|boolean)$/, "(bool)"], [/^unset$/, "(unset)"]];

export class ErrorSintaxis extends Error { constructor(readonly mensaje: string, readonly linea: number) { super(mensaje); } }

class Agotado extends Error {}

const ETIQUETA = "[a-zA-Z_\\x80-\\xff][a-zA-Z0-9_\\x80-\\xff]*";
const pega = (t: string): RegExp => new RegExp(t, "y");
const RE = {
  etiqueta: pega(ETIQUETA), variable: pega(`\\$${ETIQUETA}`), nombre: pega(`(?:${ETIQUETA})?(?:\\\\${ETIQUETA})+`), blanco: /[ \n\r\t]+/y,
  coma: /(?:[ \n\r\t]+|\/\*[^*\0]*\*+(?:[^*/\0][^*\0]*\*+)*\/|\/\/[^\0\n\r]*[\n\r]|#(?:[^[\0\n\r][^\0\n\r]*[\n\r]|[\n\r]))+/y,
  cast: /\([ \t]*([a-z]+)[ \t]*\)/iy, heredoc: pega(`[bB]?<<<[ \\t]*(?:(${ETIQUETA})|'(${ETIQUETA})'|"(${ETIQUETA})")(?:\\r\\n|\\n|\\r)`),
  largo: /0x[0-9a-f]+(?:_[0-9a-f]+)*/iy, binario: /0b[01]+(?:_[01]+)*/iy, octal: /0o[0-7]+(?:_[0-7]+)*/iy, entero: /[0-9]+(?:_[0-9]+)*/y,
  decimal: /(?:[0-9]+(?:_[0-9]+)*)?\.[0-9]+(?:_[0-9]+)*|[0-9]+(?:_[0-9]+)*\./y, exponente: /(?:(?:[0-9]+(?:_[0-9]+)*)?\.[0-9]+(?:_[0-9]+)*|[0-9]+(?:_[0-9]+)*\.?)[eE][+-]?[0-9]+(?:_[0-9]+)*/y,
};
const inicioEtiqueta = (c: string | undefined): boolean => c !== undefined && /[a-zA-Z_\x80-\xff]/.test(c);
const sigueEtiqueta = (c: string | undefined): boolean => c !== undefined && /[a-zA-Z0-9_\x80-\xff]/.test(c);
/** Saltos de línea como los cuenta PHP: \n, \r\n y \r suelto. */
function saltos(t: string): number { let n = 0; for (let i = 0; i < t.length; i++) if (t[i] === "\n" || (t[i] === "\r" && t[i + 1] !== "\n")) n++; return n; }

type Modo = "html" | "codigo" | "comillas" | "acento" | "heredoc" | "nowdoc" | "finHeredoc" | "propiedad" | "varNombre" | "indice";
interface Rotulo { texto: string; sangria: number; espacios: boolean }

/** Lector de fichas. Trabaja con bytes, como PHP: cada carácter de `s` es uno. */
class Lector {
  i = 0; linea = 1; modo: Modo = "html"; pila: Modo[] = []; abiertas: { signo: string; linea: number }[] = []; rotulos: Rotulo[] = [];
  /** Texto de la última ficha y salto de línea que se contará al pedir la siguiente. */
  desde = 0; pendiente = false; explorando = false; sangriaVista = { sangria: 0, espacios: false };
  private finHalt = 0;
  /** Fichas que se dejan leer. Solo se pasa de ahí con heredocs metidos unos en otros por miles. */
  private quedan = 0;
  constructor(readonly s: string) { this.quedan = 1000 + s.length * 10; const m = /^#!.*(?:\r\n|\n|\r)/.exec(s); if (m) { this.i = m[0].length; this.linea = 2; } }
  falla(m: string): never { throw new ErrorSintaxis(m, this.linea); }
  private casa(re: RegExp, en = this.i): string | null { re.lastIndex = en; return re.exec(this.s)?.[0] ?? null; }
  private toma(n: number, ficha: number): number { this.i += n; return ficha; }
  private mete(m: Modo): void { this.pila.push(this.modo); this.modo = m; }
  private saca(): void { this.modo = this.pila.pop() ?? this.modo; }
  private abre(signo: string): void { this.abiertas.push({ signo, linea: this.linea }); }
  private malCerrada(a: { signo: string; linea: number }, cierra: string): never {
    return this.falla(`Unclosed '${a.signo}'${a.linea !== this.linea ? ` on line ${a.linea}` : ""}${cierra ? ` does not match '${cierra}'` : ""}`);
  }
  private cierra(signo: string): void {
    const a = this.abiertas.at(-1);
    if (!a) this.falla(`Unmatched '${signo}'`);
    if ({ "{": "}", "[": "]", "(": ")" }[a!.signo] !== signo) this.malCerrada(a!, signo);
    this.abiertas.pop();
  }
  private fin(): number { if (this.abiertas.length) this.malCerrada(this.abiertas.at(-1)!, ""); this.desde = this.i = this.s.length; return FIN; }

  siguiente(): number {
    if (this.pendiente) { this.linea++; this.pendiente = false; }
    const f = this.lee();
    // __halt_compiler(); termina el archivo: lo que venga detrás no es código.
    this.finHalt = f === T.T_HALT_COMPILER ? 1 : this.finHalt === 1 && f === FIJAS.get("(") ? 2 : this.finHalt === 2 && f === FIJAS.get(")") ? 3 : this.finHalt === 3 && f === FIJAS.get(";") ? 4 : 0;
    if (this.finHalt === 4) { this.i = this.s.length; this.abiertas = []; this.modo = "codigo"; this.pendiente = false; }
    return f;
  }
  get texto(): string { return this.s.slice(this.desde, this.i); }

  lee(): number {
    if (--this.quedan < 0) throw new Agotado();
    for (;;) {
      this.desde = this.i;
      if (this.modo === "finHeredoc") { const r = this.rotulos.pop()!; this.i += r.sangria + r.texto.length; this.modo = "codigo"; return T.T_END_HEREDOC!; }
      if (this.i >= this.s.length) return this.fin();
      const f = this.modo === "html" ? this.html() : this.modo === "codigo" ? this.codigo() : this.modo === "propiedad" ? this.propiedad() : this.modo === "varNombre" ? this.varNombre() : this.modo === "indice" ? this.indice() : this.modo === "nowdoc" ? this.nowdoc() : this.interpolada();
      if (f !== null) return f;
    }
  }

  private html(): number | null {
    const { s } = this, resto = s.slice(this.i, this.i + 5).toLowerCase();
    if (resto.startsWith("<?=")) { this.modo = "codigo"; return this.toma(3, FIJAS.get("echo")!); }
    if (resto === "<?php" && (this.i + 5 === s.length || /[ \t\r\n]/.test(s[this.i + 5]!))) {
      this.i += 5;
      const nl = this.casa(/\r\n|[ \t\r\n]/y);
      if (nl) { this.i += nl.length; this.linea += saltos(nl); }
      this.modo = "codigo";
      return null;
    }
    const m = /<\?(?:=|php(?:[ \t\r\n]|$))/gi;
    m.lastIndex = this.i + 1;
    this.i = m.exec(s)?.index ?? s.length;
    this.linea += saltos(this.texto);
    return T.T_INLINE_HTML!;
  }

  private codigo(): number | null {
    const { s } = this, c = s[this.i]!, d = s[this.i + 1];
    const blanco = this.casa(RE.blanco);
    if (blanco) { this.i += blanco.length; this.linea += saltos(blanco); return null; }
    if (c === "#" && d === "[") { this.abre("["); return this.toma(2, FIJAS.get("#[")!); }
    if (c === "#" || (c === "/" && d === "/")) { const m = /[\r\n]|\?>/g; m.lastIndex = this.i + 1; this.i = m.exec(s)?.index ?? s.length; return null; }
    if (c === "/" && d === "*") {
      const f = s.indexOf("*/", this.i + 2);
      if (f < 0) this.falla(`Unterminated comment starting line ${this.linea}`);
      this.i = f + 2;
      this.linea += saltos(this.texto);
      return null;
    }
    if (c === "?" && d === ">") { this.i += 2; const nl = this.casa(/\r\n|\r|\n/y); if (nl) { this.i += nl.length; this.pendiente = true; } this.modo = "html"; return FIJAS.get(";")!; }
    if (c === "<" || ((c === "b" || c === "B") && d === "<")) { const h = this.heredoc(); if (h !== null) return h; }
    const b = (c === "b" || c === "B") && (d === "'" || d === '"') ? 1 : 0, q = s[this.i + b];
    if (q === "'") return this.simple(b);
    if (q === '"') return this.doble(b);
    if (c === "`") { this.modo = "acento"; return this.toma(1, FIJAS.get("`")!); }
    const v = c === "$" ? this.casa(RE.variable) : null;
    if (v) return this.toma(v.length, VARIABLE);
    if (inicioEtiqueta(c) || c === "\\") return this.palabra();
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(d ?? ""))) return this.numero();
    if (c === "(") { const k = this.casa(RE.cast); if (k) { const tipo = k.slice(1, -1).trim().toLowerCase(), x = CASTS.find(([re]) => re.test(tipo)); if (x) return this.toma(k.length, FIJAS.get(x[1])!); if (tipo === "real") { this.falla("The (real) cast has been removed, use (float) instead"); } } }
    if (c === "&" && d !== "&" && d !== "=") {
      const en = this.i + 1 + (this.casa(RE.coma, this.i + 1)?.length ?? 0);
      return this.toma(1, s[en] === "$" || s.startsWith("...", en) ? T.T_AMPERSAND_FOLLOWED_BY_VAR_OR_VARARG! : T.T_AMPERSAND_NOT_FOLLOWED_BY_VAR_OR_VARARG!);
    }
    const g = SIGNOS.find((x) => s.startsWith(x, this.i));
    if (g) { if (g === "->" || g === "?->") this.mete("propiedad"); return this.toma(g.length, FIJAS.get(g === "<>" ? "!=" : g)!); }
    if (c === "(" || c === "[") { this.abre(c); return this.toma(1, FIJAS.get(c)!); }
    if (c === "{") { this.mete("codigo"); this.abre("{"); return this.toma(1, FIJAS.get("{")!); }
    if (c === ")" || c === "]" || c === "}") { this.i++; if (c === "}" && this.pila.length) this.saca(); this.cierra(c); return FIJAS.get(c)!; }
    return this.toma(1, /[;:,.|^+\-/*=%!~$<>?@]/.test(c) ? FIJAS.get(c)! : INVALIDA);
  }

  private palabra(): number {
    const { s } = this, larga = this.casa(RE.nombre);
    if (larga) return this.toma(larga.length, larga[0] === "\\" ? T.T_NAME_FULLY_QUALIFIED! : /^namespace\\/i.test(larga) ? T.T_NAME_RELATIVE! : T.T_NAME_QUALIFIED!);
    if (s[this.i] === "\\") return this.toma(1, FIJAS.get("\\")!);
    const p = this.casa(RE.etiqueta)!, baja = p.toLowerCase();
    if (baja === "enum" || baja === "yield") {
      const en = this.i + p.length, hueco = this.casa(RE.coma, en), sigue = hueco ? en + hueco.length : -1;
      if (baja === "enum") return this.toma(4, hueco && inicioEtiqueta(s[sigue]) && !/^(extends|implements)/i.test(s.slice(sigue, sigue + 10)) ? FIJAS.get("enum")! : NOMBRE);
      if (hueco && /^from$/i.test(s.slice(sigue, sigue + 4)) && sigue + 4 < s.length && !sigueEtiqueta(s[sigue + 4])) { this.i = sigue + 4; this.linea += saltos(this.texto); return FIJAS.get("yield from")!; }
    }
    return this.toma(p.length, PALABRAS.get(baja) ?? NOMBRE);
  }

  private numero(): number {
    const largos = [RE.exponente, RE.decimal].map((r) => this.casa(r)?.length ?? 0), decimal = Math.max(...largos);
    for (const [re, base, cabe] of [[RE.largo, 16, 63], [RE.binario, 2, 63], [RE.octal, 8, 63]] as const) {
      const x = this.casa(re);
      if (x && x.length > decimal) { const n = x.slice(2).replace(/_/g, ""), bits = n.replace(/^0+/, "").length * Math.log2(base); return this.toma(x.length, bits <= cabe || BigInt(`0${"_bo"[base === 2 ? 1 : 2] === "b" ? "b" : base === 8 ? "o" : "x"}${n}`) < 2n ** 63n ? T.T_LNUMBER! : T.T_DNUMBER!); }
    }
    if (decimal > (this.casa(RE.entero)?.length ?? 0)) return this.toma(decimal, T.T_DNUMBER!);
    const e = this.casa(RE.entero)!, n = e.replace(/_/g, "");
    if (n[0] === "0" && /[89]/.test(n)) this.falla("Invalid numeric literal");
    return this.toma(e.length, n.length < 19 || BigInt(n[0] === "0" && n.length > 1 ? `0o${n.slice(1)}` : n) < 2n ** 63n ? T.T_LNUMBER! : T.T_DNUMBER!);
  }

  private simple(b: number): number {
    const { s } = this;
    let j = this.i + b + 1;
    while (j < s.length && s[j] !== "'") j += s[j] === "\\" && j + 1 < s.length ? 2 : 1;
    // Sin cerrar: PHP no cuenta las líneas que se ha tragado.
    if (j >= s.length) { this.i = s.length; return TEXTO; }
    this.i = j + 1;
    this.linea += saltos(this.texto);
    return T.T_CONSTANT_ENCAPSED_STRING!;
  }
  /** Hasta dónde llega el texto sin variables dentro de comillas dobles, acentos o heredoc. */
  private corrido(j: number, cierre: string): number {
    const { s } = this;
    for (; j < s.length; j++) {
      const c = s[j], d = s[j + 1];
      if (c === cierre || (c === "$" && (inicioEtiqueta(d) || d === "{")) || (c === "{" && d === "$")) return j;
      if (c === "\\") j++;
    }
    return s.length;
  }
  private doble(b: number): number {
    const j = this.corrido(this.i + b + 1, '"');
    if (this.s[j] !== '"') { this.modo = "comillas"; return this.toma(b + 1, FIJAS.get('"')!); }
    this.i = j + 1;
    this.escapes(this.s.slice(this.desde + b + 1, j));
    return T.T_CONSTANT_ENCAPSED_STRING!;
  }
  /** Cuenta las líneas de un texto y comprueba sus \u{...}, que es lo único que puede estar mal. */
  private escapes(t: string): void {
    for (let i = 0; i < t.length; i++) {
      if (t[i] === "\n" || (t[i] === "\r" && t[i + 1] !== "\n")) this.linea++;
      if (t[i] !== "\\") continue;
      i++;
      if (t[i] === "u" && t[i + 1] === "{") {
        const m = /^\{([0-9a-f]+)\}/i.exec(t.slice(i + 1, i + 40));
        if (!m) this.falla("Invalid UTF-8 codepoint escape sequence");
        if (parseInt(m![1]!, 16) > 0x10ffff) this.falla("Invalid UTF-8 codepoint escape sequence: Codepoint too large");
      }
      if (t[i] === "\n" || (t[i] === "\r" && t[i + 1] !== "\n")) this.linea++;
    }
  }

  /** Dentro de comillas dobles, acentos o heredoc. */
  private interpolada(): number | null {
    const { s } = this, c = s[this.i]!, d = s[this.i + 1], cierre = this.modo === "comillas" ? '"' : this.modo === "acento" ? "`" : "";
    if (c === "$" && d === "{") { this.mete("varNombre"); this.abre("{"); return this.toma(2, FIJAS.get("${")!); }
    if (c === "{" && d === "$") { this.mete("codigo"); this.abre("{"); return this.toma(1, FIJAS.get("{$")!); }
    const v = c === "$" ? this.casa(RE.variable) : null;
    if (v) {
      const en = this.i + v.length;
      if (s[en] === "[") this.mete("indice");
      else if ((s.startsWith("->", en) && inicioEtiqueta(s[en + 2])) || (s.startsWith("?->", en) && inicioEtiqueta(s[en + 3]))) this.mete("propiedad");
      return this.toma(v.length, VARIABLE);
    }
    if (cierre && c === cierre) { this.modo = "codigo"; return this.toma(1, FIJAS.get(cierre)!); }
    if (this.modo === "heredoc") return this.cuerpoHeredoc();
    this.i = this.corrido(this.i + (c === "\\" ? 2 : 1), cierre);
    this.escapes(this.texto);
    return TEXTO;
  }
  private propiedad(): number | null {
    const { s } = this, blanco = this.casa(RE.blanco), p = this.casa(RE.etiqueta);
    if (blanco) { this.i += blanco.length; this.linea += saltos(blanco); return null; }
    if (p) { this.saca(); return this.toma(p.length, NOMBRE); }
    for (const x of ["->", "?->"]) if (s.startsWith(x, this.i)) return this.toma(x.length, FIJAS.get(x)!);
    this.saca();
    return null;
  }
  private varNombre(): number | null {
    const p = this.casa(RE.etiqueta);
    this.modo = "codigo";
    return p && /[[}]/.test(this.s[this.i + p.length] ?? "") ? this.toma(p.length, T.T_STRING_VARNAME!) : null;
  }
  private indice(): number {
    const c = this.s[this.i]!;
    if (c === "]") { this.saca(); return this.toma(1, FIJAS.get("]")!); }
    const n = Math.max(...[RE.largo, RE.binario, RE.octal, RE.entero].map((r) => this.casa(r)?.length ?? 0));
    if (n) return this.toma(n, T.T_NUM_STRING!);
    const v = this.casa(RE.variable), p = this.casa(RE.etiqueta);
    if (v) return this.toma(v.length, VARIABLE);
    if (p) return this.toma(p.length, NOMBRE);
    if (/[;:,.|^&+\-/*=%!~$<>?@[(){}"`]/.test(c)) return this.toma(1, c === "&" ? NO_ES_FICHA : FIJAS.get(c)!);
    if (/[ \n\r\t\\'#]/.test(c)) { this.saca(); return TEXTO; }
    return this.toma(1, INVALIDA);
  }

  /* ---------- heredoc y nowdoc ---------- */
  private heredoc(): number | null {
    const { s } = this;
    RE.heredoc.lastIndex = this.i;
    const m = RE.heredoc.exec(s);
    if (!m) return null;
    this.linea++;
    this.i += m[0].length;
    const r: Rotulo = { texto: (m[1] ?? m[2] ?? m[3])!, sangria: 0, espacios: false }, literal = m[2] !== undefined;
    this.rotulos.push(r);
    this.modo = literal ? "nowdoc" : "heredoc";
    const x = this.cierreEn(this.i, r.texto);
    if (x) { if (x.mezcla) this.falla("Invalid indentation - tabs and spaces cannot be mixed"); r.sangria = x.sangria; this.modo = "finHeredoc"; return T.T_START_HEREDOC!; }
    if (!literal && !this.explorando) this.explora(r);
    return T.T_START_HEREDOC!;
  }
  /** ¿Hay en `j`, tras su sangría, el rótulo que cierra? */
  private cierreEn(j: number, rotulo: string): { sangria: number; espacios: boolean; mezcla: boolean } | null {
    const { s } = this;
    let k = j, tab = false, esp = false;
    while (s[k] === " " || s[k] === "\t") { if (s[k] === "\t") tab = true; else esp = true; k++; }
    if (k >= s.length || !s.startsWith(rotulo, k) || k + rotulo.length >= s.length || sigueEtiqueta(s[k + rotulo.length])) return null;
    return { sangria: k - j, espacios: esp && !tab, mezcla: tab && esp };
  }
  /** Para saber la sangría hay que leer antes hasta el final del heredoc, con los que lleve dentro. */
  private explora(r: Rotulo): void {
    const antes = { i: this.i, linea: this.linea, modo: this.modo, pila: [...this.pila], abiertas: [...this.abiertas], rotulos: this.rotulos.map((x) => ({ ...x })), desde: this.desde };
    let hondo = 1, primera = -1;
    this.explorando = true;
    this.sangriaVista = { sangria: 0, espacios: false };
    try {
      while (hondo) {
        const f = this.lee();
        if (primera < 0) primera = f;
        hondo = f === T.T_START_HEREDOC ? hondo + 1 : f === T.T_END_HEREDOC ? hondo - 1 : f === FIN ? 0 : hondo;
      }
    } catch (e) { if (!(e instanceof ErrorSintaxis)) throw e; }
    const v = this.sangriaVista;
    this.explorando = false;
    Object.assign(this, antes, { pendiente: false });
    Object.assign(r, v);
    this.rotulos[this.rotulos.length - 1] = r;
    if ([VARIABLE, FIJAS.get("${"), FIJAS.get("{$")].includes(primera) && v.sangria) this.falla(`Invalid body indentation level (expecting an indentation level of at least ${v.sangria})`);
  }
  private cuerpoHeredoc(): number {
    const { s } = this, r = this.rotulos.at(-1)!;
    let j = this.i, salto = 0;
    for (; j < s.length; j++) {
      const c = s[j], d = s[j + 1];
      if (c === "\n" || c === "\r") {
        const largo = c === "\r" && d === "\n" ? 2 : 1, x = this.cierreEn(j + largo, r.texto);
        if (x) {
          if (x.mezcla) this.falla("Invalid indentation - tabs and spaces cannot be mixed");
          salto = largo;
          this.pendiente = true;
          j += largo;
          if (this.explorando) { this.sangriaVista = { sangria: x.sangria, espacios: x.espacios }; j += x.sangria; r.sangria = 0; }
          this.modo = "finHeredoc";
          break;
        }
        j += largo - 1;
        continue;
      }
      if ((c === "$" && (inicioEtiqueta(d) || d === "{")) || (c === "{" && d === "$")) break;
      if (c === "\\" && d !== "\n" && d !== "\r") j++;
    }
    this.i = Math.min(j, s.length);
    const t = s.slice(this.desde, this.explorando && salto ? this.i : this.i);
    if (this.explorando) { this.linea += saltos(t); return TEXTO; }
    const cuerpo = salto ? t.slice(0, -salto) : t;
    this.sangria(cuerpo, r.sangria, r.espacios, /[\r\n]/.test(s[this.desde - 1] ?? ""), salto > 0);
    this.escapes(cuerpo);
    return TEXTO;
  }
  private nowdoc(): number {
    const { s } = this, r = this.rotulos.at(-1)!, nl = /\r\n|\n|\r/g;
    nl.lastIndex = this.i;
    for (let m = nl.exec(s); m; m = nl.exec(s)) {
      const x = this.cierreEn(m.index + m[0].length, r.texto);
      if (!x) continue;
      if (x.mezcla) this.falla("Invalid indentation - tabs and spaces cannot be mixed");
      this.i = m.index + m[0].length;
      r.sangria = x.sangria;
      this.pendiente = true;
      this.modo = "finHeredoc";
      const cuerpo = s.slice(this.desde, m.index);
      this.sangria(cuerpo, x.sangria, x.espacios, /[\r\n]/.test(s[this.desde - 1] ?? ""), true);
      this.linea += saltos(cuerpo);
      return TEXTO;
    }
    this.i = s.length;
    this.linea += saltos(this.texto);
    return TEXTO;
  }
  /** Cada línea del cuerpo tiene que llevar al menos la sangría del cierre. */
  private sangria(t: string, sangria: number, espacios: boolean, trasSalto: boolean, hastaSalto: boolean): void {
    const ls = t.split(/\r\n|\n|\r/);
    ls.forEach((l, n) => {
      if (!n && !trasSalto) return;
      const ultima = n === ls.length - 1 && !hastaSalto;
      for (let k = 0; k < sangria; k++) {
        if (k === l.length && !ultima) return;
        if (l[k] !== " " && l[k] !== "\t") { this.linea += n; this.falla(`Invalid body indentation level (expecting an indentation level of at least ${sangria})`); }
        if ((l[k] === " ") !== espacios) { this.linea += n; this.falla("Invalid indentation - tabs and spaces cannot be mixed"); }
      }
    });
  }
}

/* ---------- mensajes ---------- */
const decodifica = new TextDecoder();
const deBytes = (t: string): string => decodifica.decode(Uint8Array.from(t, (c) => c.charCodeAt(0)));
/** Como nombra PHP la ficha que no esperaba, con su texto. */
function inesperada(f: number, texto: string): string {
  let tipo = NOMBRES[f]!, t = texto;
  if (f === FIN) return "end of file";
  if (tipo === `"'\\\\'"`) return 'token "\\"';
  if (tipo === '"amp"') return 'token "&"';
  if (tipo === `'"'`) return "double-quote mark";
  if (tipo.length >= 2 && tipo[0] === '"') tipo = tipo.slice(1, -1);
  if (tipo[0] === "'") return `token "${tipo.slice(1, -1)}"`;
  if (t.length === 1 && f === INVALIDA) return `character 0x${t.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`;
  t = t.split("\n")[0]!;
  if (f === T.T_CONSTANT_ENCAPSED_STRING && t) tipo = t[0] === '"' ? "double-quoted string" : t[0] === "'" ? "single-quoted string" : tipo;
  if (t[0] === "'" || t[0] === '"') t = t.slice(1);
  if (t.endsWith("'") || t.endsWith('"')) t = t.slice(0, -1);
  return `${tipo} "${deBytes(t.length > 33 ? `${t.slice(0, 30)}...` : t)}"`;
}
const esperada = (f: number): string => { const n = NOMBRES[f]!; return n === `"'\\\\'"` ? '"\\"' : (n.length >= 2 && n[0] === '"' ? n.slice(1, -1) : n).replace(/'/g, '"'); };

const MODIFICA = new Map([["public", "access type"], ["protected", "access type"], ["private", "access type"], ["static", "static"], ["abstract", "abstract"], ["final", "final"], ["readonly", "readonly"]].map(([k, v]) => [FIJAS.get(k!)!, v!]));

/** Comprueba la sintaxis. Devuelve el mismo error que daría `php -l`, o null si es válida. */
export function sintaxis(codigo: string): { mensaje: string; linea: number; /** PHP lo ve al compilar, no al leer. */ fatal?: true } | null {
  const bytes = new TextEncoder().encode(codigo), trozos: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) trozos.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  const l = new Lector(trozos.join("")), estados = [0];
  let ficha = -1, modificadores: string[] = [];
  try {
    for (;;) {
      const e = estados.at(-1)!;
      if (e === FINAL) return null;
      let regla: number;
      const base = PACT[e]!;
      if (base === SIN_ACCION) regla = DEFACT[e]!;
      else {
        if (ficha < 0) ficha = l.siguiente();
        const n = base + ficha;
        if (n < 0 || n > ULTIMO || COMPRUEBA[n] !== ficha) regla = DEFACT[e]!;
        else {
          const a = TABLA[n]!;
          if (a > 0) {
            const m = MODIFICA.get(ficha);
            if (m && modificadores.includes(m)) return { mensaje: `Multiple ${m} modifiers are not allowed`, linea: l.linea, fatal: true };
            modificadores = m ? [...modificadores, m] : [];
            estados.push(a);
            ficha = -1;
            continue;
          }
          regla = a === ERROR_TABLA ? 0 : -a;
        }
      }
      if (!regla) return { mensaje: queja(e, ficha, l), linea: l.linea };
      estados.length -= R2[regla]!;
      const arriba = estados.at(-1)!, x = R1[regla]! - FICHAS, n = PGOTO[x]! + arriba;
      estados.push(n >= 0 && n <= ULTIMO && COMPRUEBA[n] === arriba ? TABLA[n]! : DEFGOTO[x]!);
    }
  } catch (e) {
    if (e instanceof ErrorSintaxis) return { mensaje: e.mensaje, linea: e.linea };
    if (e instanceof Agotado) return null;
    throw e;
  }
}
/** Solo dice qué esperaba si hay cuatro posibilidades o menos, como PHP. */
function queja(estado: number, ficha: number, l: Lector): string {
  const base = PACT[estado]!, valen: number[] = [];
  if (base !== SIN_ACCION) for (let f = Math.max(0, -base); f < FICHAS && f + base <= ULTIMO; f++) if (COMPRUEBA[f + base] === f && f !== 1 && TABLA[f + base] !== ERROR_TABLA) valen.push(f);
  return `syntax error, unexpected ${inesperada(Math.max(0, ficha), l.texto)}${valen.length && valen.length <= 4 ? `, expecting ${valen.map(esperada).join(" or ")}` : ""}`;
}
