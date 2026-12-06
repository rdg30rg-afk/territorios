import { useState, useSyncExternalStore } from 'react'
import {
  PASOS_PARA_INSTALAR,
  abiertaComoApp,
  alCambiarLaInstalacion,
  comoInstalar,
  estadoDeInstalacion,
  pedirInstalacion,
} from '../lib/instalarApp'
import { Icono } from './Icono'
import '../styles/ingreso.css'

/**
 * «Instalar la app» dentro de Mi cuenta. Estaba solo en el panel del
 * administrador; el hermano, que es quien más la usa en el teléfono, no
 * tenía cómo. Si el navegador deja pedirla, es un botón; si no, los pasos.
 * Ya instalada y abierta como app, no muestra nada.
 */
export function InstalarApp() {
  const estado = useSyncExternalStore(alCambiarLaInstalacion, estadoDeInstalacion, () => 'sin-aviso' as const)
  const [abriendo, setAbriendo] = useState(false)
  const modo = comoInstalar({
    estado,
    abiertaComoApp: abiertaComoApp(),
    userAgent: typeof navigator === 'undefined' ? '' : navigator.userAgent,
  })

  if (modo === 'nada') return null

  if (modo === 'boton') {
    return (
      <div className="cuenta-instalar">
        <button
          type="button"
          className="boton secundario"
          disabled={abriendo}
          onClick={() => {
            setAbriendo(true)
            void pedirInstalacion().finally(() => setAbriendo(false))
          }}
        >
          <Icono nombre="descargar" tamaño={18} />
          {abriendo ? 'Abriendo la instalación…' : 'Instalar la app'}
        </button>
      </div>
    )
  }

  return (
    <p className="cuenta-instalar-pasos" role={modo === 'lista' ? 'status' : undefined}>
      {modo === 'lista' ? null : <strong>Instalar la app. </strong>}
      {PASOS_PARA_INSTALAR[modo]}
    </p>
  )
}
