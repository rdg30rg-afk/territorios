# Qué falta

> Actualización de coordinación, 6 de septiembre de 2026: el estado del 3/9 que
> sigue abajo es histórico, no una aceptación actual. Consultar también
> `IMPLEMENTACION-2026-09-05.md` y `QA-LUNA-BROWSER-CONDUCTOR-2026-09-05.md`.
> La cobertura del conductor pasó una prueba real offline con reapertura tras
> reconectar y replay idempotente en DEV. No prueba arranque offline en frío ni
> recuperación offline del formulario de resultados. Hay respaldo privado en
> `backups/snapshot-20260905T033510Z-mapa-por-manzanas`, pero su restauración
> completa sigue sin verificar por incompatibilidad del servidor local.
> El sistema no está terminado ni estos cambios sincronizados/publicados.

> **Versión 2, estado al 7 de diciembre de 2026.** Leer esto primero.
>
> - **VERSIÓN 2 PUBLICADA el 7/12** (etiqueta `publicacion-2026-12-07`,
>   `b09a73b`), con las dos migraciones de grupo aplicadas en producción.
>   Detalle, lo que no se probó y cómo volver atrás: primera entrada de
>   `docs/DEPLOY-HOSTINGER.md`. Falta: probar en el sitio real marcar, pedir
>   entrar a un grupo y el territorio del grupo; un teléfono de verdad. (El
>   aviso «No se pudo guardar todo el mapa» por teselas opacas quedó arreglado
>   y publicado el mismo día: `publicacion-2026-12-07b`.)
> - **Versión 1** = etiqueta `v1` (`b2dda16`), lo publicado el 5/12. **Versión 2** =
>   rama `v2`, publicada pero sin subir al repositorio. No se fusiona en `dev`
>   ni se sube sin el visto bueno del dueño. El plan entero está en
>   `docs/PLAN-VERSION-2.md` (en el checkout principal).
> - **Qué trae `v2`:** mapa del hermano con una sola línea por lado; «Mi
>   territorio» con un solo botón («Marcar lo que recorrí») y «Guardado»; una
>   sola cuenta de avance; informe del conductor con un solo botón; recuperar
>   la contraseña por correo; hoja para cerrar sesión; pantalla de falla;
>   pantalla grande (tableta y computadora); panel de territorios, usuarios,
>   conductores (se desactivan, no se borran) y grupos; territorio del grupo
>   (interfaz y migraciones); copia de seguridad completa con restauración
>   probada.
> - **Aplicado en la base de producción el 6/12:** solo
>   `20261206010000_ajuste_geometria_en_su_lugar.sql` y el ajuste de dibujos
>   (79 tandas, 627 manzanas, 2.093 lados, máximo 1,55 m, 120 cuadras marcadas
>   intactas). El acta para verificar o deshacer está en
>   `respaldos/2026-12-06-ajuste/acta.json` (fuera del repositorio):
>   `node scripts/ajuste-manzanas/revertir.mjs --acta <acta> --ejecutar`.
> - **Copia completa:** `respaldos/2026-12-07-completo/` (la última, de antes de
>   borrar los datos de prueba) y `respaldos/2026-12-06-completo/` (datos por la API más
>   `catalogo-y-auth.json` con funciones, políticas, disparadores y usuarios).
>   Ver `docs/COPIAS-DE-SEGURIDAD.md`.
> - **(Hecho el 7/12.) Para publicar la versión 2, en este orden:** (1) copia nueva; (2) aplicar
>   `20261206020000_grupo_territorio.sql` y `20261206030000_grupo_codigo_espera.sql`
>   (reemplazan `informar_cobertura` y cambian qué pasa al usar un código de
>   grupo: no aplicarlas con la versión 1 publicada y gente marcando);
>   (3) publicar el programa; (4) probar marcar, pedir entrar a un grupo y el
>   territorio del grupo. Las dos migraciones están probadas contra un esquema
>   «como producción» (sin `20260921010000`, que sigue sin aplicar).
> - **Correo de recuperación:** la pantalla está hecha y la dirección de vuelta
>   ya está permitida en Supabase. Falta un servidor de envío propio (SMTP) en
>   Supabase → Authentication → Emails: sin eso Supabase solo manda a los
>   miembros del proyecto y no deja editar el texto del correo. La contraseña
>   del SMTP la carga el dueño.
> - **Datos de prueba borrados de producción el 7/12** (con el sí del dueño):
>   193 filas en tres guiones, cada uno ensayado antes sobre la copia del día.
>   `scripts/limpieza/borrar-datos-de-prueba.sql` (24: el territorio «QA DEV»
>   con su manzana y su lado, 7 salidas, 4 resultados, 6 marcas y los errores
>   4 a 7) y `scripts/limpieza/borrar-marcas-de-prueba-del-14.sql` (166: las 164
>   marcas que las rondas del 5 y 6/12 dejaron en el historial del territorio
>   14 y los errores 8 y 9). El territorio 14 quedó lado por lado igual (25
>   recorridas, 3 no accesibles) y su «Última marca» volvió a ser la real, del
>   14 de noviembre. La copia de antes está en `respaldos/2026-12-07-completo/`
>   (restauración probada). Quedan los errores 1 a 3, de noviembre, que nadie
>   pidió borrar. Después, con otro sí del dueño y otra copia
>   (`respaldos/2026-12-07-completo-b/`), se borró la cuenta de prueba
>   `qa-conductor-…@example.invalid` (nivel conductor, acceso activo), su
>   perfil y su conductor «QA conductor DEV…»:
>   `scripts/limpieza/borrar-cuenta-de-prueba-qa.sql`. Quedan 11 cuentas, 11
>   perfiles y 27 conductores. Los tres guiones se pueden volver a correr: no
>   hacen nada. Para pegarlos en el editor de Supabase desde la terminal usar
>   `LC_ALL=en_US.UTF-8 pbcopy`: sin eso los acentos llegan rotos.
> - **En la simulación** (`VITE_SIMULACION=1`) los errores ya no se informan a
>   la base real. Con `&salidas=prueba` en la dirección aparecen salidas
>   inventadas (hoy, mañana y una de ayer sin informar) que no existen en la
>   base: sirven para mirar «Hoy», «Salidas» y el informe del conductor. Se
>   apagan con `&salidas=no`.
> - **Visto en pantalla con esas salidas (6/12, 3 de la mañana) y corregido:**
>   «Hoy» repetía la misma salida dos y tres veces (queda una tarjeta); el
>   informe del conductor tenía el mapa tapado por la barra a 375×740 (ahora
>   291 px de mapa libres); «Todo el territorio» pintaba una reja negra. La
>   pantalla Salidas del panel sube la tabla (una sola barra arriba) y el
>   selector de territorio ordena por número.
> - **Panel, «Errores de la app»** (`/errores`, solo administradores, sin
>   ítem en el menú: se entra desde un renglón al pie de Inicio). Lee los
>   últimos 200 de `errores_cliente`, agrupados por mensaje. La versión 2 ya
>   manda su versión (fecha + commit); lo publicado sigue diciendo «sin
>   versión» hasta que se publique la 2.
> - **Informe del conductor en el teléfono:** atajos, mapa y barra se reparten
>   la pantalla sin taparse (375×740: 291 px de mapa). Con letra «Muy grande»
>   o teléfono bajo la hoja se desliza y al abrir deja «Continuar» a la vista.
>   La manzana elegida entera se pinta con relleno y línea fina.
> - **Revisión independiente de los cambios de la noche (6/12, 3:40):** encontró
>   cuatro cosas y están corregidas (`a9c282f`): la hoja «¿Descartar…?» no se
>   dibujaba desde «Hoy» ni «Salidas»; el conductor con su salida ya empezada
>   en «También hoy» tenía «Informar la salida» escondido (ahora tiene su
>   tarjeta; regla en `src/lib/conduccionAparte.ts`, vista solo por pruebas);
>   el informe sin mapa dejaba un hueco al deslizar; la pregunta de cambiar el
>   código quedaba abierta al cerrar «Mi grupo». Además la tarjeta de arriba
>   dice «La salida de tu grupo» cuando lo es (`6733f51`).
> - **7 de diciembre, mirado en pantalla y corregido** (`c299b41`, `0081cd0`,
>   `4e47e87`, `f69bc39`; 1090 pruebas pasan):
>   - *Mapas del panel.* El mapa general se veía chico: el zoom ahora va de a
>     cuartos y el grupo de números pasó de 334×241 a 462×331 px a 1280×720
>     (pares de números encimados: 84 → 31). «Cobertura» encuadra el grueso de
>     los territorios (`src/lib/cajaDelGrueso.ts`, compartido por los dos mapas).
>   - *Elegir un territorio en la lista* alejaba el mapa a toda la provincia
>     (también pasa en lo publicado): el mapa se volvía a crear en cada
>     elección. Ya no se recrea en modo lectura y enfoca las manzanas del
>     territorio, no su contorno guardado.
>   - *Informe del conductor, letras de las manzanas.* Ya no se pisan en el
>     teléfono (7 pares → 0 a 375×740, 360×640 y 320×568, también con «Muy
>     grande»): la letra se corre a lo largo de su manzana solo si choca
>     (`src/lib/ubicarLetras.ts`) y vuelve al centro al acercar.
>   - *Salidas del panel.* La franja «Semana del…» aparece solo si hay más de
>     una semana a la vista.
>   - *Informe en tableta (768×1024).* La barra de marcar tapaba el mapa (13 px;
>     147 px y 2 letras con «Muy grande»): ya no tapa nada.
> - **Segunda tanda del 7/12** (rama `v2`, commits `b495081` a `8099e93`,
>   1109 pruebas de 1109):
>   - *Números del mapa general del panel.* Había 31 pares de círculos
>     encimados a 1280×720. Si dos se pisan, uno pasa a otra manzana de su
>     mismo territorio y los roces que quedan se separan hasta 3 px
>     (`src/lib/ubicarNumeros.ts`). Medido a 1280×720 y 768×1024: 0 pares,
>     también con un territorio elegido.
>   - *Informe en tableta.* El contador de la barra quedaba 24 px debajo del
>     borde: el alto de lo que va debajo de la barra estaba escrito a mano
>     para el teléfono. Ahora lo mide el formulario. Medido a 320, 375, 430,
>     768, 820 y 1280, y a 768 con «Muy grande»: la barra entra entera donde
>     entra el mapa y nunca lo tapa.
>   - *Agenda de Salidas.* Una salida informada como cancelada seguía
>     figurando «Próxima» o «Pasada». La pastilla dice «Cancelada», «No se
>     hizo», «Parcial» o «Realizada» cuando hay resultado.
>   - *Textos que prometían de más.* Importación ya no dice «lista para
>     aplicar» (nada lee todavía la decisión guardada; hoy hay 0 filas por
>     decidir). Salidas Grupo ya no dice «los territorios que reserva cada
>     grupo». El aviso de «no se puede borrar» manda a «Resultado».
>   - *Doble guardado.* «Guardar salida» y «Guardar programa» no corren dos
>     veces a la vez.
>   - *Peso.* La vista del hermano bajaba MapLibre (975 KB) de entrada; ahora
>     baja al tocar «Cargar el punto». Arranque: de unos 1.350 KB a 369 KB.
>   - *Editor de mapas.* Antes de guardar un dibujo dice cuántas cuadras
>     marcadas dejan de verse (probado en solo lectura: territorio 14 → 28).
>     No se miró en pantalla: para verlo hay que entrar a editar el mapa.
> - **Sabido y sin arreglar (7/12):** El contorno
>   guardado de algunos territorios está viejo (el del 69 queda a unos 600 m
>   de sus manzanas); el encuadre de «todos» todavía lo usa.
>   Una letra corrida queda descentrada en manzanas finas.
>   *Guardar un territorio sin cambios desde el editor también le saca de la
>   vista las cuadras marcadas* (la función común retira todo el dibujo; solo
>   la de renumerar compara antes). Ahora se avisa, pero no se evita.
>   *Salidas repetidas:* la base no impide dos salidas iguales creadas en la
>   app; el freno es solo de la pantalla. Un índice único tendría que incluir
>   conductor y punto, porque el mismo territorio a la misma hora con dos
>   conductores es real (4 casos en el histórico). *Histórico del Excel:* hay
>   227 pares de salidas idénticas (territorio, hora, conductor y punto);
>   falta que el dueño diga si son repetidas o son dos registros buenos.
>   *Salidas Grupo* sigue siendo la grilla anterior y el panel no tiene los
>   botones de asignar o devolver el territorio del grupo (sí el teléfono).
>   *Reemplazo de conductor:* cambiar el conductor no deja registro en las
>   salidas creadas en la app. *Cobertura:* la pestaña Cobertura, Territorio
>   Personal y el historial del teléfono siguen bajando la bitácora (hoy 299
>   marcas; pesa cuando pasen de algunos miles). *Editor:* Leaflet, turf y la
>   letra siguen viniendo de internet (unpkg, esm.sh, Google Fonts).
>   **Envío final del informe: probado de verdad el 7/12** (v2 local contra
>   producción, con el sí del dueño): salida «PRUEBA – borrar» en el 14, una
>   cuadra ya recorrida, «Parcial»; llegaron 1 resultado y 1 marca, 0 errores.
>   Después se borraron las tres filas (`scripts/limpieza/borrar-prueba-informe.sql`,
>   copias `-e` antes y `-f` con la prueba) y la base quedó igual a `-e`. De
>   ahí salió un arreglo: la tarjeta de «Hoy» no se actualizaba al cerrar el
>   informe (`3fc1226`). Lo que sigue es la nota vieja:
>   El envío final del informe no se probó: en la simulación
>   está bloqueado y en producción no había una salida de prueba para usar.
>   En la vista del hermano ya no quedan carteles del navegador; quedan el de
>   `AuthContext.signOut` (ya no lo llama ninguna pantalla) y 5 en código
>   muerto de `SanJuanMap`.

