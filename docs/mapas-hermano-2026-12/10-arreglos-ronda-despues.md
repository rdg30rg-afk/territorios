# 10 · Arreglos de la ronda «después»

Rama `mapas-hermano-integracion`. Fuente: `09-ronda-despues-{A,B,C,D}.md` (están en
la copia principal del repo) y `04-plan-de-pruebas.md`. Un commit por grupo, con
test cada uno. Reglas que se respetan en todo: letra ≥16 px, toque ≥56 px, nunca
solo color.

Verificación final: `LC_ALL=en_US.UTF-8 npm test` da **909 pasan, 0 fallan**.
`tsc -p tsconfig.app.json` queda limpio. `oxlint src` da 0 errores y 2 avisos
`only-export-components` en PredicacionPage, que ya estaban antes. `npm run build`
termina bien y el trabajador de MapLibre queda en `dist/assets` y en el precache.

No se usó el navegador porque la sesión del panel estaba en `/login`. Por eso
todo lo visual se comprobó con reglas del código y con lógica pura, no mirando la
pantalla. Lo que conviene volver a mirar en la próxima ronda está marcado con
**Mirar**.

---

## 1 · «No pudimos comprobar tu acceso» (`6ce3eab`)

- **Problema:** con la señal lenta, al volver a la app aparecía la pantalla de
  error de acceso y el hermano perdía el mapa.
- **Causa:** en `AuthContext`, cualquier fallo al volver a comprobar la sesión
  (el plazo de `expire`, el `catch` de la hidratación o un error de
  `getSession`) ponía `authError`. Pasaba también cuando el usuario ya estaba
  verificado y la sesión era la misma. `AuthGuard` entonces reemplazaba toda la
  pantalla.
- **Arreglo:** si ya hay un usuario verificado con la misma identidad y una
  sesión anterior, el fallo cuenta como **transitorio** (`transientFailure`). La
  app no corta el acceso: vuelve a intentar en silencio, a los 5 s y después
  duplicando la espera hasta 60 s. Mientras tanto muestra un aviso suave arriba
  (`AvisoAccesoLento`): «La conexión está lenta. Seguimos comprobando tu
  acceso; podés seguir usando la app.». Cuando la comprobación sale bien, el
  aviso y la cuenta se borran. El primer ingreso, sin usuario verificado, sigue
  mostrando el error como antes.
- **Test:** `tests/auth-refresh.test.mjs`. Se reescribió el test viejo que
  fijaba «un error cierra el acceso». Se agregaron tres tests: un fallo
  transitorio mantiene al usuario y muestra el aviso, los reintentos esperan
  cada vez más, y el éxito limpia el aviso.

## 2 · Los controles del mapa dejaban pasar el toque (`696c71f`)

- **Problema:** tocar «Volver al territorio», + o −, o «Dónde estoy» marcaba la
  manzana que quedaba debajo del botón (C, gravedad 4).
- **Causa:** el botón desaparece o el mapa se mueve en el mismo toque, y el
  `click` que llega después (o el segundo toque del dedo) cae sobre el mapa.
  Además, Leaflet solo bloquea sus propios controles.
- **Arreglo:** se agregó `src/lib/blindajeToques.ts`. Un escuchador en captura,
  para todo el documento, registra cualquier toque sobre un control (selector
  `SELECTOR_CONTROLES`). El mapa no marca si el toque cae dentro de un control
  ni durante los 400 ms siguientes. Los tres mapas que marcan (pestaña, grande y
  conductor) usan `alTocarElMapa(mapa, fn)` en lugar de `mapa.on('click')`.
- **Test:** `tests/blindaje-toques.test.mjs`, con un reloj falso, toques sobre
  controles y toques que pasan. También se actualizaron
  `tests/salida-coverage-form.test.mjs` (el mock del harness) y
  `tests/predicacion-informe-contract.test.mjs` (la regex).

## 3 · Trabajador de MapLibre 404 y plan B del contraste (`46100c4`)

- **Problema:** en desarrollo, los nombres de calles no cargaban y aparecía un
  404 de `maplibre-gl-worker.mjs`. A midió que el contraste caía de 3,7 a 1,4:1.
- **Causa:** MapLibre 6.3 busca su trabajador con `import.meta.url`. Desde
  `.vite/deps` esa dirección no existe. Al pedirlo con `?worker&url`, Vite 8 lo
  rechazaba porque `node_modules` es un enlace simbólico que apunta fuera de
  `server.fs.allow`.
