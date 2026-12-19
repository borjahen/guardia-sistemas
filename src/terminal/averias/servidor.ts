import { dnsSano, RESOLUTOR } from "../dns";
import type { Maquina, Servicio } from "../maquina";
import { analizaConfiguracion } from "../nginx";
import { abreLosSuyos, activo, ponSocketPhp, puertosAbiertos } from "../servicios";
import { resuelve, type Archivo, type Carpeta, type Nodo } from "../vfs";

/** El servidor de las averías: un Ubuntu 24.04 con nginx, PHP y MySQL que aloja tres WordPress de clientes. */

const T = (s: string): number => Date.parse(`${s}Z`);
const VIEJA = T("2026-11-03T09:20:00");
type Opc = { dueno?: string; grupo?: string; modo?: number; fecha?: number };

export const arch = (texto: string, o: Opc = {}): Archivo => ({ tipo: "archivo", texto, dueno: o.dueno ?? "root", grupo: o.grupo ?? o.dueno ?? "root", modo: o.modo ?? 0o644, fecha: o.fecha ?? VIEJA });
const dir = (hijos: Record<string, Nodo> = {}, o: Opc = {}): Carpeta => ({ tipo: "carpeta", hijos, dueno: o.dueno ?? "root", grupo: o.grupo ?? o.dueno ?? "root", modo: o.modo ?? 0o755, fecha: o.fecha ?? VIEJA });
/** Carpeta propia del sistema: cuenta lo que ocupa, pero no se enseña lo que lleva dentro. */
const delSistema = (mib: number, o: Opc = {}): Carpeta => ({ ...dir({}, o), peso: mib * 1024 ** 2 });
const bulto = (clase: string, mib: number, o: Opc = {}): Archivo => ({ ...arch("", o), binario: { clase, bytes: Math.round(mib * 1024 ** 2) } });
const enlace = (destino: string): Nodo => ({ tipo: "enlace", destino, dueno: "root", grupo: "root", modo: 0o777, fecha: VIEJA });
const jpeg = (kb: number): Archivo => ({ ...arch(""), binario: { clase: "JPEG image data, JFIF standard 1.01, baseline, precision 8, 1600x1067, components 3", bytes: kb * 1024 } });

/** Da a un árbol el dueño y, si se indica, la fecha. */
export function deUsuario<N extends Nodo>(n: N, usuario: string, fecha?: number): N {
  n.dueno = n.grupo = usuario;
  if (fecha) n.fecha = fecha;
  if (n.tipo === "carpeta") Object.values(n.hijos).forEach((h) => deUsuario(h, usuario, fecha));
  return n;
}

const funciones = (tema: string, version: string, resto = ""): string => `<?php
/**
 * Funciones del tema ${tema[0]!.toUpperCase()}${tema.slice(1)}.
 */

function ${tema}_estilos() {
    wp_enqueue_style( '${tema}-estilos', get_stylesheet_uri(), array(), '${version}' );
}
add_action( 'wp_enqueue_scripts', '${tema}_estilos' );
${resto}`;

interface Web { dominio: string; tema: string; titulo: string; base: string; funciones: string }
export const WEBS: Record<"sol" | "marea" | "luz", Web> = {
  sol: {
    dominio: "panaderia-sol.es", tema: "sol", titulo: "Panadería Sol", base: "sol_wp",
    funciones: funciones("sol", "2.4", `
function sol_soporte() {
    add_theme_support( 'title-tag' );
    add_theme_support( 'post-thumbnails' );
}
add_action( 'after_setup_theme', 'sol_soporte' );
`),
  },
  marea: { dominio: "estudiomarea.es", tema: "marea", titulo: "Estudio Marea, fotografía", base: "marea_wp", funciones: funciones("marea", "1.8", "add_image_size( 'galeria', 1600, 1067, true );\n") },
  luz: { dominio: "cafeteria-luz.es", tema: "luz", titulo: "Cafetería Luz", base: "luz_wp", funciones: funciones("luz", "3.1") },
};

