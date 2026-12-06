import L from 'leaflet'

/** Cuánto dura la señal sobre el lugar marcado (lo mismo que la animación de la CSS). */
export const DURACION_SENAL_MS = 1600

/**
 * Panel propio de la señal (ronda «después», B: quedaba DEBAJO del círculo
 * de la letra y del punto azul). Leaflet pone los marcadores en 600 (ahí
 * están las letras) y «Dónde estoy» usa 640; la señal va arriba de los dos y
 * abajo de los controles (800) y de los avisos.
 */
export const PANEL_SENAL = 'senalDeMarca'
export const PANEL_SENAL_Z = 680

type ConPaneles = Pick<L.Map, 'getPane' | 'createPane'>

/** El panel de la señal, creado una sola vez por mapa. */
export function panelDeLaSenal(mapa: ConPaneles): string {
  if (!mapa.getPane(PANEL_SENAL)) {
    const panel = mapa.createPane(PANEL_SENAL)
    panel.style.zIndex = String(PANEL_SENAL_Z)
    panel.style.pointerEvents = 'none'
  }
  return PANEL_SENAL
}

/**
 * Una señal en el lugar tocado: «✓ E» que aparece y se va sola (meta M9 del
 * plan: además del color y del aviso de abajo, algo justo donde cayó el
 * dedo). Va directo al mapa y no a la capa de manzanas, que se borra y se
 * vuelve a pintar con cada marca. No se toca: no le roba el toque al mapa.
 */
export function mostrarSenalDeMarca(mapa: L.Map | null, donde: L.LatLngExpression, texto: string) {
  if (!mapa) return
  const limpio = texto.replace(/[<>&"]/g, '')
  const senal = L.marker(donde, {
    pane: panelDeLaSenal(mapa),
    interactive: false,
    keyboard: false,
    icon: L.divIcon({ className: '', iconSize: [0, 0], iconAnchor: [0, 0], html: `<span class="senalDeMarca">${limpio}</span>` }),
  }).addTo(mapa)
  window.setTimeout(() => senal.remove(), DURACION_SENAL_MS)
}
