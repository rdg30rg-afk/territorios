import { useId } from 'react'

/**
 * EL PIN, COMPAÑERO DE LA APP
 *
 * El pin de mapa con cara y bolso de cuero. Acompaña la bienvenida y el
 * repaso: saluda, se asoma por encima de una tarjeta y señala dónde tocar.
 * Es un dibujo propio; no lleva ningún texto y es decorativo (lo que hay que
 * saber siempre va escrito al lado).
 *
 * Todo el dibujo vive en una grilla de 1024: la cabeza es un círculo de
 * radio 250 con centro en (512, 400) y la punta toca el piso en (512, 800).
 */

const TINTA = '#1d201c'
const BASE = '#ff6b4a'
const SOMBRA = '#e6482c'
const CACHETE = '#f23a2a'
const CUERO = { base: '#b8763a', sombra: '#8a5220', tapa: '#cf8b4a', costura: '#ffe7bf', hebilla: '#ffd45e', ojal: '#7a5208' }
const LIMA_SUELO = '#b4d63c'

const CUERPO =
  'M525,785 C538,722 635.1,648.5 709,553.9 A250,250 0 1 0 315,553.9 C388.9,648.5 486,722 499,785 Q512,804 525,785Z'
const CORREA = 'M296,536 L672,676'
const TAPA = 'M560,640 H800 V698 Q800,742 754,742 L606,742 Q560,742 560,698Z'
const GIRO_BOLSO = 'rotate(9 676 736) translate(676 736) scale(1.13) translate(-676 -736)'

export type PinProps = {
  /** 'entero': parado, con la punta en el piso. 'asoma': solo la cabeza, para ir detrás de una tarjeta. */
  pose?: 'entero' | 'asoma'
  /** Ancho en px. El alto sale solo. */
  ancho: number
  bolso?: boolean
  gafas?: boolean
  /** Grados. Negativo se inclina a la izquierda. */
  inclinacion?: number
  /** Hacia dónde mira: corre el brillo de los ojos. */
  mirada?: [number, number]
  sonrisa?: number
  /** El aro del piso: lima sobre papel, blanco sobre lima. */
  suelo?: 'lima' | 'blanco' | null
  /** El caminito de puntos que llega al aro. */
  camino?: boolean
  /** Tres rayitas de apuro a la izquierda. */
  apurado?: boolean
  className?: string
}

