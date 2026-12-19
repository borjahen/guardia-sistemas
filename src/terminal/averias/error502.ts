import type { Maquina } from "../maquina";
import { activo, reinicia } from "../servicios";
import { pide, visita } from "../web";
import { acepta } from "./aceptacion";
import { INICIO, servidorSano, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.luz.dominio, PHP = "php8.3-fpm";

function prepara(): Maquina {
  const m = servidorSano();
  // Alguien dejó PHP sin arranque automático, y no se notó hasta el reinicio de esta noche.
  m.servicios[PHP]!.habilitado = false;
  m.ahora = INICIO - 5.2 * 3600e3;
  reinicia(m);
  for (const [antes, nombre, ruta] of [[94, WEBS.sol.dominio, "/"], [61, WEB, "/"], [58, WEB, "/carta/"], [22, WEBS.marea.dominio, "/"], [12, WEB, "/"]] as const) {
    m.ahora = INICIO - antes * 60e3;
    pide(m, { nombre, puerto: 443, ruta, metodo: "GET", cliente: "88.12.4.9", agente: "Mozilla/5.0" });
  }
  m.ahora = INICIO;
  return m;
}

export const error502: Averia = {
  id: "error502",
  nombre: "Error 502",
  resumen: "Desde el reinicio de esta noche, las webs contestan «502 Bad Gateway».",
  ticket: { de: "Cafetería Luz", texto: `«Anoche nos avisasteis de que ibais a reiniciar el servidor. Desde entonces la web no se ve: sale una página blanca que pone “502 Bad Gateway” y debajo “nginx”. La dirección es ${WEB}.»` },
  requiere: ["curl", "tail", "systemctl", "sudo", "op:502", "op:socket", "op:arranque"],
  prepara,
  prueba: "Visitar la web",
  revisa: (m) => {
    visita(m, WEB);
    const { fallo, avisos } = acepta(m, WEBS.luz);
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso] };
    return { bien: true, limpia: !avisos.length, resultado: avisos.length ? "La web abre." : "La web abre, y seguirá abriendo cuando se reinicie el servidor.", avisos };
  },
  pasos: [
    {
      titulo: "Mira qué responde la web",
      comandos: ["curl", "op:502"],
      evidencia: ({ linea, texto }) => /HTTP\/1\.1 502|502 Bad Gateway/.test(texto) || (/curl/.test(linea) && /\b502\b/.test(texto)),
      pistas: [
        "Empieza por ver lo mismo que el cliente, pero desde la terminal. ¿Con qué comando se pide una web?",
        "Con curl y -I ves solo las cabeceras. Fíjate en el número de la primera línea y en quién contesta, que sale en «Server».",
        "Escribe curl -I y la dirección de la web. Si contesta nginx, nginx está vivo: el fallo está en el programa al que le pasa el trabajo.",
      ],
    },
    {
      titulo: "Busca en el log a quién no encuentra nginx",
      comandos: ["tail", "op:socket"],
      evidencia: ({ texto }) => /connect\(\) to unix:\S+ failed/.test(texto),
      pistas: [
        "nginx apunta por qué no ha podido terminar cada visita. ¿Dónde guarda sus errores?",
        "En /var/log/nginx, el archivo error.log. Lo último está al final.",
        "Con tail ves las últimas líneas. Busca «connect() to unix:»: lo que va detrás es el socket que nginx no encuentra, y su nombre dice de qué programa es.",
      ],
    },
    {
      titulo: "Arranca lo que está parado",
      comandos: ["systemctl", "sudo"],
      estado: (m) => activo(m, PHP),
      pistas: [
        "El socket lo crea PHP-FPM, el programa que ejecuta PHP, cuando arranca. Si no está, ¿cómo estará su servicio?",
        "systemctl status y el nombre del servicio te lo dicen. El nombre es el del socket, sin .sock: php8.3-fpm.",
        "Está «inactive (dead)»: no ha fallado, es que nadie lo ha arrancado. Se arranca con systemctl start, como administrador.",
      ],
    },
    {
      titulo: "Haz que arranque solo al encender el servidor",
      comandos: ["systemctl", "op:arranque"],
      estado: (m) => activo(m, PHP) && m.servicios[PHP]!.habilitado,
      pistas: [
        "La web ha vuelto, pero piensa por qué cayó: el servidor se reinició y PHP no arrancó. ¿Qué pasará la próxima vez?",
        "Mira otra vez el estado del servicio, en la línea Loaded: pone «disabled». start lo arranca ahora; para que lo haga solo hay otra acción.",
        "Esa acción es enable. No arranca nada en este momento: solo lo deja apuntado para cada encendido.",
      ],
    },
  ],
  fichas: ["/var/log/nginx/error.log", `https://${WEB}`, "curl", "-I", "status", "start", "enable", PHP],
  solucion: [
    { orden: `curl -I https://${WEB}`, nota: "502, y contesta nginx: él funciona, falla lo de detrás." },
    { orden: "tail /var/log/nginx/error.log", nota: "No encuentra el socket /run/php/php8.3-fpm.sock: PHP-FPM no está en marcha." },
    { orden: "systemctl status php8.3-fpm", nota: "inactive (dead) y disabled: parado, y sin arranque automático." },
    { orden: "sudo systemctl start php8.3-fpm", nota: "Lo arranca ahora. La web vuelve." },
    { orden: "sudo systemctl enable php8.3-fpm", nota: "Lo deja puesto para cada encendido del servidor." },
    { orden: `curl -I https://${WEB}`, nota: "200: la web ha vuelto." },
  ],
  porque: "nginx no ejecuta PHP: se lo pasa a PHP-FPM por un socket. Como PHP-FPM no estaba habilitado, el servidor se encendió sin él y nginx se quedó hablando solo, en todas las webs a la vez. Con start la web vuelve hoy; con enable, además, no vuelve a caer en el próximo reinicio.",
  alternativas: "También vale hacerlo de una vez con sudo systemctl enable --now php8.3-fpm. Reiniciar nginx no sirve de nada, porque no es él quien falla, y reiniciar el servidor entero tampoco: PHP seguiría sin arrancar.",
};
