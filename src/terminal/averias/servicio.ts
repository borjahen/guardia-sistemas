import type { Maquina } from "../maquina";
import { analizaConfiguracion } from "../nginx";
import { activo, arranca, para } from "../servicios";
import { abiertosATodos, pide, visita } from "../web";
import { archivoEn, INICIO, servidorSano, sitioNginx, WEBS } from "./servidor";
import { usa, type Averia } from "./tipos";

const WEB = WEBS.luz.dominio, RAIZ = `/var/www/${WEB}`, CONF = `/etc/nginx/sites-available/${WEB}`;
const configuracionValida = (m: Maquina): boolean => { try { analizaConfiguracion(m, "root"); return true; } catch { return false; } };

function prepara(): Maquina {
  const m = servidorSano();
  for (const antes of [58, 47]) {
    m.ahora = INICIO - antes * 60e3;
    pide(m, { nombre: WEB, puerto: 443, ruta: "/", metodo: "GET", cliente: "88.12.4.9", agente: "Mozilla/5.0" });
  }
  Object.assign(archivoEn(m, CONF), { texto: sitioNginx(WEBS.luz).replace("client_max_body_size 32M;", "client_max_body_size 64M"), fecha: INICIO - 33 * 60e3 });
  // Reiniciaron nginx sin probar antes la configuración.
  m.ahora = INICIO - 31 * 60e3;
  para(m, "nginx");
  arranca(m, "nginx");
  m.ahora = INICIO;
  return m;
}

export const servicio: Averia = {
  id: "servicio",
  nombre: "El servidor web no arranca",
  resumen: "Varias webs han dejado de cargar a la vez después de un cambio en la configuración.",
  ticket: { de: "Cafetería Luz", texto: `«Nuestra web no abre: el navegador dice que no se puede conectar. Esta mañana os pedimos que subierais el límite para poder enviar fotos más grandes. La web es ${WEB}.»` },
  requiere: ["systemctl", "journalctl", "nginx", "sudo", "cat", "nano", "curl"],
  prepara,
  prueba: "Visitar la web",
  revisa: (m) => {
    const mal = (resultado: string, aviso: string): ReturnType<Averia["revisa"]> => ({ bien: false, limpia: false, resultado, avisos: [aviso] });
    if (!activo(m, "nginx")) return mal("El navegador no puede conectar: nadie responde en el servidor.", "nginx sigue parado. Corregir el archivo no lo arranca solo.");
    const v = visita(m, WEB), avisos: string[] = [];
    if (v.titulo !== WEBS.luz.titulo) return mal(v.titulo ? `En ${WEB} aparece la web de otro cliente: «${v.titulo}».` : `La web responde con un ${v.codigo ?? "error de conexión"}.`, "nginx ha arrancado, pero ya no atiende bien a esta web. Quitar su archivo de sites-enabled salva a las demás, pero deja al cliente sin la suya.");
    const otra = [WEBS.sol, WEBS.marea].find((w) => visita(m, w.dominio).titulo !== w.titulo);
    if (otra) avisos.push(`Ahora falla ${otra.dominio}, que está en el mismo servidor. Revisa qué más ha cambiado.`);
    if (!m.servicios.nginx!.habilitado) avisos.push("nginx funciona, pero no arrancará solo si se reinicia el servidor: está en «disabled».");
    if (abiertosATodos(m, RAIZ).length) avisos.push("Has dejado archivos de la web que cualquiera puede modificar. Los permisos no eran el problema: devuélvelos a 644 y 755.");
    const limpia = !avisos.length;
    if (limpia && !/client_max_body_size\s+64M\s*;/i.test(archivoEn(m, CONF).texto)) avisos.push("La web ha vuelto, aunque sin el límite de 64 MB que pidió el cliente. Queda pendiente.");
    return { bien: true, limpia, resultado: otra ? "La web abre." : "La web abre, y las demás del servidor también.", avisos };
  },
  pasos: [
    {
      titulo: "Mira si el servidor web está vivo",
      hecho: (_, h) => usa(h, /systemctl\s+(status|is-active|--failed|list-units)|service\s+nginx\s+status|\bps\b|\bss\b/),
      pistas: [
        "«No se puede conectar» no es lo mismo que un error 500: aquí no contesta nadie. ¿Qué programa tendría que estar atendiendo?",
        "El servidor web es nginx, y funciona como servicio. systemctl es el comando que dice cómo está un servicio.",
        "A systemctl le falta decirle qué quieres (status) y de qué servicio. Fíjate después en la línea Active.",
      ],
    },
    {
      titulo: "Averigua por qué no arranca",
      hecho: (m, h) => usa(h, /journalctl|nginx\s+-\w*[tT]|\/var\/log\/syslog/) || activo(m, "nginx"),
      pistas: [
        "Está «failed»: alguien intentó arrancarlo y no pudo. Reiniciarlo a ciegas daría el mismo fallo. ¿Dónde queda escrito el motivo?",
        "journalctl lee el registro de los servicios; con -u te quedas solo con uno.",
        "Busca en el registro de nginx la línea con [emerg]. Además, nginx sabe revisar su propia configuración sin arrancar: con sudo y la opción -t.",
      ],
    },
    {
      titulo: "Corrige la configuración",
      hecho: configuracionValida,
      pistas: [
        "El mensaje da un archivo y un número de línea. Como PHP, nginx se da cuenta del fallo un poco después de donde está.",
        "Mira las líneas anteriores a la que indica. En nginx, cada instrucción termina con un signo, igual que en PHP o en CSS.",
        "Esta mañana se cambió client_max_body_size. Abre el archivo con sudo nano y compara el final de esa línea con el de sus vecinas.",
      ],
    },
    {
      titulo: "Arranca nginx y comprueba",
      hecho: (m) => activo(m, "nginx"),
      pistas: [
        "El archivo ya está bien, pero el servicio sigue parado: hay que arrancarlo.",
        "Antes de arrancar, confirma que la prueba de configuración sale bien. Después usa systemctl.",
        "systemctl necesita la acción (arrancar es start) y el servicio, y permiso de administrador. Comprueba luego el estado.",
      ],
    },
  ],
  fichas: ["systemctl", "journalctl", "nginx", "status", "start", "restart", "-u", "-t", "-n", "/etc/nginx/", "sites-available/", WEB, `https://${WEB}`, "curl", "-I"],
  solucion: [
    { orden: "systemctl status nginx", nota: "failed: el servicio no está en marcha." },
    { orden: "journalctl -u nginx -n 20", nota: "La línea [emerg] da el motivo, el archivo y la línea." },
    { orden: "sudo nginx -t", nota: "Comprueba la configuración sin arrancar: mismo error." },
    { orden: `sudo nano ${CONF}`, nota: "Faltaba el punto y coma después de client_max_body_size 64M." },
    { orden: "sudo nginx -t", nota: "Ahora dice «test is successful»." },
    { orden: "sudo systemctl start nginx", nota: "Arranca el servicio." },
    { orden: `curl -I https://${WEB}`, nota: "200: la web ha vuelto." },
  ],
  porque: "nginx lee la configuración de todas las webs al arrancar y, si hay un solo error, no arranca. Por eso un punto y coma que faltaba en la web de un cliente tiró también las de los demás. Ejecutar nginx -t antes de reiniciar evita justo esto: avisa del error con el servicio todavía en marcha.",
  alternativas: `También vale recuperar la configuración de ayer desde /var/backups/webs/${WEB}/2026-12-17/nginx.conf: la web vuelve antes, aunque sin el límite nuevo. Y si el servicio sigue vivo, systemctl reload aplica los cambios sin cortar las visitas.`,
};
