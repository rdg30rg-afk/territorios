/**
 * «ESPERÁ LA APROBACIÓN», para quien pegó el código de su grupo.
 *
 * Con la migración 20261206020000 el código ya no da acceso solo: la cuenta
 * queda esperando al superintendente. Una cuenta sin acceso no puede leer casi
 * nada, así que esto pregunta por la única puerta que tiene
 * (`mi_pedido_de_grupo`) y lo dice en palabras. No muestra nada si no hay
 * pedido o si ya lo aprobaron.
 *
 * Cómo enchufarla (dentro de `.vh`, arriba de <CampoCodigoGrupo/>):
 *
 *   <EsperaAprobacionGrupo vuelta={vecesQueSePegoElCodigo} alAprobar={refrescarPerfil} />
 */
import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { avisoDeEspera, miPedidoDeGrupo, type PedidoDeGrupo } from '../lib/territorioDelGrupo'
import { Icono } from './Icono'
import '../styles/territorio-del-grupo.css'

export type EsperaAprobacionGrupoProps = {
  /** Cambiarlo vuelve a preguntar (por ejemplo, después de pegar un código). */
  vuelta?: number
  /**
   * Se llama una vez cuando el pedido que se vio esperando pasa a aprobado: es el
   * momento de refrescar el perfil. No se llama al montar (si refrescar el
   * perfil vuelve a montar la pantalla, sería un bucle).
   */
  alAprobar?: () => void
}

export function EsperaAprobacionGrupo({ vuelta = 0, alAprobar }: EsperaAprobacionGrupoProps) {
  const [pedido, setPedido] = useState<PedidoDeGrupo | null>(null)
  const [propia, setPropia] = useState(0)
  const vioEspera = useRef(false)
  // `alAprobar` puede ser una función nueva en cada render: no es motivo para volver a preguntar.
  const alAprobarActual = useRef(alAprobar)
  useEffect(() => {
    alAprobarActual.current = alAprobar
  })

  useEffect(() => {
    if (!supabase) return
    let vivo = true
    miPedidoDeGrupo(supabase)
      .then((fila) => {
        if (!vivo) return
        setPedido(fila)
        if (fila?.estado === 'esperando') {
          vioEspera.current = true
        } else if (fila?.estado === 'aprobado' && vioEspera.current) {
          vioEspera.current = false
          alAprobarActual.current?.()
        }
      })
      .catch(() => {
        // Sin conexión no se inventa un estado: se deja lo último que se supo.
      })
    return () => {
      vivo = false
    }
  }, [vuelta, propia])

  const aviso = avisoDeEspera(pedido)
  if (!aviso) return null

  return (
    <div className={`espera-aprobacion ${aviso.tono}`} role="status">
      <Icono nombre={aviso.tono === 'espera' ? 'pendiente' : 'error'} tamaño={24} />
      <div>
        <strong>{aviso.titulo}</strong>
        <span>{aviso.detalle}</span>
        {aviso.tono === 'espera' ? (
          <button type="button" className="boton secundario" onClick={() => setPropia((n) => n + 1)}>
            <Icono nombre="reintentar" tamaño={20} />
            Fijarme si ya me aprobaron
          </button>
        ) : null}
      </div>
    </div>
  )
}
