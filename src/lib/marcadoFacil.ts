/**
 * Marcar fácil (diciembre de 2026): las reglas de la barra de marcado que
 * comparten el publicador (mapa de la pestaña y mapa grande) y el conductor
 * (formulario de la salida). Lógica pura: sin React, sin Leaflet, sin
 * Supabase, para probarla en Node.
 */
import type { CoverageInput } from './coverageOutbox.ts'
import type { IconoNombre } from './iconos.ts'
import { describirAlcance, TEXTO_VUELVE_A_RECORRIDA, type Alcance } from './deshacerMarca.ts'

export type EstadoDeMarca = CoverageInput['estado']
export type ModoDeMarca = 'manzana' | 'lado'

/**
 * Los botones de la barra. Cada estado lleva palabra, icono y signo: el color
 * nunca va solo. «No se pudo» es «No accesible» dicho como lo dice quien
 * vuelve de la calle, y es la única palabra para eso en toda la vista del
 * hermano (auditoría del marcado, C3). «Volver a pasar» es «revisitar» en la
 * base: para un Testigo una revisita es volver a ver a una persona, no pasar
 * de nuevo por una cuadra (decisión del dueño, 7-dic-2026). «Quitar» devuelve
 * la cuadra a «sin dato».
 */
export const ESTADOS_DE_LA_BARRA: ReadonlyArray<{
  valor: EstadoDeMarca
  texto: string
  icono: IconoNombre
  /** Cómo se lee en «Marcando: …». */
  activo: string
}> = [
  { valor: 'recorrido', texto: 'Recorrida', icono: 'completo', activo: 'Recorrida' },
  { valor: 'revisitar', texto: 'Volver a pasar', icono: 'reintentar', activo: 'Volver a pasar' },
  { valor: 'no_accesible', texto: 'No se pudo', icono: 'error', activo: 'No se pudo' },
  { valor: 'sin_dato', texto: 'Quitar', icono: 'eliminar', activo: 'Quitar la marca' },
]

export const MODOS_DE_LA_BARRA: ReadonlyArray<{ valor: ModoDeMarca; texto: string; icono: IconoNombre; activo: string }> = [
  { valor: 'manzana', texto: 'Manzana', icono: 'territorios', activo: 'la manzana entera' },
  { valor: 'lado', texto: 'Cuadra', icono: 'caras', activo: 'una cuadra' },
]

/** «Marcando: Recorrida · la manzana entera». Siempre a la vista, con palabras. */
export function textoDelModoActivo(estado: EstadoDeMarca, modo: ModoDeMarca): string {
  const e = ESTADOS_DE_LA_BARRA.find((x) => x.valor === estado) ?? ESTADOS_DE_LA_BARRA[0]
  const m = MODOS_DE_LA_BARRA.find((x) => x.valor === modo) ?? MODOS_DE_LA_BARRA[0]
  return `${e.activo} · ${m.activo}`
}

/**
 * Cómo arranca la barra cada vez que se entra a marcar: «Recorrida» y
 * «Manzana», que es lo que se hace casi siempre. Antes seguía donde se había
 * dejado, también otro día: lo dejaba en «No se pudo» el sábado y el martes
 * lo primero que tocaba quedaba mal (auditoría del marcado, M1).
 */
export const ARRANQUE_DEL_MARCADO: { readonly estado: EstadoDeMarca; readonly modo: ModoDeMarca } = {
  estado: 'recorrido',
  modo: 'manzana',
}

/**
 * Lo que no es «Recorrida» vale para un toque y vuelve solo a «Recorrida»:
 * «Quitar» ya lo hacía, y desde la auditoría del marcado (M1, decisión 5 del
 * dueño) también «No se pudo» y «Volver a pasar». Quedarse pegado en uno de
 * esos marcaba mal, sin que nadie se enterara, todo lo que se tocaba después
 * (territorio 14: nueve cuadras «No se pudo» en 8 segundos).
 */
export function estadoDespuesDeMarcar(_estado: EstadoDeMarca): EstadoDeMarca {
  return ARRANQUE_DEL_MARCADO.estado
}

/** El signo de la señal en el lugar: el mismo de la letra de la manzana. */
export function signoDeEstado(estado: EstadoDeMarca): string {
  return estado === 'recorrido' ? '✓' : estado === 'revisitar' ? '↻' : estado === 'no_accesible' ? '✕' : '○'
}

/** «7 de 15 manzanas hechas». Hecha es la que no tiene nada pendiente. */
export function contadorDeManzanas(hechas: number, total: number): string {
  if (total <= 0) return 'Todavía no hay manzanas en el mapa'
  return `${hechas} de ${total} ${total === 1 ? 'manzana hecha' : 'manzanas hechas'}`
}

