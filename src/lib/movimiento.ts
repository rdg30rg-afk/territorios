/**
 * EL MOTOR DE MOVIMIENTO
 *
 * Con esto se mueven los dibujos de la app (el pin). Todo lo que se mueve lee
 * un reloj en milisegundos y saca su valor de acá: pistas de claves y unas
 * pocas formas (onda, tramo, campana). Son cuentas puras, sin pantalla, así se
 * pueden probar. El método está en `src/components/MOTION.md`.
 *
 * Las reglas que cuida: nada salta de un valor a otro, las curvas son calmas
 * (sin rebote) y las vueltas cierran donde empezaron.
 */

/** Una curva Bézier de tiempo, como `cubic-bezier()` de CSS. */
export function bezier(x1: number, y1: number, x2: number, y2: number): (p: number) => number {
  const eje = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    // Se busca el parámetro cuyo x es p, partiendo el tramo al medio.
    let desde = 0
    let hasta = 1
    let s = p
    for (let i = 0; i < 22; i++) {
      const x = eje(x1, x2, s)
      if (Math.abs(x - p) < 1e-5) break
      if (x < p) desde = s
      else hasta = s
      s = (desde + hasta) / 2
    }
    return eje(y1, y2, s)
  }
}

/** Lo que viaja de un lado a otro: una mirada, un balanceo, un párpado que cierra. */
export const VIAJA = bezier(0.77, 0, 0.175, 1)
/** Lo que llega o se abre: un párpado que vuelve, una mano que aparece. */
export const LLEGA = bezier(0.23, 1, 0.32, 1)

/** Una clave: tiempo (ms), valor y la curva del tramo que LLEGA a ella. */
export type Clave = readonly [number, number, 'llega'?]

/**
 * El valor de una pista en el tiempo `t`. Frena en cada clave: sirve para UN
 * movimiento (un parpadeo, una mirada que va y se queda).
 */
export function pista(t: number, claves: readonly Clave[]): number {
  if (t <= claves[0][0]) return claves[0][1]
  for (let i = 1; i < claves.length; i++) {
    const b = claves[i]
    if (t <= b[0]) {
      const a = claves[i - 1]
      const largo = b[0] - a[0]
      const p = largo > 0 ? (t - a[0]) / largo : 1
      return a[1] + (b[1] - a[1]) * (b[2] === 'llega' ? LLEGA(p) : VIAJA(p))
    }
  }
  return claves[claves.length - 1][1]
}

/** Una pose clave para `fluye`: tiempo (ms) y valor, en orden. */
export type Pose = readonly [number, number]

/**
 * Pasa por las poses sin frenar en cada una y sin pasarse de ninguna (cúbica
 * monótona). Es para actuar: un salto, un cuerpo que se inclina. Para sostener
 * una pose se repite su valor.
 */
export function fluye(t: number, k: readonly Pose[]): number {
  const n = k.length
  if (t <= k[0][0]) return k[0][1]
  if (t >= k[n - 1][0]) return k[n - 1][1]
  let i = 0
  while (k[i + 1][0] < t) i++
  const pendiente = (j: number) => (k[j + 1][1] - k[j][1]) / (k[j + 1][0] - k[j][0])
  const tangente = (j: number) => {
    if (j === 0 || j === n - 1) return 0
    const a = pendiente(j - 1)
    const b = pendiente(j)
    if (a * b <= 0) return 0
    const h0 = k[j][0] - k[j - 1][0]
    const h1 = k[j + 1][0] - k[j][0]
    const w0 = 2 * h1 + h0
    const w1 = h1 + 2 * h0
    return (w0 + w1) / (w0 / a + w1 / b)
  }
  const h = k[i + 1][0] - k[i][0]
  const s = (t - k[i][0]) / h
  const s2 = s * s
  const s3 = s2 * s
  return (
    (2 * s3 - 3 * s2 + 1) * k[i][1] +
    (s3 - 2 * s2 + s) * h * tangente(i) +
    (-2 * s3 + 3 * s2) * k[i + 1][1] +
    (s3 - s2) * h * tangente(i + 1)
  )
}

/** De 0 a 1 dentro de la ventana [a, b] de un reloj; 0 antes y 1 después. */
export function tramo(t: number, a: number, b: number, curva: 'llega' | 'viaja' = 'llega'): number {
  if (t <= a) return 0
  if (t >= b) return 1
  const p = (t - a) / (b - a)
  return curva === 'llega' ? LLEGA(p) : VIAJA(p)
}

/** Un vaivén suave de -1 a 1. `fase` (0 a 1) desfasa una cosa de otra. */
export function onda(t: number, periodo: number, fase = 0): number {
  return Math.sin((t / periodo + fase) * Math.PI * 2)
}

/** 0 en las puntas y 1 en el medio: algo que aparece y se va. */
export function campana(p: number): number {
  return Math.sin(Math.PI * Math.min(1, Math.max(0, p)))
}

/** Un número fijo entre 0 y 1 para la cosa `i`: variedad que no cambia entre dibujos. */
export function sembrado(i: number, sal = 0): number {
  const x = Math.sin(i * 12.9898 + sal * 78.233) * 43758.5453
  return x - Math.floor(x)
}
