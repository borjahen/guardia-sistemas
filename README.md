# Guardia de sistemas

Juego para PC y móvil con el que practicar administración de sistemas: Linux, redes, Windows/AD, infraestructura, Azure y seguridad. Es una web instalable (PWA) que funciona sin conexión después de la primera carga. El progreso se guarda en el dispositivo.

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
npm run verificar   # tipos, tests y build
npm run e2e         # recorrido en Chrome (tiene que estar instalado) sobre la build, en tamaño PC y móvil
```

## Cómo está organizado

- `src/contenido/`: los retos por zonas, las fichas de comandos y sus tipos. Aquí se corrigen los textos.
- `src/motor/`: progreso, repaso espaciado, rondas, subredes y desglose de comandos. No toca la página.
- `src/terminal/`: el servidor simulado (disco con permisos, shell, servicios, nginx, PHP) y las averías, en `averias/`. Tampoco toca la página.
- `src/pantallas/`: lo que se ve y los eventos.
- `public/datos/`: extractos de las páginas man y ejemplos de tldr-pages.
- `pruebas/`: tests del contenido y del motor; `pruebas/e2e/`, recorrido en navegador.
- `original/`: el juego de partida, sin cambios, como referencia.

Cada reto tiene un `id` fijo (`lx1-03`) al que se asocia el progreso: no lo cambies al corregir un texto.

## Licencias de terceros

- Los ejemplos de `tldr.json` son de [tldr-pages](https://github.com/tldr-pages/tldr), licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.es), adaptados al formato del juego.
- Fuentes Chakra Petch, IBM Plex Sans e IBM Plex Mono: SIL Open Font License 1.1.