- **Arreglo:** `capaNombresCalles.ts` importa el trabajador con `?worker&url` y
  llama a `setWorkerUrl` antes de crear el mapa. `vite.config.ts` suma las
  carpetas reales (con `realpathSync`) a `fs.allow`. Como plan B, si la capa no
  dispara `load` en `ESPERA_CARGA_NOMBRES_MS` (20 s), se saca sola y quedan las
  teselas de siempre.
- **Contraste, nota honesta:** el relleno no cambió. Sigue siendo 0,9 o 0,75 al
  mirar y 0,41 al marcar. El 1,4:1 coincide con lo que se midió en la ronda
  «antes» durante el primer segundo de carga (1,39:1). Lo más probable es que A
  midiera teselas estiradas mientras cargaban, no un cambio de estilo.
  **Mirar:** volver a medir con el mapa ya cargado.
- **Test:** en `tests/nombres-calles.test.mjs`, que se use `setWorkerUrl` con
  `?worker&url`, que exista el vigía de 20 s y que `fs.allow` esté puesto. El
  build también lo prueba: deja `maplibre-gl-worker-*.js` en `dist/assets`.

## 4 · «¿la d o la e?» en la barra, y la duda la decide la línea (`63b6046`)

- **Problema:** la pregunta salía como aviso sobre el mapa y tapaba las
  manzanas. Además, un toque encima de la línea pintada preguntaba igual.
- **Causa:** `toqueCuadra` solo miraba la distancia a los bordes de las
  manzanas. No tenía en cuenta la cuadra pintada más cercana al toque.
- **Arreglo:** dentro de la franja dudosa, si la línea pintada de una cuadra
  queda al menos `MARGEN_LINEA_PX` (3 px) más cerca que la otra, gana esa y la
  app no pregunta. Si la duda sigue, la pregunta («¿Qué manzana querés marcar:
  la d o la e?») aparece **arriba, dentro de la barra**, con un botón de 56 px
  por opción, con icono y palabra («Manzana d»). Funciona igual en la pestaña,
  en el mapa grande y en el del conductor. La duda se borra con el siguiente
  toque o al salir de marcar.
- **Test:** `tests/toque-cuadra.test.mjs`, con las reglas nuevas y toques sobre
  la línea en z16 y z17. También se actualizaron
  `tests/salida-coverage-form.test.mjs` (la pregunta en la barra) y
  `tests/vista-hermano-calle.test.mjs`.

## 5 · Barra más baja: al menos 300 px de mapa (`f545045`)

- **Problema:** con letra grande, la barra y los avisos dejaban menos de 300 px
  de mapa.
- **Arreglo:** se redujeron los espacios y rellenos de la barra a 8 px. El aviso
  de la marca va **dentro** de la barra, como una línea compacta. Mientras se ve
  un aviso, el contador se esconde (`:has`) y el «Deshacer» repetido del aviso
  no se muestra, porque la barra ya tiene uno. Con «Grande» y «Muy grande» las
  opciones van en fila. En `HojaMapa`, cuando se está marcando ahí
  (`marcandoAca`), los avisos van a la barra y no sobre el mapa.
- **Mirar:** la altura se calculó razonando sobre la CSS, no se midió en el
  navegador. Hay que medirla a 375 px con «Muy grande».
- **Test:** en `tests/marcado-facil-reglas.test.mjs`, que el aviso vaya en la
  barra, el contador oculto, los espacios de 8 px y la fila en los tamaños
  grandes.

## 6 · Un doble toque no cae en «Deshacer» (`df1ea40`)

- **Problema:** el segundo toque de un doble toque caía en «Deshacer» y borraba
  la marca recién puesta (B).
- **Arreglo:** `alTocarElMapa` registra cada marca. Los «Deshacer» de la barra y
  del aviso van envueltos en `deshacerBlindado`, que no hace nada durante los
  400 ms siguientes a la marca.
- **Test:** `tests/blindaje-toques.test.mjs`. Prueba que un «Deshacer» justo
  después de marcar no hace nada, que después de 400 ms sí funciona, y que los
  dos botones están envueltos.

## 7 · Ubicación: cartel, flecha, pulgar y permiso (`f637796`)

- **Problemas:**
  - el cartel de «Dónde estoy» tapaba el punto azul;
  - la flecha no apuntaba hacia el punto;
  - los controles quedaban lejos del pulgar;
  - el cartel de permiso no entraba en la pantalla.
