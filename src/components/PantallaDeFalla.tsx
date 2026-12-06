import { Component, type ReactNode } from 'react'
import { reportarError } from '../lib/reportarError'
import '../styles/ingreso.css'

/**
 * LA PANTALLA DE FALLA
 *
 * Si una pantalla se rompe al dibujarse, React desmonta todo y queda la
 * página en blanco: sin mensaje y sin nada que tocar. Esto la reemplaza por
 * un cartel que dice qué pasó y cómo salir.
 *
 * Un error atrapado acá ya no llega a `window.onerror`, así que el aviso a
 * `errores_cliente` se manda a mano: sin eso, poner esta pantalla habría
 * dejado de registrar justo las fallas más graves.
 *
 * También cae acá cuando, después de una publicación, el teléfono pide un
 * pedazo de la versión vieja que ya no existe: «Volver a cargar» lo resuelve.
 */
export class PantallaDeFalla extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false }

  static getDerivedStateFromError() {
    return { fallo: true }
  }

  componentDidCatch(error: unknown) {
    reportarError(error)
  }

  render() {
    if (!this.state.fallo) return this.props.children
    return (
      <div className="falla">
        <section className="falla-tarjeta" role="alert">
          <h1>Esta pantalla no se pudo mostrar</h1>
          <p className="ingreso-texto">
            No es algo que hayas hecho vos. Tocá «Volver a cargar». Si vuelve a pasar, avisale a
            tu superintendente.
          </p>
          <div className="ingreso-botones">
            <button
              type="button"
              className="ingreso-boton principal"
              onClick={() => window.location.reload()}
            >
              Volver a cargar
            </button>
          </div>
          <div className="ingreso-salida">
            <button
              type="button"
              className="ingreso-enlace"
              onClick={() => window.location.assign('/')}
            >
              Ir al inicio
            </button>
          </div>
        </section>
      </div>
    )
  }
}
