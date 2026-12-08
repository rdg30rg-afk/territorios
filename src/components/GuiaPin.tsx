import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import '../styles/bienvenida.css'
import {
  LECCIONES, NOMBRE_DE_VISTA, type IdLeccion, type Paso, type Tramo, type VistaHermano,
} from '../lib/bienvenida'
import { Icono } from './Icono'
import { ManoDelPin, PinCompanero } from './PinCompanero'

/**
 * EL PIN ENSEÑA SOBRE LA PANTALLA DE VERDAD
 *
 * Oscurece todo menos lo único que importa en ese paso, y abajo (o arriba, si
 * lo iluminado está abajo) dice una sola frase.
 *
 * - Paso de TOCAR: el agujero deja pasar el toque. Avanza cuando la persona
 *   toca lo iluminado. Lo demás no responde: no se puede tocar otra cosa por
 *   error.
 * - Paso de MIRAR: nada responde, tampoco lo iluminado. Avanza con
 *   «Entendido». Así se enseñan las acciones que guardan algo (marcar, pedir,
 *   devolver) sin guardar nada.
 * - Si lo que hay que mostrar todavía no existe para esa persona, se lo dice
 *   con palabras y no señala un lugar vacío.
 */

type Caja = { x: number; y: number; ancho: number; alto: number }

const AIRE = 8
const ESPERA_DEL_BLANCO_MS = 1500

function buscarBlanco(nombre: string): HTMLElement | null {
  for (const nodo of document.querySelectorAll<HTMLElement>(`[data-guia="${nombre}"]`)) {
    const r = nodo.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return nodo
  }
  return null
}

/**
 * La página tiene una barra fija arriba y las pestañas fijas abajo. Lo que
 * está en la página (no en una hoja ni en esas barras) pasa por debajo de
 * ellas: el recuadro iluminado no se mete ahí.
 */
function bordesDeLaPagina(nodo: HTMLElement): { techo: number; piso: number } {
  let techo = 0
  let piso = window.innerHeight
  if (nodo.closest('.sobre, .barra, .pestanias, .barraMarcado')) return { techo, piso }
  const barra = document.querySelector('.vh > .barra')?.getBoundingClientRect()
  const pestanias = document.querySelector('.vh > .pestanias')?.getBoundingClientRect()
  if (barra && barra.height > 0) techo = Math.max(0, barra.bottom)
  if (pestanias && pestanias.height > 0) piso = Math.min(piso, pestanias.top)
  return { techo, piso }
}

function medir(nodo: HTMLElement): Caja {
  const r = nodo.getBoundingClientRect()
  const { techo, piso } = bordesDeLaPagina(nodo)
  const arriba = Math.max(techo, r.top - AIRE)
  const abajo = Math.min(piso, r.bottom + AIRE)
  const izquierda = Math.max(0, r.left - AIRE)
  const derecha = Math.min(window.innerWidth, r.right + AIRE)
  return { x: izquierda, y: arriba, ancho: Math.max(0, derecha - izquierda), alto: Math.max(0, abajo - arriba) }
}

function mismaCaja(a: Caja | null, b: Caja | null) {
  if (!a || !b) return a === b
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.ancho - b.ancho) < 1 && Math.abs(a.alto - b.alto) < 1
}

export type GuiaPinProps = {
  tramos: Tramo[]
  /** Repaso rápido: se cambia de pestaña solo y cada lección es un paso. */
  rapido: boolean
  vista: VistaHermano
  irA: (vista: VistaHermano) => void
  /** Llegó al final. Recibe las lecciones que vio enteras. */
  alTerminar: (vistas: IdLeccion[]) => void
  /** «Salir del repaso». Recibe las que alcanzó a ver enteras. */
  alSalir: (vistas: IdLeccion[]) => void
}

type Hallazgo = { clave: string; estado: 'esta' | 'falta'; caja: Caja | null }

