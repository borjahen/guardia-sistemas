import type { Explicacion } from "./tipos";

/**
 * Lo que se cuenta antes del primer reto de cada lección de Redes y de Seguridad: la idea de fondo, desde lo que ya
 * conoce alguien que hace webs con WordPress, y las siglas que usan sus retos. La clave es el id de la lección.
 */
export const CONCEPTOS: Record<string, Explicacion> = {
  /* ---------- Redes ---------- */
  rd1: {
    titulo: "Direcciones y aparatos de una red",
    hace: "Cada equipo de una red tiene dos direcciones. La IP se la da la red y dice dónde está, como una dirección postal. La MAC viene de fábrica en su tarjeta de red y solo se usa dentro de la red local.",
    trabajo: "Ya usas IP: el registro A de un dominio apunta a la del hosting. En una oficina hay cientos, casi todas privadas: valen dentro, pero no se puede llegar a ellas desde Internet.",
    ejemplo: [["El PC de una oficina", "IP       192.168.1.57   la da la red\nMAC      3C:52:82:1A:9F:04   de la tarjeta\nPuerta de enlace\n         192.168.1.1    el router de salida"]],
    mirar: "Son privadas las que empiezan por 10., de 172.16. a 172.31. y 192.168. Si un equipo tiene 169.254., nadie le ha dado IP y se ha puesto una él solo. 127.0.0.1 es siempre el propio equipo. El switch une los equipos de una red; el router, unas redes con otras.",
    siglas: [["IP", "dirección de un equipo en la red; IPv4 tiene 32 bits e IPv6, 128"], ["MAC", "dirección de la tarjeta de red"], ["DHCP", "servicio que reparte las IP"], ["ARP", "pregunta qué MAC tiene una IP de tu misma red"], ["APIPA", "la IP 169.254 que se pone el equipo si el DHCP no contesta"], ["VLAN", "red separada dentro de los mismos aparatos"], ["Punto de acceso", "une equipos a la red por wifi"], ["Cortafuegos", "deja pasar o corta el tráfico según unas reglas"], ["ONT", "el aparato de la fibra que instala el operador"]],
  },
  rd2: {
    titulo: "Las capas de una comunicación",
    hace: "Para que una web llegue a tu navegador trabajan varias piezas, una encima de otra. A cada piso se le llama capa: abajo, el cable; en medio, las direcciones; arriba, la aplicación. El modelo OSI cuenta siete y el TCP/IP, cuatro.",
    trabajo: "Sirve para buscar averías con orden. Si una web no abre, puede ser el cable (capa 1), la IP (capa 3), el puerto (capa 4) o WordPress (capa 7). Subiendo de una en una, no te saltas la causa.",
    ejemplo: [["Abrir https://panaderia-sol.es", "7 Aplicación   se pide la página (HTTP)\n4 Transporte   por el puerto 443, con TCP\n3 Red          hasta la IP 203.0.113.20\n2 Enlace       por la MAC, hasta el router\n1 Física       por el cable o la wifi"]],
    mirar: "Las capas 5 (sesión) y 6 (presentación) apenas se nombran: en TCP/IP van dentro de «aplicación». TCP se asegura de que todo llega y en orden, y por eso empieza con un saludo: SYN, SYN-ACK, ACK. UDP envía sin comprobar: es más rápido y vale para la voz o para preguntar al DNS.",
    siglas: [["OSI", "modelo de siete capas con el que se habla de redes"], ["TCP", "transporte que confirma la entrega"], ["UDP", "transporte que no la confirma"], ["ICMP", "mensajes de control; es lo que usa ping"], ["SYN y ACK", "«quiero conectar» y «recibido», en el saludo de TCP"]],
  },
  rd3: {
    titulo: "Los puertos",
    hace: "Una misma IP puede ofrecer muchos servicios. El puerto es el número que dice cuál quieres: la IP es el edificio y el puerto, la puerta a la que llamas.",
    trabajo: "Ya conoces tres: el FTP va por el 21, la web sin cifrar por el 80 y con candado por el 443. Cuando algo «no conecta», hay que saber qué puerto usa para ver si está abierto en el cortafuegos.",
    ejemplo: [["Los que más verás", "22 SSH      53 DNS     80 HTTP   443 HTTPS\n\n25 SMTP     67 y 68 DHCP     123 NTP\n88 Kerberos    389 LDAP    636 LDAPS\n445 SMB     3389 RDP   5985 y 5986 WinRM\n161 SNMP    1433 SQL Server   3306 MySQL"]],
    mirar: "No hace falta aprenderlos de golpe: empieza por la primera fila. Los de administrar (22, 3389) y los de archivos o bases de datos (445, 3306) no deben estar abiertos a todo Internet. El DNS contesta por UDP y pasa a TCP si la respuesta es grande o en una transferencia de zona.",
    siglas: [["TCP y UDP", "las dos formas de enviar: con acuse de recibo y sin él"], ["SSH", "terminal remota cifrada"], ["RDP", "escritorio remoto de Windows"], ["SMTP", "envío de correo"], ["SMB", "carpetas compartidas de Windows"], ["LDAP", "consultas al directorio de usuarios; LDAPS es cifrado"], ["Kerberos", "inicio de sesión en un dominio de Windows"], ["NTP", "poner los relojes en hora"], ["SNMP", "vigilar aparatos de red"], ["WinRM", "PowerShell a distancia"], ["VPN", "túnel cifrado para entrar en una red desde fuera"], ["Bastión", "servidor intermedio y vigilado por el que se pasa para llegar a los demás"], ["Transferencia de zona", "copiar todos los registros de un dominio de un servidor DNS a otro"]],
  },
  rd4: {
    titulo: "Calcular una subred, paso a paso",
    hace: "Una IP son 32 bits (ceros y unos) escritos como cuatro números de 0 a 255. El prefijo, por ejemplo /26, dice cuántos de esos 32 bits, empezando por la izquierda, son iguales para toda la red. Los que sobran numeran a los equipos. La máscara es lo mismo escrito de otra forma.",
    trabajo: "Sirve para saber si dos equipos están en la misma red, cuántos caben y qué IP puedes dar a uno nuevo. Es como las calles: la red es el nombre de la calle y lo demás, el número del portal.",
    ejemplo: [["192.168.1.77/26, resuelto desde cero", "1. Bits para equipos:  32 − 26 = 6\n2. Direcciones: seis bits, seis doses\n   multiplicados entre sí:\n   2 × 2 × 2 × 2 × 2 × 2 = 64\n3. Máscara:  256 − 64 = 192\n   255.255.255.192\n4. Las redes van de 64 en 64:\n   0, 64, 128, 192\n5. El 77 cae entre el 64 y el 127\n\nRed        192.168.1.64    la primera\nDifusión   192.168.1.127   la última\nEquipos    del .65 al .126:  64 − 2 = 62"]],
    mirar: "La primera dirección del bloque nombra la red y la última, la de difusión, habla con todos a la vez: por eso se restan 2 equipos. Con un prefijo menor que 24 se hace igual, pero en el tercer número: un /22 va de 4 en 4 (0, 4, 8, 12…) porque 2 × 2 = 4, así que 10.0.9.5/22 está en la red 10.0.8.0 y su difusión es 10.0.11.255.",
    siglas: [["Prefijo", "la barra y el número: /24, /26"], ["Máscara", "el prefijo escrito como IP: /24 es 255.255.255.0"], ["Host", "un equipo de la red"], ["Difusión o broadcast", "la dirección que llega a todos los equipos de la red"]],
  },
  rd5: {
    titulo: "DNS y DHCP: los nombres y las direcciones",
    hace: "El DNS traduce nombres a IP. El DHCP da a cada equipo, al conectarse, una IP y lo que necesita para salir a Internet: la máscara, la puerta de enlace y los DNS. Son dos servicios distintos que suelen fallar de forma parecida: «no tengo Internet».",
    trabajo: "El DNS lo tocas cada vez que apuntas un dominio a un hosting. El DHCP lo tienes en el router de casa. En una oficina los lleva un servidor, y tú serás quien los cuide.",
    ejemplo: [["Los registros de un dominio", "panaderia-sol.es\n   A      203.0.113.20\n   MX     10 correo.panaderia-sol.es\n   TXT    \"v=spf1 mx -all\"\nwww.panaderia-sol.es\n   CNAME  panaderia-sol.es"], ["Un PC pide IP por DHCP", "PC    Discover     ¿quién da IP?\nDHCP  Offer        te ofrezco 192.168.1.57\nPC    Request      me la quedo\nDHCP  Acknowledge  tuya durante 8 días"]],
    mirar: "Si por IP se llega y por nombre no, sospecha del DNS. Si el equipo tiene una 169.254., del DHCP. El TTL de un registro son los segundos que otros pueden guardarlo: por eso un cambio de DNS tarda en verse.",
    siglas: [["DNS", "traduce nombres a IP"], ["A y AAAA", "nombre a IPv4 y a IPv6"], ["CNAME", "alias de otro nombre"], ["MX", "servidor de correo del dominio"], ["TXT", "texto libre; el SPF dice quién puede enviar correo del dominio"], ["PTR", "al revés: de IP a nombre"], ["NS y SOA", "quién manda en la zona y sus datos"], ["SRV", "dónde está un servicio"], ["MAC", "dirección de la tarjeta de red; con ella se reserva una IP"], ["DORA", "los cuatro mensajes del DHCP, por sus iniciales"], ["NAT", "el router cambia las IP privadas por la suya pública"]],
  },
  rd6: {
    titulo: "Separar, traducir, conectar y filtrar",
    hace: "Son cuatro herramientas para decidir quién habla con quién. La VLAN separa redes que comparten aparatos. El NAT deja que muchos equipos salgan con una sola IP pública. La VPN mete a alguien de fuera por un túnel cifrado. El cortafuegos decide qué pasa y qué no.",
    trabajo: "En un hosting alguien lo ha hecho por ti: desde fuera solo se llega a los puertos de lo que ofrece, como el 80 y el 443 de la web o el 21 del FTP. En una empresa te tocará, por ejemplo, que la wifi de invitados no vea las carpetas de contabilidad.",
    ejemplo: [["La red de una oficina", "VLAN 10  Oficina     192.168.10.0/24\nVLAN 20  Invitados   192.168.20.0/24\nDMZ      Servidor web publicado\n\nCortafuegos, de arriba abajo:\n1 permitir  Internet → DMZ, puerto 443\n2 permitir  Oficina → Internet\n3 permitir  Invitados → Internet\n4 denegar   todo lo demás"]],
    mirar: "Un cortafuegos se lee de arriba abajo y suele valer la primera regla que coincide: por eso el «denegar todo» va al final. Lo normal es denegar todo y permitir solo lo necesario. Aquí los invitados salen a Internet, pero no llegan a la oficina. Dos VLAN no se ven entre sí si no hay un router, o un switch que haga de router, en medio.",
    siglas: [["VLAN", "red separada dentro del mismo switch"], ["NAT", "cambia la IP privada por la pública al salir"], ["VPN", "túnel cifrado: de una persona a la oficina (acceso remoto) o de una oficina a otra (sitio a sitio)"], ["DMZ", "red aparte para lo que se publica en Internet"], ["Troncal (trunk)", "puerto que lleva varias VLAN de un switch a otro; el de acceso, el de un PC, lleva una sola"], ["802.1Q", "la norma que etiqueta a qué VLAN pertenece cada envío"], ["Trama", "cada envío dentro de la red local"], ["Stateful", "el cortafuegos recuerda las conexiones que ya dejó pasar"]],
  },
  rd7: {
    titulo: "Diagnosticar una red desde Windows",
    hace: "Casi todos los «no tengo Internet» se resuelven contestando tres preguntas en orden: ¿tiene una IP buena?, ¿llega a su router y a Internet?, ¿traduce los nombres?",
    trabajo: "Es como cuando una web no carga y miras primero si es cosa tuya, del hosting o del dominio. Aquí se hace desde el PC de quien llama, con los comandos que ya trae Windows.",
    ejemplo: [["De dentro hacia fuera", "1 ipconfig /all       ¿IP, router y DNS?\n2 ping 192.168.1.1    ¿llega al router?\n3 ping 8.8.8.8        ¿sale a Internet?\n4 nslookup una-web.es ¿traduce nombres?"]],
    mirar: "Para en la primera que falle: ahí está el problema. Si solo falla un equipo, mira cerca de él (cable, wifi, configuración). Si fallan todos, mira lo que comparten: el router, el DHCP o el DNS.",
    siglas: [["cmd", "la consola clásica de Windows"], ["MAC", "la dirección de la tarjeta de red, que Windows llama «dirección física»"], ["PowerShell", "la moderna; el prompt empieza por PS"], ["ICMP", "los mensajes que manda ping"], ["DHCP", "reparte las IP"], ["DNS", "traduce los nombres"]],
  },

  /* ---------- Seguridad ---------- */
  sec1: {
    titulo: "Quién eres y qué puedes hacer",
    hace: "La seguridad de las cuentas son dos preguntas: demostrar quién eres (identidad) y qué te dejan hacer (permisos). Una contraseña sola ya no basta para la primera, y dar permisos de más estropea la segunda.",
    trabajo: "En WordPress ya lo haces: no das el papel de administrador a quien solo escribe entradas, y quizá pides un código del móvil al entrar. En una empresa es lo mismo, con cientos de cuentas.",
    ejemplo: [["Las tres clases de prueba", "Algo que sabes    una contraseña o un PIN\nAlgo que tienes   el móvil o una llave\nAlgo que eres     la huella o la cara"]],
    mirar: "Doble factor es pedir dos clases distintas: una contraseña y una pregunta secreta son dos cosas que sabes, así que no cuenta. Y cada cuenta, con lo justo, que se llama mínimo privilegio: si la roban, lo que no puede hacer ella tampoco lo podrá hacer el ladrón.",
    siglas: [["MFA", "autenticación con varios factores, o doble factor"], ["SMS", "el mensaje de texto con un código, la forma más débil de MFA"], ["Phishing", "engaño por correo o web falsa para robar datos"], ["FIDO2 y passkeys", "llaves que solo funcionan en la web verdadera: una falsa no puede pedírtelas"], ["Windows Hello para empresas", "lo mismo, guardado en el PC: se abre con la cara, la huella o un PIN"], ["Zero Trust", "no fiarse de nada solo por estar dentro de la red: comprobar cada acceso, dar lo justo y trabajar como si ya hubiera alguien dentro"], ["Entra ID", "el servicio de cuentas de Microsoft en la nube"], ["PIM", "dar permisos de administrador solo durante un rato"], ["LAPS", "pone a cada PC una contraseña distinta de administrador local"], ["NIST", "organismo de EE. UU. que publica guías de seguridad; pide contraseñas largas, que no estén en listas de robadas y que no se cambien sin motivo"]],
  },
  sec2: {
    titulo: "Cómo entran los atacantes",
    hace: "Casi nunca «rompen» nada: entran con una contraseña robada, engañando a alguien o por un programa sin actualizar. Conocer los nombres de los ataques sirve para reconocerlos a tiempo.",
    trabajo: "Si llevas webs, ya los has visto: los intentos sin fin contra wp-login.php son fuerza bruta, y un plugin desactualizado es la puerta más usada. Contra una empresa es igual, pero apuntan al correo y al acceso remoto.",
    ejemplo: [["Dos formas de probar contraseñas", "Fuerza bruta: una cuenta, miles de claves\n   admin → 123456, admin1, qwerty…\n\nPassword spraying: muchas cuentas, una clave\n   ana, luis, marta… → Verano2026!"]],
    mirar: "La segunda es más difícil de ver: cada cuenta solo falla una vez y no llega a bloquearse. En un correo sospechoso mira tres cosas: las prisas que mete, el remitente y adónde lleva de verdad el enlace.",
    siglas: [["Phishing", "engaño por correo o web falsa para robar datos"], ["Ransomware", "cifra los archivos y pide un rescate"], ["DDoS", "tumbar un servicio con tráfico desde muchos sitios"], ["Inyección SQL", "colar órdenes a la base de datos por un formulario"], ["Hombre en el medio", "ponerse entre dos equipos para leer o cambiar lo que se envían"], ["Escalada de privilegios", "pasar de usuario normal a administrador"], ["Ingeniería social", "engañar a una persona para que te abra la puerta"], ["Día cero", "fallo que todavía no tiene parche"], ["RDP", "escritorio remoto de Windows"], ["VPN", "túnel para entrar en la red desde fuera"], ["EDR", "vigilante instalado en cada equipo"], ["MFA", "doble factor"]],
  },
  sec3: {
    titulo: "Endurecer un servidor",
    hace: "Hardening, o bastionar, es dejar un servidor con lo mínimo: cerrar los puertos que no se usan, quitar accesos débiles y tenerlo actualizado. Cuantas menos puertas, menos por donde entrar.",
    trabajo: "Es lo que haces con un WordPress nuevo: borrar el usuario admin y los plugins que sobran, y activar las actualizaciones. En un servidor, los plugins son los servicios.",
    ejemplo: [["Antes y después", "Antes     22 con contraseña,\n          3306 y 8080 abiertos a todos\nDespués   22 solo con clave y 443;\n          lo demás, denegado"]],
    mirar: "Empieza por lo que se ve desde Internet. Y ve con orden: si administras por SSH, permite tu propio acceso antes de cerrar lo demás, o te quedarás fuera.",
    siglas: [["SSH", "terminal remota cifrada"], ["PermitRootLogin y PasswordAuthentication", "ajustes de SSH: con «no», nadie entra como root ni con contraseña"], ["ufw", "el cortafuegos sencillo de Ubuntu"], ["SMBv1", "versión antigua e insegura de las carpetas compartidas; la aprovechó el ataque WannaCry"], ["Parche", "actualización que corrige un fallo"], ["WSUS e Intune", "reparten actualizaciones a los equipos con Windows, primero a un grupo de prueba"], ["CIS Benchmarks", "guías gratuitas de configuración segura"], ["BitLocker", "cifra el disco en Windows"], ["AD", "Active Directory, el directorio de usuarios de Windows"]],
  },
  sec4: {
    titulo: "Cifrar, firmar y comprobar",
    hace: "Cifrar es hacer ilegible algo para quien no tenga la clave. Un hash es otra cosa: un resumen que no tiene vuelta atrás. Con una sola clave para todo se habla de cifrado simétrico; con una pareja, pública y privada, de asimétrico.",
    trabajo: "El candado de una web usa las dos formas. Y WordPress no guarda tu contraseña, sino su hash: por eso puede cambiártela, pero no decírtela.",
    ejemplo: [["La pareja de claves de Ana", "Clave pública   la reparte a todo el mundo\nClave privada   no sale nunca de su equipo\n\nLo que se cifra con la pública\nsolo se abre con la privada."]],
    mirar: "Pregúntate quién tiene que poder hacerlo. ¿Leerlo solo Ana? Hace falta algo que solo tenga ella para abrirlo. ¿Demostrar que lo firmó ella? Hace falta algo que solo ella pueda usar para firmar. Las claves de SSH funcionan así.",
    siglas: [["Hash", "resumen de un dato que no se puede deshacer"], ["TLS", "lo que cifra la conexión de una web"], ["HTTPS", "HTTP dentro de TLS: el candado. Dice que la conexión va cifrada, no que la web sea honrada"], ["Certificado", "documento que dice de quién es una clave pública"], ["CIA", "por sus siglas en inglés: confidencialidad (solo lo lee quien debe), integridad (nadie lo cambia sin que se note) y disponibilidad (está cuando hace falta)"], ["Ed25519", "tipo de clave SSH moderno"]],
  },
  sec5: {
    titulo: "Cuando ya ha pasado algo",
    hace: "Un incidente es un problema de seguridad que está ocurriendo o ha ocurrido. Responder bien es seguir unas fases en vez de correr: estar preparado, darse cuenta, frenarlo, limpiar, volver a la normalidad y aprender.",
    trabajo: "En una empresa pequeña te tocará a ti, que llevas los sistemas. Es como una web infectada: si restauras la copia sin saber por dónde entraron, vuelven a entrar. Primero se frena, luego se busca la causa, y al final se restaura y se apunta.",
    ejemplo: [["Una web infectada, por fases", "1 Preparación     copias al día\n2 Identificación  Google avisa\n3 Contención      claves nuevas\n4 Erradicación    fuera el plugin culpable\n5 Recuperación    copia limpia\n6 Lecciones       ¿por qué sin parches?"]],
    mirar: "Frenar va antes que arreglar: a un equipo infectado se le quita la red, pero sin apagarlo, para no perder pruebas. Apunta la hora de cada cosa desde el principio: después no te acordarás, y si hay datos personales puede que tengas 72 horas para avisar a la autoridad.",
    siglas: [["4624, 4625 y 4740", "números de evento de Windows: entrada correcta, entrada fallida y cuenta bloqueada"], ["SIEM", "junta los registros de muchos equipos y avisa de lo raro"], ["EDR", "vigila cada equipo y puede aislarlo"], ["SOC", "el equipo de personas que atiende las alertas"], ["IDS e IPS", "detectan ataques en la red; el segundo, además, los corta"], ["SANS", "organización que publica el esquema de fases"], ["RGPD", "la ley europea de protección de datos"], ["AEPD", "la Agencia Española de Protección de Datos"]],
  },
  sec6: {
    titulo: "Dos incidentes de principio a fin",
    hace: "Aquí se junta todo: una cuenta robada y un servidor al que intentan entrar. En los dos se repite el orden: cortar el acceso, mirar qué ha pasado y cerrar la puerta.",
    trabajo: "Son los avisos de seguridad que antes te llegarán en una empresa pequeña. Se parecen a lo que harías si a un cliente le roban la contraseña de WordPress: cambiarla, cerrar sus sesiones y mirar qué tocaron.",
    ejemplo: [["Lo que se mira en cada caso", "Cuenta robada: desde dónde entraron\n   y qué reglas nuevas hay en su correo\nServidor atacado: qué cuenta prueban\n   y desde qué IP"]],
    mirar: "Cambiar la contraseña no echa a quien ya está dentro: las sesiones abiertas se cierran aparte. Y al cambiar el acceso a un servidor, no cierres tu sesión hasta comprobar desde otra que puedes volver a entrar. Al acabar, apúntalo y avisa a los demás: el mismo correo suele llegar a varios.",
    siglas: [["Sesión", "el permiso que queda tras entrar, sin volver a pedir la contraseña"], ["Entra ID", "las cuentas de Microsoft en la nube"], ["MFA", "doble factor"], ["SSH", "terminal remota cifrada"], ["sshd_config", "el archivo que dice cómo se puede entrar por SSH; ahí van PermitRootLogin no y PasswordAuthentication no, y sudo sshd -t lo revisa"], ["fail2ban", "bloquea un rato las IP que fallan muchas veces"], ["VPN", "túnel cifrado para entrar en la red"]],
  },
};