/**
 * LA cuenta de avance del territorio: una sola para toda la vista del
 * publicador («Hoy», «Mi territorio», la barra de marcado y el mapa grande).
 *
 * Antes había dos que no coincidían: la barra de marcado decía «5 de 12
 * manzanas hechas» y la tarjeta «4 de 12 recorridas», con una barra de «% de
 * los metros» (54 %) que no era ninguna de las dos.
 *
 * La verdadera es la de «hechas». Una manzana está hecha cuando no le queda
 * ninguna cuadra sin marcar: porque se recorrió entera o porque lo que no se
 * recorrió quedó dicho («No se pudo», «Volver a pasar»). Es la única que cierra
 * con el título: hechas + faltan = total, así «Te faltan 7 manzanas» y «5 de
 * 12 manzanas hechas» dicen lo mismo, y un territorio con un barrio cerrado
 * puede llegar a «Terminaste». Contar solo las recorridas enteras dejaba una
 * manzana que no era ni hecha ni faltante.
 *
 * La barra de avance sale de acá también (hechas / total): si midiera metros
 * mostraría otro número que la frase que tiene al lado.
 */
export function cuentaDeAvance(
  manzanas: ReadonlyArray<{ tipo: 'completa' | 'aparte' | 'media' | 'falta' }>,
): { total: number; hechas: number; faltan: number; pct: number; frase: string } {
  const total = manzanas.length
  const hechas = manzanas.filter((m) => m.tipo === 'completa' || m.tipo === 'aparte').length
  return {
    total,
    hechas,
    faltan: total - hechas,
    pct: total > 0 ? Math.round((hechas / total) * 100) : 0,
    frase: contadorDeManzanas(hechas, total),
  }
}

/**
 * Lo que se dice al tocar «Listo»: el hermano tiene que saber que quedó. Con
 * marcas en la cola (sin señal) no se dice «Guardado» a secas: están en el
 * teléfono y todavía no llegaron.
 */
export function textoDeGuardado(porEnviar: number): string {
  if (porEnviar <= 0) return 'Guardado'
  return `Guardado · ${porEnviar} ${porEnviar === 1 ? 'cuadra queda' : 'cuadras quedan'} por enviar`
}

// ------------------------------------------------------ qué cuadra es

export type Rumbo = 'arriba' | 'abajo' | 'derecha' | 'izquierda'
/** [lat, lng] (puede traer más elementos, como la tupla de Leaflet). */
export type ParLatLng = { readonly 0: number; readonly 1: number }

/**
 * Para qué lado de la manzana queda una cuadra, como se ve en el mapa (el
 * norte siempre arriba). «La cuadra 1» no se ve en ningún lado; «la de
 * arriba», sí. Coordenadas [lat, lng].
 */
export function rumboDeCuadra(centro: ParLatLng, linea: ReadonlyArray<ParLatLng>): Rumbo | null {
  if (!linea.length) return null
  let la = 0, ln = 0
  for (const p of linea) { la += p[0]; ln += p[1] }
  la /= linea.length; ln /= linea.length
  const dy = la - centro[0]
  const dx = (ln - centro[1]) * Math.cos((centro[0] * Math.PI) / 180)
  if (dx === 0 && dy === 0) return null
  return Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'arriba' : 'abajo') : (dx > 0 ? 'derecha' : 'izquierda')
}

/**
 * El rumbo de una cuadra solo sirve si es el único de su manzana con ese
 * rumbo; si hay dos «de arriba», no se dice ninguno.
 */
export function rumboUnico(
  centro: ParLatLng,
  cuadra: ReadonlyArray<ParLatLng>,
  todas: ReadonlyArray<ReadonlyArray<ParLatLng>>,
): Rumbo | null {
  const propio = rumboDeCuadra(centro, cuadra)
  if (!propio) return null
  const iguales = todas.filter((l) => rumboDeCuadra(centro, l) === propio).length
  return iguales === 1 ? propio : null
}

export function frasesDeRumbo(rumbo: Rumbo): string {
  return rumbo === 'arriba' ? 'de arriba' : rumbo === 'abajo' ? 'de abajo' : rumbo === 'derecha' ? 'de la derecha' : 'de la izquierda'
}

// ------------------------------------------------------- deshacer varias

/** Cuántas marcas se pueden deshacer, de la última para atrás. */
export const MARCAS_PARA_DESHACER = 5

export function apilar<T>(pila: readonly T[], marca: T, maximo = MARCAS_PARA_DESHACER): T[] {
  return [...pila, marca].slice(-maximo)
}

/** La última marca y lo que queda. Se deshace al revés de como se marcó. */
export function desapilar<T>(pila: readonly T[]): { marca: T | null; resto: T[] } {
  if (!pila.length) return { marca: null, resto: [] }
  return { marca: pila[pila.length - 1], resto: pila.slice(0, -1) }
}

// ------------------------------------------------------- toques

