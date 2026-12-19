import type { Maquina } from "../maquina";
import { analizaConfiguracion } from "../nginx";
import { activo, arranca, para } from "../servicios";
import { pide, visita } from "../web";
import { acepta, limiteDeSubida } from "./aceptacion";
import { archivoEn, INICIO, servidorSano, sitioNginx, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.luz.dominio, CONF = `/etc/nginx/sites-available/${WEB}`;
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
    // La visita del cliente sí queda en el registro de la partida.
    visita(m, WEB);
    const { fallo, avisos } = acepta(m, WEBS.luz);
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso] };
    const limpia = !avisos.length;
    if (limpia && limiteDeSubida(m, WEBS.luz) !== 0 && limiteDeSubida(m, WEBS.luz) < 64 * 1024 ** 2) avisos.push("La web ha vuelto, aunque sin el límite de 64 MB que pidió el cliente. Queda pendiente.");
    return { bien: true, limpia, resultado: limpia ? "La web abre, y las demás del servidor también." : "La web abre.", avisos };
  },
  pasos: [
    {
      titulo: "Mira si el servidor web está vivo",
      comandos: ["systemctl"],
      // Vale cualquier forma de ver que nginx no está: su estado, o una lista de procesos o puertos en la que falta.
      evidencia: ({ linea, texto }) => (/nginx/.test(linea + texto) && /\b(failed|inactive)\b/.test(texto)) || (/\b(ps (aux|-ef|ax)|ss -\w*l\w*)\b/.test(linea) && /PID|State/.test(texto) && !/nginx/.test(texto)) || (/\bpgrep\b.*nginx/.test(linea) && !texto),
      pistas: [
        "«No se puede conectar» no es lo mismo que un error 500: aquí no contesta nadie. ¿Qué programa tendría que estar atendiendo?",
        "El servidor web es nginx, y funciona como servicio. systemctl es el comando que dice cómo está un servicio.",
        "A systemctl le falta decirle qué quieres (status) y de qué servicio. Fíjate después en la línea Active.",
      ],
    },
    {
      titulo: "Averigua por qué no arranca",
      comandos: ["journalctl", "nginx", "sudo"],
      evidencia: ({ texto }) => /\[emerg\].*client_max_body_size/.test(texto),
      pistas: [
        "Está «failed»: alguien intentó arrancarlo y no pudo. Reiniciarlo a ciegas daría el mismo fallo. ¿Dónde queda escrito el motivo?",
        "journalctl lee el registro de los servicios; con -u te quedas solo con uno.",
        "Busca en el registro de nginx la línea con [emerg]. Además, nginx sabe revisar su propia configuración sin arrancar: con sudo y la opción -t.",
      ],
    },
    {
      titulo: "Corrige la configuración",
      comandos: ["sudo", "nano", "cat"],
      estado: configuracionValida,
      pistas: [
        "El mensaje da un archivo y un número de línea. Como PHP, nginx se da cuenta del fallo un poco después de donde está.",
        "Mira las líneas anteriores a la que indica. En nginx, cada instrucción termina con un signo, igual que en PHP o en CSS.",
        "Esta mañana se cambió client_max_body_size. Abre el archivo con sudo nano y compara el final de esa línea con el de sus vecinas.",
      ],
    },
    {
      titulo: "Arranca nginx y comprueba",
      comandos: ["systemctl", "nginx", "curl"],
      estado: (m) => activo(m, "nginx"),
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
