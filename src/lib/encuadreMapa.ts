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

// ------------------------------------------------------------ la franja

/**
 * Los controles del mapa van en UNA franja, abajo: «Dónde estoy» a la
 * izquierda y − + a la derecha, a `FRANJA_MARGEN_PX` de los bordes. Nada a
 * media altura (antes «Dónde estoy» flotaba sobre las manzanas K, J y L).
 */
export const FRANJA_ALTO_PX = 56
export const FRANJA_MARGEN_PX = 12
/** Aire entre el territorio y lo que lo rodea (el borde del mapa o la franja). */
export const AIRE_PX = 10
/** Arriba a la derecha queda el crédito del mapa: un renglón de letra chica. */
export const CREDITO_ALTO_PX = 18

type Par = [number, number]

/**
 * El relleno de un encuadre, en píxeles: `[x, y]` de arriba a la izquierda y
 * de abajo a la derecha. Con franja, abajo se deja libre su alto y su margen:
 * ningún control tapa una manzana al abrir ni al «Volver al territorio».
 */
export function rellenoDeEncuadre(conFranja = true): { arribaIzquierda: Par; abajoDerecha: Par } {
  if (!conFranja) return { arribaIzquierda: [AIRE_PX, AIRE_PX], abajoDerecha: [AIRE_PX, AIRE_PX] }
  return {
    arribaIzquierda: [AIRE_PX, AIRE_PX + CREDITO_ALTO_PX],
    abajoDerecha: [AIRE_PX, FRANJA_MARGEN_PX + FRANJA_ALTO_PX + AIRE_PX],
  }
}

const conFranja = rellenoDeEncuadre(true)

/** Opciones de `fitBounds` para los mapas con controles (pestaña, grande, historial, conductor). */
export const ENCUADRE_CON_FRANJA: { paddingTopLeft: Par; paddingBottomRight: Par; animate: false } = {
  paddingTopLeft: conFranja.arribaIzquierda,
  paddingBottomRight: conFranja.abajoDerecha,
  animate: false,
}

/** Para el mapa chico de una salida, que no tiene controles. */
export const ENCUADRE_SIN_FRANJA: { padding: Par; animate: false } = { padding: [AIRE_PX, AIRE_PX], animate: false }

/**
 * ¿Hay que volver a encuadrar cuando la caja del mapa cambia de tamaño
 * (aparece o se va la barra de marcado, cambia la letra, gira el teléfono)?
 * Solo si la vista de ahora la puso un encuadre automático: si el hermano
 * movió o acercó el mapa después, se respeta lo que eligió.
 */
export function hayQueReencuadrar(estado: { enCasa: boolean }, caja: { ancho: number; alto: number }): boolean {
  return estado.enCasa && caja.ancho > 0 && caja.alto > 0
}

/** El alto del mapa de la pestaña mientras no se marca (vista-hermano.css, `#mapa`). */
export const ALTO_MAPA_PESTANIA_PX = 340
/** Menos que esto ya no es un mapa: la franja de controles sola mide 78 px. */
export const ALTO_MINIMO_MARCANDO_PX = 200

/**
 * Marcando en la pestaña, el mapa ocupa lo que queda libre entre el encabezado
 * (`techo`) y la barra fija (`piso`), con un poco de aire: así la barra no tapa
 * la franja de «Dónde estoy» y − +. Nunca más alto que el mapa de siempre.
 */
export function altoDelMapaMarcando(o: { techo: number; piso: number; aire?: number }): number {
  const libre = Math.floor(o.piso - o.techo - (o.aire ?? 8))
  return Math.max(ALTO_MINIMO_MARCANDO_PX, Math.min(ALTO_MAPA_PESTANIA_PX, libre))
}
