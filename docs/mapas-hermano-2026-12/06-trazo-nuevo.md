# 06 · El trazo nuevo de las cuadras: paralela hacia adentro

5 de diciembre de 2026. Es código y no toca la base: no se escribió nada en Supabase, no se levantó la app y no se abrió el editor. Viene después del diagnóstico de `03-dibujos-y-ajuste.md`, punto 4.

## En una línea

Ahora cada cuadra se corre **en paralelo** hacia adentro de su manzana, en vez de llevar cada punto «hacia el centro». Medido sobre la copia de la base (702 manzanas, 3.101 cuadras), las cuadras inclinadas pasan de 696 a **0**, las quebradas de 784 a **0** y las que salían de su manzana de 271 a **0**. El mapa del hermano, el toque y el formulario del conductor usan la misma línea.

## Cifras

Medido con `scripts/medir-trazo-cuadras.mjs`. El pintado viejo y el nuevo se miden con la misma vara: cada 0,5 m del trazo se toma la distancia a la cuadra real. Con esta vara el viejo da casi lo mismo que en el doc 03 (691 / 759 / 270).

| Sobre las 3.101 cuadras | Hoy («hacia el centro», 9 m) | Nuevo (paralela) |
|---|---|---|
| Inclinadas (las puntas difieren más de 2 m) | 696 (22 %) | **0** |
| Quebradas más de 1 m (la «V») | 784 (25 %) | **0** |
| Quebradas más de 2 m | 454 | **0** |
| Con algún punto fuera de su manzana | 271 (8,7 %) | **0** |
| Separación del borde, p10 / p50 / p90 | 2,5 / 6,1 / 8,5 m | 6,97 / 7,00 / 7,02 m |
| Variación de la separación dentro de una cuadra, p50 / p90 | 1,35 / 4,46 m | 0 / 0,16 m |
| Cuadras parejas (varían 20 cm o menos) | — | 2.842 (92 %) |
| Cuadras con la corrida achicada | — | 24 (mínimo 2,2 m) |
| Cuadras que quedaron sobre el borde (no entró ninguna corrida) | — | 0 |
| Esquinas entre dos cuadras de la misma manzana: hueco p50 / p90 | — | 0 / 0,08 m |
| Esquinas con más de 0,5 m / más de 2 m de hueco | — | 85 / 42 |

Sobre los datos ajustados (`datos/ajustado/`) da igual: 0 inclinadas, 0 quebradas, 0 afuera, 2.963 cuadras parejas y hueco p90 en las esquinas de 0,01 m. El pintado nuevo no depende del ajuste de datos.

Las 42 esquinas con más de 2 m de hueco son dos casos: o una de las dos cuadras tuvo que achicar la corrida (es corta y no entraban 7 m), o la esquina es muy aguda y las puntas se recortan para no pisarse (56/g, por ejemplo). No hay ninguna cuadra que pise a otra.

Para repetir la medición (lee la copia de solo lectura, no la base):

```
node --experimental-strip-types scripts/medir-trazo-cuadras.mjs docs/mapas-hermano-2026-12/datos
node --experimental-strip-types scripts/medir-trazo-cuadras.mjs docs/mapas-hermano-2026-12/datos/ajustado
```

## Cómo se calcula la línea

Está en `src/lib/trazoCuadra.ts` (`trazoCuadra` y `trazoDeLado`). Es una función pura, sin Leaflet.

