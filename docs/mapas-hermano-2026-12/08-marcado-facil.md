# 08 · Marcar fácil y los errores de la ronda «antes»

Diciembre de 2026. Rama `worktree-agent-a75cce8d3be76cc6c`, que sale de `dev` (a9465e3).
Fuentes: `05-ronda-antes-A/B/C/D.md`; `01`, puntos 5 y 8; `02`, ideas 5, 6, 7, 9 y 10; `04`, M1–M10 y L1–L6.

No toqué el trazo de las cuadras, `elegirCuadra.ts`, la ubicación, los nombres de calles ni el fondo del mapa: los trabajan otros dos programadores.
La lógica nueva está en archivos nuevos. `PredicacionPage.tsx` cambió lo justo.

## Los errores

| # | Error | Causa | Arreglo | Test |
|---|---|---|---|---|
| 1 | Deshacer no deshace y la pantalla muestra un estado distinto del de la base | (a) Cuando otra pestaña confirmaba una marca, la sacaba de la cola compartida. Esta pestaña no la sumaba a `confirmed`, así que la pantalla volvía al estado base viejo y Deshacer calculaba sobre ese estado equivocado. (b) Marcar y deshacer encolaban cuadra por cuadra: si fallaba una, la manzana quedaba a medias. (c) Mientras se guardaba una marca, el toque siguiente se descartaba sin aviso (`encolando.current`). (d) Solo se podía deshacer la última marca, y solo durante 8 s. | `conciliarCobertura.ts`: lo que desaparece de la cola sin haber estado en `error` cuenta como confirmado (la cola solo saca lo confirmado o lo que se descarta a mano). La pantalla es la base, más lo confirmado, más lo que está en la cola, en ese orden (`estadosEnPantalla`). `enqueueAll` guarda todas las cuadras con una sola escritura o no guarda ninguna. Los toques van en fila, uno detrás de otro, y ninguno se pierde. Deshacer usa una pila de 5 marcas, de la última para atrás. El aviso dura 12 s y Deshacer queda fijo en la barra. Si el toque no cambia nada, se avisa «La manzana D ya estaba recorrida: no cambió nada». | `marcado-facil.test.mjs` (los que empiezan con «1:»), `deshacer-marca.test.mjs` (12 s) y `vista-hermano-calle.test.mjs` |
| 2 | El mapa se reencuadra solo y se aleja a zoom 15 al empezar | Un efecto volvía a encuadrar cada vez que cambiaban `encuadre` o `hoja`. `encuadre` cambiaba con cada recarga de manzanas, es decir, con cada marca confirmada. Además, la primera vez encuadraba con la caja oculta, que mide 0 px, y eso daba zoom 15. En el mapa grande, el ResizeObserver dependía de `formas`, que también cambia con cada marca. | `encuadreMapa.ts` → `hayQueEncuadrar`: se encuadra una sola vez por territorio, con la caja ya medida, y después solo si la persona lo pide. En el mapa grande, el ResizeObserver depende de `[mapaVivo]` y encuadra solo en los primeros 1,2 s, mientras nadie haya tocado el mapa. | `marcado-facil.test.mjs` («2:») y `marcado-facil-reglas.test.mjs` («2:») |
| 3 | Salto de página de 230 px tras cada toque | El bloque `.hoja` de la cola aparecía y se iba con cada marca («N marcas guardadas…, esperando enviarse»). El texto « · guardando…» también entraba y salía. | El bloque queda oculto salvo que haya un error o marcas rechazadas. Lo que está en camino lo dice el aviso de abajo. | `marcado-facil-reglas.test.mjs` («3:») |
| 4 | Avisos cortados con «…» en «Muy grande» | `-webkit-line-clamp` y `nowrap` en `.avisoCalleTexto` | El texto se parte en varios renglones y el botón baja si no entra | Reglas («4:») |
| 5 | El botón «Letra» queda 74 px fuera de la pantalla a 390 px | `.barra-controles` tenía `flex: 0 0 auto` y el encabezado no se partía en renglones | `.barra` con `flex-wrap`; los controles pueden achicarse y pasar al renglón de abajo | Reglas («5:») |
| 6 | Una manzana mixta se pinta entera como «revisitar» | `resumirManzana` devolvía `aparte` sin decir que también tenía cuadras recorridas | `mixta` en `ResumenDeManzana`. `pinta` tiene una rama propia: verde claro, sin guiones, con ↻ o ✕. La leyenda suma la entrada. | `marcado-facil.test.mjs` («6:», el caso de la G) y reglas |
| 7 | No había forma de volver al territorio | — | Aparece cuando el centro de la vista se sale del territorio agrandado un 25 % (`seFueDelTerritorio`). Está en el mapa de la pestaña, en el mapa grande y en el del conductor. *Al integrar con «Dónde estoy» (07) quedó un solo botón por mapa: vive en la columna de `useDondeEstoy` / `DondeEstoyPanel` y aparece también si el GPS dice que estás fuera; `VolverAlTerritorio.tsx` se sacó porque tapaba al botón «Dónde estoy».* | `marcado-facil.test.mjs` («7:») y reglas («7:») |
| 8 | Formulario del conductor (`SalidaCoverageForm`) | (a) La carga dependía de `queue.remoteRevision`: cada confirmación recargaba el mapa y borraba lo elegido. (b) Lo elegido era un `Set` con un solo estado, así que cambiar de modo o de estado lo borraba todo. (c) Solo existía «Descartar selección». (d) El mapa era fijo, sin zoom y llegaba hasta el nivel 17. | Ahora la carga se hace solo al abrir y con «Actualizar mapa». `remoteRevision` solo actualiza lo que ya está informado. Lo elegido es un borrador que guarda el estado de cada cuadra (`alternarEnBorrador`), y tocar de nuevo con el mismo estado la saca. Hay + y −, se puede arrastrar, el zoom llega a 20 y el doble toque no hace zoom. Se usa la misma barra y la misma elección por toque (`elegirCuadra`) que en el mapa del publicador. Se guarda todo junto con `enqueueAll`. El resumen dice «Manzanas A y B enteras · 2 cuadras de la E». | `salida-coverage-form.test.mjs` (reescrito, 14 tests), `marcado-facil.test.mjs` («8:») y el contrato |

