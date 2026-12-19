import type { Explicacion } from "./tipos";

/**
 * Explicaciones escritas a mano: lo que se enseña antes de preguntar por un comando.
 * Cubren Linux básico y tres ideas de la shell (claves «op:»). El resto se genera desde las fichas.
 */
export const EXPLICACIONES: Record<string, Explicacion> = {
  /* ---------- Moverse y mirar archivos ---------- */
  pwd: {
    hace: "Dice en qué carpeta estás. Son las iniciales de «print working directory», imprime la carpeta de trabajo.",
    trabajo: "En un servidor no hay explorador de archivos que te enseñe dónde estás. Antes de borrar o copiar algo, pwd te confirma que estás en la web del cliente correcto y no en la de al lado.",
    ejemplo: [["pwd", "/var/www/panaderia/wp-content"]],
    mirar: "Es una ruta absoluta: empieza por / (la raíz del disco) y cada / siguiente entra en una carpeta más.",
  },
  ls: {
    hace: "Lista lo que hay en una carpeta. Con -l da los detalles de cada archivo y con -a enseña también los ocultos, que son los que empiezan por un punto.",
    trabajo: "Es como abrir una carpeta en tu cliente de FTP. En una web lo usarás para ver si está el .htaccess o el .env (son ocultos), quién es el dueño de uploads o qué archivo cambió ayer.",
    ejemplo: [["ls -l", "total 20\n-rw-r--r-- 1 www-data www-data  405 dic  2 10:05 index.php\n-rw-r----- 1 www-data www-data 3120 dic  2 10:07 wp-config.php\ndrwxr-xr-x 6 www-data www-data 4096 dic 18 09:12 wp-content"]],
    mirar: "Primera letra: d es carpeta y - es archivo. Después vienen los permisos, el número de enlaces (casi nunca importa), el dueño, el grupo, el tamaño en bytes, la fecha del último cambio y el nombre. Si algo no se puede leer o escribir, la pista está en el dueño y los permisos.",
  },
  cd: {
    hace: "Te mueve a otra carpeta. Si la ruta empieza por / parte de la raíz del disco; si no, parte de donde estás.",
    trabajo: "Es lo primero que haces al entrar en un servidor: ir a la carpeta de la web. Así después escribes rutas cortas, como wp-config.php, en vez de la ruta entera.",
    ejemplo: [["cd /var/www/panaderia", ""], ["cd wp-content", ""], ["pwd", "/var/www/panaderia/wp-content"]],
    mirar: "cd no responde nada cuando va bien: el cambio se ve en el prompt (el texto que hay antes de donde escribes) o con pwd. «cd ..» sube un nivel, «cd -» vuelve a la carpeta anterior y «~» es tu carpeta personal.",
  },
  cat: {
    hace: "Enseña en pantalla el contenido completo de un archivo de texto.",
    trabajo: "Para mirar rápido un archivo corto sin abrir un editor: un .htaccess, una configuración o un wp-config.php. Como solo lee, no puedes estropear nada.",
    ejemplo: [["cat .htaccess", "# BEGIN WordPress\nRewriteEngine On\nRewriteBase /\nRewriteRule ^index\\.php$ - [L]\n# END WordPress"]],
    mirar: "Sale todo de golpe. Si el archivo es largo, como un log, solo verás el final: usa less para leerlo por páginas o tail para las últimas líneas. Si el nombre tiene espacios, ponlo entre comillas.",
  },
  less: {
    hace: "Abre un archivo largo y te deja leerlo por páginas, sin cargarlo entero.",
    trabajo: "Para leer un log o una configuración larga con calma. Abre al momento archivos de gigas que colgarían un editor normal.",
    ejemplo: [["less /var/log/syslog", "2026-12-18T09:58:01+00:00 srv01 systemd[1]: Starting nginx.service…\n2026-12-18T09:58:01+00:00 srv01 systemd[1]: Started nginx.service…\n/var/log/syslog"]],
    mirar: "Abajo del todo queda el nombre del archivo o un signo de dos puntos. Es la señal de que estás dentro de less y no en la terminal de siempre. less solo lee: no puedes estropear el archivo.",
    dentro: {
      titulo: "Se abre un lector a pantalla completa",
      que: "El archivo ocupa toda la terminal, como un documento abierto en otra pestaña. Mientras está abierto no puedes escribir comandos: las teclas sirven para moverte por el texto.",
      teclas: [["|Espacio|", "baja una pantalla; |b| la sube y las flechas |↑| |↓| van línea a línea", "Como la rueda del ratón"], ["|G|", "va al final, en mayúscula; |g| vuelve al principio", "En un log, lo último que ha pasado está al final"], ["|/| palabra |Intro|", "busca esa palabra y te lleva a ella", "Como Ctrl+F"], ["|n|", "va al siguiente resultado; con |N|, al anterior"]],
      salir: "Pulsa la tecla |q|, sin Intro. El texto desaparece y vuelves a la terminal.",
    },
  },
  file: {
    hace: "Dice de qué tipo es un archivo mirando lo que tiene dentro, sin fiarse de la extensión.",
    trabajo: "Un cliente sube «foto.jpg» y no se ve: file te dice si de verdad es una imagen. También delata archivos PHP disfrazados de imagen, algo típico en una web infectada.",
    ejemplo: [["file foto.jpg logo.png", "foto.jpg: PHP script, ASCII text\nlogo.png: PNG image data, 512 x 512, 8-bit/color RGBA, non-interlaced"]],
    mirar: "Lo que va detrás de los dos puntos. «ASCII text» se puede leer con cat; «data» es un binario que no reconoce. Aquí, una supuesta foto es en realidad código PHP.",
  },
  mkdir: {
    hace: "Crea carpetas. Con -p crea de una vez toda la ruta, también las carpetas intermedias que falten.",
    trabajo: "Para preparar la carpeta de una web nueva o de unas copias. En scripts se usa siempre con -p porque no da error si la carpeta ya existe.",
    ejemplo: [["mkdir -p copias/2026/12", ""], ["ls copias/2026", "12"]],
    mirar: "Si va bien no dice nada. Sin -p se quejaría: «mkdir: no se puede crear el directorio «copias/2026/12»: No existe el archivo o el directorio», porque copias/2026 todavía no existe.",
  },
  rm: {
    hace: "Borra archivos. Con -r (recursivo) borra también carpetas con todo lo que tienen dentro.",
    trabajo: "Para quitar un plugin roto, copias viejas o archivos temporales. En un servidor no hay papelera: lo que borras con rm no se recupera si no tienes copia.",
    ejemplo: [["ls", "copia-vieja  index.php  wp-content"], ["rm -r copia-vieja", ""], ["ls", "index.php  wp-content"]],
    mirar: "rm no pregunta ni confirma. Antes de pulsar Intro, revisa la ruta letra a letra; con -i te pregunta archivo por archivo. «--» sirve para decir «se acabaron las opciones», por si un nombre empieza por guion.",
  },
  which: {
    hace: "Dice qué programa se ejecuta cuando escribes un comando, con su ruta completa.",
    trabajo: "Has instalado PHP 8.3, pero el servidor sigue usando otra versión. which te dice qué php está ganando.",
    ejemplo: [["which php", "/usr/bin/php"], ["echo $PATH", "/usr/local/bin:/usr/bin:/bin"]],
    mirar: "La shell busca los programas en las carpetas del PATH, de izquierda a derecha, y ejecuta el primero que encuentra. Con which -a ves todas las coincidencias. Si no responde nada, ese programa no está en el PATH.",
  },

  /* ---------- Leer logs ---------- */
  head: {
    hace: "Enseña el principio de un archivo: 10 líneas, o las que pidas con -n.",
    trabajo: "Para ver qué forma tiene un archivo grande sin abrirlo entero: las columnas de un CSV, la cabecera de un volcado de base de datos o las primeras líneas de un log.",
    ejemplo: [["head -n 3 clientes.csv", "id,nombre,email\n1,Panadería Sol,hola@panaderiasol.es\n2,Café Luz,info@cafeluz.es"]],
    mirar: "La primera línea suele ser la cabecera. Detrás de una tubería, head se queda con los primeros resultados de otro comando.",
  },
  tail: {
    hace: "Enseña el final de un archivo: 10 líneas, o las que pidas con -n. Con -f se queda esperando y muestra cada línea nueva.",
    trabajo: "Los logs (registros donde un programa apunta lo que le pasa) crecen por el final, así que lo último que ha fallado está abajo. Cuando una web da error 500, lo primero es tail al log de errores.",
    ejemplo: [["tail -n 2 /var/log/nginx/error.log", "2026/12/18 10:02:11 [error] 812#812: *41 connect() failed (111: Connection refused) while connecting to upstream, client: 88.12.4.9, server: panaderia-sol.es\n2026/12/18 10:02:15 [error] 812#812: *43 open() \"/var/www/panaderia/favicon.ico\" failed (2: No such file or directory), client: 88.12.4.9, server: panaderia-sol.es"]],
    mirar: "Lee cada línea en este orden: cuándo, gravedad ([error], [emerg]…), qué ha fallado y en qué web (server:).",
    dentro: {
      titulo: "Con -f, la terminal se queda escuchando",
      que: "|tail -f| no termina. Enseña las últimas líneas y se queda esperando: cada línea nueva aparece sola, como los mensajes de un chat. Parece que se ha colgado, pero está trabajando. Mientras tanto, lo que escribas no se ejecuta.",
      teclas: [["No toques nada", "recarga la web que falla en el navegador y verás salir el error al momento"], ["|Intro|", "solo deja líneas en blanco; sirve para separar lo viejo de lo nuevo"]],
      salir: "Pulsa |Ctrl+C|. En la terminal no copia: corta el programa que está en marcha. El log no se toca.",
    },
  },
  journalctl: {
    hace: "Lee el registro central del sistema, donde systemd (el programa que arranca y vigila los servicios) guarda lo que dice cada servicio.",
    trabajo: "Cuando nginx, PHP o la base de datos no arrancan, el motivo está aquí. Con -u te quedas solo con un servicio, y con -n o --since, con lo más reciente.",
    ejemplo: [["journalctl -u nginx -n 3", "dic 18 09:58:01 srv01 nginx[811]: nginx: [emerg] bind() to 0.0.0.0:80 failed (98: Address already in use)\ndic 18 09:58:01 srv01 systemd[1]: nginx.service: Control process exited, code=exited, status=1/FAILURE\ndic 18 09:58:01 srv01 systemd[1]: Failed to start nginx.service - A high performance web server and a reverse proxy server."]],
    mirar: "Cada línea trae fecha, servidor, programa y mensaje. La última solo dice «ha fallado»; la causa suele estar unas líneas antes. Aquí, otro programa ya usaba el puerto 80.",
    dentro: {
      titulo: "Si hay mucho que enseñar, se abre un lector",
      que: "Con pocas líneas, el resultado sale debajo y ya está. Si no cabe, ocupa toda la pantalla y abajo pone algo como «lines 1-40». Estás dentro de less, el lector de textos de la terminal: no puedes escribir comandos hasta que salgas.",
      teclas: [["|Espacio|", "baja una pantalla; |G|, en mayúscula, va al final, donde está lo último"], ["|→|", "enseña el resto de las líneas que se cortan por la derecha"], ["|/| palabra |Intro|", "busca", "Como Ctrl+F"]],
      salir: "Pulsa |q|. Si lo has abierto con -f, que se queda esperando líneas nuevas, pulsa |Ctrl+C|.",
    },
  },

  /* ---------- Buscar ---------- */
  grep: {
    hace: "Busca un texto y enseña solo las líneas que lo contienen.",
    trabajo: "Es el «buscar en todos los archivos» de tu editor, pero en el servidor. Sirve para encontrar un error en un log de miles de líneas o saber en qué archivo de un tema se usa una función.",
    ejemplo: [["grep -i error debug.log", "[18-Dec-2026 09:40:02 UTC] PHP Fatal error:  Uncaught Error: Call to undefined function precio_iva()"], ["grep -rn precio_iva wp-content/themes", "wp-content/themes/sol/header.php:31:<?php echo precio_iva(12); ?>"]],
    mirar: "Con -r busca dentro de las carpetas, y delante de cada línea sale el archivo; con -n, también el número de línea. -i ignora mayúsculas, -c cuenta y -v hace lo contrario: enseña las que no coinciden. Si no responde nada, no hay coincidencias.",
  },
  find: {
    hace: "Busca archivos y carpetas por cómo son: nombre, tamaño, dueño, tipo o fecha.",
    trabajo: "El disco de un hosting está lleno y quieres los archivos de más de 100 MB, o quieres saber qué archivos de una web no son del usuario www-data.",
    ejemplo: [["find /var/www -name \"*.log\" -size +100M", "/var/www/panaderia/wp-content/debug.log"]],
    mirar: "Primero va dónde buscar y después las condiciones; si pones varias, tienen que cumplirse todas. En -size, la letra es la unidad: c son bytes, k KiB, M MiB y G GiB; con + es «más de», con - «menos de» y sin signo, justo eso. El patrón va entre comillas para que la shell no lo cambie. Muchos «Permiso denegado» son normales: se esconden con 2>/dev/null.",
  },
  wc: {
    hace: "Cuenta líneas (-l), palabras (-w) o bytes (-c).",
    trabajo: "Para responder «¿cuántos?»: cuántos errores hay en el log, cuántos clientes tiene un CSV, cuántas IP distintas han entrado. Casi siempre va detrás de otro comando.",
    ejemplo: [["wc -l clientes.csv", "58 clientes.csv"], ["grep -i error debug.log | wc -l", "214"]],
    mirar: "Cuando le das un archivo, repite el nombre; cuando le llega el texto por una tubería, solo sale el número.",
  },

  /* ---------- Permisos ---------- */
  chmod: {
    hace: "Cambia los permisos de un archivo: quién puede leerlo (r), modificarlo (w) y ejecutarlo (x). Hay tres grupos de personas: el dueño, el grupo y los demás.",
    trabajo: "En una web lo habitual es 755 en las carpetas, 644 en los archivos y 640 en wp-config.php, que lleva la contraseña de la base de datos. Es lo mismo que cambias en FileZilla con «Permisos de archivo».",
    ejemplo: [["chmod 640 wp-config.php", ""], ["ls -l wp-config.php", "-rw-r----- 1 www-data www-data 3120 dic 18 09:20 wp-config.php"]],
    mirar: "Cada número suma r=4, w=2 y x=1: 6 es leer y escribir, 4 solo leer y 0 nada. También se escribe con letras: u+x añade ejecución al dueño. 777 deja que cualquiera lo cambie todo: no lo uses aunque «funcione».",
  },
  chown: {
    hace: "Cambia el dueño y el grupo de un archivo o carpeta. Se escribe dueño:grupo, y con -R se aplica a todo lo que hay dentro.",
    trabajo: "WordPress escribe en el disco con el usuario www-data, el del servidor web. Si subes o restauras archivos con otro usuario, WordPress no puede tocarlos: ni subir imágenes ni actualizar plugins.",
    ejemplo: [["sudo chown -R www-data:www-data uploads", ""], ["ls -ld uploads", "drwxr-xr-x 3 www-data www-data 4096 dic 18 09:12 uploads"]],
    mirar: "En ls -l, la tercera columna es el dueño y la cuarta, el grupo. Cambiar de dueño solo lo puede hacer root, por eso lleva sudo. La R va en mayúscula.",
  },
  sudo: {
    hace: "Ejecuta una sola orden como root, el administrador del sistema, que puede hacerlo todo.",
    trabajo: "Tu usuario normal no puede reiniciar servicios ni cambiar la configuración del servidor. Pones sudo delante solo en esas órdenes y el resto del tiempo trabajas sin ese poder, para que un despiste no rompa nada.",
    ejemplo: [["systemctl restart php8.3-fpm", "Failed to restart php8.3-fpm.service: Interactive authentication required."], ["sudo systemctl restart php8.3-fpm", "[sudo] contraseña para admin:"]],
    mirar: "Si algo te responde «Permiso denegado» o pide autenticación, piensa antes si de verdad toca usar sudo. Pide tu contraseña, no la de root, y mientras la escribes no se ve nada. Cada uso queda registrado.",
  },
  usermod: {
    hace: "Cambia una cuenta de usuario que ya existe. Lo más habitual es meterla en un grupo con -aG.",
    trabajo: "Llega una compañera y tiene que poder editar las webs: la añades al grupo que tiene permiso en esas carpetas, en vez de darle acceso archivo por archivo.",
    ejemplo: [["sudo usermod -aG www-data marta", ""], ["id marta", "uid=1002(marta) gid=1002(marta) grupos=1002(marta),33(www-data)"]],
    mirar: "La a de -aG significa añadir. Sin ella, -G le quita todos los demás grupos. El cambio no se nota hasta que esa persona vuelve a iniciar sesión.",
  },
  id: {
    hace: "Dice quién es un usuario para el sistema: su número (UID), su grupo principal (GID) y todos sus grupos.",
    trabajo: "Cuando alguien no puede entrar en una carpeta, id te dice si está en el grupo que tiene el permiso.",
    ejemplo: [["id marta", "uid=1002(marta) gid=1002(marta) grupos=1002(marta),33(www-data)"]],
    mirar: "Compara los grupos con la cuarta columna de ls -l. root siempre es el UID 0 y las personas empiezan normalmente en el 1000.",
  },

  /* ---------- Servicios y procesos ---------- */
  systemctl: {
    hace: "Controla los servicios: programas que funcionan en segundo plano, como nginx (el servidor web), MySQL o SSH. Los arranca, los para y dice cómo están.",
    trabajo: "Es el panel de «reiniciar Apache/nginx» de tu hosting, pero en la terminal. Si una web no carga, systemctl status te dice en un segundo si el servidor web está vivo.",
    ejemplo: [["systemctl status nginx", "● nginx.service - A high performance web server and a reverse proxy server\n     Loaded: loaded (/usr/lib/systemd/system/nginx.service; enabled; preset: enabled)\n     Active: active (running) since Fri 2026-12-18 08:01:22 UTC; 2h 5min ago"]],
    mirar: "Dos cosas distintas. Active: cómo está ahora (active (running) o failed). Loaded: si arrancará solo al encender el servidor (enabled) o no (disabled). status solo mira; start, stop, restart, reload y enable cambian algo y piden sudo.",
    dentro: {
      titulo: "A veces status se queda abierto",
      que: "Si el resultado no cabe en la pantalla, |systemctl status| lo abre en un lector: abajo pone algo como «lines 1-23» y no te deja escribir otro comando. No se ha colgado, está esperando a que termines de leer.",
      teclas: [["|Espacio|", "baja para leer el resto"], ["|→|", "enseña lo que se corta por la derecha"]],
      salir: "Pulsa |q| y vuelves a la terminal. El servicio sigue como estaba: cerrar el lector no lo para.",
    },
  },
  ps: {
    hace: "Lista los procesos, es decir, los programas que están funcionando en este momento. «ps aux» los enseña todos.",
    trabajo: "El servidor va lento y quieres saber qué programa se está comiendo la CPU o la memoria, o si PHP sigue funcionando.",
    ejemplo: [["ps aux | head -n 3", "USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND\nroot           1  0.0  0.3 167744 12984 ?        Ss   08:01   0:02 /sbin/init\nwww-data     812  0.4  0.3  55900  5124 ?        S    08:01   0:31 nginx: worker process"]],
    mirar: "USER es con qué usuario funciona, PID es su número (lo necesitas para kill) y %CPU y %MEM, lo que consume. Es una foto fija: para verlo en directo está top.",
  },
  kill: {
    hace: "Manda una señal a un proceso, que se identifica por su número (PID). Por defecto le pide que termine.",
    trabajo: "Un script PHP se ha quedado colgado y bloquea la web: buscas su PID con ps y le pides que termine sin reiniciar el servidor entero.",
    ejemplo: [["ps aux | grep importar.php", "www-data    4321 99.0  4.1 412300 83112 ?        R    09:41  18:22 php importar.php"], ["sudo kill 4321", ""]],
    mirar: "Sin más, kill manda SIGTERM: el programa puede cerrar sus archivos y salir bien. kill -9 (SIGKILL) lo corta en seco y puede dejar datos a medias: solo si no hace caso a lo primero.",
  },

  /* ---------- Los que necesitas en las averías ---------- */
  nano: {
    hace: "Es un editor de texto dentro de la terminal: abre un archivo, lo cambias y lo guardas.",
    trabajo: "Para corregir una configuración o un archivo PHP directamente en el servidor, sin bajarlo por FTP, editarlo y volverlo a subir.",
    ejemplo: [["sudo nano /etc/hosts", "  GNU nano 7.2                  /etc/hosts\n127.0.0.1 localhost\n127.0.1.1 srv01\n\n^G Ayuda      ^O Guardar    ^W Buscar     ^X Salir"]],
    mirar: "Arriba, qué archivo estás editando. Abajo, los atajos: el signo ^ quiere decir la tecla Ctrl, así que ^X es Ctrl+X. Si el archivo no es tuyo, ábrelo con sudo o no podrás guardar.",
    dentro: {
      titulo: "Se abre un editor a pantalla completa",
      que: "El archivo ocupa toda la terminal y lo que escribes entra en él, como en el Bloc de notas. Ya no estás escribiendo comandos. En un servidor, el ratón no suele servir: te mueves con las flechas.",
      teclas: [["|Ctrl+W|", "busca una palabra", "Como Ctrl+F"], ["|Ctrl+O| |Intro|", "guarda. Te enseña el nombre del archivo y con Intro lo confirmas", "Como Ctrl+S"], ["|Ctrl+X|", "sale", "Como cerrar la pestaña"]],
      salir: "Pulsa |Ctrl+X|. Si has cambiado algo, pregunta si lo guardas: |S| es sí (|Y| si está en inglés), |N| es no. Si dices que sí, confirma el nombre con |Intro|.",
    },
  },
  nginx: {
    hace: "nginx es el servidor web: el programa que recibe las visitas y entrega las páginas. Con «nginx -t» revisa su propia configuración sin tocar el servicio.",
    trabajo: "Cada web tiene su archivo en /etc/nginx/sites-available, parecido a un .htaccess pero para todo el sitio. Después de cambiarlo, y antes de reiniciar, se pasa siempre esta prueba.",
    ejemplo: [["sudo nginx -t", "2026/12/18 09:30:11 [emerg] 2041#2041: unknown directive \"lisen\" in /etc/nginx/sites-enabled/tienda.es:2\nnginx: configuration file /etc/nginx/nginx.conf test failed"]],
    mirar: "Al final de la línea [emerg] van el archivo y el número de línea. El error puede estar en esa línea o en la anterior. Si todo va bien, dice «test is successful».",
  },
  php: {
    hace: "Es PHP en la terminal. Con -l (de «lint») lee un archivo y dice si está bien escrito, sin ejecutarlo.",
    trabajo: "Un punto y coma que falta en functions.php tira una web entera. Con php -l lo sabes en un segundo, antes de que lo vea el cliente.",
    ejemplo: [["php -l header.php", "PHP Parse error:  syntax error, unexpected token \"}\" in header.php on line 14\nErrors parsing header.php"], ["php -l footer.php", "No syntax errors detected in footer.php"]],
    mirar: "El archivo y la línea. PHP señala dónde se ha perdido, que suele ser justo después del error: mira también la línea anterior.",
  },

  /* ---------- Ideas de la shell ---------- */
  "op:tuberia": {
    titulo: "La tubería |",
    hace: "La barra vertical conecta dos comandos: lo que saldría por pantalla del primero entra como entrada del segundo.",
    trabajo: "Cada comando hace una sola cosa y tú los encadenas: uno saca el log, otro filtra los errores y otro los cuenta. Así respondes preguntas para las que no existe un comando hecho.",
    ejemplo: [["cat debug.log | grep Fatal | wc -l", "37"]],
    mirar: "Se lee de izquierda a derecha y solo ves el resultado del último. Si el resultado es raro, ejecuta primero solo el primer trozo y ve añadiendo. El símbolo se escribe con AltGr+1 en el teclado español.",
  },
  "op:redireccion": {
    titulo: "Las redirecciones >, >>, 2> y <",
    hace: "Cambian el destino de lo que escribe un comando. > lo guarda en un archivo (y borra lo que hubiera), >> lo añade al final, 2> guarda solo los errores y < hace lo contrario: lee la entrada desde un archivo.",
    trabajo: "Para guardar el resultado de una comprobación y mandárselo a alguien, o para quitarte de en medio los errores que no te interesan.",
    ejemplo: [["ls /var/www > webs.txt", ""], ["cat webs.txt", "cafeteria\npanaderia"], ["find / -name wp-config.php 2>/dev/null", "/var/www/panaderia/wp-config.php"]],
    mirar: "Con > no ves nada en pantalla: todo ha ido al archivo. Cuidado al confundir > con >>, porque el primero vacía el archivo antes de escribir. /dev/null es un «agujero negro»: lo que mandas ahí desaparece.",
  },
  "op:ayuda": {
    titulo: "Pedir ayuda con --help",
    hace: "Casi todos los programas de Linux aceptan --help, con dos guiones, detrás de su nombre: en vez de trabajar, enseñan un resumen de cómo se usan y de sus opciones.",
    trabajo: "Es la forma más rápida de recordar una opción sin salir de la terminal ni buscar en Internet. Sirve hasta con programas que no conoces, porque pedir la ayuda no cambia nada.",
    ejemplo: [["mkdir --help", "Uso: mkdir [OPCIÓN]... DIRECTORIO...\nCrea los DIRECTORIO(s), si no existen ya.\n\n  -p, --parents     no da error si existen, crea los directorios padres si hace falta\n  -v, --verbose     muestra un mensaje por cada directorio creado"]],
    mirar: "La primera línea dice cómo se escribe. Debajo, cada opción en su forma corta y larga. Cuidado con -h: en muchos programas no es la ayuda, sino tamaños fáciles de leer. El manual completo se abre con man.",
  },
  "op:script": {
    titulo: "Ejecutar un script con ./",
    hace: "Un script es un archivo de texto con comandos que se ejecutan seguidos. «./copia.sh» ejecuta el que está en la carpeta actual.",
    trabajo: "Las copias, los despliegues y las limpiezas suelen ser scripts que alguien dejó en el servidor. Vas a lanzarlos, y a averiguar por qué un día no funcionan.",
    ejemplo: [["copia.sh", "copia.sh: orden no encontrada"], ["./copia.sh", "Copiando /var/www… 2,1 GB\nCopia terminada sin errores"]],
    mirar: "Hace falta ./ (que significa «aquí») porque la shell solo busca comandos en las carpetas del PATH, y la actual no está. Si dice «Permiso denegado», al archivo le falta el permiso x.",
  },
  "op:path": {
    titulo: "El PATH: dónde busca la shell",
    hace: "Cuando escribes ls, la shell tiene que encontrar un programa que se llame así. El PATH es la lista de carpetas en las que mira, separadas por dos puntos. Va de izquierda a derecha y se queda con el primero que encuentra.",
    trabajo: "Explica dos sustos habituales: «orden no encontrada» de algo que acabas de instalar, y que se ejecute una versión antigua de PHP cuando hay otra más nueva en otra carpeta.",
    ejemplo: [["echo $PATH", "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"], ["which php", "/usr/bin/php"]],
    mirar: "PATH es una variable: un nombre que guarda un texto, como $titulo en PHP. Para ver su contenido se le pone $ delante. Tu carpeta actual no está en la lista: por eso un script de ahí se lanza con ./ delante.",
  },
  "op:502": {
    titulo: "Leer un error 502",
    hace: "502 significa «Bad Gateway»: puerta de enlace mala. Quien contesta es nginx, y dice que ha pedido la página a otro programa y no ha recibido respuesta. nginx está bien; lo que falla es lo de detrás.",
    trabajo: "Te ahorra buscar donde no es. Con un 500, PHP ha arrancado y se ha roto con tu código. Con un 502, PHP ni siquiera ha contestado: da igual lo que haya en functions.php.",
    ejemplo: [["curl -I https://panaderia-sol.es", "HTTP/1.1 502 Bad Gateway\nServer: nginx/1.24.0 (Ubuntu)"]],
    mirar: "Quién contesta y con qué número. Si no contesta nadie («Couldn't connect»), el parado es nginx. 502 es que falta el de detrás, y 504, que está pero tarda demasiado.",
  },
  "op:socket": {
    titulo: "Un socket: cómo se hablan dos programas",
    hace: "Es un archivo especial que sirve de ventanilla: un programa escucha en él y otro le habla. No guarda datos. Lo crea el que escucha al arrancar y lo quita al pararse.",
    trabajo: "nginx no sabe ejecutar PHP. Cuando llega una visita a un .php, se la pasa a PHP-FPM, el programa que ejecuta tu WordPress, por el socket /run/php/php8.3-fpm.sock.",
    ejemplo: [["ls -l /run/php/", "total 0\nsrw-rw---- 1 www-data www-data 0 dic 18 08:01 php8.3-fpm.sock"]],
    mirar: "La s del principio dice que es un socket. Si el archivo no está, el programa que lo crea no está en marcha. En el log de nginx se lee así: «connect() to unix:/run/php/php8.3-fpm.sock failed».",
  },
  "op:arranque": {
    titulo: "start y enable: ahora o siempre",
    hace: "Son dos cosas distintas. start arranca un servicio ahora mismo. enable lo apunta para que arranque solo cada vez que se encienda el servidor, pero no lo arranca en este momento.",
    trabajo: "El fallo típico es arrancar algo a mano, ver que funciona y olvidarse. Meses después alguien reinicia el servidor por una actualización y todo lo que no estaba en enable se queda parado.",
    ejemplo: [["systemctl is-active mysql", "active"], ["systemctl is-enabled mysql", "disabled"]],
    mirar: "Este MySQL funciona, pero no volverá tras un reinicio. Sus contrarios son stop y disable. «enable --now» hace las dos cosas de una vez.",
  },
  "op:registro-a": {
    titulo: "Registro A: en qué IP está un nombre",
    hace: "Es la línea del DNS que une un nombre con la dirección IPv4 de un servidor. Cuando alguien escribe el dominio, su navegador busca ese registro y va a la IP que encuentra.",
    trabajo: "Es lo que cambias al mover una web de hosting: copias los archivos, pruebas y, al final, pones en el registro A la IP nueva. Si se te olvida, la gente sigue llegando al sitio viejo.",
    ejemplo: [["dig panaderia-sol.es", ";; ANSWER SECTION:\npanaderia-sol.es.\t3600\tIN\tA\t203.0.113.20"], ["dig +short panaderia-sol.es", "203.0.113.20"]],
    mirar: "La última columna, la IP. Tiene que ser la pública de tu servidor. En los paneles, el nombre @ quiere decir «el propio dominio».",
  },
  "op:cname": {
    titulo: "CNAME: un nombre que es alias de otro",
    hace: "En vez de una IP, guarda otro nombre: «pregunta por ese». Lo normal es que www sea un CNAME del dominio sin www.",
    trabajo: "Te ahorra trabajo en una mudanza: si www es un alias, al cambiar el registro A del dominio, www va detrás sin tocarlo.",
    ejemplo: [["dig +short www.panaderia-sol.es", "panaderia-sol.es.\n203.0.113.20"]],
    mirar: "Salen dos líneas: primero, de quién es alias; después, la IP de ese otro nombre. Un nombre con CNAME no puede tener más registros, y por eso el propio dominio, que tiene también los del correo, no puede ser un CNAME.",
  },
  "op:mx": {
    titulo: "MX: a quién se le entrega el correo",
    hace: "Dice qué servidor recoge el correo del dominio. No tiene nada que ver con la web: pueden estar en empresas distintas, y es lo habitual.",
    trabajo: "Es el registro que no hay que tocar al mover una web. Si lo borras o lo cambias por error, el cliente deja de recibir correo, y suele tardar horas en darse cuenta.",
    ejemplo: [["dig +short panaderia-sol.es MX", "10 mx.correo.example."]],
    mirar: "El número es la prioridad: si hay varios, se prueba primero el más bajo. Lo que va detrás es un nombre de servidor, nunca una IP.",
  },
  "op:ttl": {
    titulo: "TTL: cuánto se recuerda una respuesta",
    hace: "Son los segundos que otros DNS pueden guardar una respuesta sin volver a preguntar. Con 3600, quien acaba de preguntar sigue con la respuesta vieja hasta una hora después de que tú la cambies.",
    trabajo: "Explica el «yo ya la veo y el cliente no» de cada mudanza. No está roto: su DNS todavía se acuerda de la IP de antes. Por eso el día anterior se baja el TTL a 300.",
    ejemplo: [["dig +noall +answer panaderia-sol.es", "panaderia-sol.es.\t1742\tIN\tA\t198.51.100.24"], ["dig +short @ns1.dominios.example panaderia-sol.es", "203.0.113.20"]],
    mirar: "El primero contesta de memoria: el número va bajando y, al llegar a 0, volverá a preguntar. El segundo, con @, pregunta al servidor que manda en el dominio, que ya tiene la IP nueva.",
  },
  hostname: {
    titulo: "hostname",
    hace: "Dice cómo se llama el equipo. Con -I, en mayúscula, enseña sus direcciones IP.",
    trabajo: "Para saber en qué servidor estás, que con varias terminales abiertas no es evidente, y qué IP hay que poner en el DNS de un cliente.",
    ejemplo: [["hostname", "srv01"], ["hostname -I", "203.0.113.20 10.0.0.5"]],
    mirar: "Las que empiezan por 10., 192.168. o de 172.16. a 172.31. son privadas: solo valen dentro de la red del proveedor. La otra es la pública, la que se puede poner en un dominio.",
  },
  "op:depuracion": {
    titulo: "El registro de depuración de WordPress",
    hace: "Con WP_DEBUG y WP_DEBUG_LOG en true, WordPress apunta todos los avisos de PHP en wp-content/debug.log. Se activa en wp-config.php.",
    trabajo: "Sirve para buscar un fallo, y seguramente ya lo has usado. El peligro es olvidarlo: el archivo crece con cada visita, nadie lo vacía y, si no se protege, cualquiera puede leerlo desde el navegador.",
    ejemplo: [["grep DEBUG wp-config.php", "define( 'WP_DEBUG', true );\ndefine( 'WP_DEBUG_LOG', true );\ndefine( 'WP_DEBUG_DISPLAY', false );"]],
    mirar: "WP_DEBUG manda sobre los otros dos: con false, WordPress deja de escribir en debug.log. Los avisos no desaparecen: PHP se los pasa al servidor web, que los deja en /var/log/nginx/error.log. Lo que los quita es corregir el código. Si quitas solo WP_DEBUG_DISPLAY, los avisos salen en la propia página, a la vista de todos.",
  },
  lsof: {
    titulo: "lsof",
    hace: "Dice qué programas tienen abierto un archivo. En Linux, si borras un archivo que alguien tiene abierto, desaparece de la carpeta, pero sigue ocupando sitio hasta que ese programa lo cierre.",
    trabajo: "Has borrado un log enorme y df sigue diciendo que el disco está lleno. lsof +L1 te enseña los archivos borrados que siguen abiertos, y quién los tiene.",
    ejemplo: [["sudo lsof +L1", "COMMAND  PID  USER   FD   TYPE DEVICE    SIZE/OFF NLINK   NODE NAME\ntail    4120 admin    3r   REG    8,1 21474836480     0 418023 /srv/copia.log (deleted)"]],
    mirar: "PID es el número del proceso: con él lo terminas (kill) o reinicias su servicio. «(deleted)» confirma que el archivo ya no tiene nombre. Sin sudo solo ves los programas de tu usuario.",
  },
};