1. La cuadra se simplifica con una tolerancia de 0,4 m. Los nodos de OSM casi alineados, que eran los que hacían la «V», desaparecen.
2. El lado de adentro se decide con un punto de prueba dentro del polígono. Ya no se usa el centro guardado de la manzana, que en 23 manzanas cae afuera.
3. Cada tramo se corre por su normal. Los quiebres se unen en la intersección de las rectas corridas. Si un tramo corto queda dado vuelta, se saca y se vuelve a unir.
4. Cada punta termina en la **bisectriz de su esquina**. Así dos cuadras de una misma esquina se encuentran en un punto. En una esquina hacia afuera la punta se acorta. En una esquina hacia adentro, como la de una manzana en L, se estira hasta encontrar a la otra. Si el borde sigue derecho, se corta a escuadra.
5. Después se controla contra el polígono. Todo punto tiene que caer adentro y a más de la corrida menos medio metro del borde. Las muestras se toman lo bastante juntas como para que el borde no pueda asomar entre dos. Si una punta no cumple, se recorta. Si no cumple el medio, o la cuadra queda de menos del 40 % de su largo real, **se achica la corrida** (×0,7, hasta 1 m) en vez de deformar la línea. Si no entra nada, la línea queda sobre el borde, que tampoco sale de la manzana (con los datos de hoy no pasa nunca).
6. La corrida es una sola por manzana: `min(7 m, 0,35 × 2·área/perímetro)`. Son 7 m, como en el editor (`corridaAdentro(..., 7)`), y en las manzanas chicas, menos.

`trazoDeLado` guarda el resultado por geometría. Pintar y tocar calculan la línea una sola vez.

## Dónde se usa

- **Mapa del hermano** (`PredicacionPage.tsx`, `dibujarPropio`): se fue `haciaAdentro`.
- **Toque** (`resolverToque` → `src/lib/toqueCuadra.ts`, `elegirCuadraDelLado`):
  - Primero se decide la **manzana**: aquella en la que cayó el toque, o la más cercana si cayó en un hueco.
  - Después, dentro de esa manzana, la cuadra cuya línea dibujada está más cerca.
  - Si el toque queda a menos de 4 px del eje, entre dos manzanas (o en medio de una avenida con hueco), **no marca**. Dice «Tocá más cerca de la manzana que querés marcar: ¿la d o la e?». El aviso sale arriba de la página y también sobre el mapa, donde se tocó (se va solo a los 3,5 s), con `role="status"` y letra de 16 px o más.
  - Caso B8 con la geometría real de 14/d y 14/e, a zoom 17 y 18: los toques justo en el borde dan «dudoso»; los corridos 6 y 12 px hacia la e eligen la e; hacia la d, la d.
  - `elegirCuadra.ts` queda igual: lo siguen usando el modo «Manzana entera» y sus tests.
- **Formulario del conductor** (`SalidaCoverageForm.tsx`):
  - Se dibuja la misma paralela. Las dos cuadras de una calle ya no quedan una encima de la otra.
  - Cuando el dedo se apoya, se elige con `elegirCuadraDelLado`. Al arrastrar se sigue usando la línea más cercana, que ahora está del lado correcto.
  - Las zonas de toque invisibles de 28 px de las cuadras enfrentadas se pisan. Su clic ahora también decide por el lado de la calle, no por la zona que quedó arriba.

## Estilo del trazo

Está en `src/lib/estiloTrazo.ts` y es el mismo en el mapa del hermano y en el del conductor (T8).

- **Halo**: debajo de cada cuadra marcada va un contorno blanco que asoma 1,5 px de cada lado (T6).
  - Las cuadras van en un panel propio de Leaflet (`cuadras`, z-index 450): arriba de las manzanas (400) y abajo de las letras (600).
  - Hacía falta un panel aparte porque el de las manzanas se pinta en `multiply`, y ahí el blanco no se ve.
  - El panel no recibe toques (`pointer-events: none`).
- **Puntas y uniones redondas** y `smoothFactor` 0,25 en las cuadras. En las manzanas del mapa del hermano, el `smoothFactor` 0,25 va solo mientras se marca.
- **Grosor según el zoom**: lo marcado va de 4 px (zoom 15) a 8 px (zoom 19 o más), y lo sin marcar de 3 a 5 px.
  - Se recalcula al cambiar el zoom (y al agregar cada cuadra) sin volver a dibujar el mapa.
  - Desde zoom 15,25 nunca pasa del 25 % del ancho de una manzana de 62 m. A zoom 15 justo, 4 px son el 26 %. El mínimo de 4 px y ese tope no entran juntos (T10).
