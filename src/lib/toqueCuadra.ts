/**
 * Qué cuadra se quiso tocar, del lado correcto de la calle.
 *
 * Las manzanas llegan hasta el eje de la calle: la de enfrente empieza en la
 * misma línea. Elegir solo «la línea más cercana» marcaba a veces la cuadra
 * de la manzana de enfrente (caso B8 del plan de pruebas). Ahora se decide
 * primero la MANZANA (en la que cayó el toque, o la más cercana si cayó en un
 * hueco) y después, dentro de ella, la cuadra cuya línea dibujada está más
 * cerca. Si el toque cae justo sobre el eje, entre dos manzanas, no se marca
 * nada y se pide tocar más cerca: un error mudo es peor que un toque de más.
 *
 * Todo en píxeles de pantalla, como elegirCuadra.ts: la tolerancia es del dedo.
 */
import { distanciaALinea, puntoEnPoligono, TOLERANCIA_CUADRA_PX, type Punto } from './elegirCuadra.ts'

/**
 * Media franja dudosa sobre el eje, en píxeles. Con 4, un toque corrido 6 px
 * hacia una manzana ya es de ella (B8) y uno justo encima del eje no es de
 * ninguna.
 */
export const BANDA_DUDOSA_PX = 4

/**
 * Dentro de la franja dudosa decide la LÍNEA pintada (ronda «después», D): si
 * el toque cae por lo menos esto más cerca de la línea de una manzana que de
 * la de enfrente, se marca esa. A zoom 17 la línea gris queda a ~3 px del eje:
 * tocar justo encima de ella (2 de 5 toques de D) ya no pregunta.
 */
export const MARGEN_LINEA_PX = 3

export const TEXTO_TOQUE_DUDOSO = 'Tocá más cerca de la manzana'

/**
 * La pregunta corta de la barra de marcado, con un botón por manzana. Solo
 * aparece marcando cuadras (en «Manzana» se elige la de abajo del dedo), así
 * que pregunta por la cuadra: antes ofrecía «Manzana D» y «Manzana E» y
 * parecía que iba a marcar la manzana entera (auditoría del marcado, C8).
 */
export const PREGUNTA_CUADRA_DUDOSA = '¿Cuál cuadra tocaste?'

export function preguntaToqueDudoso(_etiquetas?: readonly string[]): string {
  return PREGUNTA_CUADRA_DUDOSA
}

/** El botón de cada opción: «La de la manzana D». */
export function opcionDeCuadraDudosa(etiqueta: string): string {
  const rotulo = etiqueta.trim().toUpperCase()
  return rotulo ? `La de la manzana ${rotulo}` : 'La de la manzana sin rótulo'
}

/** El aviso cuando el toque cayó entre dos manzanas: nombra las dos. */
export function textoToqueDudoso(etiquetas: readonly string[]): string {
  const [a, b] = etiquetas.filter(Boolean)
  return a && b ? `${TEXTO_TOQUE_DUDOSO} que querés marcar: ¿la ${a} o la ${b}?` : `${TEXTO_TOQUE_DUDOSO} que querés marcar.`
}

/**
 * Un toque que no cayó en nada también se contesta (auditoría del marcado,
 * M3): antes no pasaba nada a la vista, el hermano tocaba más fuerte y de
 * nuevo. Con el territorio entero en pantalla una cuadra mide menos que la
 * yema del dedo: entonces lo que sirve es acercar.
 */
export const TEXTO_TOQUE_SIN_MANZANA = 'No tocaste ninguna manzana. Tocá adentro de la manzana que recorriste.'
export const TEXTO_TOQUE_SIN_CUADRA = 'No tocaste ninguna cuadra. Tocá sobre la línea de la manzana.'
export const TEXTO_CUADRAS_CHICAS = 'No tocaste ninguna cuadra. Para tocar una cuadra, acercá el mapa con +.'

/** Por debajo de esto (en píxeles de pantalla) una cuadra es más chica que la yema del dedo. */
export const CUADRA_CHICA_PX = 44

/** Largo de una línea en píxeles. */
export function largoDeLinea(linea: readonly Punto[]): number {
  let total = 0
  for (let i = 1; i < linea.length; i++) total += Math.hypot(linea[i].x - linea[i - 1].x, linea[i].y - linea[i - 1].y)
  return total
}

