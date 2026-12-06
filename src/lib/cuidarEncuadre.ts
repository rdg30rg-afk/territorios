/**
 * El encuadre de un mapa del hermano, con el espacio que de verdad queda.
 *
 * Dos reglas (limpieza de diciembre de 2026):
 *
 * 1. Todo encuadre deja libre la franja de controles de abajo
 *    (`ENCUADRE_CON_FRANJA`): ni «Dónde estoy» ni − + tapan una manzana.
 * 2. Cuando la caja cambia de tamaño (aparece o se va la barra de marcado,
 *    cambia el tamaño de letra, gira el teléfono) el mapa se vuelve a medir
 *    y, SOLO si el hermano no lo movió desde el último encuadre automático,
 *    se vuelve a encuadrar. Antes, al entrar a marcar, el mapa perdía 125 px
 *    y el territorio quedaba cortado detrás de la barra.
 *
 * No rompe «el mapa no se aleja solo al marcar»: que lleguen datos no mueve
 * nada (esto solo escucha el tamaño de la caja), y si el hermano acercó o
 * arrastró, deja de estar «en casa» y nada lo reencuadra hasta que toque
 * «Volver al territorio».
 */
import type L from 'leaflet'
import { ENCUADRE_CON_FRANJA, hayQueReencuadrar } from './encuadreMapa'

export type CuidadorDeEncuadre = {
  /** Encuadra el territorio (al abrir, o porque lo pidió la persona). */
  encuadrar: () => boolean
  /** La caja pudo haber cambiado: medir y, si sigue «en casa», reencuadrar. */
  medir: () => void
  /** La vista de ahora la puso un encuadre y nadie la movió. */
  enCasa: () => boolean
  soltar: () => void
}

export function cuidarEncuadre(
  mapa: L.Map,
  limites: () => L.LatLngBounds | null,
  opciones: {
    encuadre?: L.FitBoundsOptions
    /** Qué hacer cuando la caja cambia de tamaño, si no alcanza con `medir`. */
    alCambiarDeTamanio?: () => void
  } = {},
): CuidadorDeEncuadre {
  const encuadre = opciones.encuadre ?? ENCUADRE_CON_FRANJA
  let enCasa = false
  let encuadrando = false
  let vivo = true

  const tamanio = () => {
    const caja = mapa.getContainer()
    return { ancho: caja.clientWidth, alto: caja.clientHeight }
  }

  const encuadrar = () => {
    const b = limites()
    const { ancho, alto } = tamanio()
    if (!vivo || !b || ancho <= 0 || alto <= 0) return false
    encuadrando = true
    try {
      mapa.fitBounds(b, encuadre)
    } finally {
      encuadrando = false
    }
    enCasa = true
    return true
  }

  // Todo movimiento que no sea un encuadre de acá es de la persona: el dedo,
  // + y −, «Dónde estoy». `invalidateSize` no dispara `movestart`.
  const seMovio = () => { if (!encuadrando) enCasa = false }
  mapa.on('movestart zoomstart', seMovio)

  const medir = () => {
    if (!vivo) return
    mapa.invalidateSize({ animate: false, pan: false })
    if (hayQueReencuadrar({ enCasa }, tamanio())) encuadrar()
  }

  const observador = typeof ResizeObserver === 'undefined'
    ? null
    : new ResizeObserver(() => { if (vivo) (opciones.alCambiarDeTamanio ?? medir)() })
  observador?.observe(mapa.getContainer())

  const soltar = () => {
    if (!vivo) return
    vivo = false
    observador?.disconnect()
    mapa.off('movestart zoomstart', seMovio)
  }
  mapa.once('unload', soltar)

  return { encuadrar, medir, enCasa: () => enCasa, soltar }
}