export function PinCompanero({
  pose = 'entero',
  ancho,
  bolso = pose === 'entero',
  gafas = false,
  inclinacion = pose === 'entero' ? -6 : 0,
  mirada = pose === 'entero' ? [8, -10] : [-9, -11],
  sonrisa = 1,
  suelo = null,
  camino = false,
  apurado = false,
  className,
}: PinProps) {
  // Varios pines en la misma pantalla: cada uno con sus recortes.
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const recorteCuerpo = `pin-c-${id}`
  const recorteBolso = `pin-b-${id}`
  // Con bolso se corre un poco a la izquierda para que el conjunto quede centrado.
  const dx = pose === 'entero' ? (bolso ? -34 : 0) + (apurado ? 94 : 0) : 0
  const dy = pose === 'entero' ? 20 : 0
  const pieX = 512 + dx - (apurado ? 94 : 0)
  const colorSuelo = suelo === 'blanco' ? '#ffffff' : LIMA_SUELO
  const [mx, my] = mirada
  const boca = 34 * sonrisa

  return (
    <svg
      className={className}
      viewBox={pose === 'entero' ? '150 120 720 780' : '236 124 552 440'}
      width={ancho}
      aria-hidden="true"
      focusable="false"
    >
      {pose === 'entero' && camino && (
        <path
          d={`M176,878 C260,892 350,876 ${pieX - 48},846`}
          fill="none"
          stroke={colorSuelo}
          strokeWidth="20"
          strokeLinecap="round"
          strokeDasharray="0.1 46"
        />
      )}
      {pose === 'entero' && suelo && (
        <>
          <ellipse cx={pieX} cy="826" rx="168" ry="52" fill="none" stroke={colorSuelo} strokeWidth="15" />
          <ellipse cx={pieX + 10} cy="828" rx="70" ry="22" fill={suelo === 'blanco' ? '#4f6d08' : '#16191d'} fillOpacity=".3" />
        </>
      )}
      {apurado && (
        <g stroke={LIMA_SUELO} strokeWidth="22" strokeLinecap="round">
          <path d="M170,400 H290" />
          <path d="M150,510 H270" />
          <path d="M200,620 H300" />
        </g>
      )}
      <clipPath id={recorteCuerpo}>
        <path d={CUERPO} />
      </clipPath>
      <g transform={`translate(${dx} ${dy}) rotate(${inclinacion} 512 800)`}>
        <path d={CUERPO} fill={SOMBRA} />
        <g clipPath={`url(#${recorteCuerpo})`}>
          <path d={CUERPO} fill={BASE} transform="translate(372 300) scale(.94) translate(-372 -300)" />
          <ellipse cx="430" cy="250" rx="300" ry="240" fill="#fff" fillOpacity=".1" />
          {bolso && (
            <>
              <path d={CORREA} stroke={SOMBRA} strokeWidth="40" strokeLinecap="round" transform="translate(4 15)" />
              <path d={CORREA} stroke={CUERO.sombra} strokeWidth="36" strokeLinecap="round" />
              <path d={CORREA} stroke="#fff" strokeOpacity=".16" strokeWidth="7" transform="translate(4 -11)" />
              <g transform="rotate(20.4 452 594)">
                <rect x="428" y="570" width="50" height="48" rx="11" fill={CUERO.hebilla} />
                <rect x="441" y="583" width="24" height="22" rx="5" fill={CUERO.sombra} />
              </g>
              <g transform={GIRO_BOLSO}>
                <rect x="566" y="672" width="200" height="150" rx="36" fill={SOMBRA} fillOpacity=".6" />
              </g>
            </>
          )}
        </g>

        {/* El brillo: un arco y un punto, arriba a la izquierda. */}
        <path d="M322,330 A205,205 0 0 1 420,196" fill="none" stroke="#fff" strokeOpacity=".42" strokeWidth="26" strokeLinecap="round" />
        <circle cx="302" cy="392" r="13" fill="#fff" fillOpacity=".42" />

        {[-1, 1].map((lado) => {
          const x = 512 + lado * 92
          return (
            <g key={lado}>
              <ellipse cx={x} cy="418" rx="35" ry="45" fill={TINTA} />
              <circle cx={x + mx + 4} cy={418 + my - 8} r="13.5" fill="#fff" />
              <circle cx={x - mx - 3} cy={418 - my + 10} r="6" fill="#fff" fillOpacity=".85" />
              <ellipse cx={512 + lado * 168} cy="480" rx="34" ry="21" fill={CACHETE} fillOpacity=".42" />
            </g>
          )
        })}
        <path
          d={`M${512 - boca},476 Q512,${476 + 34 * sonrisa} ${512 + boca},476`}
          fill="none"
          stroke={TINTA}
          strokeWidth="13"
          strokeLinecap="round"
        />

        {gafas && (
          <g fill="none" stroke={TINTA} strokeWidth="12" strokeLinecap="round">
            {[-1, 1].map((lado) => {
              const x = 512 + lado * 92
              return (
                <g key={lado}>
                  <circle cx={x} cy="416" r="67" />
                  <path d={`M${512 + lado * 158},410 L${512 + lado * 204},392`} />
                  <path d={`M${x - 40},388 A52,52 0 0 1 ${x - 8},366`} stroke="#fff" strokeOpacity=".7" strokeWidth="8" />
                </g>
              )
            })}
            <path d="M486,408 Q512,392 538,408" />
          </g>
        )}

        {bolso && (
          <g transform={GIRO_BOLSO}>
            <clipPath id={recorteBolso}>
              <rect x="582" y="660" width="196" height="152" rx="36" />
            </clipPath>
            {/* La publicación que asoma del bolso. */}
            <g transform="rotate(-9 650 670)">
              <rect x="600" y="586" width="104" height="130" rx="11" fill="#fffdf2" />
              <rect x="613" y="599" width="78" height="32" rx="7" fill="#cbea5b" />
              <rect x="613" y="640" width="60" height="9" rx="4.5" fill={TINTA} />
            </g>
            <rect x="582" y="660" width="196" height="152" rx="36" fill={CUERO.sombra} />
            <g clipPath={`url(#${recorteBolso})`}>
              <rect x="582" y="660" width="196" height="152" rx="36" fill={CUERO.base} transform="translate(-10 -10)" />
              <path d={TAPA} fill={CUERO.sombra} transform="translate(0 9)" />
              <path d={TAPA} fill={CUERO.tapa} />
              <path d="M606,722 H754" stroke={CUERO.costura} strokeWidth="6.5" strokeLinecap="round" strokeDasharray="15 12" />
              <path d="M612,678 H706" stroke="#fff" strokeOpacity=".22" strokeWidth="8" strokeLinecap="round" />
            </g>
            <rect x="658" y="718" width="44" height="56" rx="12" fill={CUERO.sombra} transform="translate(3 5)" />
            <rect x="658" y="718" width="44" height="56" rx="12" fill={CUERO.hebilla} />
            <rect x="672" y="740" width="16" height="20" rx="6" fill={CUERO.ojal} />
            <circle cx="604" cy="664" r="15" fill={CUERO.hebilla} />
            <circle cx="604" cy="664" r="6.5" fill={CUERO.sombra} />
          </g>
        )}
      </g>
    </svg>
  )
}

/** Una manito, para cuando el pin se agarra del borde de una tarjeta. */
export function ManoDelPin({ className, ancho = 36 }: { className?: string; ancho?: number }) {
  return (
    <svg className={className} viewBox="0 0 44 34" width={ancho} aria-hidden="true" focusable="false">
      <rect x="2" y="2" width="40" height="30" rx="15" fill={SOMBRA} />
      <rect x="2" y="2" width="40" height="25" rx="12.5" fill={BASE} />
      <path d="M12,8 Q20,4 28,7" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  )
}

/** El pin chiquito que va al lado del nombre «Territorios» en la bienvenida. */
export function PinMarca({ alto = 27 }: { alto?: number }) {
  return (
    <svg viewBox="240 130 544 700" height={alto} aria-hidden="true" focusable="false">
      <path d={CUERPO} fill={BASE} />
      <ellipse cx="420" cy="410" rx="40" ry="52" fill={TINTA} />
      <ellipse cx="604" cy="410" rx="40" ry="52" fill={TINTA} />
    </svg>
  )
}

/** Las tres rayitas de entusiasmo que acompañan una palabra resaltada. */
export function ChispasDelPin({ abajo = false }: { abajo?: boolean }) {
  return (
    <svg className={abajo ? 'bv-chispas abajo' : 'bv-chispas'} viewBox="0 0 40 40" width="34" height="34" aria-hidden="true" focusable="false">
      <g fill="none" stroke={BASE} strokeWidth="5" strokeLinecap="round">
        <path d="M8,26 L4,14" />
        <path d="M19,22 L24,8" />
        <path d="M28,30 L38,24" />
      </g>
    </svg>
  )
}