/** El largo de la cuadra típica (la mediana) como se ve ahora; null si no hay cuadras. */
export function largoTipicoDeCuadra(lineas: ReadonlyArray<readonly Punto[]>): number | null {
  const largos = lineas.filter((l) => l.length >= 2).map(largoDeLinea).sort((a, b) => a - b)
  if (!largos.length) return null
  const medio = Math.floor(largos.length / 2)
  return largos.length % 2 ? largos[medio] : (largos[medio - 1] + largos[medio]) / 2
}

/** Qué decir cuando un toque en modo Cuadra no acertó a ninguna. */
export function textoToqueSinCuadra(largoTipicoPx: number | null): string {
  return largoTipicoPx !== null && largoTipicoPx < CUADRA_CHICA_PX ? TEXTO_CUADRAS_CHICAS : TEXTO_TOQUE_SIN_CUADRA
}

export type ManzanaTocable<M, C> = {
  item: M
  /** Borde de la manzana, en píxeles. */
  anillo: readonly Punto[]
  /** Sus cuadras, con la línea COMO SE DIBUJA (corrida hacia adentro). */
  cuadras: ReadonlyArray<{ item: C; linea: readonly Punto[] }>
}

export type ToqueCuadra<M, C> =
  | { tipo: 'cuadra'; cuadra: C; manzana: M }
  | {
      tipo: 'dudoso'
      manzanas: [M, M]
      /** La cuadra más cercana al toque de cada una: lo que marca cada botón. */
      opciones: Array<{ manzana: M; cuadra: C }>
    }
  | { tipo: 'nada' }

/** Negativa adentro (cuánto falta para el borde), positiva afuera. */
function distanciaConSigno(p: Punto, anillo: readonly Punto[]): number {
  const borde = distanciaALinea(p, [...anillo, anillo[0]])
  return puntoEnPoligono(p, anillo) ? -borde : borde
}

/** La cuadra de esta manzana cuya línea dibujada queda más cerca del toque. */
function cuadraMasCercana<M, C>(p: Punto, m: ManzanaTocable<M, C>): { cuadra: C; d: number } | null {
  let mejor: { cuadra: C; d: number } | null = null
  for (const c of m.cuadras) {
    if (!c.linea.length) continue
    const d = distanciaALinea(p, c.linea)
    if (!mejor || d < mejor.d) mejor = { cuadra: c.item, d }
  }
  return mejor
}

export function elegirCuadraDelLado<M, C>(
  p: Punto,
  manzanas: ReadonlyArray<ManzanaTocable<M, C>>,
  tolerancia = TOLERANCIA_CUADRA_PX,
  banda = BANDA_DUDOSA_PX,
  margen = MARGEN_LINEA_PX,
): ToqueCuadra<M, C> {
  const medidas = manzanas
    .filter((m) => m.anillo.length >= 3)
    .map((m) => ({ m, d: distanciaConSigno(p, m.anillo) }))
    .sort((a, b) => a.d - b.d)
  const [primera, segunda] = medidas
  if (!primera || primera.d > tolerancia) return { tipo: 'nada' }
  // Sobre el eje (o en medio de una avenida) las dos manzanas quedan casi
  // igual: decide la línea pintada que está más cerca, si lo está claramente.
  if (segunda && segunda.d - primera.d < 2 * banda) {
    const a = cuadraMasCercana(p, primera.m)
    const b = cuadraMasCercana(p, segunda.m)
    const gana = a && b
      ? (Math.abs(a.d - b.d) >= margen ? (a.d < b.d ? { ...a, m: primera.m } : { ...b, m: segunda.m }) : null)
      // Una de las dos no tiene cuadras dibujadas: solo puede ser la otra.
      : a ? { ...a, m: primera.m } : b ? { ...b, m: segunda.m } : null
    if (gana && gana.d <= tolerancia) return { tipo: 'cuadra', cuadra: gana.cuadra, manzana: gana.m.item }
    if (!a && !b) return { tipo: 'nada' }
    const opciones: Array<{ manzana: M; cuadra: C }> = []
    if (a) opciones.push({ manzana: primera.m.item, cuadra: a.cuadra })
    if (b) opciones.push({ manzana: segunda.m.item, cuadra: b.cuadra })
    return { tipo: 'dudoso', manzanas: [primera.m.item, segunda.m.item], opciones }
  }
  const mejor = cuadraMasCercana(p, primera.m)
  if (!mejor || mejor.d > tolerancia) return { tipo: 'nada' }
  return { tipo: 'cuadra', cuadra: mejor.cuadra, manzana: primera.m.item }
}
