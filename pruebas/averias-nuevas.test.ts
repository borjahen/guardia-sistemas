import { describe, expect, it } from "vitest";
import { juega } from "./juega";

const CIERRA = { bien: true, limpia: true, avisos: [] as string[] };
const todo = (r: { resultado: string; avisos: string[] }): string => [r.resultado, ...r.avisos].join(" ");

describe("error 502", () => {
  const L = "https://cafeteria-luz.es", PHP = "php8.3-fpm";
  it("empieza rota, y terminal, log, servicios y web cuentan lo mismo", () => {
    const t = juega("error502");
    expect(t.revisa()).toMatchObject({ bien: false });
    for (const w of ["cafeteria-luz.es", "panaderia-sol.es", "estudiomarea.es"]) expect(t.sh(`curl -I https://${w}`)).toContain("HTTP/1.1 502 Bad Gateway\nServer: nginx");
    expect(t.sh("tail -n 1 /var/log/nginx/error.log")).toMatch(/\[crit\] (\d+)#\1: \*\d+ connect\(\) to unix:\/run\/php\/php8\.3-fpm\.sock failed \(2: No such file or directory\) while connecting to upstream/);
    expect(t.sh(`systemctl status ${PHP}`)).toBe("○ php8.3-fpm.service - The PHP 8.3 FastCGI Process Manager\n     Loaded: loaded (/usr/lib/systemd/system/php8.3-fpm.service; disabled; preset: enabled)\n     Active: inactive (dead)\n       Docs: man:php-fpm8.3(8)\n");
    expect(t.sh("systemctl is-active nginx")).toBe("active\n");
    expect(t.sh("ls /run/php/")).toBe("");
    expect(t.sh("ps aux")).not.toContain("php-fpm");
    expect(t.sh(`journalctl -b -u ${PHP}`)).toContain("No entries");
  });
  it.each([
    [["sudo systemctl start php8.3-fpm", "sudo systemctl enable php8.3-fpm"]], [["sudo systemctl enable --now php8.3-fpm"]],
    [["sudo systemctl enable php8.3-fpm", "sudo reboot"]], [["sudo -i", "systemctl restart php8.3-fpm.service; systemctl enable php8.3-fpm", "exit"]],
    [["sudo service php8.3-fpm start && sudo systemctl enable php8.3-fpm"]],
  ])("camino válido: %j", (ordenes) => { const t = juega("error502", ...ordenes); expect(t.revisa()).toMatchObject(CIERRA); expect(t.pasos().slice(2)).toEqual([true, true]); });
  it("solo con start, la web vuelve pero se avisa de que caerá, y cae", () => {
    const t = juega("error502", `sudo systemctl start ${PHP}`), r = t.revisa();
    expect(r).toMatchObject({ bien: true, limpia: false });
    expect(todo(r)).toContain("volverá a caer la próxima vez que se reinicie");
    expect(t.pasos().slice(2)).toEqual([true, false]);
    t.sh("sudo reboot");
    expect(t.sh(`curl -I ${L}`)).toContain("502 Bad Gateway");
    expect(t.revisa()).toMatchObject({ bien: false });
  });
  it.each([["solo enable", "sudo systemctl enable php8.3-fpm"], ["reiniciar nginx", "sudo systemctl restart nginx"], ["reiniciar el servidor", "sudo reboot"], ["sin sudo", "systemctl start php8.3-fpm"]])("no basta con %s", (_, o) => expect(juega("error502", o).revisa()).toMatchObject({ bien: false }));
  it("arreglar PHP y dejar nginx sin arranque tampoco cierra", () => expect(todo(juega("error502", "sudo systemctl enable --now php8.3-fpm", "sudo systemctl disable nginx").revisa())).toContain("nginx está en marcha, pero no arrancará solo"));
});

describe("reiniciar el servidor", () => {
  it("sin sudo no se puede; con sudo se vuelve a entrar y lo suelto desaparece", () => {
    const t = juega("servicio", "touch /tmp/x", "cd /etc");
    expect(t.sh("reboot")).toContain("authentication required");
    t.sh("sudo reboot");
    expect(t.s.cwd).toBe("/home/admin");
    expect(t.sh("ls /tmp")).toBe("");
    expect(t.sh("uptime")).toContain("up 0 days");
    expect(t.sh("systemctl is-active nginx")).toBe("failed\n");
  });
});