Estado del proyecto y lista de pendientes. **Leer esto al empezar una sesión**
y al volver de una compactación, antes de tocar nada.

Actualizado: 7 de septiembre de 2026 · rama `dev` (roles/grupos en curso;
rotación todavía no).

> Estado DEV del histórico (3 de septiembre de 2026): la staging de 3.346 filas
> está reconciliada (3.275 aplicadas, 71 cerradas como descartadas/auditables,
> 0 pendientes y 0 conflictos). PROD continúa fuera de alcance.

---

## 1. Lo que no se negocia

Estas reglas ya costaron un susto o una decisión discutida. No re-derivarlas.

**La base.** `rkmioktcsgqqjshrlkmy` es la **base de producción** (confirmado por
el dueño el 13/11/2026). Aunque antes se la llamara «clon de desarrollo», tiene
hermanos reales: toda escritura es en producción. Nada se escribe, migra ni
borra sin que el dueño lo pida. Mateo no tiene copia de seguridad. La
referencia vieja a `dwgvzcnarrjgqjotocdw` como «la producción» quedó
desactualizada: no usarla sin confirmarla con el dueño. La `service_role` se
lee de un archivo (`SUPABASE_SERVICE_ROLE_KEY_FILE`), nunca se pega en el chat
ni en la línea de comandos, nunca se commitea.

