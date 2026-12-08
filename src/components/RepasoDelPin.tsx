import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../styles/bienvenida.css'
import {
  LECCIONES, claveDeBienvenida, conHechas, etiquetasDe, leccionesPara, leerRegistro, loTuyo,
  nombreDelRepaso, recorridoDe, recorridoRapido, siguienteSinAprender,
  type IdLeccion, type Registro, type Repaso, type Tramo, type VistaHermano,
} from '../lib/bienvenida'
import type { ContextoHermano } from '../lib/vistaHermano'
import { bloquearFondo } from '../lib/vistaHermanoFondo'
import { Bienvenida } from './Bienvenida'
import { CierreDelRepaso, GuiaPin } from './GuiaPin'
import { Icono } from './Icono'
import { PinCompanero } from './PinCompanero'

/**
 * EL REPASO DEL PIN
 *
 * Une las tres partes:
 *   - la bienvenida, la primera vez que esa cuenta entra en ese teléfono;
 *   - el repaso sobre las pantallas de verdad, lección por lección;
 *   - «Cómo se usa», en «Mi cuenta», para volver a verlo cuando haga falta.
 *
 * Lo único que guarda es en el teléfono: qué ritmo eligió y qué lecciones ya
 * vio. No escribe nada en la base.
 */

function leer(usuario: string | null): Registro | null {
  if (!usuario) return null
  try {
    return leerRegistro(localStorage.getItem(claveDeBienvenida(usuario)))
  } catch {
    return null
  }
}

function guardar(usuario: string | null, registro: Registro) {
  if (!usuario) return
  try {
    localStorage.setItem(claveDeBienvenida(usuario), JSON.stringify(registro))
  } catch {
    /* sin almacenamiento: vale por esta vez */
  }
}

type Corrida = { n: number; tramos: Tramo[]; rapido: boolean; leccion: IdLeccion | null }
type Cierre = { titulo: string; detalle?: string; lista: IdLeccion[]; siguiente: IdLeccion | null; repetir: IdLeccion | null }

export type RepasoDelPinProps = {
  /** La cuenta. Sin cuenta no hay bienvenida. */
  usuario: string | null
  nombre: string | null
  saludo: string
  contexto: ContextoHermano | null | undefined
  /** El número de su territorio, si tiene uno. */
  territorio: string | null
  /** Ya se sabe qué tiene esa persona: recién ahí se la saluda. */
  listo: boolean
  paso: number
  alElegirTamanio: (paso: number) => void
  vista: VistaHermano
  irA: (vista: VistaHermano) => void
  /** Cierra lo que haya abierto (mapa, grupo, historial) para empezar limpio. */
  despejar: () => void
  comoSeUsa: boolean
  alCerrarComoSeUsa: () => void
}