function wordpress(w: Web): Carpeta {
  const mudo = "<?php\n// Silence is golden.\n";
  return deUsuario(dir({
    "index.php": arch("<?php\n/**\n * Puerta de entrada de WordPress.\n */\ndefine( 'WP_USE_THEMES', true );\nrequire __DIR__ . '/wp-blog-header.php';\n"),
    "wp-blog-header.php": arch("<?php\nif ( ! isset( $wp_did_header ) ) {\n\t$wp_did_header = true;\n\trequire_once __DIR__ . '/wp-load.php';\n\twp();\n\trequire_once ABSPATH . WPINC . '/template-loader.php';\n}\n"),
    "wp-load.php": arch("<?php\ndefine( 'ABSPATH', __DIR__ . '/' );\nrequire_once ABSPATH . 'wp-config.php';\n"),
    "wp-login.php": arch("<?php\nrequire __DIR__ . '/wp-load.php';\n"),
    "wp-config.php": arch(`<?php
define( 'DB_NAME', '${w.base}' );
define( 'DB_USER', '${w.base}' );
define( 'DB_PASSWORD', 'simulada-no-es-real' );
define( 'DB_HOST', 'localhost' );
define( 'DB_CHARSET', 'utf8mb4' );

$table_prefix = 'wp_';

define( 'WP_DEBUG', false );

require_once ABSPATH . 'wp-settings.php';
`, { modo: 0o640 }),
    "wp-admin": dir({ "index.php": arch("<?php\nrequire_once dirname( __DIR__ ) . '/wp-load.php';\n"), "async-upload.php": arch("<?php\nrequire_once dirname( __DIR__ ) . '/wp-load.php';\n") }),
    "wp-includes": dir({ "version.php": arch("<?php\n$wp_version = '6.8.3';\n"), "functions.php": arch("<?php\n// Funciones internas de WordPress. No se tocan.\n"), "class-wp-hook.php": arch("<?php\n// Ejecuta las funciones enganchadas con add_action y add_filter. No se toca.\n") }),
    "wp-content": dir({
      "index.php": arch(mudo),
      plugins: dir({ "index.php": arch(mudo), "contact-form-7": dir({ "contact-form-7.php": arch("<?php\n/*\nPlugin Name: Contact Form 7\nVersion: 6.1.1\n*/\n") }) }),
      themes: dir({
        "index.php": arch(mudo),
        [w.tema]: dir({
          "style.css": arch(`/*\nTheme Name: ${w.tema[0]!.toUpperCase()}${w.tema.slice(1)}\nDescription: ${w.titulo}\nVersion: 2.4\n*/\nbody { font-family: Georgia, serif; }\n`),
          "functions.php": arch(w.funciones),
          "index.php": arch("<?php get_header(); ?>\n<h1><?php bloginfo( 'name' ); ?></h1>\n<?php get_footer(); ?>\n"),
          "header.php": arch("<!DOCTYPE html>\n<html <?php language_attributes(); ?>>\n<head><?php wp_head(); ?></head>\n<body <?php body_class(); ?>>\n<?php wp_body_open(); ?>\n"),
          "footer.php": arch("<?php wp_footer(); ?>\n</body>\n</html>\n"),
        }),
      }),
      uploads: dir({ "2026": dir({ "11": dir({ "portada.jpg": jpeg(412), "equipo.jpg": jpeg(268) }), "12": dir({ "navidad.jpg": jpeg(351) }) }) }),
    }),
  }), "www-data");
}

export const sitioNginx = (w: Web): string => `server {
    listen 80;
    listen 443 ssl;
    server_name ${w.dominio} www.${w.dominio};

    root /var/www/${w.dominio};
    index index.php index.html;

    ssl_certificate /etc/letsencrypt/live/${w.dominio}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/${w.dominio}/privkey.pem;

    client_max_body_size 32M;

    location / {
        try_files $uri $uri/ /index.php?$args;
    }

    location ~ \\.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
    }

    location ~ /\\.ht {
        deny all;
    }
}
`;

const NGINX_CONF = `user www-data;
worker_processes auto;
pid /run/nginx.pid;
error_log /var/log/nginx/error.log;
include /etc/nginx/modules-enabled/*.conf;

events {
	worker_connections 768;
	# multi_accept on;
}

http {

	##
	# Basic Settings
	##

	sendfile on;
	tcp_nopush on;
	types_hash_max_size 2048;
	# server_tokens off;

	include /etc/nginx/mime.types;
	default_type application/octet-stream;

	##
	# SSL Settings
	##

	ssl_protocols TLSv1 TLSv1.1 TLSv1.2 TLSv1.3; # Dropping SSLv3, ref: POODLE
	ssl_prefer_server_ciphers on;

	##
	# Logging Settings
	##

	access_log /var/log/nginx/access.log;

	##
	# Gzip Settings
	##

	gzip on;

	##
	# Virtual Host Configs
	##

	include /etc/nginx/conf.d/*.conf;
	include /etc/nginx/sites-enabled/*;
}
`;

