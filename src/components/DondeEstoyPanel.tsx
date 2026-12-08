/**
 * Lo que se ve de «Dónde estoy»: el botón grande y el cartel de estado.
 * Lo arma y lo mete en el mapa `useDondeEstoy` (src/lib/useDondeEstoy.tsx).
 */
import type { VistaUbicacion } from '../lib/ubicacion'
import { Icono } from './Icono'
import '../styles/donde-estoy.css'

const SIGNO: Partial<Record<VistaUbicacion['clase'], string>> = {
  buscando: '…',
  aca: '●',
  debil: '!',
  fuera: '↗',
  negada: '✕',
  'sin-senal': '!',
  'no-disponible': '✕',
  pausada: 'Ⅱ',
}

export function PanelDondeEstoy({
  vista,
  ubicado = false,
  volver,
  onTocar,
  onVolver,
}: {
  vista: VistaUbicacion
  /** El punto azul está en el mapa: el botón se ve activo (relleno y con el centro lleno). */
  ubicado?: boolean
  /** La vista se fue del territorio o el GPS dice que estás fuera. */
  volver: boolean
  onTocar: () => void
  onVolver: () => void
}) {
  const hayTexto = Boolean(vista.titulo || vista.detalle)
  const signo = vista.signo ?? SIGNO[vista.clase]
  return (
    <>
      <button
        type="button"
        className="dondeEstoyBoton"
        onClick={onTocar}
        aria-busy={vista.clase === 'buscando'}
        data-ubicado={ubicado ? 'si' : undefined}
      >
        <svg className="dondeEstoyIcono" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          {/* El centro lleno solo con el punto en el mapa: activo no es solo color. */}
          {ubicado ? <circle cx="12" cy="12" r="4" fill="currentColor" /> : null}
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M12 1v4M12 19v4M1 12h4M19 12h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span>{vista.boton}</span>
      </button>
      {/* Un solo cartel: lo que pasa y, si hace falta, cómo volver. Antes eran
          dos piezas sueltas con dos estilos (tarjeta con raya y botón con borde). */}
      <div
        className="dondeEstoyAviso"
        data-vacio={!hayTexto && !volver ? 'si' : undefined}
        data-solo={!hayTexto && volver ? 'si' : undefined}
      >
        <div className="dondeEstoyEstado" role="status" aria-live="polite" data-clase={vista.clase}>
          {hayTexto ? (
            <>
              {/* La flecha apunta de verdad (vista.signo); si no hay, el signo del estado. */}
              {signo ? <span className="dondeEstoySigno" aria-hidden="true">{signo}</span> : null}
              <div className="dondeEstoyTexto">
                {vista.titulo ? <p className="dondeEstoyTitulo">{vista.titulo}</p> : null}
                {vista.detalle ? <p className="dondeEstoyDetalle">{vista.detalle}</p> : null}
              </div>
            </>
          ) : null}
        </div>
        {/* También aparece con el GPS apagado, si se arrastró lejos. */}
        {volver ? (
          <button type="button" className="dondeEstoyVolver" onClick={onVolver}>
            <Icono nombre="territorios" tamaño={22} />
            Volver al territorio
          </button>
        ) : null}
      </div>
    </>
  )
}
