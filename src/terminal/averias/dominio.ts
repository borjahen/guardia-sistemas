import { ANTIGUO, consulta, direcciones, faltan } from "../dns";
import { IP_PUBLICA, type Maquina } from "../maquina";
import { visita } from "../web";
import { acepta } from "./aceptacion";
import { INICIO, servidorSano, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.sol.dominio, WWW = `www.${WEB}`, CORREO = "10 mx.correo.example";

function prepara(): Maquina {
  const m = servidorSano();
  m.dns!.zonas[WEB]!.find((r) => r.tipo === "A")!.valor = ANTIGUO;
  // El DNS que usa este servidor ya había preguntado: recuerda la respuesta durante lo que queda del TTL.
  m.ahora = INICIO - 14 * 60e3;
  for (const t of ["A", "MX"]) consulta(m, WEB, t);
  consulta(m, WWW);
  m.ahora = INICIO;
  return m;
}

const todasAqui = (ips: string[]): boolean => ips.length > 0 && ips.every((ip) => ip === IP_PUBLICA);
/** Lo que dice el servidor de nombres del dominio, que es lo que verá todo el mundo cuando caduquen las copias. */
const bienApuntado = (m: Maquina): boolean => todasAqui(direcciones(m, WEB, true)) && todasAqui(direcciones(m, WWW, true));

function avisosDns(m: Maquina): string[] {
  const avisos: string[] = [], web = direcciones(m, WEB, true), www = direcciones(m, WWW, true), mx = consulta(m, WEB, "MX", true)!.filas.map((f) => f.valor);
  if (web.length > 1 && !todasAqui(web)) avisos.push(`${WEB} tiene varios registros A (${web.join(", ")}): unos visitantes llegarán a este servidor y otros no.`);
  else if (web.length && !todasAqui(web)) avisos.push(`El servidor de nombres sigue diciendo que ${WEB} está en ${web.join(", ")}.`);
  if (!web.length) avisos.push(`${WEB} se ha quedado sin registro A: quien lo escriba no llegará a ningún sitio.`);
  else if (!todasAqui(www)) avisos.push(www.length ? `${WWW} lleva a ${www.join(", ")}, no a este servidor. Mucha gente entra con www.` : `${WWW} no lleva a ningún sitio. Mucha gente entra con www.`);
  if (mx.length !== 1 || mx[0] !== CORREO) avisos.push(mx.length ? `El registro MX ha cambiado: el correo del cliente ya no llega donde antes. Déjalo como estaba: ${CORREO}.` : "Has borrado el registro MX: el cliente ha dejado de recibir correo. Vuelve a ponerlo; tienes el valor en la lista de cambios del panel.");
  return avisos;
}

export const dominio: Averia = {
  id: "dominio",
  nombre: "El dominio no lleva a la web",
  resumen: "Un cliente se ha cambiado a este servidor, pero sus visitantes siguen viendo la web vieja.",
  ticket: { de: "Panadería Sol", texto: `«Ayer nos pasasteis la web a vuestro servidor, pero la gente sigue viendo la antigua, con el horario de verano. El correo sí nos funciona: que no se toque, por favor. Nuestro dominio es ${WEB}.»` },
  requiere: ["dig", "hostname", "curl", "op:registro-a", "op:cname", "op:mx", "op:ttl"],
  prepara,
  prueba: "Visitar la web como el cliente",
  panel: WEB,
  revisa: (m) => {
    const ips = direcciones(m, WEB), dns = avisosDns(m), espera = faltan(m, WEB);
    if (!todasAqui(ips)) {
      const resultado = ips.includes(ANTIGUO) ? "El cliente sigue viendo la web antigua, con el horario de verano." : ips.length ? `El navegador intenta ir a ${ips.join(", ")}, y ahí no está la web.` : "El navegador dice que no encuentra el dominio.";
      if (!bienApuntado(m)) return { bien: false, limpia: false, resultado, avisos: dns };
      return { bien: false, limpia: false, resultado, avisos: [`El registro ya está bien: lo que pasa es que el DNS del cliente todavía recuerda la dirección anterior. La olvidará cuando acabe el TTL, dentro de ${espera} ${espera === 1 ? "minuto" : "minutos"}. Adelanta el tiempo y vuelve a probar.`, ...dns] };
    }
    const { fallo, avisos } = acepta(m, WEBS.sol);
    visita(m, WEB);
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso, ...dns] };
    const quedan = [...dns, ...avisos];
    return { bien: true, limpia: !quedan.length, resultado: quedan.length ? "El cliente ya ve su web nueva." : "El cliente ya ve su web nueva, con www y sin www, y el correo le sigue llegando.", avisos: quedan };
  },
  pasos: [
    {
      titulo: "Mira a qué IP lleva el dominio",
      comandos: ["dig", "op:registro-a"],
      evidencia: ({ linea, texto }) => /\b(dig|host|nslookup)\b/.test(linea) && texto.includes(ANTIGUO),
      pistas: [
        "Cuando alguien escribe el dominio, su navegador pregunta primero al DNS en qué IP está. Haz tú la misma pregunta.",
        "El comando es dig, seguido del dominio. La respuesta está en ANSWER SECTION, en la última columna.",
        "Con +short detrás del dominio, dig enseña solo la IP. Apúntala: la vas a comparar. Aquí dig pregunta al DNS del proveedor. En muchos Ubuntu pregunta a 127.0.0.53, que sí mira /etc/hosts y te diría lo que pone ahí; para evitarlo, pregunta al servidor del dominio: dig @ns1.dominios.example.",
      ],
    },
    {
      titulo: "Averigua la IP de este servidor",
      comandos: ["hostname"],
      evidencia: ({ linea, texto }) => /\b(hostname|ip)\b/.test(linea) && texto.includes(IP_PUBLICA),
      pistas: [
        "Ya sabes adónde lleva el dominio. ¿Es este servidor? Te falta saber cuál es su IP.",
        "hostname da el nombre del equipo; con la opción -I, en mayúscula, da sus direcciones.",
        "Salen dos: la que empieza por 10. es privada, solo vale dentro de la red del proveedor. La otra es la pública, la que puede usar un dominio.",
      ],
    },
    {
      titulo: "Comprueba que la web funciona aquí",
      comandos: ["curl"],
      evidencia: ({ linea, texto }) => /\bcurl\b/.test(linea) && !/Apache|hosting-antiguo/.test(texto) && (/HTTP\/1\.1 200|\b200\s*$/.test(texto) || texto.includes(`<h1>${WEBS.sol.titulo}</h1>`)),
      pistas: [
        "Antes de mandar a los visitantes a este servidor, asegúrate de que aquí está la web buena.",
        "curl desde este servidor enseña la web de aquí, porque el dominio está apuntado en /etc/hosts. Esa lista solo vale para este equipo: los clientes no la ven.",
        "Pide las cabeceras con curl -I y la dirección. Un 200 de nginx es esta web; si contestara Apache, sería la del hosting antiguo.",
      ],
    },
    {
      titulo: "Corrige el registro en el panel de DNS",
      comandos: ["op:registro-a", "op:cname", "op:mx"],
      estado: bienApuntado,
      pistas: [
        "La web está bien y el servidor también: no hay nada que arreglar aquí dentro. Lo que está mal es la dirección apuntada en el DNS, y eso se cambia donde se gestiona el dominio.",
        "Abre el panel de DNS con el botón. De los registros que hay, solo uno tiene la IP antigua. El de www es un alias y el MX es el correo, que no hay que tocar.",
        "Edita el registro A del propio dominio (@) y pon la IP pública de este servidor, la que te dio hostname -I. El www la seguirá él solo.",
      ],
    },
    {
      titulo: "Comprueba el cambio y espera al TTL",
      comandos: ["dig", "op:ttl"],
      estado: bienApuntado,
      evidencia: ({ linea, texto }) => /\b(dig|host|nslookup)\b/.test(linea) && texto.includes(IP_PUBLICA),
      pistas: [
        "Vuelve a preguntar al DNS. Puede que aún te diga la IP antigua: ¿por qué, si ya la has cambiado?",
        "El DNS que usas guarda la respuesta durante el TTL: en dig es el número que va bajando. El que manda en el dominio ya tiene la nueva, y a ese se le puede preguntar con @ns1.dominios.example.",
        "Solo queda esperar. Con «Adelantar una hora» pasa el tiempo y el DNS vuelve a preguntar. Después, prueba otra vez con dig.",
      ],
    },
  ],
  fichas: [WEB, WWW, `https://${WEB}`, "dig", "hostname", "curl", "-I", "+short", "@ns1.dominios.example", "MX"],
  solucion: [
    { orden: `dig +short ${WEB}`, nota: `El dominio lleva a ${ANTIGUO}, el hosting de antes.` },
    { orden: "hostname -I", nota: `Este servidor es ${IP_PUBLICA}: no coinciden.` },
    { orden: `curl -I https://${WEB}`, nota: "200 desde aquí: la web nueva está bien." },
    { panel: true, orden: `En el panel de DNS, registro A de @: ${IP_PUBLICA}`, nota: "Es el único que hay que cambiar. www es un alias y va detrás; el MX se queda como está." },
    { orden: `dig +short @ns1.dominios.example ${WEB}`, nota: "El servidor de nombres del dominio ya da la IP nueva. Los demás, cuando acabe el TTL." },
  ],
  porque: "Mover una web son dos cosas: copiar los archivos y decirle al DNS dónde están ahora. Faltaba la segunda. El registro A seguía con la IP del hosting antiguo, que aún estaba encendido, y por eso nadie veía un error, sino la web vieja. El cambio no se nota al momento porque cada DNS guarda la respuesta durante el TTL.",
  alternativas: "También vale borrar el registro A y crear uno nuevo, o poner a www su propio registro A. Antes de una mudanza se suele bajar el TTL a 300 el día anterior: así el cambio se nota en cinco minutos. Y no apagues el hosting antiguo hasta que haya pasado el TTL. Cambiar /etc/hosts no arregla nada: solo afecta a este equipo.",
};
