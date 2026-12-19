# Lo que el juego usa de la página de Claude

Resumen de la documentación de los artefactos (contrato 0.2.111, leída el 19 de diciembre de 2026), solo de lo que usa la edición de Claude. La versión completa la da la herramienta de artefactos de Claude: `describe_capabilities` con `sample`, `user` o `db`. Si cambia el contrato, revisa esto, `permisos.ts` y el `window.claude` simulado de `pruebas/e2e/claude.spec.ts`.

El artefacto declara `{"sample": {}, "user": {}, "db": {}}`.

## `claude.use(nombre)`

Da la función, o `null` si esta vista no la tiene. `null` puede tardar más de 60 segundos. No pide permiso: eso pasa en la primera llamada.

## `sample(texto, opciones)`

Da `{ text, truncated, modelTierApplied }`. Gasta del plan de quien juega. Cada llamada es independiente: Claude solo ve `texto`.

| Opción | Uso en el juego |
|---|---|
| `modelTier` | `"default"` |
| `cache` | `false`. Si no, repetir la misma consulta en 5 minutos devuelve la misma respuesta |
| `signal` | Un `AbortController` por llamada. Al abortar, Claude deja de escribir |
| `onText({ text, delta })` | `text` es toda la respuesta hasta ahora: se asigna, no se suma |

- **Tamaño:** 256 KiB de texto como mucho. El juego manda unos 20.000 caracteres como máximo.
- **Tiempo:** la primera palabra tarda de 5 a 60 segundos, hasta 2 minutos. La plataforma corta sola a los 5 minutos. La documentación pide no poner un límite propio, porque también contaría lo que se tarda en leer la ventana de permiso, y la página no puede saber si está abierta. Por eso `llamada.ts` solo avisa, y solo después de que Claude haya contestado una vez.
- **`truncated`:** la respuesta se quedó a medias. El juego ofrece «Que siga».

Los errores llegan como `{ code, message, text?, reason? }`. `text` es lo que ya había llegado y se puede dejar a la vista. Nunca se reintenta solo.

| Código | Qué pasa | Qué hace el juego |
|---|---|---|
| `cancelled` | La ha parado la página | Conserva lo que hubiera llegado, o devuelve la pregunta al cuadro |
| `not_granted` | Permiso denegado para toda la visita | Explica cómo activarlo y no deja enviar más |
| `sampling_disabled`, `not_declared`, `capability_disabled`, `capability_removed` | No disponible | Lo dice y quita el botón |
| `rate_limited` | Demasiadas seguidas, o límite del plan si `reason` es `"usage_limit"` | Lo dice y devuelve la pregunta al cuadro |
| `session_expired` | Hay que iniciar sesión | Lo dice |
| `refused` | Claude se niega, quizá a mitad | Retira lo escrito |
| `empty_completion` | Sin texto. Repetir igual no sirve | Pide algo más concreto |
| `prompt_too_large`, `invalid_request`, `transform_error`, `queue_overflow` | Consulta mal hecha o demasiadas a la vez | Lo dice, sin «Reintentar» |
| `upstream_error` y los que no se conozcan | Fallo pasajero | «Reintentar», o «Que siga» si había llegado algo |

`images_unavailable`, `tools_unavailable`, `image_rejected` e `invalid_json` son de funciones que el juego no usa.

## `user.id()`

Un identificador opaco, o `null`. No falla nunca. No se enseña ni se interpreta. Necesita que `user` esté declarada.

## `db`

Documentos JSON en rutas con un número par de partes. El juego usa uno: `data/users/<id>/guardia-terminal`. Lo que cuelga de `data/users/<id>/` solo lo lee y escribe esa persona, ni siquiera el dueño del artefacto; es la norma de serie y no hay que declararla. El juego original usa `…/progreso`.

- `doc(ruta).set(objeto)` sustituye el documento entero. Gana el último que escribe. Una escritura cada vez y solo si hay cambios.
- `doc(ruta).onSnapshot(bien, mal)` avisa al empezar y con cada cambio, también de otros dispositivos. `exists` es un valor, no una función, y lo que da `data()` no se puede modificar.
- `metadata.fromCache`: puede ser viejo; no se escribe hasta tener uno confirmado. `metadata.hasPendingWrites`: es lo que acaba de escribir esta página, sin confirmar.
- Sin conexión puede no llegar nada, ni un error. Se avisa a los 10 segundos y se sigue escuchando.
- Si llega a `mal`, esa escucha ha terminado.

**Límites:** 256 KiB por documento, 32 niveles, 25.000 documentos y 100 MB por artefacto.

| Código | Qué hace el juego |
|---|---|
| `unavailable` y los que no se conozcan | Reintenta a los 3, 15 y 60 segundos, aproximadamente |
| `resource_exhausted` | Reintenta a los 30 segundos, 2 minutos y 5 minutos |
| `quota_exceeded` | No cabe más: lo dice y sigue en el dispositivo |
| `invalid_argument`, `transform_error`, `not_granted`, `revoked`, `capability_disabled`, `capability_removed` | No insiste: sigue en el dispositivo |

Cuando se acaban los reintentos, se vuelve a probar al seguir jugando, sin adelantar la espera.

### Qué se guarda

- `{ v: 1, aparato, datos }`: el progreso en claro, hasta 180.000 bytes.
- `{ v: 2, aparato, codigo }`: lo mismo comprimido, con el formato de «Pasar mi progreso», cuando pasa de ahí.

Si ni comprimido cabe, no se recorta nada: se dice y sigue en el dispositivo. Un documento con una forma desconocida no se pisa. Si cambias el formato, usa otro número en `v` y sigue leyendo los anteriores.

Los tamaños se ven con `TAMANOS=1 npx vitest run pruebas/claude.test.ts`.