**Migraciones del 13/11.** Las nueve quedaron aplicadas el 14/11 desde el editor SQL de Supabase, en este orden, cada una comprobada por huella contra el archivo del repo:

1. `20261027151000` — **aplicada el 14/11** desde el editor SQL de Supabase.
2. `20261027151500_errores_cliente` — **aplicada el 14/11**.
3. `20261113010000_borrar_salida` — **aplicada el 14/11**.
4. `20261113020000_grupo_cambiar_y_salir` — **aplicada el 14/11**.
5. `20261113030000_reservas_bloquear_territorio_asignado` — **aplicada el 14/11**.
6. `20261113040000_cobertura_admin_marca` — **aplicada el 14/11**.
7. `20261113050000_lectura_basica_no_admin` — **aplicada el 14/11**.
8. `20261113060000_resolve_login_email_acotado` — **aplicada el 14/11**.
9. `20261113070000_sembrado_encargados_por_conductor` — **aplicada el 14/11**.

**Advertencia:** `20260906020000` **NO debe aplicarse**: pisa funciones más
nuevas y rompe el borrador del programa.

**Las tres reglas duras de la vista del hermano.** Quien entra es un publicador
de 70 años, parado en una esquina, con sol de frente y el teléfono en la mano:

1. Nada por debajo de 16 px.
2. Todo lo que se toca mide 56 px de alto como mínimo.
3. El color nunca es el único portador de significado: siempre con icono y palabra.

