import L from 'leaflet'

/** Cuánto dura la señal sobre el lugar marcado (lo mismo que la animación de la CSS). */
export const DURACION_SENAL_MS = 1600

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
    interactive: false,
    keyboard: false,
    icon: L.divIcon({ className: '', iconSize: [0, 0], iconAnchor: [0, 0], html: `<span class="senalDeMarca">${limpio}</span>` }),
  }).addTo(mapa)
  window.setTimeout(() => senal.remove(), DURACION_SENAL_MS)
}