const certificado = (): Carpeta => dir({
  "fullchain.pem": arch("-----BEGIN CERTIFICATE-----\n(certificado simulado)\n-----END CERTIFICATE-----\n"),
  "privkey.pem": arch("-----BEGIN PRIVATE KEY-----\n(clave simulada)\n-----END PRIVATE KEY-----\n", { modo: 0o600 }),
});

/** Copia nocturna de lo que cambia en una web: las funciones del tema y su configuración de nginx. */
function copia(w: Web): Carpeta {
  const f = { fecha: T("2026-12-17T03:00:04") };
  return dir({ "functions.php": arch(w.funciones, f), "nginx.conf": arch(sitioNginx(w), f) }, f);
}

const ARRANQUE = T("2026-12-06T04:12:08");
export const INICIO = T("2026-12-18T10:12:00");

const servicio = (descripcion: string, documentacion: string[], memoria: string, pid: number, procesos: [string, string][], puertos: Servicio["puertos"] = []): Servicio => ({
  descripcion, documentacion, memoria, estado: "active", desde: ARRANQUE + 4000, habilitado: true, pid,
  procesos: procesos.map(([usuario, orden], i) => ({ pid: pid + i, usuario, orden })), puertos,
});

/** Ejecutables de los comandos que se pueden usar, para que `which` y `ls` cuenten lo mismo. */
const EN_BIN = "bash cat chgrp chmod chown cp curl cut date df diff dig du file find free grep groups head host hostname id ip journalctl kill less ln ls lsof man mkdir more mv nano nslookup pgrep php php8.3 ps pkill rm rmdir sed sh sort ss stat sudo systemctl tail tee touch truncate uniq uptime vi vim wc which whoami".split(" ");
const programas = (nombres: string[]): Record<string, Nodo> => Object.fromEntries(nombres.map((n) => [n, { ...arch("", { modo: 0o755 }), binario: { clase: "ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked", bytes: 142_144 } }]));