Se transfieren enteras desde el método de Estracom (allá eran 14 px y 52 px para
"la madre de Mateo, que no sabe nada de tech" — es la misma persona). **No se
transfieren al admin**: ahí quien mira usa mouse en una PC y necesita ver
cuarenta filas, no ocho. En el admin el cuerpo es 15 px y los controles 38 px.

**La voz.** Rioplatense, voseo: "Tocá", "Fijate", "Buscá", "vos". No "Selecciona",
"Mantén", "Puedes revisar". Los nombres son los de quien usa, no los de la tabla.

**El editor de manzanas.** El algoritmo de caras/cuadras (`TOL_GRADOS = 25`,
`LARGO_MINIMO = 12`) vive en tres lugares: `src/features/map-editor/geometry/blockGeometry.ts`
(el canónico, que importa `scripts/cargar-geometrias-y-lados.mjs`), el editor
(`editor-manzanas.html`) y `vista-hermano.html`. `PredicacionPage` no lo calcula:
lee `manzana_lados`. Cualquier cambio va en los tres; `tests/caras-paridad.test.mjs`
los corre juntos sobre las 605 manzanas y falla si se separan.

---

## 2. Decisiones ya tomadas — no volver a discutirlas

- **Puntos de encuentro (7/12, APLICADO en la base con el sí del dueño):** propuesta en `docs/puntos-encuentro-2026-12/` (no va a la rama: trae nombres de familias) y carga en `scripts/puntos-encuentro/`. Medido contra las manzanas vigentes (el contorno guardado de 53 territorios está viejo): 60 puntos se quedan, 94 pasan de territorio, 34 se juntan y quedan inactivos, 11 nuevos sin comprobar en la calle, 2 para revisar. Ensayo en base descartable: pasa, no toca salidas, la segunda corrida no cambia nada. Aplicado el 7/12 desde el editor SQL de Supabase (mismo archivo, comprobado por huella), con copia previa en `respaldos/2026-12-07-completo-c/`: 198 → 209 puntos, 154 con código cambiado, 94 pasados, 36 inactivos, 11 nuevos; comprobado después por lectura (plan entero, 0 borrados, 1.891 salidas iguales) y en «Armar programa» (el territorio 1 ofrece «Hermogenes Ruiz y 9 de Julio»). Queda para el dueño: mirar en la calle los 11 nuevos. Sabido: las salidas viejas guardan el código viejo en texto y «cómo llegar» busca por código; la agenda de Salidas no filtra puntos inactivos.
- **Puntos de encuentro, segunda carga (7/12, APLICADA con el sí del dueño):** 64 puntos nuevos (19 marcados por el dueño en su revisión grabada, 45 por su criterio: en las puntas, sobre la calle del colectivo, dos puntas opuestas, nunca atrás). Solo agrega: 209 → 273 puntos, las 209 filas viejas y las 1.891 salidas idénticas. Copia antes: `respaldos/2026-12-07-completo-d`. Carga y ensayo en `scripts/puntos-encuentro/*-2*`. Criterio en `docs/puntos-encuentro-2026-12/criterio-dueno.md`. Queda: comprobar en la calle; 7 «Esquina sin nombre»; decidir 15.2 y 32.2; pantalla para editar puntos hecha en `/puntos` (v2, sin publicar; probada solo en simulación, falta un guardado real).
- **El menú de la barra lateral queda como está.** Propuse colapsar de diez
  destinos a cinco (al estilo del panel de Estracom) y Mateo dijo que no: el menú
  está bien, el trabajo es adentro de cada pantalla.
