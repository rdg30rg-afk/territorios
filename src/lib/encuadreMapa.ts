/**
 * Cuándo el mapa se encuadra solo y cuándo ofrece volver al territorio.
 * Lógica pura (sin Leaflet) para probarla en Node.
 *
 * La regla, después de la ronda «antes» (B y D, diciembre de 2026): el
 * encuadre cambia solo cuando la persona lo pide. Antes el mapa volvía al
 * territorio entero cada vez que llegaban datos (cada marca confirmada, propia
 * o de otro) y un «+» parecía no hacer nada, o había que volver a acercar para
 * cada cuadra.
 */

export type Caja = { sur: number; oeste: number; norte: number; este: number }

export type EstadoDeEncuadre = {
  /** El territorio al que ya se encuadró con la caja del mapa a la vista (con tamaño). */
  territorioEncuadrado: string | null
}

/**
 * ¿Hay que encuadrar ahora? Solo la primera vez que se ve un territorio con
 * la caja ya medida, o cuando la persona toca «Volver al territorio». Que
 * lleguen datos nuevos, se confirme una marca o se cierre el mapa grande no
 * mueve el mapa.
 */
export function hayQueEncuadrar(
  estado: EstadoDeEncuadre,
  territorioId: string | null | undefined,
  caja: { ancho: number; alto: number },
  pedidoPorLaPersona = false,
): boolean {
  if (!territorioId || caja.ancho <= 0 || caja.alto <= 0) return false
  if (pedidoPorLaPersona) return true
  return estado.territorioEncuadrado !== territorioId
}

/** Agranda la caja una fracción de su tamaño para cada lado. */
export function agrandar(c: Caja, fraccion: number): Caja {
  const alto = (c.norte - c.sur) * fraccion
  const ancho = (c.este - c.oeste) * fraccion
  return { sur: c.sur - alto, norte: c.norte + alto, oeste: c.oeste - ancho, este: c.este + ancho }
}

export function contiene(c: Caja, lat: number, lng: number): boolean {
  return lat >= c.sur && lat <= c.norte && lng >= c.oeste && lng <= c.este
}

/** Cuánto margen alrededor del territorio todavía cuenta como «estar en él». */
export const MARGEN_DEL_TERRITORIO = 0.25

/**
 * ¿Se fue el mapa del territorio? Cuando el centro de lo que se ve queda fuera
 * del territorio (con un margen), aparece «Volver al territorio». Acercado
 * sobre una manzana, el centro sigue adentro y el botón no estorba.
 */
export function seFueDelTerritorio(vista: Caja, territorio: Caja, margen = MARGEN_DEL_TERRITORIO): boolean {
  const lat = (vista.sur + vista.norte) / 2
  const lng = (vista.oeste + vista.este) / 2
  return !contiene(agrandar(territorio, margen), lat, lng)
}