export function RepasoDelPin({
  usuario, nombre, saludo, contexto, territorio, listo, paso, alElegirTamanio,
  vista, irA, despejar, comoSeUsa, alCerrarComoSeUsa,
}: RepasoDelPinProps) {
  const [registro, setRegistro] = useState<Registro | null>(() => leer(usuario))
  const [otraVez, setOtraVez] = useState(false)
  const [corrida, setCorrida] = useState<Corrida | null>(null)
  const [cierre, setCierre] = useState<Cierre | null>(null)
  const cuenta = useRef(0)

  const tengoTerritorio = Boolean(territorio)
  const nivel: Repaso = registro?.repaso ?? 'justo'
  const leccionesDe = useCallback(
    (n: Repaso) => leccionesPara({ contexto, tengoTerritorio, nivel: n }),
    [contexto, tengoTerritorio],
  )
  const lecciones = useMemo(() => leccionesDe(nivel), [leccionesDe, nivel])
  const etiquetas = useMemo(() => etiquetasDe(contexto, territorio), [contexto, territorio])
  const hechas = registro?.hechas ?? []

  const anotar = useCallback(
    (ids: readonly IdLeccion[]): IdLeccion[] => {
      const base: Registro = registro ?? { v: 1, repaso: 'justo', hechas: [] }
      if (ids.length === 0) return base.hechas
      const nuevo = conHechas(base, ids)
      guardar(usuario, nuevo)
      setRegistro(nuevo)
      return nuevo.hechas
    },
    [registro, usuario],
  )

  const correr = useCallback(
    (tramos: Tramo[], rapido: boolean, leccion: IdLeccion | null) => {
      if (tramos.length === 0) return
      despejar()
      setCierre(null)
      cuenta.current += 1
      setCorrida({ n: cuenta.current, tramos, rapido, leccion })
    },
    [despejar],
  )
  const empezarLeccion = useCallback((id: IdLeccion) => correr(recorridoDe(id), false, id), [correr])

  const alTerminarBienvenida = (repaso: Repaso, empezar: boolean) => {
    const nuevo: Registro = { v: 1, repaso, hechas: registro?.hechas ?? [] }
    guardar(usuario, nuevo)
    setRegistro(nuevo)
    setOtraVez(false)
    if (!empezar || repaso === 'sin-repaso') return
    const tuyas = loTuyo(leccionesDe(repaso))
    if (repaso === 'mucho') correr(recorridoRapido(tuyas), true, null)
    else {
      const primera = siguienteSinAprender(tuyas, nuevo.hechas) ?? tuyas[0]
      if (primera) empezarLeccion(primera)
    }
  }

  const alTerminarGuia = useCallback(
    (vistas: IdLeccion[]) => {
      const ahora = anotar(vistas)
      despejar()
      setCorrida(null)
      if (!corrida) return
      if (corrida.rapido) {
        setCierre({
          titulo: 'Ya viste lo tuyo.',
          detalle: 'Para verlo despacio, tocá el botón de tu cuenta y después «Cómo se usa».',
          lista: [...new Set(corrida.tramos.map((t) => t.leccion))],
          siguiente: null,
          repetir: null,
        })
        return
      }
      const id = corrida.leccion
      if (!id) return
      const tuyas = loTuyo(lecciones)
      const lista = tuyas.includes(id) ? tuyas : lecciones.includes(id) ? lecciones.filter((l) => !tuyas.includes(l)) : [id]
      const siguiente = siguienteSinAprender(lista, ahora)
      const quedanMas = !siguiente && lecciones.some((l) => !ahora.includes(l))
      setCierre({
        titulo: LECCIONES[id].cierre,
        detalle: quedanMas ? 'Hay más para ver en «Cómo se usa», tocando el botón de tu cuenta.' : undefined,
        lista,
        siguiente,
        repetir: nivel === 'poco' ? id : null,
      })
    },
    [anotar, corrida, despejar, lecciones, nivel],
  )

  const alSalirDeLaGuia = useCallback(
    (vistas: IdLeccion[]) => {
      anotar(vistas)
      despejar()
      setCorrida(null)
    },
    [anotar, despejar],
  )

  const bienvenida = Boolean(usuario) && !corrida && !cierre && (otraVez || (registro === null && listo))
  const hojaComoSeUsa = comoSeUsa && !bienvenida && !corrida && !cierre

  return (
    <>
      {bienvenida && (
        <Bienvenida
          saludo={saludo}
          nombre={nombre}
          paso={paso}
          alElegirTamanio={alElegirTamanio}
          etiquetas={etiquetas}
          leccionesDe={leccionesDe}
          alTerminar={alTerminarBienvenida}
        />
      )}

      {hojaComoSeUsa && (
        <ComoSeUsa
          lecciones={lecciones}
          hechas={hechas}
          ritmo={nivel === 'sin-repaso' ? null : nombreDelRepaso(nivel)}
          rapido={nivel === 'mucho'}
          alCerrar={alCerrarComoSeUsa}
          alElegir={(id) => {
            alCerrarComoSeUsa()
            empezarLeccion(id)
          }}
          alVerTodoRapido={() => {
            alCerrarComoSeUsa()
            correr(recorridoRapido(lecciones), true, null)
          }}
          alVerBienvenida={() => {
            alCerrarComoSeUsa()
            setOtraVez(true)
          }}
        />
      )}

      {corrida && (
        <GuiaPin
          key={corrida.n}
          tramos={corrida.tramos}
          rapido={corrida.rapido}
          vista={vista}
          irA={irA}
          alTerminar={alTerminarGuia}
          alSalir={alSalirDeLaGuia}
        />
      )}

      {cierre && !corrida && (
        <CierreDelRepaso
          titulo={cierre.titulo}
          detalle={cierre.detalle}
          lista={cierre.lista}
          hechas={hechas}
          alSeguir={cierre.siguiente ? () => empezarLeccion(cierre.siguiente as IdLeccion) : undefined}
          alRepetir={cierre.repetir ? () => empezarLeccion(cierre.repetir as IdLeccion) : undefined}
          alCerrar={() => setCierre(null)}
        />
      )}
    </>
  )
}