- **Nunca solo color** (T7):
  - Recorrida va lisa, «No accesible» en puntos y «Para revisitar» en rayas largas. Sin marcar va fina y sin halo.
  - Los guiones se miden en grosores. Con la punta redonda cada guion crece medio grosor de cada lado, así que el hueco visible es al menos un grosor.
  - Los colores son los de antes.
- **Relleno**: al marcar, el relleno de las manzanas baja al 45 % (0,9 → 0,41) para que se vean las calles (T9).
  - El estado se sigue leyendo en el borde, en el signo de la letra y en el trazo de las cuadras.
  - En el formulario del conductor pasa lo mismo en el modo «Dibujar con el dedo».
  - El fondo y los nombres de las calles no se tocaron: los agrega otro cambio, encima.

## Pruebas

- `tests/trazo-cuadra.test.mjs`: usa geometrías reales en `tests/fixtures/trazo-cuadra-manzanas.json`. Es un recorte de `datos/` con los territorios 14 y 59 enteros y algunas manzanas raras sueltas. Prueba:
  - cuadra paralela en todo T14, mostrando que el pintado viejo ahí inclinaba y quebraba;
  - cuadras con nodos intermedios salen rectas;
  - esquina en L (1/f): las seis esquinas se juntan, incluida la de 270°;
  - lado de 12,6 m (59/s): se achica la corrida y las otras cuadras conservan los 7 m; la ochava de 13,85 m (14/a) entra con 7 m;
  - manzana triangular (59/e);
  - ninguna cuadra fuera ni pegada al borde;
  - pico (73/e) y sliver (60/h);
  - B8 (14/d y 14/e quedan una de cada lado);
  - si encuentra la copia entera (`docs/mapas-hermano-2026-12/datos` o la variable `TRAZO_DATOS`), la recorre completa y exige 0 afuera, 0 quebradas y 0 inclinadas. Si no la encuentra, ese test se saltea.
- `tests/toque-cuadra.test.mjs`: B8 a zoom 17 y 18 con la geometría real; un caso en que la línea de enfrente está más cerca pero el toque es de la otra manzana; el ancho de la franja dudosa; la avenida con hueco; el texto del aviso.
- `tests/estilo-trazo.test.mjs`: T6, T7, T9 y T10; el panel; que el grosor siga al zoom; el aviso con letra de 16 px o más.
- `tests/salida-coverage-form.test.mjs`: el simulacro de Leaflet ahora tiene paneles, eventos y proyección. Dos tests nuevos: las cuadras enfrentadas no se pisan, y el clic sobre el eje no marca mientras que corrido 6 px marca la del lado correcto.
- `tests/vista-hermano-calle.test.mjs`: el test que fijaba `haciaAdentro` y `weight: ok || guiones ? 7 : 5,` ahora exige otras cosas:
  - que no quede `haciaAdentro`;
  - que pintar y tocar usen la misma `trazoDeLado`;
  - que el toque pase por `elegirCuadraDelLado` y, si es dudoso, avise;
  - que en la página no haya grosores clavados para las cuadras;
  - que `ponerFondo` prepare el panel;
  - que el formulario importe las mismas tres piezas.

  Las tres libs nuevas entran además en la regla de «sin `import.meta.env` ni Supabase».

## Lo que queda

- El editor (`editor-manzanas.html`) sigue con su `corridaAdentro` «hacia el centro» de 7 m. La distancia ya es la misma, pero la forma no. Y la vista vieja `public/vista-hermano.html` mantiene sus 9 m (la fija `tests/caras-paridad.test.mjs`). No se tocaron.
- Las 24 cuadras achicadas y las 42 esquinas con hueco de más de 2 m son casi todas de manzanas con dibujo raro (T58, T60/h, T24/d) o de cuadras de 12–20 m. El ajuste de datos del doc 03 las reduce, pero no hace falta para que el trazo salga prolijo.
- Falta mirarlo en un teléfono (T1–T5 en capturas). Acá no se levantó la app.
