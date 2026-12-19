import { legible } from "../comandos/archivos";
import type { Maquina } from "../maquina";
import { abre, bytesDe, libre, usado, type Archivo } from "../vfs";
import { avisosPhp, crecePorVisita, depuracion, pide, subeImagen, visita } from "../web";
import { acepta } from "./aceptacion";
import { arch, archivoEn, en, INICIO, servidorSano, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.marea.dominio, RAIZ = `/var/www/${WEB}`, CONTENIDO = `${RAIZ}/wp-content`, LOG = `${CONTENIDO}/debug.log`;
const DESDE = INICIO - 226 * 86400e3;

/** El plugin a medida que da un aviso por foto en cada visita: lee de la dirección un dato que casi nunca viene. */
const GALERIA = `<?php
/*
Plugin Name: Galería Marea
Description: Ordena las fotos de la portada.
Version: 1.2
*/

function marea_foto( $numero, $orden ) {
    return $numero . '-' . $orden;
}
function marea_galeria() {
    $fotos = array();
    for ( $i = 0; $i < 240; $i++ ) {
        $fotos[] = marea_foto( $i, $_GET['orden'] );
    }
    return $fotos;
}
add_action( 'init', 'marea_galeria' );
`;

function prepara(): Maquina {
  const m = servidorSano(), plugins = en(m, `${CONTENIDO}/plugins`), contenido = en(m, CONTENIDO), config = archivoEn(m, `${RAIZ}/wp-config.php`);
  const suyo = { dueno: "www-data", fecha: DESDE };
  if (plugins.tipo === "carpeta") plugins.hijos["galeria-marea"] = { tipo: "carpeta", dueno: "www-data", grupo: "www-data", modo: 0o755, fecha: DESDE, hijos: { "galeria-marea.php": arch(GALERIA, suyo) } };
  // Alguien activó la depuración en primavera para buscar un fallo y se olvidó de quitarla.
  config.texto = config.texto.replace("define( 'WP_DEBUG', false );", "define( 'WP_DEBUG', true );\ndefine( 'WP_DEBUG_LOG', true );\ndefine( 'WP_DEBUG_DISPLAY', false );");
  config.fecha = DESDE;
  archivoEn(m, "/var/log/nginx/access.log").oculto = 186 * 1024 ** 2;
  const visitaDe = (antes: number, ruta = "/"): void => { m.ahora = INICIO - antes * 60e3; pide(m, { nombre: WEB, puerto: 443, ruta, metodo: "GET", cliente: "81.33.20.7", agente: "Mozilla/5.0" }); };
  visitaDe(262);
  // Alguien probando a leer lo que no debe: es lo normal en cualquier registro.
  visitaDe(258, "/.htpasswd");
  visitaDe(251, "/bodas/");
  // Y otra persona dejó en marcha un tail -f para mirarla.
  m.sueltos = [{ pid: 18_942, usuario: "admin", orden: `tail -f ${LOG}`, desde: INICIO - 2.1 * 86400e3 }];
  abre(m, "pid:18942", [LOG]);
  const log = contenido.tipo === "carpeta" ? (contenido.hijos["debug.log"] as Archivo) : null;
  if (log) log.oculto = (log.oculto ?? 0) + libre(m, "www-data") * 1024;
  archivoEn(m, "/var/log/mysql/error.log").texto += `${new Date(INICIO - 251 * 60e3).toISOString().replace("Z", "118Z")} 41 [ERROR] [MY-000035] [Server] Disk is full writing './binlog.000031' (OS errno 28 - No space left on device). Waiting for someone to free space... Retry in 60 secs. Message reprinted in 600 secs.\n`;
  for (const antes of [44, 41]) { m.ahora = INICIO - antes * 60e3; subeImagen(m, WEB, "estudio.webp"); }
  m.ahora = INICIO - 36 * 60e3;
  pide(m, { nombre: WEB, puerto: 443, ruta: "/wp-login.php", metodo: "POST", cliente: "81.33.20.7", agente: "Mozilla/5.0" });
  visitaDe(9);
  m.ahora = INICIO;
  return m;
}
/** Cómo estaba al empezar, sin el archivo que sí se puede quitar. */
function referencia(): Maquina {
  const m = prepara(), c = en(m, CONTENIDO);
  if (c.tipo === "carpeta") delete c.hijos["debug.log"];
  return m;
}

const ocupacion = (m: Maquina): number => Math.ceil((usado(m) / (usado(m) + libre(m, "www-data"))) * 100);
const haySitio = (m: Maquina): boolean => ocupacion(m) < 90;
/** Un archivo grande ya borrado que sigue ocupando porque alguien lo tiene abierto. */
function retenido(m: Maquina): string | null {
  const b = (m.borrados ?? []).find((x) => bytesDe(x.nodo) > 100 * 1024 ** 2);
  return b ? `Has borrado ${b.ruta}, pero ocupa lo mismo que antes (${legible(bytesDe(b.nodo))}): un programa lo tiene abierto, y Linux no devuelve el espacio hasta que lo suelte. Busca cuál es con lsof +L1.` : null;
}

export const disco: Averia = {
  id: "disco",
  nombre: "Disco lleno",
  resumen: "Una web se ve bien, pero el cliente no puede subir fotos ni entrar en WordPress.",
  ticket: { de: "Estudio Marea", texto: `«La web se ve, pero esta mañana no puedo subir fotos. Me sale: “El servidor no puede procesar la imagen. Esto puede ocurrir si el servidor está ocupado o no tiene suficientes recursos para completar la tarea”. He cerrado la sesión por si acaso y ahora no consigo entrar: se queda pensando y acaba en un error 504. La web es ${WEB}.»` },
  requiere: ["tail", "df", "du", "ls", "sudo", "truncate", "nano", "op:depuracion", "rm", "lsof", "kill"],
  prepara,
  prueba: "Pedir al cliente que suba una foto",
  revisa: (m) => {
    const s = subeImagen(m, WEB, "estudio.webp"), atrapado = retenido(m);
    if (!s.bien && !haySitio(m)) return { bien: false, limpia: false, resultado: s.mensaje, avisos: [atrapado ?? "El disco sigue lleno: ni la web, ni PHP, ni la base de datos pueden escribir nada."] };
    const { fallo, avisos } = acepta(m, WEBS.marea, referencia());
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso] };
    if (!s.bien) return { bien: false, limpia: false, resultado: s.mensaje, avisos: ["Ya hay sitio en el disco, así que ahora falla otra cosa. Mira qué dice el log.", ...avisos] };
    const d = depuracion(m, RAIZ), crece = crecePorVisita(m, RAIZ);
    if (atrapado) avisos.unshift(atrapado);
    else if (!haySitio(m)) avisos.unshift(`Cabe una foto, pero el disco está al ${ocupacion(m)} %: volverá a llenarse enseguida. Lo que más ocupa sigue ahí.`);
    if (crece) avisos.unshift(`Has hecho sitio, pero la causa sigue ahí: WordPress apunta ${crece < 1024 ? "menos de 1 KB" : `${Math.round(crece / 1024)} KB`} en ${d.archivo!.split("/").pop()} con cada visita. Dentro de un tiempo el disco se volverá a llenar.`);
    if (visita(structuredClone(m), WEB).avisosALaVista) avisos.unshift("Ahora los avisos de PHP salen en la propia web, a la vista de los visitantes.");
    const limpia = !avisos.length;
    if (limpia && d.archivo && !avisosPhp(m, RAIZ).seguro) avisos.push("En las visitas de prueba debug.log no ha crecido, pero el simulador no ha podido seguir todo el código. En un servidor real lo comprobarías con tail al cabo de un rato. Además, la depuración sigue activada: en una web publicada conviene quitarla, porque cualquiera puede leer wp-content/debug.log desde el navegador.");
    else if (limpia && d.archivo) avisos.push("Has corregido el plugin, así que el registro ya no crece. Aun así, la depuración sigue activada: en una web publicada conviene quitarla, porque cualquiera puede leer wp-content/debug.log desde el navegador.");
    else if (limpia && avisosPhp(m, RAIZ).avisos.length) avisos.push("debug.log ya no crece, pero los avisos del plugin siguen llegando a /var/log/nginx/error.log. Ese registro no llenará el disco, porque Ubuntu lo parte y lo comprime cada día. Lo que de verdad los quita es corregir el plugin: avisa a quien lo mantiene.");
    return { bien: true, limpia, resultado: s.mensaje, avisos };
  },
  pasos: [
    {
      titulo: "Averigua qué le falta al servidor",
      comandos: ["tail", "df"],
      evidencia: ({ texto }) => /No space left on device|No queda espacio/.test(texto) || /\b100%/.test(texto),
      pistas: [
        "La web se ve, así que nginx y PHP funcionan. Lo que falla es guardar: una foto, una sesión. ¿Qué dice el log de nginx?",
        "Las últimas líneas de /var/log/nginx/error.log traen la respuesta en inglés: «No space left on device».",
        "Confírmalo con df -h, que enseña cuánto queda en cada disco. Mira la columna Uso% de la línea que termina en /.",
      ],
    },
    {
      titulo: "Encuentra qué lo ha llenado",
      comandos: ["du", "ls"],
      evidencia: ({ linea, texto }) => /\b(du|ls|ll|find|stat|lsof)\b/.test(linea) && /debug\.log/.test(texto),
      pistas: [
        "df dice que está lleno, pero no de qué. Para eso está du, que mide carpetas. Empieza por arriba y ve bajando por la más grande.",
        "Prueba du -sh con /var/* y luego con /var/www/*: una de las webs ocupa muchísimo más que las otras.",
        "Dentro de esa web, mira wp-content con ls -lh. Hay un archivo enorme que no es una foto, sino un registro.",
      ],
    },
    {
      titulo: "Haz sitio sin borrar a ciegas",
      comandos: ["truncate", "rm", "lsof", "kill"],
      estado: haySitio,
      pistas: [
        "Es un registro de avisos: se puede perder sin daño. No toques las fotos, la base de datos ni los registros de otros programas. ¿Borrarlo o vaciarlo?",
        "Vaciarlo es más seguro. Si algún programa lo tiene abierto y lo borras, el nombre desaparece, pero el espacio no vuelve.",
        "truncate -s 0 lo deja a cero al momento; el archivo es de www-data, así que hace falta sudo. Si ya lo has borrado y df sigue igual, lsof +L1 te dice quién lo retiene, y kill lo termina.",
      ],
    },
    {
      titulo: "Quita la causa",
      comandos: ["nano", "op:depuracion"],
      estado: (m) => crecePorVisita(m, RAIZ) === 0,
      pistas: [
        "Si lo dejas así, en unos meses estarás igual. ¿Quién escribe en debug.log, y por qué?",
        "Es el registro de depuración de WordPress, y se activa en wp-config.php. Alguien lo encendió para buscar un fallo y no lo apagó.",
        "Abre el wp-config.php de esa web con sudo nano y busca WP_DEBUG: en una web publicada va en false. Con eso WordPress deja de escribir en debug.log. Los avisos del plugin pasan al error.log de nginx, que Ubuntu parte y comprime cada día.",
      ],
    },
  ],
  fichas: ["/var/log/nginx/error.log", "/var/*", "/var/www/*", `${RAIZ}/`, "wp-content/", "debug.log", "wp-config.php", "df", "du", "truncate"],
  solucion: [
    { orden: "tail -n 5 /var/log/nginx/error.log", nota: "«No space left on device»: no queda espacio." },
    { orden: "df -h", nota: "El disco principal, al 100 %." },
    { orden: "du -sh /var/www/*", nota: "Una web ocupa casi todo el disco; las otras, un par de megas." },
    { orden: `ls -lh ${CONTENIDO}`, nota: "debug.log, el registro de depuración, ocupa unos 30 GB." },
    { orden: `sudo truncate -s 0 ${LOG}`, nota: "Lo vacía sin borrarlo: el espacio vuelve al momento." },
    { orden: `sudo nano ${RAIZ}/wp-config.php`, nota: "WP_DEBUG pasa a false: WordPress deja de escribir en debug.log." },
    { orden: "df -h", nota: "El disco vuelve a tener sitio." },
  ],
  porque: "Alguien activó WP_DEBUG_LOG para buscar un fallo y lo dejó puesto. Un plugin daba un aviso por foto en cada visita, y en siete meses el registro llenó el disco. La portada seguía abriendo porque para leer no hace falta sitio; lo que fallaba era todo lo que escribe: subir fotos y guardar sesiones en la base de datos.",
  alternativas: "También vale borrar debug.log y terminar el tail -f que alguien dejó mirándolo, que era quien retenía el espacio. Y la causa se puede quitar corrigiendo el plugin: con $_GET['orden'] ?? '' deja de dar el aviso. Lo ideal es hacer las dos cosas, porque con WP_DEBUG en false los avisos siguen llegando, aunque a /var/log/nginx/error.log. Borrar fotos o la base de datos para hacer sitio nunca es la solución.",
};
