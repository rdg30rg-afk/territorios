import { useAuth } from '../context/useAuth'
import { Icono } from './Icono'

/**
 * Aviso suave cuando la RE-comprobación del acceso falla por la red o tarda
 * (ronda «después», D/A/C). No tapa nada: va arriba, en el flujo de la
 * página, y no desmonta la pantalla. La app reintenta sola; el aviso se va
 * cuando la comprobación vuelve a salir bien.
 */
export function AvisoAccesoLento() {
  const { authWarning } = useAuth()
  if (!authWarning) return null
  return (
    <p className="aviso-acceso-lento" role="status">
      <Icono nombre="pendiente" tamaño={20} />
      {authWarning}
    </p>
  )
}
