import { useState } from 'react'
import { useAuth } from '../context/useAuth'
import { avisoAntesDeSalir, cerrarSesionConfirmada } from '../lib/cerrarSesion'
import { Icono } from './Icono'
import { Modal } from './Modal'
import '../styles/ingreso.css'

/**
 * «¿CERRAR SESIÓN?»: la pregunta, en una hoja de la app
 *
 * Cerrar sesión sin querer deja afuera a quien no se acuerda de la
 * contraseña. Por eso se pregunta siempre, y lo que queda resaltado es
 * quedarse: salir es el botón de borde. Si hay marcas o resultados sin
 * enviar, se dice acá mismo y no en un cartel del navegador.
 */
export function ConfirmarCerrarSesion({
  abierto,
  alCerrar,
}: {
  abierto: boolean
  alCerrar: () => void
}) {
  const { user } = useAuth()
  const [saliendo, setSaliendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pendientes = abierto ? avisoAntesDeSalir(user?.id) : null

  const salir = async () => {
    if (saliendo) return
    setSaliendo(true)
    setError(null)
    try {
      // Si sale bien no hay nada más que hacer acá: al cerrarse la sesión la
      // app lleva sola a la pantalla de ingreso y esta hoja se desmonta.
      await cerrarSesionConfirmada()
    } catch {
      setError('No pudimos cerrar la sesión. Revisá la conexión y volvé a intentar.')
    } finally {
      setSaliendo(false)
    }
  }

  return (
    <Modal abierto={abierto} alCerrar={alCerrar} titulo="¿Cerrar sesión?">
      <div className="hoja-salir">
        <p className="ingreso-texto">
          Para volver a entrar vas a necesitar tu usuario y tu contraseña.
        </p>
        {pendientes ? <p className="ingreso-texto" role="alert">{pendientes}</p> : null}
        {error ? <p className="ingreso-texto" role="alert">{error}</p> : null}
        <div className="ingreso-botones">
          <button
            type="button"
            className="ingreso-boton principal"
            disabled={saliendo}
            onClick={alCerrar}
          >
            No, quedarme
          </button>
          <button
            type="button"
            className="ingreso-boton"
            disabled={saliendo}
            onClick={() => void salir()}
          >
            <Icono nombre="cerrar" tamaño={18} />
            {saliendo ? 'Cerrando…' : 'Sí, cerrar sesión'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

/**
 * El «Cerrar sesión» de las pantallas de espera y de error de acceso: un
 * enlace aparte, lejos de la acción principal, que abre la hoja de arriba.
 */
export function SalirAparte() {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="ingreso-salida">
      <button type="button" className="ingreso-enlace" onClick={() => setAbierto(true)}>
        Cerrar sesión
      </button>
      <ConfirmarCerrarSesion abierto={abierto} alCerrar={() => setAbierto(false)} />
    </div>
  )
}