/** Dos toques al mismo objetivo en menos de esto son un doble toque, no dos marcas. */
export const DOBLE_TOQUE_MS = 400

/**
 * En el mapa del hermano cada toque se guarda: un segundo toque sobre la misma
 * manzana o cuadra dentro del primer segundo no hace nada (auditoría, M4).
 * Antes el segundo cambiaba el aviso a «ya estaba recorrida: no cambió nada»
 * y borraba el «Marcaste»; después de una excepción de un toque, además,
 * pisaba el «No se pudo» con «Recorrida». En el formulario del conductor
 * tocar de nuevo saca lo elegido: ahí la ventana sigue siendo DOBLE_TOQUE_MS.
 */
export const TOQUE_REPETIDO_MS = 1000

export function esToqueRepetido(
  anterior: { clave: string; en: number } | null,
  clave: string,
  en: number,
  ventana = DOBLE_TOQUE_MS,
): boolean {
  return Boolean(anterior && anterior.clave === clave && en - anterior.en >= 0 && en - anterior.en < ventana)
}

/**
 * Un pulso corto donde el teléfono lo permite (Android). En iPhone no hay:
 * por eso el cambio de color, la señal en el lugar y el aviso con palabras.
 */
export function vibrarAlMarcar(nav: { vibrate?: (patron: number | number[]) => boolean } | undefined | null): boolean {
  try { return typeof nav?.vibrate === 'function' ? nav.vibrate(30) : false } catch { return false }
}

// ------------------------------------------- lo elegido por el conductor

/** Lo elegido en el mapa del conductor: cada cuadra con su estado. */
export type Borrador = ReadonlyMap<string, EstadoDeMarca>

/**
 * Tocar con un estado: si la cuadra ya estaba elegida con ese mismo estado,
 * se saca (tocarla de nuevo la quita); si no, queda con el estado nuevo. Para
 * una manzana: si TODAS sus cuadras ya tenían ese estado, se sacan todas.
 */
export function alternarEnBorrador(borrador: Borrador, ids: readonly string[], estado: EstadoDeMarca): Map<string, EstadoDeMarca> {
  const nuevo = new Map(borrador)
  if (!ids.length) return nuevo
  const yaEstaban = ids.every((id) => borrador.get(id) === estado)
  for (const id of ids) {
    if (yaEstaban) nuevo.delete(id)
    else nuevo.set(id, estado)
  }
  return nuevo
}

/**
 * El aviso del conductor al tocar: lo elegido todavía no se guardó, así que
 * se dice «Elegiste» y no «Marcaste». Tocar de nuevo lo saca.
 */
export function textoDeBorrador(estado: EstadoDeMarca, alcance: Alcance, sacada: boolean): string {
  const donde = describirAlcance(alcance)
  if (sacada) return `Sacaste ${donde} de lo elegido`
  // Lo que no es «Recorrida» vale para un toque: se dice que la barra volvió.
  switch (estado) {
    case 'recorrido': return `Elegiste ${donde} como recorrida`
    case 'revisitar': return `Elegiste ${donde} como «Volver a pasar». ${TEXTO_VUELVE_A_RECORRIDA}`
    case 'no_accesible': return `Elegiste ${donde} como «No se pudo». ${TEXTO_VUELVE_A_RECORRIDA}`
    case 'sin_dato': return `Vas a quitar la marca de ${donde}. ${TEXTO_VUELVE_A_RECORRIDA}`
  }
}

/**
 * «Manzanas A y B enteras · 2 cuadras de la E». Lo que el conductor eligió,
 * dicho como lo diría él, en vez de «14 lados».
 */
export function resumirBorrador(
  borrador: Borrador,
  manzanas: ReadonlyArray<{ id: string; label: string }>,
  ladosPorManzana: ReadonlyMap<string, readonly string[]>,
): string {
  if (!borrador.size) return 'Todavía no elegiste nada.'
  const enteras: string[] = []
  const partes: string[] = []
  for (const mz of manzanas) {
    const propios = ladosPorManzana.get(mz.id) ?? []
    const elegidos = propios.filter((id) => borrador.has(id))
    if (!elegidos.length) continue
    const letra = String(mz.label).toUpperCase()
    if (elegidos.length === propios.length) enteras.push(letra)
    else partes.push(`${elegidos.length} ${elegidos.length === 1 ? 'cuadra' : 'cuadras'} de la ${letra}`)
  }
  const frases: string[] = []
  if (enteras.length) frases.push(`${enteras.length === 1 ? 'Manzana' : 'Manzanas'} ${unir(enteras)} ${enteras.length === 1 ? 'entera' : 'enteras'}`)
  frases.push(...partes)
  return frases.join(' · ')
}

function unir(letras: readonly string[]): string {
  return letras.length < 2 ? letras.join('') : `${letras.slice(0, -1).join(', ')} y ${letras[letras.length - 1]}`
}
