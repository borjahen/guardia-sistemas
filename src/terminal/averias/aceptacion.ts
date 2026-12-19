import type { Maquina } from "../maquina";
import { ubicacionPara, type Sitio } from "../nginx";
import { activo, arranca, para, reinicia } from "../servicios";
import { bytesDe, recorre, type Nodo } from "../vfs";
import { subeImagen, visita, type Visita } from "../web";
import { servidorSano, WEBS } from "./servidor";

/**
 * Comprobación común al cerrar cualquier avería. Trabaja sobre una copia: no toca la partida.
 * Primero lo que ve el cliente ahora mismo; después, lo que pasaría al reiniciar o el mes que viene, y qué se ha roto por el camino.
 */
export interface Aceptacion {
  /** El cliente sigue sin poder usar su web. */
  fallo: { resultado: string; aviso: string } | null;
  /** Funciona, pero no se puede dar por bien cerrada. */
  avisos: string[];
}
type Web = (typeof WEBS)[keyof typeof WEBS];

/** Qué dice cada respuesta sobre dónde mirar, sin dar la solución. */
export function lecturaDe(v: Visita): string {
  if (v.codigo === null) return "Nadie contesta en el servidor: el programa que atiende las visitas está parado.";
  if (v.codigo === 502) return "El servidor web funciona, pero no consigue hablar con el programa que ejecuta PHP. ¿Está en marcha?";
  if (v.codigo === 403) return "El servidor web encuentra la página, pero no tiene permiso para leerla.";
  if (v.codigo === 404) return "El servidor web no encuentra los archivos de esta web donde los busca.";
  if (v.sinBaseDeDatos) return "WordPress funciona, pero no puede conectar con su base de datos.";
  if (v.codigo >= 500) return "PHP se ha parado con un error. El registro dice cuál es ahora: puede no ser el mismo que al principio.";
  if (v.codigo >= 300) return "La web lleva a los visitantes a otra dirección en vez de enseñar la portada.";
  return "La página sale en blanco: WordPress no encuentra su tema.";
}
const responde = (v: Visita): string => (v.codigo === null ? "El navegador no puede conectar con la web." : v.codigo === 200 ? "La web responde, pero la página sale en blanco." : `La web no abre: responde con un ${v.codigo}.`);

