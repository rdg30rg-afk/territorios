/**
 * Que ningún control sobre el mapa deje pasar el toque al mapa, y que un
 * toque doble no caiga donde no se quiso.
 *
 * Ronda «después» (C, gravedad 4): tocar «Volver al territorio» marcaba la
 * manzana que quedaba debajo del botón. El botón desaparece en el mismo
 * toque (el mapa vuelve y ya no hace falta), y el segundo evento del toque
 * (el `click` que algunos teléfonos y herramientas mandan de más, o el de un
 * dedo que tocó dos veces) cae sobre el mapa recién encuadrado. Por eso dos
 * reglas, para TODOS los controles (+ y −, «Dónde estoy», «Volver», carteles,
 * barra y avisos):
 *
 * 1. Un toque cuyo objetivo está adentro de un control no es del mapa.
 * 2. Durante `ESPERA_TRAS_CONTROL_MS` después de tocar cualquier botón, el
 *    mapa no marca nada.
 *
 * Y la inversa (ronda «después», B): durante `ESPERA_TRAS_MARCA_MS` después de
 * marcar, el «Deshacer» no hace nada (el segundo toque de un doble toque
 * borraba la marca recién puesta).
 */

export const ESPERA_TRAS_CONTROL_MS = 400
export const ESPERA_TRAS_MARCA_MS = 400

/** Lo que está sobre el mapa y no es el mapa. */
export const SELECTOR_CONTROLES =
  '.leaflet-control-container, .leaflet-control, [data-sobre-mapa], button, a[href], input, select, label'

type ConClosest = { closest?: (selector: string) => unknown }

function esControl(objetivo: unknown): boolean {
  const el = objetivo as ConClosest | null
  return Boolean(el && typeof el.closest === 'function' && el.closest(SELECTOR_CONTROLES))
}

export function crearBlindaje(ahora: () => number = () => Date.now()) {
  let ultimoControl = -Infinity
  let ultimaMarca = -Infinity
  return {
    /** Se tocó algo: si fue un control, el mapa espera un momento. */
    registrar(objetivo: unknown) {
      if (esControl(objetivo)) ultimoControl = ahora()
    },
    /** ¿Este toque es del mapa? */
    tocaElMapa(objetivo: unknown): boolean {
      if (esControl(objetivo)) return false
      return ahora() - ultimoControl >= ESPERA_TRAS_CONTROL_MS
    },
    /** Se acaba de marcar en el mapa. */
    marco() {
      ultimaMarca = ahora()
    },
    /** ¿Vale este toque en «Deshacer»? */
    puedeDeshacer(): boolean {
      return ahora() - ultimaMarca >= ESPERA_TRAS_MARCA_MS
    },
  }
}

/** Uno para toda la página: un botón de la barra cuenta para cualquier mapa. */
export const blindaje = crearBlindaje(() =>
  typeof performance !== 'undefined' ? performance.now() : Date.now(),
)

let escuchando = false

/**
 * Escucha en captura, en todo el documento, para enterarse aunque el control
 * frene la propagación (Leaflet lo hace con + y −, y «Dónde estoy» también).
 * Se instala una sola vez.
 */
export function escucharControles(doc: Pick<Document, 'addEventListener'> | null = typeof document === 'undefined' ? null : document) {
  if (escuchando || !doc) return
  escuchando = true
  const registrar = (e: Event) => blindaje.registrar(e.target)
  for (const tipo of ['pointerdown', 'touchstart', 'mousedown', 'click']) {
    doc.addEventListener(tipo, registrar, { capture: true, passive: true })
  }
}

/** Para el `click` de Leaflet: ¿lo tomo como toque en el mapa? */
export function toqueDelMapa(e: { originalEvent?: Event } | null | undefined): boolean {
  return blindaje.tocaElMapa(e?.originalEvent?.target ?? null)
}

type MapaConClick<E> = { on(tipo: 'click', fn: (e: E) => void): unknown }

/**
 * `mapa.on('click', …)` con el blindaje puesto. Todos los mapas que marcan lo
 * usan: el de la pestaña, el grande y el del conductor.
 */
export function alTocarElMapa<E extends { originalEvent?: Event }>(mapa: MapaConClick<E>, fn: (e: E) => void) {
  escucharControles()
  mapa.on('click', (e) => {
    if (!toqueDelMapa(e)) return
    blindaje.marco()
    fn(e)
  })
}

/**
 * Envuelve un «Deshacer»: justo después de tocar el mapa no hace nada (el
 * segundo toque de un doble toque no borra la marca recién puesta).
 */
export function deshacerBlindado(fn: () => void): () => void {
  return () => {
    if (blindaje.puedeDeshacer()) fn()
  }
}
