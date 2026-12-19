import type { Maquina } from "../maquina";
import { pide, subeImagen } from "../web";
import { acepta } from "./aceptacion";
import { deUsuario, en, INICIO, servidorSano, WEBS } from "./servidor";
import type { Averia } from "./tipos";

const WEB = WEBS.marea.dominio, RAIZ = `/var/www/${WEB}`, UPLOADS = `${RAIZ}/wp-content/uploads`;
/** Sube una foto este mes y otra el siguiente, sobre una copia para no dejar las pruebas en el servidor. */
const yaSube = (m: Maquina): boolean => {
  const c = structuredClone(m), ahora = subeImagen(c, WEB).bien;
  c.ahora += 31 * 86400e3;
  return ahora && subeImagen(c, WEB).bien;
};

function prepara(): Maquina {
  const m = servidorSano();
  // Quien restauró la copia lo hizo como root y no devolvió los archivos a www-data.
  deUsuario(en(m, UPLOADS), "root", INICIO - 11 * 3600e3);
  for (const antes of [42, 38, 12]) {
    m.ahora = INICIO - antes * 60e3;
    pide(m, { nombre: WEB, puerto: 443, ruta: "/", metodo: "GET", cliente: "81.33.20.7", agente: "Mozilla/5.0" });
    subeImagen(m, WEB, "boda-playa.webp");
  }
  m.ahora = INICIO;
  return m;
}

export const permisos: Averia = {
  id: "permisos",
  nombre: "No se pueden subir imágenes",
  resumen: "Un WordPress funciona, pero da error al subir fotos desde que se restauró una copia.",
  ticket: { de: "Estudio Marea", texto: `«Desde que anoche recuperasteis nuestras fotos de la copia no puedo subir ninguna nueva. WordPress me dice: “El archivo subido no se ha podido mover a wp-content/uploads/2026/12”. La web es ${WEB}.»` },
  requiere: ["ls", "cd", "sudo", "id", "chown", "chmod"],
  prepara,
  prueba: "Pedir al cliente que suba una foto",
  revisa: (m) => {
    const s = subeImagen(m, WEB);
    if (!s.bien) return { bien: false, limpia: false, resultado: s.mensaje, avisos: [] };
    const { fallo, avisos } = acepta(m, WEBS.marea);
    if (fallo) return { bien: false, limpia: false, resultado: fallo.resultado, avisos: [fallo.aviso] };
    return { bien: true, limpia: !avisos.length, resultado: s.mensaje, avisos };
  },
  pasos: [
    {
      titulo: "Mira la carpeta que falla",
      comandos: ["cd", "ls"],
      // Lo que hay que ver es que uploads, o lo de dentro, es de root.
      evidencia: ({ linea, texto }) => /\broot\b.*(uploads|2026|\.jpg|\s1[12]$)/m.test(texto) || (/\bfind\b.*-user/.test(linea) && /uploads|2026|\.jpg/.test(texto)) || (/\bstat\b.*(uploads|2026)/.test(linea) && /\broot\b/.test(texto)),
      pistas: [
        "El mensaje del cliente ya dice en qué carpeta está el problema. ¿Cómo ves los detalles de una carpeta, no solo los nombres?",
        "Con ls -l ves permisos, dueño y grupo. Las webs están en /var/www.",
        "Entra con cd en la carpeta wp-content de esa web y lista allí con detalles. Compara uploads con las carpetas de al lado.",
      ],
    },
    {
      titulo: "Averigua con qué usuario trabaja la web",
      comandos: ["id", "ls"],
      // Tiene que haberlo visto en pantalla: escribir www-data en un chown no es averiguarlo.
      evidencia: ({ linea, codigo, texto }) => codigo === 0 && ((/www-data/.test(texto) && /\b(id|groups|ps|pgrep|stat)\b|\.conf|passwd/.test(linea)) || (/\bfind\b.*-user www-data/.test(linea) && !!texto)),
      pistas: [
        "Quien guarda la foto en el disco no es el cliente ni eres tú: es PHP, que funciona con su propio usuario. ¿De quién son las demás carpetas de la web?",
        "Fíjate en la tercera y la cuarta columna de ls -l. plugins y themes tienen un dueño y uploads, otro.",
        "En Ubuntu, el usuario de la web se llama www-data. Puedes comprobarlo con id www-data o viendo los procesos de PHP con ps aux.",
      ],
    },
    {
      titulo: "Devuelve la carpeta a su dueño",
      comandos: ["sudo", "chown", "chmod"],
      estado: yaSube,
      pistas: [
        "Los permisos (755) son correctos: el dueño puede escribir. Lo que está mal es quién es el dueño. ¿Qué comando lo cambia?",
        "Es chown, con la forma dueño:grupo y después la carpeta. Solo root puede cambiar el dueño de un archivo.",
        "Dentro de uploads hay más carpetas (2026, 12…) y todas tienen que cambiar: busca la opción recursiva de chown. Evita chmod 777: funcionaría, pero dejaría la carpeta abierta a cualquiera.",
      ],
    },
    {
      titulo: "Comprueba el resultado",
      comandos: ["ls"],
      estado: yaSube,
      evidencia: ({ linea, codigo, texto }) => codigo === 0 && (/\bwww-data\b.*(uploads|2026|\.jpg|\s1[12]$)/m.test(texto) || /\b(stat|touch|find)\b.*(www-data|uploads|2026)/.test(linea)),
      pistas: [
        "Vuelve a mirar la carpeta: ¿tiene ya el mismo dueño que las demás?",
        "Comprueba también lo de dentro: con -R, ls enseña todas las subcarpetas.",
        "Si todo es de www-data, pide al cliente que lo intente otra vez con el botón.",
      ],
    },
  ],
  fichas: [`${RAIZ}/`, "wp-content/", "uploads", "www-data", "www-data:www-data", "chown", "chmod", "id", "-R", "-l", "755"],
  solucion: [
    { orden: `cd ${RAIZ}/wp-content`, nota: "Ve a la carpeta que contiene uploads." },
    { orden: "ls -l", nota: "uploads es de root; plugins y themes son de www-data." },
    { orden: "id www-data", nota: "Es una cuenta del sistema: con ella trabajan nginx y PHP." },
    { orden: "sudo chown -R www-data:www-data uploads", nota: "Devuelve la carpeta y todo su contenido al usuario de la web." },
    { orden: "ls -lR uploads", nota: "Comprueba que también han cambiado las subcarpetas." },
  ],
  porque: "La copia se restauró como root, así que uploads pasó a ser de root. Con permisos 755 solo el dueño puede escribir, y PHP trabaja como www-data: podía leer las fotos, por eso la web se veía bien, pero no guardar nuevas. El problema era el dueño, no los permisos.",
  alternativas: "Otra forma válida es dar la carpeta al grupo www-data (chgrp -R) y permitir que el grupo escriba (chmod -R g+w). Con chmod 777 también se podría subir, pero cualquiera en el servidor podría dejar ahí sus archivos: es una de las puertas más usadas para infectar un WordPress.",
};