const sistema = (webs: Web[]): Carpeta => dir({
  bin: enlace("usr/bin"), sbin: enlace("usr/sbin"), boot: delSistema(214), opt: dir(), srv: dir(),
  "swap.img": bulto("Linux swap file, 4k page size, little endian, version 1, size 524287 pages, 0 bad pages, no label, UUID=00000000-0000-0000-0000-000000000000", 2048, { modo: 0o600 }),
  dev: dir({ null: arch("", { modo: 0o666 }) }),
  etc: dir({
    hostname: arch("srv01\n"),
    hosts: arch(`127.0.0.1 localhost\n127.0.1.1 srv01\n\n# Webs de clientes, para poder probarlas desde aquí\n${webs.map((w) => `127.0.0.1 ${w.dominio} www.${w.dominio}`).join("\n")}\n`),
    "resolv.conf": arch(`# DNS del proveedor de este servidor\nnameserver ${RESOLUTOR}\n`),
    "os-release": arch('PRETTY_NAME="Ubuntu 24.04.4 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nVERSION="24.04.4 LTS (Noble Numbat)"\nVERSION_CODENAME=noble\nID=ubuntu\nID_LIKE=debian\n'),
    passwd: arch("root:x:0:0:root:/root:/bin/bash\nwww-data:x:33:33:www-data:/var/www:/usr/sbin/nologin\nnobody:x:65534:65534:nobody:/nonexistent:/usr/sbin/nologin\nmysql:x:110:113:MySQL Server,,,:/nonexistent:/bin/false\nadmin:x:1000:1000:Administrador:/home/admin:/bin/bash\n"),
    group: arch("root:x:0:\nadm:x:4:syslog,admin\nsudo:x:27:admin\nshadow:x:42:\nsystemd-journal:x:999:\nwww-data:x:33:\nmysql:x:113:\nadmin:x:1000:\nnogroup:x:65534:\n"),
    shadow: arch("root:*:20400:0:99999:7:::\nadmin:(hash simulado):20400:0:99999:7:::\n", { grupo: "shadow", modo: 0o640 }),
    letsencrypt: dir({ live: dir(Object.fromEntries(webs.map((w) => [w.dominio, certificado()])), { modo: 0o700 }) }),
    nginx: dir({
      "nginx.conf": arch(NGINX_CONF),
      "mime.types": arch("types {\n    text/html                             html htm shtml;\n    text/css                              css;\n    image/jpeg                            jpeg jpg;\n    image/png                             png;\n    image/webp                            webp;\n    application/javascript                js;\n}\n"),
      "fastcgi.conf": arch("fastcgi_param  SCRIPT_FILENAME    $document_root$fastcgi_script_name;\nfastcgi_param  QUERY_STRING       $query_string;\nfastcgi_param  REQUEST_METHOD     $request_method;\nfastcgi_param  REQUEST_URI        $request_uri;\nfastcgi_param  SERVER_NAME        $server_name;\n"),
      "conf.d": dir(), "modules-enabled": dir(),
      snippets: dir({ "fastcgi-php.conf": arch("# regex to split $uri to $fastcgi_script_name and $fastcgi_path\nfastcgi_split_path_info ^(.+?\\.php)(/.*)$;\n\n# Check that the PHP script exists before passing it\ntry_files $fastcgi_script_name =404;\n\nfastcgi_index index.php;\ninclude fastcgi.conf;\n") }),
      "sites-available": dir(Object.fromEntries(webs.map((w) => [w.dominio, arch(sitioNginx(w))]))),
      "sites-enabled": dir(Object.fromEntries(webs.map((w) => [w.dominio, enlace(`/etc/nginx/sites-available/${w.dominio}`)]))),
    }),
    php: dir({ "8.3": dir({ fpm: dir({
      "php-fpm.conf": arch("[global]\npid = /run/php/php8.3-fpm.pid\nerror_log = /var/log/php8.3-fpm.log\ninclude=/etc/php/8.3/fpm/pool.d/*.conf\n"),
      "pool.d": dir({ "www.conf": arch("[www]\nuser = www-data\ngroup = www-data\nlisten = /run/php/php8.3-fpm.sock\nlisten.owner = www-data\nlisten.group = www-data\npm = dynamic\npm.max_children = 5\n") }),
    }) }) }),
    ssh: dir({ sshd_config: arch("Include /etc/ssh/sshd_config.d/*.conf\n\nPermitRootLogin no\nPasswordAuthentication no\nUsePAM yes\n") }),
  }),
  home: dir({ admin: dir({
    ".bashrc": arch("# ~/.bashrc\nalias ll='ls -alF'\n", { dueno: "admin" }),
    "notas.txt": arch("Servidor srv01 (Ubuntu 24.04): nginx, PHP 8.3 y MySQL.\nLas webs de clientes están en /var/www y cada una tiene su archivo en /etc/nginx/sites-available.\nCopias diarias en /var/backups/webs.\n", { dueno: "admin" }),
  }, { dueno: "admin", modo: 0o750 }) }),
  root: dir({}, { modo: 0o700 }), tmp: dir({}, { modo: 0o1777 }),
  run: dir({ php: dir({}, { dueno: "www-data" }) }),
  usr: dir({ bin: dir(programas(EN_BIN)), lib: delSistema(3480), sbin: dir(programas(["nginx", "php-fpm8.3", "reboot", "shutdown", "sshd", "mysqld", "cron"])), share: dir({ nginx: dir({ html: dir({ "index.html": arch("<h1>Welcome to nginx!</h1>\n") }) }) }) }),
  var: dir({
    backups: dir({ webs: dir(Object.fromEntries(webs.map((w) => [w.dominio, dir({ "2026-12-17": copia(w) })]))) }),
    cache: dir({ apt: delSistema(486) }),
    lib: dir({
      apt: delSistema(238), dpkg: delSistema(47), snapd: delSistema(1310),
      mysql: deUsuario(dir({
        "#innodb_redo": delSistema(100), "binlog.000031": bulto("MySQL replication log, server id 1 MySQL V5+, server version 8.0.46", 64, { modo: 0o640 }), ibdata1: bulto("data", 12, { modo: 0o640 }),
        ...Object.fromEntries(webs.map((w) => [w.base, dir({ "wp_options.ibd": bulto("data", 1.2, { modo: 0o640 }), "wp_posts.ibd": bulto("data", 22, { modo: 0o640 }), "wp_users.ibd": bulto("data", 0.2, { modo: 0o640 }) }, { modo: 0o750 })])),
      }, { modo: 0o700 }), "mysql"),
      nginx: dir({ body: dir({}, { dueno: "www-data", grupo: "root", modo: 0o700 }), fastcgi: dir({}, { dueno: "www-data", grupo: "root", modo: 0o700 }) }),
    }),
    log: dir({
      journal: delSistema(392, { grupo: "systemd-journal" }),
      mysql: dir({ "error.log": arch("2026-12-06T04:12:19.604118Z 0 [System] [MY-010931] [Server] /usr/sbin/mysqld: ready for connections. Version: '8.0.46-0ubuntu0.24.04.6'  socket: '/var/run/mysqld/mysqld.sock'  port: 3306  (Ubuntu).\n", { dueno: "mysql", grupo: "adm", modo: 0o640 }) }, { dueno: "mysql", grupo: "adm", modo: 0o750 }),
      syslog: arch("", { grupo: "adm", modo: 0o640 }),
      "php8.3-fpm.log": arch("[06-Dec-2026 04:12:11] NOTICE: fpm is running, pid 742\n[06-Dec-2026 04:12:11] NOTICE: ready to handle connections\n", { modo: 0o600 }),
      nginx: dir({
        "access.log": arch("", { dueno: "www-data", grupo: "adm", modo: 0o640 }),
        "error.log": arch("", { dueno: "www-data", grupo: "adm", modo: 0o640 }),
      }, { grupo: "adm" }),
    }, { grupo: "adm" }),
    www: dir(Object.fromEntries(webs.map((w) => [w.dominio, wordpress(w)]))),
  }),
});

