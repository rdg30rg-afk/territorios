import { useEffect, useState } from 'react'
import type L from 'leaflet'
import { Icono } from './Icono'
import { seFueDelTerritorio, type Caja } from '../lib/encuadreMapa'

const aCaja = (b: L.LatLngBounds): Caja => ({ sur: b.getSouth(), oeste: b.getWest(), norte: b.getNorth(), este: b.getEast() })

/**
 * «Volver al territorio»: aparece cuando un arrastre (o el «−») dejó el
 * territorio fuera de la vista. Antes no había forma de volver: había que
 * cerrar el mapa o cambiar de pestaña (ronda «antes», B y D).
 *
 * Va sobre el mapa, arriba a la derecha (el + y el − están a la izquierda),
 * con palabra y 56 px. Quien lo usa lo pone dentro de una caja con
 * `position: relative`.
 */
export function VolverAlTerritorio({
  mapa,
  limites,
  onVolver,
}: {
  mapa: L.Map | null
  limites: L.LatLngBounds | null
  /** Encuadra al territorio: es lo único que mueve el mapa sin que la persona lo arrastre. */
  onVolver: () => void
}) {
  const [lejos, setLejos] = useState(false)
  useEffect(() => {
    if (!mapa || !limites) { setLejos(false); return }
    const territorio = aCaja(limites)
    const mirar = () => {
      try { setLejos(seFueDelTerritorio(aCaja(mapa.getBounds()), territorio)) } catch { setLejos(false) }
    }
    mirar()
    mapa.on('moveend', mirar)
    mapa.on('zoomend', mirar)
    return () => {
      mapa.off('moveend', mirar)
      mapa.off('zoomend', mirar)
    }
  }, [mapa, limites])

  return (
    <button
      type="button"
      className="volverAlTerritorio"
      hidden={!lejos}
      onClick={(evento) => {
        evento.stopPropagation()
        onVolver()
      }}
    >
      <Icono nombre="territorios" tamaño={22} />
      Volver al territorio
    </button>
  )
}