type ComoSeUsaProps = {
  lecciones: IdLeccion[]
  hechas: readonly IdLeccion[]
  /** «Paso a paso», «Bien despacio»… */
  ritmo: string | null
  rapido: boolean
  alCerrar: () => void
  alElegir: (id: IdLeccion) => void
  alVerTodoRapido: () => void
  alVerBienvenida: () => void
}

/** La lista de lo que el pin sabe enseñar. Se abre desde «Mi cuenta». */
function ComoSeUsa({ lecciones, hechas, ritmo, rapido, alCerrar, alElegir, alVerTodoRapido, alVerBienvenida }: ComoSeUsaProps) {
  const cerrar = useRef<HTMLButtonElement>(null)
  const alCerrarRef = useRef(alCerrar)
  useEffect(() => {
    alCerrarRef.current = alCerrar
  }, [alCerrar])
  useEffect(() => {
    const soltar = bloquearFondo()
    cerrar.current?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrarRef.current()
    }
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('keydown', tecla)
      soltar()
    }
  }, [])

  return (
    <div className="sobre usa" role="dialog" aria-modal="true" aria-label="Cómo se usa">
      <div className="sobreBarra">
        <h2>Cómo se usa</h2>
        <button ref={cerrar} type="button" className="boton secundario" onClick={alCerrar}>
          <Icono nombre="cerrar" tamaño={18} />
          Cerrar
        </button>
      </div>
      <div className="usa-cuerpo">
        <div className="usa-cabeza">
          <p>Tocá lo que quieras aprender y te lo muestro en la pantalla. No se cambia nada: es solo para mirar.</p>
          <PinCompanero ancho={104} suelo="lima" sonrisa={1.1} />
        </div>
        <ul className="usa-lista">
          {lecciones.map((id, n) => {
            const hecha = hechas.includes(id)
            return (
              <li key={id}>
                <button type="button" className="usa-leccion" onClick={() => alElegir(id)}>
                  <span className={hecha ? 'bv-numero ok' : 'bv-numero'} aria-hidden="true">
                    {hecha ? <Icono nombre="tilde" tamaño={18} /> : n + 1}
                  </span>
                  <b>
                    {LECCIONES[id].titulo}
                    {hecha && <small>Ya la viste</small>}
                  </b>
                  <Icono nombre="siguiente" tamaño={22} />
                </button>
              </li>
            )
          })}
        </ul>
        {rapido && lecciones.length > 1 && (
          <button type="button" className="boton secundario usa-todo" onClick={alVerTodoRapido}>
            Ver todo en un repaso rápido
          </button>
        )}
        <p className="bv-nota usa-ritmo">
          {ritmo && (
            <>
              Te lo muestro así: <strong>{ritmo.toLowerCase()}</strong>.{' '}
            </>
          )}
          La letra y el ritmo se cambian en la bienvenida.
        </p>
        <button type="button" className="bv-ahora-no" onClick={alVerBienvenida}>
          Ver la bienvenida de nuevo
        </button>
      </div>
    </div>
  )
}
