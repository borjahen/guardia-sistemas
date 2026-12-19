import type { Maquina } from "../maquina";
import { pide, visita } from "../web";
import { acepta } from "./aceptacion";
import { archivoEn, INICIO, servidorSano, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.sol.dominio, RAIZ = `/var/www/${WEB}`, FUNCIONES = `${RAIZ}/wp-content/themes/sol/functions.php`;

const ROTO = `${WEBS.sol.funciones}
// Aviso de Navidad.
function sol_aviso_navidad() {
    $texto = 'El 24 de diciembre cerramos a las 14:00.'
    echo '<p class="aviso">' . esc_html( $texto ) . '</p>';
}
add_action( 'wp_body_open', 'sol_aviso_navidad' );
`;

function prepara(): Maquina {
  const m = servidorSano();
  Object.assign(archivoEn(m, FUNCIONES), { texto: ROTO, fecha: INICIO - 26 * 60e3 });
  // Visitas de antes de que entres: así el registro ya cuenta la historia.
  for (const [antes, ruta] of [[19, "/"], [17, "/contacto/"], [9, "/"], [4, "/wp-login.php"]] as const) {
    m.ahora = INICIO - antes * 60e3;
    pide(m, { nombre: WEB, puerto: 443, ruta, metodo: "GET", cliente: "88.12.4.9", agente: "Mozilla/5.0" });
    pide(m, { nombre: WEBS.marea.dominio, puerto: 443, ruta: "/", metodo: "GET", cliente: "81.33.20.7", agente: "Mozilla/5.0" });
  }
  m.ahora = INICIO;
  return m;
}

/** Sobre una copia, para no llenar el registro con visitas que nadie ha hecho. */
const abre = (m: Maquina): boolean => { const v = visita(structuredClone(m), WEB); return v.codigo === 200 && !v.codigoALaVista; };

/** Si el jugador ha cambiado las plantillas, el aviso puede estar ahí. */
const plantillasIguales = (m: Maquina): boolean => { const sano = servidorSano(); return ["header.php", "index.php", "footer.php"].every((x) => { const r = `${RAIZ}/wp-content/themes/sol/${x}`; try { return archivoEn(m, r).texto === archivoEn(sano, r).texto; } catch { return false; } }); };

export const error500: Averia = {
  id: "error500",
  nombre: "Error 500",
  resumen: "Una web que funcionaba enseña de repente «Ha habido un error crítico».",
  ticket: { de: "Panadería Sol", texto: `«Mi sobrino ha puesto un aviso de Navidad por FTP y ahora la web no se ve: sale que ha habido un error crítico. La dirección es ${WEB}.»` },
  requiere: ["ls", "cd", "cat", "tail", "grep", "curl", "sudo", "nano", "php"],
  prepara,
  prueba: "Visitar la web",
  revisa: (m) => {
    // La visita del cliente sí queda en el registro de la partida.
    const v = visita(m, WEB), { fallo, avisos } = acepta(m, WEBS.sol);
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso] };
    if (v.codigoALaVista === "html") avisos.unshift("En lo alto, antes de que empiece la página, sale HTML que en functions.php está fuera de una función. Ese archivo se carga antes de pintar nada: mételo dentro de la función que se engancha con add_action.");
    if (v.codigoALaVista === "php") avisos.unshift("En lo alto de la página sale código PHP como si fuera texto: PHP no está leyendo functions.php como código. Compara el principio del archivo con el de otro tema o con la copia de ayer.");
    if (!v.conEstilos) avisos.push("La web abre, pero ha perdido su diseño: en functions.php ya no se ejecuta lo que carga los estilos. Recupera lo que funcionaba y quita solo el error.");
    const limpia = !avisos.length;
    if (limpia && !v.aviso && !v.pintores && plantillasIguales(m)) avisos.push("El aviso de Navidad ya no sale. Es una solución válida para recuperar la web cuanto antes, pero díselo al cliente.");
    return { bien: true, limpia, resultado: v.codigoALaVista ? `La web abre, pero ${v.codigoALaVista === "php" ? "en lo alto enseña código en vez de ejecutarlo" : "hay algo que sale por encima de la página, fuera de su sitio"}.` : v.aviso ? `La web abre y enseña el aviso: «${v.aviso}»` : "La web abre.", avisos };
  },
  pasos: [
    {
      titulo: "Comprueba el fallo",
      comandos: ["curl"],
      evidencia: ({ linea, texto }) => /HTTP\/1\.1 500|error crítico|Parse error/.test(texto) || (/curl/.test(linea) && /\b500\b/.test(texto)),
      pistas: [
        "Antes de tocar nada, mira qué responde la web. No hace falta un navegador: hay un comando que hace peticiones web desde la terminal.",
        "Es curl. Con -I pide solo las cabeceras, y en la primera línea sale el código de respuesta.",
        "Escribe curl -I y detrás la dirección de la web, con https://. Un 500 significa que el servidor funciona, pero algo se ha roto al ejecutar la página.",
      ],
    },
    {
      titulo: "Busca el motivo en el log",
      comandos: ["tail", "grep", "cat"],
      evidencia: ({ texto }) => /Parse error.*functions\.php/.test(texto),
      pistas: [
        "Un error 500 no explica nada al visitante, pero el servidor sí apunta el motivo. ¿Dónde se guardan los registros en Linux?",
        "Los registros están en /var/log, y cada programa tiene su carpeta. Aquí el servidor web es nginx.",
        "El archivo se llama error.log. Lo último está al final: mira las últimas líneas con tail.",
      ],
    },
    {
      titulo: "Arregla la línea que señala",
      comandos: ["sudo", "nano", "php"],
      estado: abre,
      pistas: [
        "El mensaje del log dice qué archivo falla y en qué línea. PHP se queja donde se pierde, y eso suele ser una línea después del error de verdad.",
        "Abre ese functions.php con un editor. Pertenece a www-data, así que necesitarás permiso de administrador para guardar.",
        "Con sudo nano y la ruta que sale en el log puedes editarlo. Fíjate en la línea anterior a la que indica: en PHP, cada instrucción termina con un signo que ahí falta. Si lo corriges y sigue el error 500, vuelve a leer el log: el motivo habrá cambiado.",
      ],
    },
    {
      titulo: "Comprueba que la web ha vuelto",
      comandos: ["curl", "php"],
      estado: abre,
      evidencia: ({ linea, texto }) => (linea.includes(WEB) && /\b200\b/.test(texto)) || texto.includes(`<h1>${WEBS.sol.titulo}</h1>`) || /No syntax errors detected in .*functions\.php/.test(texto),
      pistas: [
        "Un arreglo no está terminado hasta que se prueba.",
        "Repite la comprobación del principio: ahora debería responder 200.",
        "También puedes revisar la sintaxis del archivo, sin ejecutarlo, con php -l y su ruta. Después, pulsa «Visitar la web».",
      ],
    },
  ],
  fichas: ["/var/log/nginx/error.log", `${RAIZ}/`, "wp-content/themes/sol/", "functions.php", `https://${WEB}`, "curl", "-I", "php", "-l"],
  solucion: [
    { orden: `curl -I https://${WEB}`, nota: "Confirma el fallo: HTTP/1.1 500." },
    { orden: "tail /var/log/nginx/error.log", nota: "El motivo: un «Parse error» en functions.php, con su número de línea." },
    { orden: `sudo nano ${FUNCIONES}`, nota: "En la línea anterior a la que indica faltaba el punto y coma final." },
    { orden: `php -l ${FUNCIONES}`, nota: "Revisa la sintaxis antes de darlo por bueno." },
    { orden: `curl -I https://${WEB}`, nota: "200: la web ha vuelto." },
  ],
  porque: "functions.php se carga en cada visita. Un solo error de sintaxis en ese archivo detiene PHP antes de pintar nada, y por eso caía toda la web y no solo el aviso nuevo. El servidor web estaba bien: se limitaba a devolver un 500.",
  alternativas: `También vale recuperar la versión de ayer desde /var/backups/webs/${WEB}/2026-12-17, o quitar la función nueva. Con cualquiera de las dos la web vuelve antes, aunque sin el aviso.`,
};