const mesSiguiente = (t: number): number => { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 3, 10); };
const lista = (xs: string[]): string => (xs.length > 3 ? `${xs.slice(0, 3).join(", ")} y ${xs.length - 3} más` : xs.join(", "));
/** Lo que solo puede crecer: si ocupa menos que al empezar, alguien lo ha vaciado. */
const DATOS = /^\/var\/(lib\/mysql|backups|log|www\/[^/]+\/wp-content\/uploads)\//;
/** Lo que no se puede borrar: las webs, la base de datos, las copias y los registros del servidor. */
const IMPORTA = /^\/var\/(www|lib\/mysql|backups|log)\//;
const deWeb = (ruta: string): string => ruta.replace(/^\/var\/www\/[^/]+\//, "");

export function acepta(m: Maquina, web: Web, partida?: Maquina): Aceptacion {
  // `partida`: cómo estaba el servidor al empezar, si la avería añade cosas que no están en el servidor sano.
  const raiz = `/var/www/${web.dominio}`, avisos: string[] = [];
  const ahora = visita(structuredClone(m), web.dominio);
  if (ahora.codigo !== 200 || !ahora.titulo) return { fallo: { resultado: responde(ahora), aviso: lecturaDe(ahora) }, avisos };
  const otraWeb = Object.values(WEBS).find((w) => w !== web && w.titulo === ahora.titulo);
  if (otraWeb) return { fallo: { resultado: `En ${web.dominio} aparece la web de otro cliente: «${ahora.titulo}».`, aviso: "nginx ha arrancado, pero ya no reconoce el dominio de este cliente y enseña la primera web que tiene." }, avisos };

  // 1. ¿Sobrevivirá a un reinicio? Se apaga y se enciende una copia. Lo que no arranca solo se dice aparte, y en la
  // copia se enciende para poder mirar lo demás.
  const c = structuredClone(m), sano = partida ?? servidorSano(), PILA = ["nginx", "php8.3-fpm", "mysql"];
  for (const u of PILA) c.servicios[u]!.habilitado = true;
  reinicia(c);
  const arrancan = PILA.every((u) => activo(c, u));
  if (!arrancan) avisos.push("Ahora se ve porque nginx sigue usando la configuración que cargó antes, pero la que hay en el disco tiene un error. En cuanto se reinicie el servidor, caerán todas las webs.");
  for (const u of PILA) if (!m.servicios[u]!.habilitado) avisos.push(`${u} está en marcha, pero no arrancará solo: aparece como «disabled». La web volverá a caer la próxima vez que se reinicie el servidor.`);

  if (arrancan) {
    // 2. Las tres webs, como las ve un visitante.
    for (const w of Object.values(WEBS)) {
      const v = visita(c, w.dominio);
      if (v.codigo === 200 && v.titulo === w.titulo) continue;
      if (w !== web) avisos.push(`Ahora falla ${w.dominio}, que está en el mismo servidor${v.codigo === 200 ? "" : `: ${v.codigo === null ? "no contesta" : `responde con un ${v.codigo}`}`}. Revisa qué más ha cambiado.`);
      else if (v.codigo !== 200) avisos.push(`Ahora se ve, pero al reiniciar los servicios responde con un ${v.codigo ?? "error de conexión"}.`);
    }
    // 3. Lo que hace el cliente: subir una foto, también cuando haya que crear la carpeta del mes.
    const hoy = subeImagen(c, web.dominio, "prueba.webp");
    if (!hoy.bien) avisos.push(`La web se ve, pero el cliente no puede subir imágenes. ${hoy.mensaje}`);
    else {
      c.ahora = mesSiguiente(c.ahora);
      if (!subeImagen(c, web.dominio, "prueba.webp").bien) avisos.push("Este mes funciona, pero el mes que viene volverá a fallar: WordPress tendrá que crear una carpeta nueva dentro de uploads y no puede. Mira también las carpetas de más arriba.");
    }
  }

  // 4. Nada roto por el camino, comparado con el servidor sano.
  const actual = new Map<string, Nodo>(recorre(m.raiz, "/")), perdidos: string[] = [], duenos: { ruta: string; es: string; era: string }[] = [], abiertos: string[] = [];
  const antes = new Map<string, Nodo>(recorre(sano.raiz, "/"));
  const vacios: string[] = [];
  for (const [r, n] of antes) {
    const a = actual.get(r);
    if (a?.tipo === "archivo" && n.tipo === "archivo" && DATOS.test(r) && bytesDe(a) < bytesDe(n)) vacios.push(r);
    if (!a) { if (IMPORTA.test(r)) perdidos.push(r); continue; }
    if (!r.startsWith(`${raiz}/`) && r !== raiz && a.dueno !== n.dueno) duenos.push({ ruta: r, es: a.dueno, era: n.dueno });
  }
  for (const [r, n] of actual) if (n.tipo !== "enlace" && (n.modo & 0o002) && !((antes.get(r)?.modo ?? 0) & 0o002)) abiertos.push(r);
  const fotos = perdidos.filter((r) => /\.jpg$/.test(r)), otros = perdidos.filter((r) => !/\.jpg$/.test(r));
  if (fotos.length) avisos.push(`Han desaparecido fotos que el cliente ya tenía: ${lista(fotos.map(deWeb))}. Una carpeta nueva y vacía deja subir, pero no devuelve lo que había.`);
  if (otros.length) avisos.push(`Falta algo que antes estaba: ${lista(otros.map((r) => (r.startsWith(`${raiz}/`) ? deWeb(r) : r)))}. Hace falta. Si no lo puedes recuperar de una copia, empieza de nuevo.`);
  if (vacios.length) avisos.push(`Has vaciado algo que no tenía nada que ver con esta avería: ${lista(vacios)}. Eso no se recupera. En un servidor real tirarías de la copia; aquí, empieza de nuevo.`);
  if (duenos.length) avisos.push(`Ha cambiado el dueño de cosas que no son de esta web: ${lista(duenos.map((d) => `${d.ruta} es ahora de ${d.es} y debería ser de ${d.era}`))}. ${duenos.length > 3 ? "En un servidor real eso rompe otros programas: el cambio tenía que quedarse en la carpeta del cliente." : "Un archivo movido con mv conserva el dueño que tenía. Devuélveselo con chown, como administrador."}`);
  if (abiertos.length) avisos.push(`Funciona, pero no es seguro: ${abiertos.length === 1 ? "hay un elemento que" : `hay ${abiertos.length} elementos que`} cualquier usuario o programa del servidor puede modificar, empezando por ${abiertos[0]!.replace(`${raiz}/`, "")}. Si alguien entra en otra web de este servidor, podrá cambiarlo. Lo normal es 755 en las carpetas y 644 en los archivos.`);
  return { fallo: null, avisos };
}

const BYTES: Record<string, number> = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 };
/** Tamaño máximo de subida que se aplicará al reiniciar, esté donde esté la directiva. 0 es sin límite. */
export function limiteDeSubida(m: Maquina, web: Web): number {
  const c = structuredClone(m);
  para(c, "nginx");
  if (!arranca(c, "nginx")) return 1;
  const s: Sitio | undefined = c.nginxCargado.find((x) => x.nombres.includes(web.dominio));
  const v = /^(\d+)([kmg]?)$/i.exec((s && ubicacionPara(s, "/wp-admin/async-upload.php")?.limite) ?? s?.limite ?? "1m");
  return v ? Number(v[1]) * BYTES[v[2]!.toLowerCase()]! : 1;
}