- **Arreglo:**
  - `corrimientoParaDestapar` calcula cuánto mover el mapa (`panBy`) para que
    el punto quede fuera del cartel y de la barra.
  - `rumbo` y `flechaDeRumbo` dan una flecha real (↖ ↑ ↗ …) calculada desde el
    centro de la vista. Cuando el punto quedó fuera, el cartel dice «Tu punto
    quedó fuera de la vista, hacia X ↘. Tocá «Dónde estoy» para verlo.».
  - En el mapa grande, el cartel va abajo (`posicion: 'abajo'`) y + y − van
    abajo a la derecha, cerca del pulgar. En la pestaña y en el conductor siguen
    arriba, porque ahí la barra fija abajo los taparía.
  - Los textos de permiso se acortaron, y el cartel tiene altura máxima con
    desplazamiento, así que siempre entra.
- **Test:** en `tests/ubicacion.test.mjs`, las funciones de rumbo, flecha,
  corrimiento y punto a la vista, y los textos nuevos. En
  `tests/donde-estoy-reglas.test.mjs`, la posición abajo y la altura máxima.

## 8 · «Cannot access 'id' before initialization» (`09f05b5`)

- **Causa:** en algunos teléfonos, `watchPosition` llama a su función de
  respuesta *antes* de devolver el id. La función de respuesta usaba `id`, que
  todavía estaba en la TDZ.
- **Arreglo:** se usa una ficha de turno en lugar del id. Si llega una
  respuesta de un turno viejo, se ignora. Si el turno se cortó antes de recibir
  el id, se hace `clearWatch(id)`.
- **Test:** en `tests/ubicacion.test.mjs`, un `watchPosition` falso que
  responde en el mismo instante, sin error y sin quedar vigilando de más.

## 9 · La letra del formulario del conductor (`6052668`)

- **Causa:** el formulario del conductor y el informe tenían `16px` y `1rem`
  fijos.
- **Arreglo:** se cambiaron por `max(16px, var(--t-label))`, así la letra crece
  con «Grande» y «Muy grande» y nunca baja de 16 px.
- **Test:** `tests/letra-formulario-conductor.test.mjs`, que no quede ningún
  tamaño fijo en esas secciones.

## 10 · Sin señal (`7ca67f2`)

- **Problemas:**
  - el aviso de la marca tapaba «Sin señal»;
  - faltaba la cuenta de marcas sin enviar;
  - «Sin señal» seguía en pantalla después de que volvía la red.
- **Causa:**
  - `MarcasPendientes` se ocultaba siempre que había un aviso reciente, aunque
    no hubiera red.
  - El texto sin red no decía cuántas marcas faltaban.
  - El mapa sacado de la copia no se volvía a pedir al volver la red.
- **Arreglo:**
  - Sin red se ve siempre «Sin señal · N marcas sin enviar». En la barra va una
    línea por aviso.
  - Cuando vuelve la red, si el mapa salió de la copia, se vuelve a pedir
    (`revision + 1`). Mientras tanto, `copiaALaVista` muestra «Volvió la señal ·
    actualizando lo guardado el …».
- **Test:** `tests/marcas-pendientes.test.mjs` (textos nuevos) y
  `tests/copia-de-mapa.test.mjs` (`copiaALaVista` y una regla que impide
  ocultar el aviso sin red).

## 11 · La señal «✓ L» tapada (`99235fe`)

- **Causa:** la señal iba en el panel de marcadores (600), el mismo de los
  círculos de las letras. El punto azul está en 640.
- **Arreglo:** la señal tiene su propio panel (`PANEL_SENAL_Z = 680`). Queda
  arriba de las letras y del punto azul, abajo de los controles (800), y no
  recibe toques. Además aparece 20 px **arriba** del dedo, no centrada sobre la
  letra. Lo de «el aviso tapa la L» en el encuadre entero ya quedó resuelto en
  el grupo 5, porque el aviso ahora va en la barra.
- **Test:** `tests/senal-de-marca.test.mjs`. Comprueba el orden de los paneles
  contra `useDondeEstoy`, que el panel no reciba toques y que la señal aparezca
  arriba del dedo con letra de 16 px o más.

---

## Lo que queda para la próxima ronda

- Medir en el navegador, a 375 px y con «Muy grande», que queden al menos
  300 px de mapa con la barra, el aviso y la pregunta a la vez.
- Volver a medir el contraste con el mapa ya cargado (grupo 3).
- Confirmar en un teléfono real el doble toque y el toque sobre «Volver al
  territorio». En la ronda los reprodujeron con herramientas, y los 400 ms
  salen de esos casos.