/** Servidor sano. Cada avería parte de aquí y rompe una cosa. */
export function servidorSano(): Maquina {
  const webs = Object.values(WEBS);
  const m: Maquina = {
    nombre: "srv01", ahora: INICIO, arranque: ARRANQUE, siguientePid: 24_310, peticiones: 1842,
    cuentas: {
      root: { uid: 0, gid: 0, grupos: ["root"], casa: "/root", shell: "/bin/bash" },
      admin: { uid: 1000, gid: 1000, grupos: ["admin", "adm", "sudo"], casa: "/home/admin", shell: "/bin/bash" },
      "www-data": { uid: 33, gid: 33, grupos: ["www-data"], casa: "/var/www", shell: "/usr/sbin/nologin" },
      mysql: { uid: 110, gid: 113, grupos: ["mysql"], casa: "/nonexistent", shell: "/bin/false" },
      nobody: { uid: 65534, gid: 65534, grupos: ["nogroup"], casa: "/nonexistent", shell: "/usr/sbin/nologin" },
    },
    grupos: { root: 0, adm: 4, "systemd-journal": 999, sudo: 27, shadow: 42, "www-data": 33, mysql: 113, admin: 1000, nogroup: 65534 },
    servicios: {
      nginx: servicio("A high performance web server and a reverse proxy server", ["man:nginx(8)"], "9.8M", 811, [["root", "nginx: master process /usr/sbin/nginx -g daemon on; master_process on;"], ["www-data", "nginx: worker process"], ["www-data", "nginx: worker process"]]),
      "php8.3-fpm": servicio("The PHP 8.3 FastCGI Process Manager", ["man:php-fpm8.3(8)"], "61.3M", 742, [["root", "php-fpm: master process (/etc/php/8.3/fpm/php-fpm.conf)"], ["www-data", "php-fpm: pool www"], ["www-data", "php-fpm: pool www"]]),
      mysql: servicio("MySQL Community Server", ["man:mysqld(8)", "http://dev.mysql.com/doc/refman/en/using-systemd.html"], "412.6M", 903, [["mysql", "/usr/sbin/mysqld"]], [{ puerto: 3306, direccion: "127.0.0.1", nombre: "mysqld" }]),
      ssh: { ...servicio("OpenBSD Secure Shell server", ["man:sshd(8)", "man:sshd_config(5)"], "4.1M", 702, [["root", "sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups"]], [{ puerto: 22, direccion: "0.0.0.0", nombre: "sshd" }]), habilitado: false, porSocket: "ssh.socket" },
      "ssh.socket": servicio("OpenBSD Secure Shell server socket", [], "", 0, []),
      cron: servicio("Regular background program processing daemon", ["man:cron(8)"], "1.2M", 655, [["root", "/usr/sbin/cron -f -P"]]),
    },
    journal: [],
    nginxCargado: [],
    temas: Object.fromEntries(webs.map((w) => [`/var/www/${w.dominio}`, w.tema])),
    raiz: sistema(webs),
    disco: { total: 41_152_736, reservado: 1_306_848 },
    dns: dnsSano(webs.map((w) => w.dominio)),
  };
  ponSocketPhp(m);
  for (const u of ["nginx", "php8.3-fpm", "mysql"]) abreLosSuyos(m, u);
  m.nginxCargado = analizaConfiguracion(m, "root");
  if (!puertosAbiertos(m).length) throw new Error("El servidor de partida no arranca");
  return m;
}

