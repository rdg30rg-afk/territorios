import { useEffect, useRef, useState, type ReactNode } from 'react'
import '../styles/bienvenida.css'
import { LECCIONES, NIVELES, loTuyo, type IdLeccion, type NivelTelefono, type Repaso } from '../lib/bienvenida'
import { bloquearFondo } from '../lib/vistaHermanoFondo'
import { TAMANIOS_TEXTO, nombreDeTamanio } from '../lib/vistaHermanoSalidas'
import { Icono } from './Icono'
import { ManoDelPin, PinCompanero, PinMarca } from './PinCompanero'

/**
 * LA PRIMERA ENTRADA
 *
 * Cuatro pantallas, una idea en cada una:
 *   1. Lo saluda por su nombre y le dice para qué sirve la app.
 *   2. «¿Leés bien esta letra?»: el tamaño se cambia acá mismo y se ve.
 *   3. «¿Cómo te llevás con el teléfono?»: cada uno se reconoce solo en una
 *      de tres frases. Las tres llevan al repaso; cambia el ritmo.
 *   4. «Esto es lo tuyo»: las dos o tres cosas que esa persona va a hacer.
 *
 * No pregunta nada que la cuenta ya sepa (nombre, cargo, grupo, territorio).
 */

const LETRAS = [
  { paso: TAMANIOS_TEXTO[0], nombre: 'Normal' },
  { paso: TAMANIOS_TEXTO[1], nombre: 'Grande' },
  { paso: TAMANIOS_TEXTO[2], nombre: 'Muy grande' },
] as const

function Chispas({ abajo = false }: { abajo?: boolean }) {
  return (
    <svg className={abajo ? 'bv-chispas abajo' : 'bv-chispas'} viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
      <g fill="none" stroke="#ff6b4a" strokeWidth="5" strokeLinecap="round">
        <path d="M8,26 L4,14" />
        <path d="M19,22 L24,8" />
        <path d="M28,30 L38,24" />
      </g>
    </svg>
  )
}

/** Las manzanas del fondo de la primera pantalla: el mismo mapa del icono. */
function Manzanas() {
  const ancho = 112
  const alto = 80
  const calle = 15
  const manzanas: ReactNode[] = []
  for (let fila = -1; fila < 6; fila += 1) {
    for (let columna = -2; columna < 5; columna += 1) {
      const x = -40 + columna * (ancho + calle) + (((fila % 2) + 2) % 2) * 42
      const y = -30 + fila * (alto + calle)
      manzanas.push(
        <g key={`${fila}-${columna}`}>
          <rect x={x} y={y + 5} width={ancho} height={alto} rx="14" fill="#a9cd3a" />
          <rect x={x} y={y} width={ancho} height={alto} rx="14" fill="#d8f273" />
        </g>,
      )
    }
  }
  return (
    <svg className="bv-manzanas" viewBox="0 0 375 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <g transform="rotate(-14 187 180)">{manzanas}</g>
    </svg>
  )
}

function Casita() {
  return (
    <svg className="bv-casita" viewBox="0 0 200 200" width="78" aria-hidden="true" focusable="false">
      <ellipse cx="104" cy="184" rx="78" ry="12" fill="#4f6d08" fillOpacity=".28" />
      <rect x="40" y="86" width="120" height="96" rx="16" fill="#e7dab8" />
      <rect x="40" y="86" width="104" height="88" rx="14" fill="#fff7e3" />
      <path d="M26,98 L100,36 L174,98 Z" fill="#16191d" stroke="#16191d" strokeWidth="16" strokeLinejoin="round" />
      <path d="M84,182 V140 A16,16 0 0 1 116,140 V182 Z" fill="#ff6b4a" />
      <circle cx="108" cy="160" r="3.6" fill="#fff7e3" />
    </svg>
  )
}

function Puntos({ actual }: { actual: number }) {
  return (
    <div className="bv-puntos" role="img" aria-label={`Paso ${actual} de 4`}>
      {[1, 2, 3, 4].map((n) => (
        <i key={n} className={n === actual ? 'on' : undefined} />
      ))}
    </div>
  )
}

function Redondel({ elegido }: { elegido: boolean }) {
  return (
    <span className={elegido ? 'bv-redondel on' : 'bv-redondel'} aria-hidden="true">
      {elegido && <Icono nombre="tilde" tamaño={18} />}
    </span>
  )
}

