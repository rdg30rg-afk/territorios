# Mapa del hermano: «Dónde estoy» y nombres de calles (5 de diciembre de 2026)

Rama: `worktree-agent-a5c502e2420ff5f5a`. Responde a las quejas «no sé dónde estoy» y «no puedo ver los nombres de las calles» (`01-como-funciona-hoy.md` puntos 2 y 3; `02-otras-apps-y-buenas-practicas.md` ideas 1 a 4; problemas de ubicación y calles de `05-ronda-antes-A/B/C/D.md`). No toca el trazo de las cuadras ni la barra de marcado.

## Qué se hizo

### A) «Dónde estoy»

| Pieza | Archivo | Qué hace |
|---|---|---|
| Lógica pura | `src/lib/ubicacion.ts` | Estados (`apagada → buscando → ubicada / negada / sin-senal / no-disponible / pausada`), `watchPosition` + `clearWatch`, espera máxima de 20 s, pausa en segundo plano, distancia al territorio, palabras de cada estado, textos de permiso para iPhone y Android. Sin Leaflet, sin React, sin `import.meta`. |
| Gancho | `src/lib/useDondeEstoy.tsx` | Pone el botón como control de Leaflet (arriba a la derecha) con un portal de React, dibuja el punto y el círculo de precisión en un panel propio (`dondeEstoy`, z 640, `pointer-events: none`, `interactive: false`) y decide cómo mover el mapa. |
| Lo que se ve | `src/components/DondeEstoyPanel.tsx`, `src/styles/donde-estoy.css` | Botón «Dónde estoy» (56 px, ícono + palabra), cartel de estado `role="status"` con signo + texto, botón «Volver al territorio». |

Cómo se engancha (3 líneas por mapa): `const u = useDondeEstoy({ activo, formas })`, `u.conectar(m)` al crear el mapa y `{u.control}` en el JSX.

- **Mapa de la pestaña:** `activo: vista === 'territorio' && !hoja && !informe` (el GPS se corta al cambiar de pestaña o al abrir el mapa grande o el informe).
- **Mapa de pantalla completa (`HojaMapa`):** activo mientras está abierto; se corta al cerrarlo (desmontaje).
- **Mapa del conductor (`SalidaCoverageForm`):** `activo: editing`, `fijo: true`. Como ese mapa no se arrastra, en vez de centrar encuadra territorio + punto si el punto no se ve. Ese mapa se rearma a cada toque (problema 1 de la ronda C, del otro programador): `conectar` se vuelve a llamar y el punto pasa al mapa nuevo sin cortar el GPS.

Comportamiento:

- **Permiso solo al tocar.** Nada pide ubicación al cargar ni al abrir un mapa (U4). Al volver de segundo plano se retoma solo si `navigator.permissions` dice `granted`; si no, queda «Ubicación en pausa — Tocá «Dónde estoy» para volver a verte», sin que aparezca el cartel del sistema.
- **`watchPosition`** con `{ enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }` (las del editor, `editor-manzanas.html:4088`). `clearWatch` al cerrar el mapa, al dejar de estar activo, al pasar a segundo plano y al negar el permiso. Nunca dos seguimientos a la vez.
- **Estados con palabras** (U11): «Buscando tu ubicación…», «Estás acá (±8 m)», «Señal de GPS débil (±80 m)» (más de 50 m; agrega «el punto puede estar corrido una cuadra»), «Estás a 350 m del territorio» + «Volver al territorio», «No tenemos permiso: activalo en Ajustes» + pasos distintos para iPhone (Ajustes > Privacidad y seguridad > Localización; «Sitios web de Safari» > «Al usar la app») y Android (Ajustes > Ubicación; Ajustes > Aplicaciones > Chrome > Permisos > Ubicación), «No encontramos señal de GPS» (a los 20 s o error 2/3). En negado y sin señal el botón dice «Reintentar».
- **Fuera:** «fuera» es más de 40 m de la manzana más cercana **y** más que el error de la lectura (con ±80 m, 60 m afuera sigue siendo «señal débil», no «fuera»). Distancia redondeada a 10 m; desde 1 km, «1,2 km».
- **Primer toque:** centra en vos (zoom ≥ 17). Si estás fuera, encuadra juntos el territorio y el punto (G6/G7: el territorio nunca se pierde). Las lecturas siguientes solo mueven el punto: el dedo manda (U9). Tocar de nuevo «Dónde estoy» vuelve a vos.
- **Punto:** 20 px de diámetro, azul `#1a66d9` con 3 px de borde blanco (U5), y círculo con el radio real en metros (U6 lo da Leaflet: `L.circle` con `radius` en metros). No toma toques (B14): tocar sobre el punto marca la manzana de abajo. Tocar el control no llega al mapa (`disableClickPropagation` y `pointerdown` frenado, para no empezar el dibujo del conductor).
- **Privacidad:** ninguna coordenada va a la consola, a `reportarError` ni a la base. No se agregó ninguna llamada a Supabase.

