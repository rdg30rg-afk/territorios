import type { ReactNode } from 'react'
import { Icono } from './Icono'
import {
  ESTADOS_DE_LA_BARRA,
  MODOS_DE_LA_BARRA,
  textoDelModoActivo,
  type EstadoDeMarca,
  type ModoDeMarca,
} from '../lib/marcadoFacil'
import { deshacerBlindado } from '../lib/blindajeToques'
import '../styles/barra-marcado.css'

/**
 * Un toque que cayó entre dos manzanas: la pregunta va ADENTRO de la barra
 * (siempre a la vista), con un botón grande por manzana. Antes salía como
 * cartel sobre el mapa, arriba del dedo, y quedaba fuera de la pantalla o
 * tapado por «Dónde estoy» (ronda «después», A y D).
 */
export type PreguntaDeLaBarra = {
  texto: string
  opciones: ReadonlyArray<{ texto: string; alElegir: () => void }>
}

/**
 * La barra de marcado: fija abajo, a mano del pulgar, siempre a la vista
 * mientras se marca. La usan igual el publicador (mapa de la pestaña y mapa
 * grande) y el conductor (formulario de la salida): misma barra, mismos
 * botones, mismo lugar.
 *
 * Cambiar de estado o de «manzana» a «cuadra» es un toque, sin menús
 * plegados. Lo que se está marcando se dice con palabras y con icono arriba
 * de los botones (antes quedaba «No accesible» pegado y nadie se enteraba).
 *
 * Reglas de la vista del hermano: letra de 16 px o más, 56 px para lo que se
 * toca, 12 px entre botones y nunca solo color.
 */
export function BarraDeMarcado({
  estado,
  alElegirEstado,
  modo,
  alElegirModo,
  puedeDeshacer,
  onDeshacer,
  contador,
  nota,
  onTerminar,
  textoTerminar = 'Listo',
  fija = false,
  avisos,
  pregunta = null,
}: {
  estado: EstadoDeMarca
  alElegirEstado: (estado: EstadoDeMarca) => void
  modo: ModoDeMarca
  alElegirModo: (modo: ModoDeMarca) => void
  puedeDeshacer: boolean
  onDeshacer: () => void
  /** «7 de 15 manzanas hechas», o lo que eligió el conductor. */
  contador: string
  /** Una línea más: por ejemplo, que el conductor guarda al confirmar la salida. */
  nota?: string
  /** «Listo, terminé de marcar». Sin esto no se muestra. */
  onTerminar?: () => void
  textoTerminar?: string
  /** Pegada al borde de abajo de la pantalla (mapa de la pestaña). */
  fija?: boolean
  /** Los avisos de la calle (Deshacer, marcas pendientes), justo arriba de los botones. */
  avisos?: ReactNode
  /** «¿Cuál cuadra tocaste?»: el toque cayó entre dos manzanas. */
  pregunta?: PreguntaDeLaBarra | null
}) {
  const activo = ESTADOS_DE_LA_BARRA.find((e) => e.valor === estado) ?? ESTADOS_DE_LA_BARRA[0]
  return (
    <section className={fija ? 'barraMarcado fija' : 'barraMarcado'} aria-label="Marcar en el mapa">
      {pregunta ? (
        <div className="barraPregunta" role="group" aria-label="Elegí la cuadra">
          <p className="barraPreguntaTexto" role="status">
            <Icono nombre="pendiente" tamaño={22} />
            <span>{pregunta.texto}</span>
          </p>
          <div className="barraPreguntaOpciones">
            {pregunta.opciones.map((o) => (
              <button key={o.texto} type="button" className="barraBoton barraOpcion" onClick={o.alElegir}>
                <Icono nombre="marcar" tamaño={22} />
                {o.texto}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="barraArriba">
        <p className={`barraActivo estado-${estado}`} role="status">
          <Icono nombre={activo.icono} tamaño={22} />
          <span>Marcando: <strong>{textoDelModoActivo(estado, modo)}</strong></span>
        </p>
        {onTerminar ? (
          <button type="button" className="barraTerminar" data-guia="listo" onClick={onTerminar}>
            <Icono nombre="tilde" tamaño={20} />
            {textoTerminar}
          </button>
        ) : null}
      </div>
      <div className="barraEstados" role="group" aria-label="Qué marcás">
        {ESTADOS_DE_LA_BARRA.map((e) => (
          <button
            key={e.valor}
            type="button"
            className={`barraBoton estado-${e.valor}`}
            aria-pressed={estado === e.valor}
            onClick={() => alElegirEstado(e.valor)}
          >
            <Icono nombre={estado === e.valor ? 'tilde' : e.icono} tamaño={22} />
            {e.texto}
          </button>
        ))}
      </div>
      <div className="barraFila">
        <div className="barraModos" role="group" aria-label="Qué tocás en el mapa">
          {MODOS_DE_LA_BARRA.map((m) => (
            <button
              key={m.valor}
              type="button"
              className="barraBoton"
              aria-pressed={modo === m.valor}
              onClick={() => alElegirModo(m.valor)}
            >
              <Icono nombre={modo === m.valor ? 'tilde' : m.icono} tamaño={22} />
              {m.texto}
            </button>
          ))}
        </div>
        <button type="button" className="barraBoton barraDeshacer" data-guia="deshacer" disabled={!puedeDeshacer} onClick={deshacerBlindado(onDeshacer)}>
          <Icono nombre="deshacer" tamaño={22} />
          Deshacer
        </button>
      </div>
      {/* Los avisos van en el renglón del contador y lo reemplazan mientras
          se ven (ronda «después»): encima del mapa tapaban hasta 238 px. El
          «Deshacer» es el de la barra, siempre en el mismo lugar: el del
          aviso aparecía bajo el dedo y un doble toque borraba la marca. */}
      {avisos ? <div className="avisosCalle enBarra">{avisos}</div> : null}
      <p className="barraContador">
        <Icono nombre="cobertura" tamaño={20} />
        <span>{contador}{nota ? <> · {nota}</> : null}</span>
      </p>
    </section>
  )
}

/** En el mapa grande, mirando: el botón para empezar sin volver a la pantalla de atrás. */
export function BarraParaEmpezar({ onEmpezar }: { onEmpezar: () => void }) {
  return (
    <section className="barraMarcado" aria-label="Marcar en el mapa">
      <button type="button" className="barraEmpezar" onClick={onEmpezar}>
        <Icono nombre="marcar" tamaño={22} />
        Empezar a marcar
      </button>
    </section>
  )
}