- **La estética que se copia es la del panel de Estracom que quedó**, no la del
  `MASTER_UI_DESIGN_SYSTEM.md` de arrivd. Mateo rechazó el dark él mismo ("me
  reventó los ojos") y el azul ("lo veo tan ai"). Del `.md` de arrivd se roba el
  método, no la estética.
- **No se arrastra la cobertura a un dibujo nuevo.** Al redibujar se retira, no
  se borra, y una persona decide. Viene del incidente de los 412 de 508 lados
  con el polígono equivocado.
- **El borrador del editor vive en la base, no en localStorage.** Pedido
  explícito: "se me va a borrar todo al coño".
- **Los mapas pasaron de OpenStreetMap a MapTiler.**
  El disparador fue que a Mateo se le cayó el fondo del editor y pareció que
  se había roto la pantalla. No se había roto: las teselas de
  openstreetmap.org están donadas y su política corta a quien pide muchas
  seguidas. El editor muestra los sesenta y pico de territorios a la vez y
  llega a ese límite sin esfuerzo; cuando pasa, quedan los polígonos flotando
  en gris.

  El MapTiler propio ("Mapa territorio", 160 capas) sigue sin poder usarse:
  sus teselas raster dan 403 y pasarlo a vector obliga a cambiar Leaflet por
  MapLibre, que es reescribir la pantalla. Lo que sí funciona con la misma
  clave son los estilos estándar, y el editor ahora usa `dataviz-light`, que
  es gris parejo: los polígonos de colores se leen encima y los nombres de
  calle atraviesan igual. Todo eso vive en `src/lib/fondoMapa.ts`.

  La vista del hermano fue detrás, por decisión de Mateo. El reparo era la
  cuota: esa pantalla la usa la congregación entera y no cinco personas, y
  agotarla dejaría sin mapa a quien está parado en la esquina. Por eso
  `ponerFondo()` vuelve solo a OpenStreetMap si MapTiler falla seis teselas
  seguidas. Nadie se queda sin calles; a lo sumo se vuelve al fondo de antes.

  Queda por ver de cerca: los nombres de calle de `dataviz-light` son gris
  medio y los de OSM eran negros. En pantalla se leen mejor que antes porque
  el fondo dejó de competir, pero al sol el que manda es el contraste, y eso
  todavía no se probó en un teléfono a la intemperie. Si pierde, el cambio es
  una línea: `streets-v2` tiene las etiquetas más oscuras.
- **No armamos un planificador de colectivos propio.** Red Tulum ya está en
  Google Maps. El botón "Cómo llegar" se partió en **En auto** y **En
  colectivo**: cada uno abre una ruta desde la ubicación del teléfono
  (`travelmode=driving|transit`), no una búsqueda de la esquina. OSM y
  MapTiler no geocodifican "Manuel Zaballa y Talcahuano" (devuelven el
  centro de la ciudad); Google sí. El motor propio queda para cuando la
  provincia publique el GTFS, si alguna vez hace falta no salir de la app.

---

## 3. Hecho

- [x] Vocabulario "cuadra" en vez de "lado"; historial que dice "se hizo completo".
- [x] Esquema de importación con procedencia (`importaciones`,
      `importacion_registros`, `salida_resultados`, `territorio_historial`,
      `conductor_alias`, `grupo_territorio`).
- [x] Redibujar sin perder historia (`vigente_desde` / `vigente_hasta`).
- [x] Pantalla de revisión del Excel (`ImportacionPage`).
- [x] Editor de manzanas dentro del admin, en el build, y andando en teléfono.
- [x] Letras de manzana que caen dentro de su propio polígono (`puntoDeRotulo`).
- [x] Inicio del admin: muestra lo que espera una decisión, no el pitch. (`31beb97`)
- [x] Tema `hermano` como tercera piel, probable con `?theme=hermano`. (`3369e66`)
- [x] Urbanist cargada de verdad — no estaba en ningún lado. (`3369e66`)
- [x] Los cinco módulos abren con lo que falta, sin bloque de venta ni cifras
      de vanidad. Mapas se quedó solo con el mapa. (`29a6f9b`)
- [x] Procedencia estructurada de las 1.790 salidas importadas y edición
      progresiva histórica, sin mover la fecha ni borrar el linaje. Ver
      `docs/PROCEDENCIA-Y-EDICION-SALIDAS-HISTORICAS.md`.

- [x] Auditoría de la vista del hermano, medida en el navegador contra DEV.
      Salidas traía las 1.000 más viejas —el mismo error que en el admin, que
      acá dejaba la pantalla diciendo "No hay salidas cargadas" con 16
      próximas en la base— y ahora pide de hoy en adelante: 17 filas y 294
      nodos donde había 1.000 y 8.444. Se lee la columna `tipo`, así que las
      telefónicas dejan de mostrarse como una salida común con un "Cómo
      llegar" a ninguna parte. La letra de la manzana en el mapa sube de 15 a
      16 px y obedece la perilla del tamaño, que además se recuerda entre
      sesiones. Los modos "Manzana entera" y "Por cuadra" pasan a estar
      adentro del mapa grande, donde se marca.

- [x] Bienvenida y repaso con el pin (rama `v2`, 7 de diciembre de 2026). La
      primera vez que una cuenta entra en ese teléfono: saludo, «¿Leés bien
      esta letra?», «¿Cómo te llevás con el teléfono?» (tres frases para
      reconocerse; las tres llevan al repaso, cambia el ritmo) y «Esto es lo
      tuyo» según cargo, grupo y territorio. El repaso corre sobre las
      pantallas de verdad y **no guarda nada en la base**: marcar, pedir,
      devolver, confirmar e informar se miran; solo se toca lo que abre o
      cierra. Queda en «Mi cuenta» → «Cómo se usa». Lo visto se guarda en el
      teléfono (`vh-bienvenida:<cuenta>`). Lógica en `src/lib/bienvenida.ts`,
      pruebas en `tests/bienvenida.test.mjs`. Queda: que el dueño lo pruebe
      con hermanos de verdad, y el icono de la app sigue siendo el anterior.
- [x] **La entrada y el registro, con el pin** (7-dic-2026, rama `v2`). La
      pantalla de ingreso tiene al pin sobre lima y campos grandes; ingresar
      funciona igual. Ya no hay pestañas «Ingresar / Solicitar acceso»: crear
      la cuenta es una tarjeta aparte que lleva a **cuatro pasos de una
      pregunta** (nombre, correo, usuario y contraseña, código del grupo), con
      los mismos datos de antes. El usuario se sugiere a partir del nombre.
      Cada error dice qué hacer y vuelve al paso donde se arregla. Al terminar
      hay una pantalla «Lo que sigue» con los pasos numerados, que se guarda
      mientras dure la pestaña (`entrada:fin`). Arreglo de paso: con un código
      de grupo equivocado la cuenta se creaba igual y solo se veía un error;
      ahora `signUp` avisa `cuentaCreada` y se le dice cómo poner el código
      después. Lógica en `src/lib/registro.ts`, estilos en
      `src/styles/entrada.css`, pruebas en `tests/registro.test.mjs`. Queda:
      **no se probó un registro de verdad** (crea una cuenta en producción);
      la pantalla final se vio con datos de ejemplo. Las pantallas de espera
      de después de entrar no se tocaron.
- [x] **El pin se mueve** (7-dic-2026, rama `v2`). Siempre está vivo:
      respira, se balancea sobre la punta, parpadea, mira para un costado y el
      bolso le cuelga con retraso. Y hace un gesto cuando pasa algo: salta y
      saluda al entrar y en la bienvenida; se asoma en cada pregunta del
      registro (se agacha y vuelve con los anteojos en la de la contraseña);
      mueve la cabeza con cara de «uy» cuando hay un error; no mira mientras
      se escribe la contraseña (cierra los ojos en la entrada, se los tapa con
      las manos en el registro) y festeja al terminar. Sin librerías: motor
      en `src/lib/movimiento.ts`, coreografía en `src/lib/pinVivo.ts`, dibujo
      en `src/components/PinCompanero.tsx`; el método y las reglas están en
      `src/components/MOTION.md`. Con «reducir movimiento» del teléfono queda
      quieto, y no corre si no está a la vista. Pruebas en
      `tests/pin-vivo.test.mjs`. Queda: **verlo en un teléfono de verdad**
      (un iPhone y un Android lento).

---

## 4. Pendiente

### Auditoría del 13 de noviembre de 2026

La lista completa de bugs, con archivo y línea, está en
`AUDITORIA-GIGA-2026-11-13.md`: tres tandas por gravedad, el diseño del admin
y ocho preguntas que esperan decisión de Mateo. Nada arreglado todavía.
Marcar acá cada tanda cuando se cierre, con su commit.

### UI del admin — es donde estábamos

- [x] Pantallas de vacío y de error. (`a929f60`)
- [x] Barrido de voz en mensajes, barra lateral y nombres de módulos. (`a929f60`)
- [x] Desplegables propios, con teclado y buscador. (`489cac7`, `b158149`)
- [x] Formulario en ventana modal en vez de al pie de la tabla. (`9fc80ec`)
- [x] Salidas traía las 1.000 más viejas y no mostraba ninguna futura. (`f298dab`)
- [x] La procedencia del Excel se muestra separada de Observaciones y guardar
      ya no puede borrarla. Ver `docs/PROCEDENCIA-Y-EDICION-SALIDAS-HISTORICAS.md`.
- [x] El mapa del modal se dibujaba con la medida vieja. (`7fd256a`)
- [ ] **Barrido de voz, lo que falta:** Queda español peninsular y sin acentos en los
      formularios y en la barra lateral: "Selecciona un territorio", "Mantén una
      base confiable", "Puedes revisar", "Gestion completa de accesos",
      "Solicitudes esperando aprobacion", "Modulo", "poligonos", "aprobacion".
- [ ] **La barra lateral.** Sigue diciendo "Base del MVP para administrar mapas,
      conductores, grupos y salidas desde web, PWA o APK" — el MVP es de Mateo,
      no de quien usa. Y las tarjetas "Acceso seguro" (Login con Supabase Auth /
      Roles por módulo / Reglas RLS) le explican la arquitectura a alguien que
      no la pidió.
- [ ] **Los resúmenes de `src/data/modules.ts`.** "Resumen del sistema y estado
      del MVP", "Mapa de San Juan, zonas y futuros poligonos".
- [ ] **Revisar Importación y el editor con el tema `hermano` puesto.** No los
      miré con esa piel; seguro hay detalles.
- [ ] **Matar los temas que sobren.** Hoy viven tres pieles (classic, mapsi,
      hermano) = ~2.100 líneas pisándose por especificidad. Cuando Mateo elija,
      borrar las otras dos.

### Vista del hermano — lo que quedó de la auditoría

- [x] **Aplicar `20260904120000_programa_visible_para_el_publicador.sql`.**
      Aplicada el 4 de septiembre de 2026, solo en el clon DEV. Conductor
      1781, barrio 1286, código 1784, priorizar 274 (91 "Todo" + 183
      indicaciones reales; el umbral ~185 era un error de cuenta).

      **El dato existía y no llegaba.** El conductor, el barrio, las manzanas
      a priorizar y el código de territorio quedaron en
      `salida_importacion_procedencia` y en `importacion_registros`. Ahora
      ese texto vive en `salidas`, que es la tabla que la pantalla lee.

      **La pantalla del hermano era, en los hechos, una pantalla de admin.**
      Cada tabla que lee pedía un módulo del panel. Un publicador con rol
      `viewer` veía todo vacío. La migración agrega lectura para cualquier
      usuario activo. Informar lo que se caminó queda para los conductores
      y para quien tiene ese territorio a su nombre.
- [ ] **La columna "priorizar" del Excel está sucia y hay que decidir qué
      hacer con ella.** Sobre 1.790 filas tiene 183 valores distintos, y no
      todos hablan de manzanas: 40 son nombres de conductores ("Ariel
      Riveros" siete veces), ocho dicen "Telefónica" y algunos son el
      resultado de la salida ("se completó", "no se predicó"). La migración
      descarta lo que puede reconocer —un nombre que ya está en la tabla de
      alias— y la pantalla pinta el mapa sólo cuando lo que queda son letras
      y nada más: 129 filas se pintan, 54 se explican con palabras ("Priorizá
      Monoblocks", "Todo menos Mza C"). Lo que no se resolvió es el origen:
      el Excel sigue teniendo una columna que se usa para tres cosas.
- [ ] **Nadie tiene territorio personal asignado.** Cero reservas activas en
      DEV: la mitad de la pantalla (marcar, historial, mapa propio) no la
      puede usar ningún hermano todavía. Antes de seguir puliendo esa mitad,
      asignar aunque sea uno de verdad.
- [ ] **Probarla en un teléfono, al sol.** Todo lo de arriba se midió en el
      navegador de escritorio a 734 px de ancho.

### Vista del hermano por rol (7 de septiembre de 2026)

Hay **cinco roles** y **una sola pantalla de teléfono** (`/predicacion`). El rol
cambia qué paneles aparecen adentro, no a qué ruta se va. El plan está en
`PLAN-ROLES-GRUPOS-Y-VISTA-HERMANO-2026-09-07.md`. Rama de trabajo: `dev`.

- [x] Lista «Mirar territorio» propia (sin `<select>` nativo).
- [x] Tarjeta oscura «Tu territorio / Te faltan» solo si el territorio está asignado.
- [x] «Cómo llegar» exige GPS; las filas `SG` no inventan destino.
- [x] Pertenencia a grupo (`grupo_miembros`), código de invitación y `mi_contexto`.
- [x] Super del grupo puede confirmar hermanos, definir el punto y aprobar el
      territorio de alguien de su grupo.
- [ ] **Aplicar la migración en DEV**
      (`20260908020000_grupos_miembros_e_invitaciones.sql`) cuando estén las
      credenciales locales. Producción no se toca.
- [ ] Recorrer en teléfono real (390 px y 320 px) con cuatro usuarios de prueba.

Quedó fuera de este corte (no hacerlo acá):

- Excepciones por fecha para la salida de grupo.
- Programa propio por grupo con rotación (va con
  `PLAN-ROTACION-Y-PROPUESTA-DE-PROGRAMA-2026-09-06.md`).
- Que el super cree conductores desde el teléfono.
- Notificaciones push o WhatsApp automático al confirmar.
- Una persona en dos grupos a la vez.
- Cuenta sin email (solo teléfono / OTP).

### Mapas — tanda del 27 de octubre de 2026

Ver `ANALISIS-MAPAS-2026-10-27.md` y `PLAN-MEJORAS-MAPAS-2026-10-27.md`.
Quedó hecho en código, sin publicar ni aplicar en ninguna base:

- Build en modo producción (antes salía con el React de desarrollo) y aviso de
  versión nueva en vez de recargar sola.
- Mapa del hermano sin señal, deshacer, marcas pendientes y pantalla encendida.
- Caras: arreglo de la diferencia de ángulos en ±180°.
- Bugs del editor y del selector de punto.
- Errores del cliente a una tabla.
- SQL en CI.

Pendiente:

- [ ] **Aplicar en la base del sitio**, en orden,
      `20261027151000_renumeracion_tolera_territorio_sin_poligono.sql` y
      `20261027151500_errores_cliente.sql`.
- [ ] **Decidir el re-corte de caras.** Con el arreglo de ±180° cambian 44
      manzanas de 34 territorios (2.715 → 2.667 lados; 117 caras viejas dejan
      de existir). Detalle en `output/informe-caras-afectadas.json`.
      - El editor ya calcula el corte nuevo y la base tiene el viejo.
      - Republicar uno de esos territorios retira esas caras y su cobertura.
      - Una persona decide antes de publicar el editor.
- [ ] **Primera publicación con service worker real.** Hasta ahora el sitio
      publicado borraba su service worker en cada carga (`import.meta.env.DEV`
      era verdadero). Probar en un teléfono:
      - instalar;
      - actualizar con el aviso;
      - marcar sin señal.
- [ ] **CSP en `Report-Only`.** Pasarla a obligatoria cuando el editor deje de
      necesitar scripts en línea.
- [ ] **Bugs anotados y no arreglados**:
      - el respaldo JSON de territorios se corta en 1.000 filas;
      - fusionar manzanas de dos territorios no marca como tocado al que pierde
        una;
      - con `npm run dev`, el territorio no se dibuja en el selector de punto
        (worker de MapLibre).

### Datos

- [x] **Aplicar el histórico de staging.** Se ejecutó sólo en DEV con las
      migraciones y aplicadores auditables: 3.346 filas reconciliadas, sin
      pendientes ni conflictos; los 71 casos no operativos quedaron cerrados,
      no inventados.
- [x] **Resolver los 64 conflictos del Excel** de salidas. Quedaron como
      cierres históricos auditables; no se fabricaron fecha, hora, territorio,
      resultado ni relaciones operativas.
- [ ] **Emparejar los alias de conductor con las personas reales.** La nueva
      procedencia relaciona 1.781 coincidencias exactas con `conductor_alias`,
      pero eso no asigna automáticamente `salidas.driver_id`; la identidad
      operativa sigue requiriendo evidencia y decisión explícita.
- [ ] **Llenar `puntos_encuentro` con las coordenadas de los 145 enlaces de
      Maps del Excel.** La tabla ya existe y `salidas.meeting_point_id` ya
      apunta. Hoy las salidas importadas tienen el nombre de la esquina y
      casi nunca lat/lng: OSM/MapTiler no geocodifican "calle y calle" en
      San Juan. Los enlaces del Excel sí traen el pin (`@lat,lng` o un
      goo.gl que hay que resolver). `coordsDeMapsUrl` en `src/lib/comoLlegar.ts`
      ya parsea el caso largo. Con eso el programa semanal puede asignar el
      punto solo, que es para lo que se pidió geolocalizar las intersecciones.
- [ ] `reserved_for` sigue siendo texto libre.
- [ ] Territorio 57: le faltan al menos 5 manzanas; 3 manzanas muestran 2 caras.
- [ ] Mateo tiene ~24 territorios con cambios sin publicar en el editor.

### Salió de la auditoría, resuelto

- [x] **Las 1.790 salidas importadas no se pueden editar.** El formulario exige
      territorio, conductor, punto de encuentro y horario; la importación no
      trajo ninguno. Apretar "Editar" en cualquiera es un callejón sin salida.
      Ahora se puede completar de a poco: lo ausente queda ausente y lo que ya
      estaba guardado se conserva. Fecha, hora y procedencia son de solo
      lectura; borrar historia está bloqueado.
- [x] **`salidas.notes` guarda datos que no son una observación.** La
      procedencia está en `salida_importacion_procedencia`, con el texto crudo
      y el JSON parseado, y `notes` vuelve a ser observación humana. El alias se
      relaciona sólo cuando la coincidencia exacta es única.

### Riesgo real

- [ ] **Rotar la contraseña que quedó commiteada en el README.** Sigue en el
      historial de git. Es el único pendiente que es un riesgo hoy.
- [ ] **Restringir la clave de MapTiler por dominio.** Ya está en `.env` como
      `VITE_MAPTILER_KEY` y el editor la usa, pero una clave de mapas viaja
      sí o sí al navegador: queda escrita en `dist/assets/editor-*.js` y
      cualquiera que abra la pantalla la puede copiar. La única defensa es la
      lista de dominios permitidos en el panel de MapTiler. Sin eso, la cuota
      es de quien la encuentre.
- [ ] **La clave sigue escrita a mano en `comparar-mapa.html`**, que es uno
      de los archivos sin trackear de la raíz. Si se commitea sin mirar,
      repite la historia del README. Ahora que está en `.env`, ese archivo
      debería leerla de ahí o borrarse.
- [ ] **`src/lib/mapsiMapStyle.ts` no lo usa nadie.** Son 164 líneas para
      recolorear el estilo de MapTiler, escritas y nunca conectadas. O se usa
      cuando se decida el motor del mapa, o se borra.

### Higiene

- [ ] 43 commits en `mapa-por-manzanas` sin mergear a `main`.
- [ ] ~20 archivos sin trackear en la raíz (`banco-tema.html`, `bench-manzanas.html`,
      `comparar-mapa.html`, `demo-manzanas.html`, `respaldo-simulado.json`,
      `dev-dist/`…). Decidir qué se commitea y qué se borra.
- [ ] Cambios sin commitear de Codex en `src/lib/supabase.ts`,
      `src/pages/ImportacionPage.tsx`, `src/styles/importacion.css`, `.gitignore`.
- [ ] El editor no funciona sin señal: falta cachear los tiles y encolar los
      guardados. Tampoco es instalable todavía.
- [ ] Mapa de calor de cobertura.

---

## 5. Bugs conocidos que no toqué

- **`<button>` adentro de otro `<button>`** en la tabla de conductores
  (`driver-availability-table`). HTML inválido, React lo tira por consola en cada
  render, y hace ambiguo qué se clickea. Es previo al trabajo de UI.
- **Las tablas se encimaban en pantalla angosta** (los teléfonos se montaban
  sobre la disponibilidad). Verificado que ya pasaba en el tema Mapsi, así que no
  lo introdujo el tema nuevo. A 1440 px se ve bien. Es responsive de `index.css`.

---

## 6. Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Método de UI (el que pidió Mateo aplicar) | `/Users/macm1pro16toponly/Documents/Estracom Viajes/docs/METODO-UI.md` |
| Referencia arrivd (método sí, estética no) | `…/Estracom Viajes/docs/design-reference/MASTER_UI_DESIGN_SYSTEM.md` |
| Panel de Estracom, la estética que sí quiere | `…/Estracom Viajes/src/app/globals.css` y `src/app/panel/` |
| Vista del hermano | `src/pages/PredicacionPage.tsx` + `src/styles/vista-hermano.css` |
| Tema del admin | `src/styles/theme-hermano.css` (probar con `?theme=hermano`) |
| Editor de manzanas | `editor-manzanas.html` |
| Aviso "lo que falta" de cada módulo | `src/components/Falta.tsx` |