### B) Nombres de calles

**Decisión: teselas vectoriales de MapTiler con la misma clave, dibujadas por MapLibre en un panel de Leaflet.**

- MapTiler no tiene en su catálogo un mapa raster de «solo etiquetas» (su documentación y su SDK listan variantes de Toner como `lines`, `lite` y `background`, ninguna de etiquetas). No pude probar IDs con la clave sin imprimirla, así que no lo di por existente.
- Carto `light_only_labels` hoy pide clave propia y sin ella sirve las teselas con marca de agua («API key required»), según el README de `CartoDB/basemap-styles`. Descartado como respaldo sin clave.
- Las teselas vectoriales (`https://api.maptiler.com/tiles/v3/{z}/{x}/{y}.pbf`) y las letras (`/fonts/{fontstack}/{range}.pbf`) vienen en el plan de MapTiler con la misma clave, son los mismos datos de OpenStreetMap del fondo y llevan el mismo crédito «MapTiler · OpenStreetMap» que ya está en el mapa. `maplibre-gl` ya era dependencia.

| Pieza | Archivo | Qué hace |
|---|---|---|
| Lógica pura | `src/lib/nombresCalles.ts` | Estilo de MapLibre con **una sola capa** `symbol` sobre `transportation_name` (sin vías de tren): letra `Noto Sans Bold` de 16 px × escalón de «Letra» (16 / 18,4 / 20,8), color `#1b1f24`, halo blanco de 3 px (máximo ¼ de la letra), a lo largo de la calle. URLs para guardar sin señal, reparto del tope, cálculo de contraste WCAG. |
| Pegado a Leaflet | `src/lib/capaNombresCalles.ts` | Panel `nombresCalles` en z 520 (encima de los rellenos, `overlayPane` 400, y del panel propio de las cuadras, 450; debajo de las letras de manzana, 600, y del punto azul, 640), `pointer-events: none`. Un mapa de MapLibre sin toques ni controles que salta al mismo centro y zoom (zoom − 1, por las teselas de 512) en cada `move`/`zoom`/`viewreset`/`resize`. MapLibre se carga con `import()` (chunk aparte, entra en la precarga del service worker). |
| Clave | `src/lib/fondoMapa.ts` | `NOMBRES_DE_CALLES`: plantillas con la misma `VITE_MAPTILER_KEY`; `null` sin clave. |

- Va en los cuatro mapas de Leaflet de `PredicacionPage` (por su `ponerFondo`: pestaña, mapa chico, pantalla completa, historia) y en el del conductor.
- **Respaldo:** sin clave, sin WebGL, si MapLibre no carga o con 6 errores de tesela o letra seguidos (cuota agotada, sin señal y sin caché) la capa se saca sola y queda el mapa de hoy con los nombres del fondo. Sin clave el fondo es OSM, que ya trae nombres oscuros.
- **Sin señal:** `useMapaSinSenal` ahora guarda primero las letras (`0-255`, todo el castellano) y las teselas vectoriales de los zooms 13 y 14 del territorio (tope 16; para el recuadro aproximado del territorio 14, 1 archivo de letras + 3 teselas) y después el fondo, **dentro del mismo tope de 400** (`repartirTope`). La clave de precarga cambia (`maptiler+nombres`), así que se vuelve a guardar una vez. La ruta del service worker ya aceptaba cualquier path de `api.maptiler.com` (el test ya probaba un `.pbf`): no cambió.

### Contraste medido (cálculo WCAG con los colores reales, `tests/nombres-calles.test.mjs`)

Fondo de calle supuesto `#eeeeee` (gris claro de `dataviz-light`); rellenos de `pinta()` multiplicados encima.

| Contra qué | Hoy (ronda B, medido en captura) | Nombre nuevo |
|---|---|---|
| Halo propio | — | **16,6:1** |
| Calle libre | 1,4:1 | 14,3:1 (sin contar el halo) |
| Sin recorrer (0,75) | — | 12,3:1 |
| Empezada (0,9) | 3,3–3,9:1 | 10,8:1 |
| Completa (0,9) | — | 9,7:1 |
| No accesible / revisitar (0,85) | — | 9,8 / 10,1:1 |
| Manzanas de hoy (0,8) | — | 11,1:1 |