export function GuiaPin({ tramos, rapido, vista, irA, alTerminar, alSalir }: GuiaPinProps) {
  const [i, setI] = useState(0)
  // Lo que se encontró vale solo para el paso en que se buscó (`clave`): al
  // cambiar de paso no queda nada del anterior, ni por un instante.
  const [hallazgo, setHallazgo] = useState<Hallazgo | null>(null)
  const [cajaMarco, setCajaMarco] = useState<Caja | null>(null)
  const nodo = useRef<HTMLElement | null>(null)
  const marco = useRef<HTMLDivElement>(null)
  const entendido = useRef<HTMLButtonElement>(null)

  const tramo = i < tramos.length ? tramos[i] : null
  const real = tramo?.paso ?? null
  // Está en otra pestaña: primero se llega. Rápido, lo lleva el pin; si no,
  // se le enseña a tocar la pestaña, que es parte de aprender.
  const faltaIr = Boolean(real?.vista && real.vista !== vista)
  const tocaPestania = faltaIr && !rapido
  const paso: Paso | null = !real
    ? null
    : tocaPestania && real.vista
      ? {
          blanco: `pestania-${real.vista}`,
          orden: `Tocá «${NOMBRE_DE_VISTA[real.vista]}».`,
          ayuda: 'Está abajo de todo.',
          avanza: 'tocar',
        }
      : real
  const blanco = faltaIr && rapido ? undefined : paso?.blanco
  const clave = `${i}|${faltaIr ? 'ir' : 'aca'}|${blanco ?? ''}`
  const visto = hallazgo?.clave === clave ? hallazgo : null
  const estado: 'buscando' | 'esta' | 'falta' =
    !paso || (faltaIr && rapido) ? 'buscando' : !blanco ? 'esta' : (visto?.estado ?? 'buscando')
  const caja = visto?.caja ?? null
  const opcional = Boolean(paso?.opcional)

  const vistas = useCallback(
    (hasta: number) => {
      // Una lección cuenta como vista cuando ya pasaron todos sus pasos.
      const pendientes = new Set(tramos.slice(hasta).map((t) => t.leccion))
      return [...new Set(tramos.slice(0, hasta).map((t) => t.leccion))].filter((id) => !pendientes.has(id))
    },
    [tramos],
  )

  const avanzar = useCallback(
    (cortarLeccion = false) => {
      setI((actual) => {
        let siguiente = actual + 1
        if (cortarLeccion) {
          while (siguiente < tramos.length && tramos[siguiente].leccion === tramos[actual]?.leccion) siguiente += 1
        }
        return siguiente
      })
    },
    [tramos],
  )

  // Fin del recorrido.
  const termino = i >= tramos.length
  useEffect(() => {
    if (termino) alTerminar(vistas(tramos.length))
    // Avisa una sola vez, al llegar al final.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termino])

  // Repaso rápido: a la pestaña que hace falta se va solo.
  const irSolo = faltaIr && rapido ? real?.vista : undefined
  useEffect(() => {
    if (irSolo) irA(irSolo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [irSolo])

  // Buscar lo que hay que iluminar, traerlo a la vista y seguirlo si se mueve.
  useEffect(() => {
    nodo.current = null
    if (!blanco) return
    const empezo = Date.now()
    let trajo = false
    const mirar = () => {
      const encontrado = nodo.current?.isConnected ? nodo.current : buscarBlanco(blanco)
      if (!encontrado) {
        nodo.current = null
        if (Date.now() - empezo > ESPERA_DEL_BLANCO_MS) {
          setHallazgo((antes) => (antes?.clave === clave ? antes : { clave, estado: 'falta', caja: null }))
        }
        return
      }
      nodo.current = encontrado
      if (!trajo) {
        trajo = true
        // Las barras de arriba y de abajo son fijas: no hay que traerlas.
        const fijo = encontrado.closest('.pestanias, .barra, .sobreBarra, .barraMarcado')
        if (!fijo) {
          // Lo alto (la tarjeta de la salida, la lista) se alinea arriba, que
          // es donde empieza a leerse; lo chico va al medio.
          if (encontrado.getBoundingClientRect().height > window.innerHeight * 0.5) {
            encontrado.scrollIntoView({ block: 'start', inline: 'nearest' })
            const { techo } = bordesDeLaPagina(encontrado)
            if (techo > 0) window.scrollBy(0, -(techo + 14))
          } else {
            encontrado.scrollIntoView({ block: 'center', inline: 'nearest' })
          }
        }
      }
      const nueva = medir(encontrado)
      setHallazgo((antes) =>
        antes?.clave === clave && antes.estado === 'esta' && mismaCaja(antes.caja, nueva)
          ? antes
          : { clave, estado: 'esta', caja: nueva },
      )
    }
    mirar()
    const reloj = window.setInterval(mirar, 160)
    window.addEventListener('resize', mirar)
    window.addEventListener('scroll', mirar, true)
    return () => {
      window.clearInterval(reloj)
      window.removeEventListener('resize', mirar)
      window.removeEventListener('scroll', mirar, true)
    }
  }, [clave, blanco])

  // Lo que falta y es opcional se saltea sin decir nada.
  useEffect(() => {
    if (estado === 'falta' && opcional) avanzar()
  }, [estado, opcional, avanzar, clave])

  // Paso de tocar: avanza cuando toca lo iluminado. (El de la pestaña avanza
  // solo, porque al cambiar de pestaña ya no hace falta ir.)
  const hayQueTocar = Boolean(paso && paso.avanza === 'tocar' && estado === 'esta' && caja && !tocaPestania)
  useEffect(() => {
    if (!hayQueTocar) return
    let reloj = 0
    const toque = (evento: MouseEvent) => {
      if (reloj === 0 && nodo.current && evento.target instanceof Node && nodo.current.contains(evento.target)) {
        // Un momento, para que se vea lo que abrió ese toque.
        reloj = window.setTimeout(() => avanzar(), 280)
      }
    }
    document.addEventListener('click', toque, true)
    return () => document.removeEventListener('click', toque, true)
  }, [hayQueTocar, avanzar, clave])

  const falta = estado === 'falta'
  const entero = estado === 'esta' && caja && caja.ancho > 0 && caja.alto > 0 ? caja : null
  // Lo iluminado está en la mitad de abajo: el pin sube para no taparlo. Lo
  // que ocupa media pantalla o más se lee desde arriba: el pin queda abajo.
  const alto = entero ? entero.alto > window.innerHeight * 0.5 : false
  const arriba = entero && !alto ? entero.y + entero.alto / 2 > window.innerHeight * 0.55 : false
  // El recuadro no sigue por debajo de la hoja del pin.
  const tope = !arriba && cajaMarco ? cajaMarco.y - 84 : null
  const hueco =
    entero && tope !== null && entero.y + entero.alto > tope && tope - entero.y > 120
      ? { ...entero, alto: tope - entero.y }
      : entero
  const texto = falta && paso?.siFalta ? paso.siFalta : (paso?.orden ?? '')
  const ayuda = falta && paso?.siFalta ? undefined : paso?.ayuda
  const seMira = Boolean(paso) && !tocaPestania && (paso?.avanza === 'mirar' || falta)

  // Dónde quedó la hoja del pin, para tirar el caminito de puntos.
  useLayoutEffect(() => {
    const m = marco.current
    if (!m) return
    const r = m.getBoundingClientRect()
    const nueva = { x: r.left, y: r.top, ancho: r.width, alto: r.height }
    setCajaMarco((antes) => (mismaCaja(antes, nueva) ? antes : nueva))
  }, [clave, estado, caja, arriba, texto])

  useEffect(() => {
    if (seMira && estado !== 'buscando') entendido.current?.focus({ preventScroll: true })
  }, [seMira, estado, clave])

  if (!tramo || !paso) return null

  const cuenta = rapido ? `Repaso rápido · ${tramo.numero} de ${tramo.de}` : `Paso ${tramo.numero} de ${tramo.de}`
  const ultimo = i === tramos.length - 1

  let ruta: { d: string; x: number; y: number } | null = null
  if (hueco && cajaMarco) {
    const sx = arriba ? cajaMarco.x + cajaMarco.ancho * 0.3 : cajaMarco.x + cajaMarco.ancho - 76
    const sy = arriba ? cajaMarco.y + cajaMarco.alto + 10 : cajaMarco.y - 78
    const ex = Math.min(Math.max(sx, hueco.x + 26), hueco.x + hueco.ancho - 26)
    const ey = arriba ? hueco.y - 12 : hueco.y + hueco.alto + 12
    if (Math.abs(ey - sy) > 34 && (arriba ? ey > sy : ey < sy)) {
      const cx = (sx + ex) / 2 + 34
      const cy = (sy + ey) / 2
      ruta = { d: `M${sx.toFixed(0)},${sy.toFixed(0)} Q${cx.toFixed(0)},${cy.toFixed(0)} ${ex.toFixed(0)},${ey.toFixed(0)}`, x: ex, y: ey }
    }
  }

  return (
    <div className="guia-capa">
      {hueco ? (
        <>
          <i className="guia-velo" style={{ left: 0, top: 0, right: 0, height: hueco.y }} />
          <i className="guia-velo" style={{ left: 0, top: hueco.y + hueco.alto, right: 0, bottom: 0 }} />
          <i className="guia-velo" style={{ left: 0, top: hueco.y, width: hueco.x, height: hueco.alto }} />
          <i className="guia-velo" style={{ left: hueco.x + hueco.ancho, top: hueco.y, right: 0, height: hueco.alto }} />
          {/* Mirar: lo iluminado tampoco responde. */}
          {!hayQueTocar && !tocaPestania && (
            <i className="guia-tapa" style={{ left: hueco.x, top: hueco.y, width: hueco.ancho, height: hueco.alto }} />
          )}
          <i className="guia-aro" style={{ left: hueco.x, top: hueco.y, width: hueco.ancho, height: hueco.alto }} />
          {ruta && (
            <svg className="guia-ruta" aria-hidden="true" focusable="false">
              <path d={ruta.d} fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeDasharray="0.1 13" />
              <circle cx={ruta.x} cy={ruta.y} r="6.5" fill="#fff" />
            </svg>
          )}
        </>
      ) : (
        <i className="guia-velo" style={{ inset: 0 }} />
      )}

      <div ref={marco} className={arriba ? 'guia arriba' : 'guia abajo'}>
        <PinCompanero className="guia-asoma" pose="asoma" ancho={112} mirada={arriba ? [-6, 12] : [-9, -11]} />
        <div className="guia-hoja" role="dialog" aria-label={`Repaso: ${LECCIONES[tramo.leccion].titulo}`}>
          <p className="guia-paso">{cuenta}</p>
          <p className="guia-orden" role="status">
            {estado === 'buscando' && blanco ? '…' : texto}
          </p>
          {ayuda && estado !== 'buscando' && <p className="guia-ayuda">{ayuda}</p>}
          <div className="guia-botones">
            <button type="button" className="guia-salir" onClick={() => alSalir(vistas(i))}>
              Salir del repaso
            </button>
            {seMira && estado !== 'buscando' && (
              <button
                ref={entendido}
                type="button"
                className="guia-entendido"
                onClick={() => avanzar(falta && Boolean(paso.siFalta))}
              >
                {ultimo ? 'Listo' : 'Entendido'}
                <Icono nombre={ultimo ? 'tilde' : 'siguiente'} tamaño={20} />
              </button>
            )}
          </div>
        </div>
        <ManoDelPin className="guia-mano uno" ancho={32} />
        <ManoDelPin className="guia-mano dos" ancho={32} />
      </div>
    </div>
  )
}

export type CierreProps = {
  /** «Ya sabés marcar.» */
  titulo: string
  detalle?: string
  /** Lo tuyo, para ver qué quedó tildado. */
  lista: IdLeccion[]
  hechas: readonly IdLeccion[]
  /** Hay otra para ver: el botón principal la arranca. */
  alSeguir?: () => void
  /** «Verla otra vez», para quien va despacio. */
  alRepetir?: () => void
  alCerrar: () => void
}

/** El final de una lección: queda anotada y se puede seguir o dejar para otro día. */
export function CierreDelRepaso({ titulo, detalle, lista, hechas, alSeguir, alRepetir, alCerrar }: CierreProps) {
  const principal = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    principal.current?.focus({ preventScroll: true })
  }, [])
  // La última palabra va resaltada, como en los títulos de la bienvenida.
  const corte = titulo.trimEnd().lastIndexOf(' ')
  const antes = corte > 0 ? titulo.slice(0, corte) : ''
  const resaltada = corte > 0 ? titulo.slice(corte + 1) : titulo
  return (
    <div className="guia-capa">
      <i className="guia-velo" style={{ inset: 0 }} />
      <section className="cierre" role="dialog" aria-modal="true" aria-label={titulo}>
        <PinCompanero className="cierre-pin" ancho={150} suelo="lima" sonrisa={1.3} mirada={[4, -12]} gesto="festeja" />
        <div className="cierre-cuerpo">
          <h2>
            {antes}{' '}
            <span className="bv-pildora lima">{resaltada}</span>
          </h2>
          {detalle && <p>{detalle}</p>}
          {lista.length > 0 && (
            <ol className="bv-lista">
              {lista.map((id, n) => {
                const hecha = hechas.includes(id)
                return (
                  <li key={id}>
                    <span className={hecha ? 'bv-numero ok' : 'bv-numero'} aria-hidden="true">
                      {hecha ? <Icono nombre="tilde" tamaño={18} /> : n + 1}
                    </span>
                    <b>
                      {LECCIONES[id].titulo}
                      {hecha && <small>Ya la viste</small>}
                    </b>
                  </li>
                )
              })}
            </ol>
          )}
          {alSeguir ? (
            <>
              <button ref={principal} type="button" className="bv-boton" onClick={alSeguir}>
                Seguir con la que falta
                <Icono nombre="siguiente" tamaño={24} />
              </button>
              <button type="button" className="bv-ahora-no" onClick={alCerrar}>
                Por hoy está bien
              </button>
            </>
          ) : (
            <button ref={principal} type="button" className="bv-boton" onClick={alCerrar}>
              Listo
              <Icono nombre="tilde" tamaño={22} />
            </button>
          )}
          {alRepetir && (
            <button type="button" className="bv-ahora-no" onClick={alRepetir}>
              Verla otra vez
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
