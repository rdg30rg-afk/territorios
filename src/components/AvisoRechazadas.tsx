import { Icono } from './Icono'
import { textoDeRechazadas, totalDelConteo, type Conteo } from '../lib/marcasPendientes'

/**
 * «2 cuadras no se guardaron · Ver cuáles». Va con los otros avisos de la
 * calle, también dentro de la barra mientras se marca (auditoría del marcado,
 * M6): antes el cartel quedaba arriba de «Mi territorio», detrás del mapa
 * grande, y la manzana volvía a su color sin que nadie se enterara.
 */
export function AvisoRechazadas({ rechazadas, onVer }: { rechazadas: Conteo; onVer: () => void }) {
  const hay = totalDelConteo(rechazadas) > 0
  // La región vive siempre, aunque esté vacía (ver AvisoDeshacer).
  return (
    <div className="avisoCalle avisoRechazadas" role="status" hidden={!hay}>
      {hay && (
        <>
          <Icono nombre="error" tamaño={24} className="avisoCalleIcono" />
          <span className="avisoCalleTexto">{textoDeRechazadas(rechazadas)}.</span>
          <button type="button" className="avisoCalleBoton" onClick={onVer}>
            <Icono nombre="buscar" tamaño={22} />
            Ver cuáles
          </button>
        </>
      )}
    </div>
  )
}