## Las mejoras

**Barra de marcado (`BarraDeMarcado.tsx` y `barra-marcado.css`)**
- Va fija abajo, encima de las pestañas.
- Arriba dice qué se está marcando, con ícono y con palabras («Marcando: Para revisitar · una cuadra»).
- Tiene cuatro estados: «Recorrida», «Revisitar», «No se pudo» y «Quitar».
- Tiene dos modos («Manzana» y «Cuadra»), el botón «Deshacer» y el contador «7 de 15 manzanas hechas».
- Ya no hay `<details>`: cualquier cambio es un solo toque. Marcar una manzana o una cuadra lleva 1 toque, o 2 si hay que cambiar el estado.
- «Quitar» se usa para una sola marca y después la barra vuelve a «Recorrida».
- En el mapa grande, si no se está marcando, aparece «Empezar a marcar».

**Al marcar**
- La cuadra o la manzana cambia de color en el momento.
- Aparece una señal en el lugar tocado («✓ E») y el teléfono vibra 30 ms donde se puede.
- Sale el aviso «Marcaste la cuadra de arriba de la manzana E · Deshacer», que dura 12 s.
- La cuadra se nombra por el lado de la manzana donde está. Si dos cuadras de la misma manzana caen del mismo lado, se usa el número.

**Reglas que se cumplen**
- Letra de 16 px o más.
- Lo que se toca mide 56 px o más.
- Hay 12 px entre botones.
- Cada botón lleva ícono y palabra.
- Lo elegido muestra una tilde, además del color.

**Archivos nuevos:** `marcadoFacil.ts`, `conciliarCobertura.ts`, `encuadreMapa.ts`, `senalDeMarca.ts`, `BarraDeMarcado.tsx`, `VolverAlTerritorio.tsx` y `barra-marcado.css`.

**Archivos cambiados:** `coverageOutbox.ts` (`enqueueAll`), `useCoverageOutbox.ts`, `deshacerMarca.ts`, `estadoManzana.ts`, `AvisoDeshacer.tsx`, `InformePredicacionFlow.tsx`, `vista-hermano-marcado.css` y `PredicacionPage.tsx`.

## Tests que cambiaron (y por qué)

- **`deshacer-marca`:** pasó de 8 s a 12 s, que es lo que se buscaba.
- **`vista-hermano-calle`:** Deshacer ahora es `enqueueAll(...)`, no un `enqueue` por cuadra.
- **`predicacion-informe-contract`:** pedía los eventos `pointerdown`, `pointermove` y `pointerup` y la palabra «completa». Ahora se elige tocando, arrastrar mueve el mapa y se dice «entera». El test comprueba que el mapa responde al toque (`click`), que existe `alternarEnBorrador`, que hay control de zoom, que el mapa se puede arrastrar y que se guarda todo con `enqueueAll`.
- **`salida-coverage-form`:** se reescribió el arnés completo. Ahora los toques pasan por el handler de `click` del mapa y por la elección real.

## Lo que no se hizo o queda por mirar

- **No lo probé en un navegador.** Está prohibido levantar servidores. Todo se verificó con tests en Node, `tsc`, `oxlint` y `build`. Antes de publicar hay que pasarlo a mano en el teléfono a 390 px, con «Muy grande».
- **Inferir la confirmación tiene un riesgo.** Si una pestaña quedó congelada mucho tiempo y otra descartó a mano una marca rechazada, la congelada puede tomarla como confirmada hasta que recargue la base. Pasa poco: hay que descartar a mano y la carga siguiente lo corrige.
- **`pinta()` en `PredicacionPage.tsx` tiene una rama nueva chica** para la manzana mixta. Está en una zona que comparte con quien trabaja en el pintado; conviene que lo revise.
- **No hace falta cambiar la base.** No hay migración.
- **El vibrado no funciona en iPhone.** Por eso también se avisa con el color, la señal en el lugar y el texto.