export type BienvenidaProps = {
  /** «Buen día», «Buenas tardes» o «Buenas noches». */
  saludo: string
  nombre: string | null
  /** El tamaño de letra de ahora (1, 1,25 o 1,5). */
  paso: number
  alElegirTamanio: (paso: number) => void
  /** Cargo, grupo y territorio, en dos o tres etiquetas. */
  etiquetas: string[]
  /** Las lecciones que le tocan según el ritmo que elija. */
  leccionesDe: (nivel: NivelTelefono) => IdLeccion[]
  /** `empezar`: arranca el repaso ahora. Si no, queda en «Cómo se usa». */
  alTerminar: (repaso: Repaso, empezar: boolean) => void
}

export function Bienvenida({ saludo, nombre, paso, alElegirTamanio, etiquetas, leccionesDe, alTerminar }: BienvenidaProps) {
  const [pantalla, setPantalla] = useState(1)
  const [nivel, setNivel] = useState<NivelTelefono>('justo')
  const titulo = useRef<HTMLHeadingElement>(null)

  // Cada pantalla nueva empieza arriba y con el foco en su título: quien usa
  // lector de pantalla escucha la pregunta, no el botón de la anterior.
  useEffect(() => {
    titulo.current?.focus({ preventScroll: true })
    titulo.current?.closest('.bv-cuerpo')?.scrollTo(0, 0)
  }, [pantalla])

  // La app de atrás no se mueve mientras dura la bienvenida.
  useEffect(() => bloquearFondo(), [])

  const tuyas = loTuyo(leccionesDe(nivel))
  // Un nombre largo («Maximiliano») no entra con la letra más grande.
  const nombreCorto = (nombre?.length ?? 0) <= 8
  const tamanio = nombreDeTamanio(paso)

  const cabecera = (
    <header className="bv-cab">
      <span className="bv-marca">
        <PinMarca />
        Territorios
      </span>
      {pantalla > 1 && (
        <button type="button" className="bv-volver" onClick={() => setPantalla((p) => p - 1)}>
          Volver
        </button>
      )}
    </header>
  )

  const pie = (texto: string, alSeguir: () => void, segundo?: ReactNode) => (
    <footer className="bv-pie">
      <Puntos actual={pantalla} />
      <button type="button" className="bv-boton" onClick={alSeguir}>
        {texto}
        <Icono nombre="siguiente" tamaño={24} />
      </button>
      {segundo}
    </footer>
  )

  return (
    <div className={`bv bv-${pantalla}`} role="dialog" aria-modal="true" aria-label="Bienvenida">
      <div className="bv-columna">
        {cabecera}

        {pantalla === 1 && (
          <>
            <div className="bv-cuerpo">
              {/* El lazo va al lado del nombre: con uno largo no hay lugar. */}
              {nombreCorto && (
                <svg className="bv-lazo" viewBox="0 0 150 130" width="84" aria-hidden="true" focusable="false">
                  <path
                    d="M150,8 C108,16 82,48 98,72 C111,91 140,81 133,57 C126,34 92,46 74,74"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="8"
                    strokeLinecap="round"
                    strokeDasharray="0.1 16"
                  />
                  <circle cx="66" cy="91" r="9" fill="none" stroke="#fff" strokeWidth="7" />
                </svg>
              )}
              <h1 ref={titulo} tabIndex={-1} className={nombreCorto ? 'bv-titulo grande' : 'bv-titulo'}>
                {saludo}
                {nombre ? ',' : '.'}
                {nombre && (
                  <>
                    <br />
                    <span className="bv-pildora tinta">
                      {nombre}.
                      <Chispas abajo />
                    </span>
                  </>
                )}
              </h1>
              <p className="bv-sub">Acá ves dónde es la salida, qué territorio toca y qué falta recorrer.</p>
              <p className="bv-sub fuerte">Te hago dos preguntas y te muestro lo tuyo.</p>
              <div className="bv-escena">
                <Manzanas />
                <Casita />
                <svg className="bv-estrella" viewBox="-14 -14 28 28" width="30" aria-hidden="true" focusable="false">
                  <path d="M0,-13 Q2,-2 13,0 Q2,2 0,13 Q-2,2 -13,0 Q-2,-2 0,-13Z" fill="#fff" />
                </svg>
                <PinCompanero className="bv-amigo" ancho={236} suelo="blanco" camino sonrisa={1.12} />
                <svg className="bv-loma" viewBox="0 0 375 44" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                  <path d="M0,30 C50,6 120,2 190,18 C250,32 315,26 375,6 V44 H0Z" fill="#f6f4ee" />
                </svg>
              </div>
            </div>
            {pie('Empezar', () => setPantalla(2))}
          </>
        )}

        {pantalla === 2 && (
          <>
            <div className="bv-cuerpo">
              <h1 ref={titulo} tabIndex={-1} className="bv-titulo">
                ¿Leés bien
                <br />
                esta{' '}
                <span className="bv-pildora lima">
                  letra?
                  <Chispas />
                </span>
              </h1>
              <p className="bv-sub">Tocá la que te quede más cómoda.</p>
              <div className="bv-opciones" role="radiogroup" aria-label="Tamaño de la letra">
                {LETRAS.map((letra, i) => {
                  const elegida = nombreDeTamanio(letra.paso) === tamanio
                  return (
                    <button
                      key={letra.nombre}
                      type="button"
                      role="radio"
                      aria-checked={elegida}
                      className={elegida ? 'bv-letra on' : 'bv-letra'}
                      onClick={() => alElegirTamanio(letra.paso)}
                    >
                      <b style={{ fontSize: 22 + i * 6 }} aria-hidden="true">Aa</b>
                      <span style={{ fontSize: 20 + i * 5 }}>{letra.nombre}</span>
                      <Redondel elegido={elegida} />
                    </button>
                  )
                })}
              </div>
              <div className="bv-lector">
                <p className="bv-nota">La cambiás cuando quieras con el botón «Letra».</p>
                <PinCompanero ancho={128} gafas suelo="lima" inclinacion={-4} mirada={[-6, -4]} />
              </div>
            </div>
            {pie('Seguir', () => setPantalla(3))}
          </>
        )}

        {pantalla === 3 && (
          <>
            <div className="bv-cuerpo">
              <h1 ref={titulo} tabIndex={-1} className="bv-titulo">
                ¿Cómo te llevás
                <br />
                con el{' '}
                <span className="bv-pildora lima">
                  teléfono?
                  <Chispas />
                </span>
              </h1>
              <p className="bv-sub">Así sé cuánto explicarte.</p>
              <div className="bv-opciones" role="radiogroup" aria-label="Cómo te llevás con el teléfono">
                {NIVELES.map((opcion) => {
                  const elegido = opcion.id === nivel
                  return (
                    <button
                      key={opcion.id}
                      type="button"
                      role="radio"
                      aria-checked={elegido}
                      className={elegido ? 'bv-nivel on' : 'bv-nivel'}
                      onClick={() => setNivel(opcion.id)}
                    >
                      <PinCompanero
                        className="bv-nivel-pin"
                        ancho={58}
                        apurado={opcion.id === 'mucho'}
                        inclinacion={opcion.id === 'mucho' ? 13 : -6}
                        suelo={opcion.id === 'mucho' ? null : 'lima'}
                        camino={opcion.id === 'poco'}
                        mirada={opcion.id === 'mucho' ? [12, -6] : [8, -10]}
                      />
                      <span className="bv-nivel-texto">
                        <b>{opcion.titulo}</b>
                        <span>{opcion.detalle}</span>
                        {elegido && <em>{opcion.promesa}</em>}
                      </span>
                      <Redondel elegido={elegido} />
                    </button>
                  )
                })}
              </div>
            </div>
            {/* La salida para la cuenta que ya existía: siempre a la vista, chica. */}
            {pie(
              'Seguir',
              () => setPantalla(4),
              <button type="button" className="bv-saltear" onClick={() => alTerminar('sin-repaso', false)}>
                Ya uso esta app: entrar sin repaso
              </button>,
            )}
          </>
        )}

        {pantalla === 4 && (
          <>
            <div className="bv-cuerpo">
              <h1 ref={titulo} tabIndex={-1} className="bv-titulo">
                Listo{nombre ? `, ${nombre}` : ''}.
                <br />
                Esto es lo{' '}
                <span className="bv-pildora lima">
                  tuyo.
                  <Chispas />
                </span>
              </h1>
              {etiquetas.length > 0 && (
                <p className="bv-etiquetas">
                  {etiquetas.map((etiqueta) => (
                    <span key={etiqueta}>{etiqueta}</span>
                  ))}
                </p>
              )}
              <div className="bv-tuyo">
                <PinCompanero className="bv-asoma" pose="asoma" ancho={132} sonrisa={1.05} />
                <ol className="bv-lista">
                  {tuyas.map((id, i) => (
                    <li key={id}>
                      <span className="bv-numero" aria-hidden="true">{i + 1}</span>
                      <b>{LECCIONES[id].titulo}</b>
                    </li>
                  ))}
                </ol>
                <ManoDelPin className="bv-mano uno" />
                <ManoDelPin className="bv-mano dos" />
              </div>
              <p className="bv-nota suelta">Lo volvés a ver en «Mi cuenta».</p>
            </div>
            {pie(
              nivel === 'mucho' ? 'Ver el repaso rápido' : 'Empezar el paso a paso',
              () => alTerminar(nivel, true),
              <button type="button" className="bv-ahora-no" onClick={() => alTerminar(nivel, false)}>
                Ahora no
              </button>,
            )}
          </>
        )}
      </div>
    </div>
  )
}