/** Nodo de una ruta, para preparar o revisar una avería sin pasar por permisos. */
export const en = (m: Maquina, ruta: string): Nodo => resuelve(m, "root", ruta).nodo;
export function archivoEn(m: Maquina, ruta: string): Archivo {
  const n = en(m, ruta);
  if (n.tipo !== "archivo") throw new Error(`No es un archivo: ${ruta}`);
  return n;
}

/**
 * Pone al día un servidor guardado por una versión anterior del juego: añade lo que esa versión no tenía, sin tocar
 * lo que el jugador ha cambiado.
 */
export function ponAlDia(m: Maquina): Maquina {
  if (m.grupos.shadow === undefined) ponAlDia1(m);
  if (!m.disco) ponAlDia2(m);
  return m;
}
/** Segunda versión: el disco tiene un tamaño, los servicios tienen archivos abiertos y hay DNS. */
function ponAlDia2(m: Maquina): void {
  const sano = servidorSano();
  m.grupos["systemd-journal"] = 999;
  for (const r of ["/", "/usr", "/usr/bin", "/usr/sbin", "/var", "/var/lib", "/var/log"]) {
    try { const a = en(m, r), b = en(sano, r); if (a.tipo === "carpeta" && b.tipo === "carpeta") a.hijos = { ...b.hijos, ...a.hijos }; } catch { /* el jugador la había quitado */ }
  }
  try { const a = en(m, "/etc"), b = en(sano, "/etc"); if (a.tipo === "carpeta" && b.tipo === "carpeta") a.hijos["resolv.conf"] ??= b.hijos["resolv.conf"]!; } catch { /* ya no está */ }
  for (const r of ["/boot", "/tmp"]) try { const a = en(m, r), b = en(sano, r); if (a.tipo === "carpeta" && b.tipo === "carpeta") { if (b.peso) a.peso = b.peso; if (r === "/tmp" && a.modo === 0o777) a.modo = b.modo; } } catch { /* ya no está */ }
  Object.assign(m, { disco: sano.disco, dns: sano.dns, abiertos: [], borrados: [], sueltos: [] });
  for (const u of ["nginx", "php8.3-fpm", "mysql"]) if (activo(m, u)) abreLosSuyos(m, u);
}
function ponAlDia1(m: Maquina): void {
  const sano = servidorSano();
  m.grupos.shadow = 42;
  m.servicios["ssh.socket"] = sano.servicios["ssh.socket"]!;
  for (const r of ["/usr/bin", "/usr/sbin"]) {
    const a = en(m, r), b = en(sano, r);
    if (a.tipo === "carpeta" && b.tipo === "carpeta") a.hijos = { ...b.hijos, ...a.hijos };
  }
  try {
    const s = archivoEn(m, "/etc/shadow"), g = archivoEn(m, "/etc/group");
    if (s.grupo === "adm") s.grupo = "shadow";
    if (!/^shadow:/m.test(g.texto)) g.texto = g.texto.replace(/^(sudo:.*\n)/m, "$1shadow:x:42:\n");
  } catch { /* el jugador los había quitado */ }
  for (const w of Object.values(WEBS)) {
    const r = `/var/www/${w.dominio}/wp-includes`;
    try { const a = en(m, r), b = en(sano, r); if (a.tipo === "carpeta" && b.tipo === "carpeta") a.hijos["class-wp-hook.php"] = b.hijos["class-wp-hook.php"]!; } catch { /* ya no está la carpeta */ }
  }
  if (m.servicios["php8.3-fpm"]?.estado === "active") ponSocketPhp(m);
}
