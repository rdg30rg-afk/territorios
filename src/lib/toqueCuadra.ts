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

export const TEXTO_TOQUE_DUDOSO = 'Tocá más cerca de la manzana'

/** El aviso cuando el toque cayó entre dos manzanas: nombra las dos. */
export function textoToqueDudoso(etiquetas: readonly string[]): string {
  const [a, b] = etiquetas.filter(Boolean)
  return a && b ? `${TEXTO_TOQUE_DUDOSO} que querés marcar: ¿la ${a} o la ${b}?` : `${TEXTO_TOQUE_DUDOSO} que querés marcar.`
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
  | { tipo: 'dudoso'; manzanas: [M, M] }
  | { tipo: 'nada' }

/** Negativa adentro (cuánto falta para el borde), positiva afuera. */
function distanciaConSigno(p: Punto, anillo: readonly Punto[]): number {
  const borde = distanciaALinea(p, [...anillo, anillo[0]])
  return puntoEnPoligono(p, anillo) ? -borde : borde
}

export function elegirCuadraDelLado<M, C>(
  p: Punto,
  manzanas: ReadonlyArray<ManzanaTocable<M, C>>,
  tolerancia = TOLERANCIA_CUADRA_PX,
  banda = BANDA_DUDOSA_PX,
): ToqueCuadra<M, C> {
  const medidas = manzanas
    .filter((m) => m.anillo.length >= 3)
    .map((m) => ({ m, d: distanciaConSigno(p, m.anillo) }))
    .sort((a, b) => a.d - b.d)
  const [primera, segunda] = medidas
  if (!primera || primera.d > tolerancia) return { tipo: 'nada' }
  // Sobre el eje (o en medio de una avenida): las dos quedan casi igual.
  if (segunda && segunda.d - primera.d < 2 * banda) return { tipo: 'dudoso', manzanas: [primera.m.item, segunda.m.item] }
  let mejor: C | null = null, mejorDistancia = Infinity
  for (const c of primera.m.cuadras) {
    if (!c.linea.length) continue
    const d = distanciaALinea(p, c.linea)
    if (d < mejorDistancia) { mejorDistancia = d; mejor = c.item }
  }
  if (mejor === null || mejorDistancia > tolerancia) return { tipo: 'nada' }
  return { tipo: 'cuadra', cuadra: mejor, manzana: primera.m.item }
}
