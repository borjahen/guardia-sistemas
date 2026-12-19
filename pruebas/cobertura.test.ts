import { describe, expect, it } from "vitest";
import { redes } from "../src/contenido/zonas/redes";
import { seguridad } from "../src/contenido/zonas/seguridad";
import { comandosDeReto, explicacion } from "../src/motor/ensenanza";

/**
 * Qué parte de la tarjeta responde a cada reto de Redes y Seguridad. Revisado a mano: cada trozo tiene que bastar,
 * con lo demás de la tarjeta, para contestar sin haberlo estudiado antes. Los retos de escribir un comando se
 * apoyan en la explicación de ese comando.
 */
const CUBRE: Record<string, string[]> = {
  "rd1-01": ["Son privadas las que empiezan por 10."], "rd1-02": ["nadie le ha dado IP y se ha puesto una él solo"],
  "rd1-03": ["El switch une los equipos de una red; el router, unas redes con otras", "Punto de acceso", "Cortafuegos", "ONT"],
  "rd1-04": ["Puerta de enlace\n         192.168.1.1    el router de salida"], "rd1-05": ["La MAC viene de fábrica en su tarjeta de red y solo se usa dentro de la red local"],
  "rd1-06": ["pregunta qué MAC tiene una IP"], "rd1-07": ["IPv6, 128"], "rd1-08": ["127.0.0.1 es siempre el propio equipo"],
  "rd2-01": ["7 Aplicación", "4 Transporte", "3 Red", "2 Enlace", "1 Física", "Las capas 5 (sesión) y 6 (presentación)"],
  "rd2-02": ["el cable (capa 1), la IP (capa 3), el puerto (capa 4) o WordPress (capa 7)", "2 Enlace       por la MAC, hasta el router"],
  "rd2-03": ["TCP se asegura de que todo llega y en orden", "UDP envía sin comprobar"], "rd2-04": ["SYN, SYN-ACK, ACK"], "rd2-05": ["es lo que usa ping"], "rd2-06": ["en TCP/IP van dentro de «aplicación»"],
  "rd3-01": ["22 SSH      53 DNS     80 HTTP   443 HTTPS", "3389 RDP"], "rd3-02": ["25 SMTP     67 y 68 DHCP", "88 Kerberos    389 LDAP", "445 SMB"],
  "rd3-03": ["123 NTP", "161 SNMP    1433 SQL Server   3306 MySQL", "5985 y 5986 WinRM"],
  "rd3-04": ["pasa a TCP si la respuesta es grande o en una transferencia de zona", "copiar todos los registros de un dominio"], "rd3-05": ["636 LDAPS"], "rd3-06": ["no deben estar abiertos a todo Internet", "Bastión", "túnel cifrado para entrar en una red desde fuera"],
  "rd4-01": ["/24 es 255.255.255.0"], "rd4-02": ["255.255.255.192"], "rd4-03": ["1. Bits para equipos:  32 − 26 = 6", "64 − 2 = 62"], "rd4-04": ["1. Bits para equipos:  32 − 26 = 6", "64 − 2 = 62"], "rd4-05": ["64 − 2 = 62"], "rd4-06": ["la última, la de difusión"],
  "rd5-01": ["Discover", "Offer", "Request", "Acknowledge"], "rd5-02": ["nombre a IPv4 y a IPv6", "alias de otro nombre", "servidor de correo del dominio", "al revés: de IP a nombre"],
  "rd5-03": ["el SPF dice quién puede enviar correo", "quién manda en la zona y sus datos", "dónde está un servicio"], "rd5-04": ["con ella se reserva una IP"], "rd5-05": ["la máscara, la puerta de enlace y los DNS"],
  "rd5-06": ["Si por IP se llega y por nombre no, sospecha del DNS"], "rd5-07": ["El TTL de un registro son los segundos que otros pueden guardarlo"],
  "rd6-01": ["La VLAN separa redes que comparten aparatos"], "rd6-02": ["Troncal (trunk)"], "rd6-03": ["si no hay un router, o un switch que haga de router, en medio"], "rd6-04": ["cambia la IP privada por la pública al salir"],
  "rd6-05": ["de una persona a la oficina (acceso remoto) o de una oficina a otra (sitio a sitio)"], "rd6-06": ["Lo normal es denegar todo y permitir solo lo necesario"], "rd6-07": ["el cortafuegos recuerda las conexiones"], "rd6-08": ["se lee de arriba abajo y suele valer la primera regla que coincide"], "rd6-09": ["red aparte para lo que se publica en Internet"],
  "rd7-08": ["1 ipconfig /all", "si solo falla un equipo, mira cerca de él (cable, wifi, configuración)", "4 nslookup"],
  "sec1-01": ["Doble factor es pedir dos clases distintas"], "sec1-02": ["llaves que solo funcionan en la web verdadera", "Windows Hello para empresas", "engaño por correo o web falsa"], "sec1-03": ["mínimo privilegio"],
  "sec1-04": ["comprobar cada acceso, dar lo justo y trabajar como si ya hubiera alguien dentro"], "sec1-05": ["largas, que no estén en listas de robadas y que no se cambien sin motivo"], "sec1-06": ["pone a cada PC una contraseña distinta de administrador local"], "sec1-07": ["dar permisos de administrador solo durante un rato"],
  "sec2-01": ["Phishing", "Ransomware", "Fuerza bruta: una cuenta", "Password spraying: muchas cuentas", "DDoS"], "sec2-02": ["Hombre en el medio", "Inyección SQL", "Escalada de privilegios", "Ingeniería social"], "sec2-03": ["cada cuenta solo falla una vez y no llega a bloquearse"],
  "sec2-04": ["las prisas que mete, el remitente y adónde lleva de verdad el enlace"], "sec2-05": ["entran con una contraseña robada, engañando a alguien o por un programa sin actualizar"], "sec2-06": ["fallo que todavía no tiene parche"],
  "sec3-01": ["22 solo con clave", "PermitRootLogin y PasswordAuthentication"], "sec3-06": ["la aprovechó el ataque WannaCry"], "sec3-07": ["primero a un grupo de prueba"], "sec3-08": ["guías gratuitas de configuración segura"], "sec3-09": ["cifra el disco"],
  "sec4-01": ["Con una sola clave para todo se habla de cifrado simétrico; con una pareja, pública y privada, de asimétrico"], "sec4-02": ["un resumen que no tiene vuelta atrás", "WordPress no guarda tu contraseña, sino su hash"], "sec4-03": ["¿Demostrar que lo firmó ella?", "Clave privada   no sale nunca de su equipo"],
  "sec4-04": ["Lo que se cifra con la pública\nsolo se abre con la privada."], "sec4-05": ["no que la web sea honrada"], "sec4-06": ["confidencialidad (solo lo lee quien debe), integridad (nadie lo cambia sin que se note) y disponibilidad (está cuando hace falta)"],
  "sec5-01": ["Preparación", "Identificación", "Contención", "Erradicación", "Recuperación", "Lecciones"], "sec5-02": ["se le quita la red, pero sin apagarlo"], "sec5-03": ["junta los registros de muchos equipos"], "sec5-04": ["SIEM", "EDR", "SOC", "IDS e IPS"],
  "sec5-05": ["Apunta la hora de cada cosa desde el principio"], "sec5-06": ["entrada correcta, entrada fallida y cuenta bloqueada"], "sec5-07": ["te tocará a ti, que llevas los sistemas"],
  "sec6-01": ["cambiarla, cerrar sus sesiones y mirar qué tocaron", "desde dónde entraron", "qué reglas nuevas hay en su correo", "Al acabar, apúntalo y avisa a los demás"],
  "sec6-02": ["qué cuenta prueban\n   y desde qué IP", "PermitRootLogin no", "sshd -t", "no cierres tu sesión hasta comprobar desde otra", "fail2ban"],
};
const texto = (k: string): string => { const e = explicacion(k)!; return [e.titulo, e.hace, e.trabajo, ...e.ejemplo.flat(), e.mirar, ...(e.siglas ?? []).map(([s, t]) => `${s}: ${t}`)].join("\n").toLowerCase(); };

describe("las tarjetas de Redes y Seguridad explican lo que preguntan sus retos", () => {
  for (const l of [...redes.lecciones, ...seguridad.lecciones]) it.each(l.retos.map((r) => [r.id, r] as const))("%s", (id, r) => {
    expect(comandosDeReto(r)).toContain(`concepto:${l.id}`);
    if (r.tipo === "comando") { const c = comandosDeReto(r).filter((k) => !k.startsWith("concepto:")); expect(c.length).toBeGreaterThan(0); for (const k of c) expect(explicacion(k), k).not.toBeNull(); return; }
    expect(CUBRE[id], `${id} no tiene su parte de la tarjeta`).toBeDefined();
    for (const t of CUBRE[id]!) expect(texto(`concepto:${l.id}`)).toContain(t.toLowerCase());
  });
  it("no sobra ninguna referencia", () => { const ids = [...redes.lecciones, ...seguridad.lecciones].flatMap((l) => l.retos.map((r) => r.id)); expect(Object.keys(CUBRE).filter((k) => !ids.includes(k))).toEqual([]); });
});