El punto azul queda entre 3,1:1 (sobre «completa») y 3,9:1 contra los rellenos actuales, más el borde blanco; el botón (blanco sobre azul) da 5,3:1. Todo esto es cálculo: **falta medirlo en una captura y al sol** (N3).

### Propuesta de relleno (para quien lleva el trazo)

Con los nombres encima, el relleno ya no tapa calles. Igual conviene bajarlo, porque los nombres del fondo (grises, abajo) y la calle misma se siguen viendo a través:

- **Relleno 0,35 para todos los estados** (o 0,25 para «sin recorrer»), con el estado cargado en el borde y en la letra (regla 3 ya cumplida por la trama y los signos ↻/✕). Con 0,35 el punto azul sube a 3,9–4,3:1 y el nombre a 12,2–13,3:1; un gris de fondo típico (`#8a8a8a`) pasa de 2,0–2,6:1 a 2,6–2,8:1.
- Mantener `multiply`.

## Tests

- `tests/ubicacion.test.mjs` (16): estados con `navigator.geolocation` falso (el del plan), U4, B1, B2, U10, segundo plano con y sin permiso, distancia (0 adentro, 400 m al norte ± 4 m, 15 m al este), anillos desde GeoJSON, clases, palabras de cada estado, iPhone vs Android, redondeos, encuadre.
- `tests/nombres-calles.test.mjs` (9): plantillas con la misma clave y host, estilo de una capa (≥ 16 px, halo ≤ ¼), escalones de letra, zoom −1, panel entre 450 y 600, URLs sin señal dentro del tope, ruta del service worker, contraste N3 y U5, fórmula WCAG.
- `tests/donde-estoy-reglas.test.mjs` (7): letra ≥ 16 px con pasos 1/1,15/1,3 en `donde-estoy.css`, toques ≥ 56 px, palabra + `role="status"`, panel propio sin `clearLayers`, `watchPosition` solo en `ubicacion.ts` y con `clearWatch`, sin consola/reportes/base, los tres mapas enganchados.
- `tests/salida-coverage-form.test.mjs`: el simulacro de `require` ahora devuelve dos dobles (`useDondeEstoy`, `ponerNombresDeCalles`); el formulario se sigue probando igual.
- Los tests que fijan `dataviz-light` y las URLs del fondo **no cambiaron porque el fondo no cambió**: los nombres van en una capa aparte.

Resultado: `LC_ALL=en_US.UTF-8 npm test` 751 de 751; `npx tsc -p tsconfig.app.json --noEmit` sin errores; `npx oxlint src` sin avisos nuevos; `npm run build` bien (MapLibre en su propio chunk, precargado por el service worker).

## Lo que no se pudo verificar acá (va al teléfono real)

No levanté la app ni abrí un navegador (prohibido en esta tarea). Todo lo de pantalla está sin ver:

1. **Que la capa de nombres aparezca** con la clave de producción: que el plan de MapTiler sirva `tiles/v3` y `fonts/Noto Sans Bold` (si la fuente no existe, la capa se saca sola a los 6 errores y queda como hoy). Mirar N1, N2, N4, N5 y N6 en E-todo, E-17 y E-18.
2. **Que no se vean nombres dobles:** los grises del fondo siguen abajo; el nombre nuevo debería taparlos, pero pueden quedar corridos. Si molesta, la salida es un estilo de fondo sin etiquetas (un mapa propio en la cuenta de MapTiler).
3. **Que la capa siga al dedo** sin desfase al arrastrar, con zoom fraccionario y al girar el teléfono (B6); y el consumo en un Android viejo (un contexto WebGL por mapa).
4. **Sin señal:** que MapLibre lea las teselas vectoriales de la caché del service worker (su worker interno puede no pasar por el service worker en algún navegador). Si no, la capa se saca y queda el fondo.
5. **Permiso en el iPhone con la PWA instalada:** si se vuelve a preguntar cada vez, que el texto de Ajustes sea el correcto en iOS 18 / 26 (está escrito de memoria y de foros, sin verificar), y Android con Chrome instalado.
6. **Precisión real** en San Juan (cuántos ±m da en la vereda) y si el umbral de 50 m para «señal débil» y de 40 m para «fuera» sirven en la calle del borde.
7. **Lugar del botón:** arriba a la derecha, lejos del + y −; en el mapa de la pestaña (340 px) y en el del conductor (280 px), ver que el cartel de permiso negado entre sin tapar todo, también con «Muy grande» (B7).
8. En el mapa del conductor el encuadre que hace «Dónde estoy» se pierde la próxima vez que el mapa se rearma (cada toque): el punto queda, el encuadre no. Se arregla solo cuando ese mapa deje de rearmarse.
