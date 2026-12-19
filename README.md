# Guardia de sistemas

Juego para PC y móvil con el que practicar administración de sistemas: Linux, redes, Windows/AD, infraestructura, Azure y seguridad. Antes de preguntar por un comando, lo explica; y tiene una terminal simulada en la que se escribe de verdad para arreglar seis averías de webs de clientes.

**Jugar: https://borjahen.github.io/guardia-sistemas/**

Es una web instalable (PWA) que funciona sin conexión después de la primera carga. El progreso se guarda solo en tu dispositivo: no hay cuentas ni servidor.

## Dos ediciones

- **Web**: la de siempre, la que se publica.
- **Claude**: el mismo juego como artefacto de Claude, en un solo HTML. Añade «Preguntar», un chat que sabe qué hay en pantalla, y guarda el progreso en la cuenta. Se genera con `npm run build:claude` en `dist-claude/guardia-de-sistemas.html`. Usa las funciones `sample`, `user` y `db` de la página; sin ellas, funciona igual.

Con «Pasar mi progreso», al pie de la sala, se lleva lo jugado de una a otra.

## Abrirlo en local

Hace falta [Node.js](https://nodejs.org) 22.12 o posterior.

```sh
npm install
npm run build
npm run preview
```

Abre http://localhost:4173. Para desarrollar, `npm run dev`.

## Comprobaciones

```sh
npm run verificar   # tipos, tests y las dos builds
npm run e2e         # recorrido en Chrome (tiene que estar instalado) sobre la build, en tamaño PC y móvil
```

El recorrido también se puede pasar sobre una dirección publicada, con la barra final: `DIRECCION=https://borjahen.github.io/guardia-sistemas/ npm run e2e`.

Con `PUBLICADA=carpeta-de-una-build-anterior npm run e2e` se comprueba además que quien tenga esa versión llega a la nueva sin perder el progreso.

## Cómo se publica

Cada cambio que llega a `main` pasa por GitHub Actions (`.github/workflows/publicar.yml`): tipos, tests y build. Solo si todo sale bien se publica en GitHub Pages. Quien ya tenga el juego abierto recibe la versión nueva sin perder el progreso.

## Cómo está organizado

- `src/contenido/`: los retos por zonas, las fichas de comandos y sus tipos. Aquí se corrigen los textos.
- `src/motor/`: progreso, repaso espaciado, rondas, subredes y desglose de comandos. No toca la página.
- `src/terminal/`: el servidor simulado (disco con permisos y tamaño, shell, servicios, nginx, PHP, DNS) y las averías, en `averias/`. Tampoco toca la página.
- `src/pantallas/`: lo que se ve y los eventos.
- `src/claude/`: lo que solo tiene la edición de Claude. La interfaz que usa, con sus límites, está en [`INTERFAZ.md`](src/claude/INTERFAZ.md). Cuelga de `__CLAUDE__`, que en la web es `false` y lo borra al compilar.
- `public/datos/`: extractos de las páginas man y ejemplos de tldr-pages.
- `pruebas/`: tests del contenido y del motor; `pruebas/e2e/`, recorrido en navegador.
- `original/`: el juego de partida, sin cambios, como referencia.

Cada reto tiene un `id` fijo (`lx1-03`) al que se asocia el progreso: no lo cambies al corregir un texto.

## Créditos y licencias de terceros

- **Ejemplos de comandos** (`tldr.json`): de [tldr-pages](https://github.com/tldr-pages/tldr) y sus colaboradores, licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es). Están adaptados: es una selección de páginas, convertida al formato del juego.
- **Extractos de manuales** (`man.json`): fragmentos breves de las páginas de manual de Ubuntu 24.04 y de la ayuda de bash. Son de los autores de cada programa y conservan su licencia, en la mayoría de los casos GPL o LGPL.
- **Fuentes**: [Chakra Petch](https://github.com/m4rc1e/Chakra-Petch), [IBM Plex Sans e IBM Plex Mono](https://github.com/IBM/plex), con SIL Open Font License 1.1.
- **Código incluido en la página**: [php-parser](https://github.com/glayzzle/php-parser) (BSD de 3 cláusulas) y [Workbox](https://github.com/GoogleChrome/workbox) (MIT).

Los detalles y los textos de las licencias están en [`public/licencias/`](public/licencias/LEEME.txt) y se publican con el juego.

Guardia de sistemas es un proyecto personal, sin relación con Ubuntu, Microsoft, WordPress, nginx ni los demás productos que menciona. Los servidores, webs y datos de las averías son inventados.
