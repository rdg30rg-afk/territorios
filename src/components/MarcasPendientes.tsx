import { Icono } from './Icono'
import { textoDeEnvio, type Conteo, type ModoDeEnvio } from '../lib/marcasPendientes'

/**
 * "Sin señal · falta enviar 1 manzana" / "Todo enviado". Siempre con icono y palabras:
 * el color del aviso solo acompaña. Si algo se trabó y hay señal, ofrece
 * reintentar con un botón de 56 px.
 */
export function MarcasPendientes({
  modo,
  porEnviar,
  conError,
  enLinea,
  onReintentar,
}: {
  modo: ModoDeEnvio
  /** Lo que falta enviar, en manzanas y cuadras. */
  porEnviar: Conteo
  conError: boolean
  enLinea: boolean
  onReintentar: () => void
}) {
  const frase = textoDeEnvio(modo, { porEnviar, conError, enLinea })
  // La región vive siempre, aunque esté vacía (ver AvisoDeshacer).
  return (
    <div className={`avisoCalle marcasPendientes ${modo}`} role="status" hidden={!frase}>
      {frase && (
        <>
          <Icono nombre={frase.icono} tamaño={24} className="avisoCalleIcono" />
          <span className="avisoCalleTexto">{frase.texto}</span>
          {modo === 'pendientes' && conError && enLinea && (
            <button type="button" className="avisoCalleBoton" onClick={onReintentar}>
              <Icono nombre="reintentar" tamaño={22} />
              Reintentar
            </button>
          )}
        </>
      )}
    </div>
  )
}
