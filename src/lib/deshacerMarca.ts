/**
 * Deshacer después de marcar (H3): lo que se puede decidir sin pantalla.
 *
 * La bitácora de cobertura es de solo agregar, así que deshacer no borra el
 * evento anterior: informa uno nuevo. Es el mismo camino que "Sin dato" al
 * desmarcar. Casi siempre el estado de antes era "sin dato" y es eso lo que
 * se emite; si el dedo pisó otro estado (recorrido, revisitar...), se vuelve
 * a ese en vez de borrarlo en silencio.
 */
import type { CoverageInput } from './coverageOutbox.ts'

/**
 * Cuánto dura el aviso con el botón. Eran 8 s: con sol, guantes o el dedo
 * lento no alcanzaba (meta M10 del plan: 10 s o más). Igual, el botón
 * «Deshacer» de la barra de marcado sigue a mano después de que el aviso se va.
 */
export const DURACION_DESHACER_MS = 12000
/** Cuánto dura el "Listo" que confirma que se deshizo. */
export const DURACION_DESHECHA_MS = 3000

export type EstadoDeCobertura = CoverageInput['estado']

const ESTADOS: readonly EstadoDeCobertura[] = ['recorrido', 'no_accesible', 'revisitar', 'sin_dato']

/** Lo que no es un estado conocido cuenta como "sin dato", igual que en el resumen. */
export function normalizarEstado(valor: unknown): EstadoDeCobertura {
  return ESTADOS.includes(valor as EstadoDeCobertura) ? (valor as EstadoDeCobertura) : 'sin_dato'
}

export type LadoMarcable = { id: string; manzana_id: string; geometry_version?: number }

export type CambioDeMarca = {
  ladoId: string
  manzanaId: string
  geometryVersion: number
  estadoPrevio: EstadoDeCobertura
}

/**
 * Los lados que de verdad cambian: los que ya tienen el estado pedido no se
 * tocan (y por lo tanto tampoco se deshacen).
 */
export function cambiosParaMarcar(
  lados: readonly LadoMarcable[],
  estadoNuevo: EstadoDeCobertura,
  estadosActuales: Readonly<Record<string, string>>,
): CambioDeMarca[] {
  const cambios: CambioDeMarca[] = []
  for (const lado of lados) {
    if (estadosActuales[lado.id] === estadoNuevo) continue
    // Quitar la marca de una cuadra que no tiene ninguna no cambia nada.
    if (estadoNuevo === 'sin_dato' && normalizarEstado(estadosActuales[lado.id]) === 'sin_dato') continue
    if (!lado.geometry_version) throw new Error('Falta la versión del dibujo. Actualizá antes de marcar.')
    cambios.push({
      ladoId: lado.id,
      manzanaId: lado.manzana_id,
      geometryVersion: lado.geometry_version,
      estadoPrevio: normalizarEstado(estadosActuales[lado.id]),
    })
  }
  return cambios
}

function entradaDeCobertura(
  cambio: CambioDeMarca,
  estado: EstadoDeCobertura,
  territoryId: string,
  userId: string,
): CoverageInput {
  return {
    lado_id: cambio.ladoId,
    manzana_id: cambio.manzanaId,
    territory_id: territoryId,
    geometry_version: cambio.geometryVersion,
    estado,
    origen: 'app_hermano',
    informado_por: userId,
  }
}

export function entradasDeMarca(
  cambios: readonly CambioDeMarca[],
  estado: EstadoDeCobertura,
  territoryId: string,
  userId: string,
): CoverageInput[] {
  return cambios.map((c) => entradaDeCobertura(c, estado, territoryId, userId))
}

/** Un evento por lado, devolviéndolo al estado que tenía antes de marcar. */
export function entradasParaDeshacer(
  cambios: readonly CambioDeMarca[],
  territoryId: string,
  userId: string,
): CoverageInput[] {
  return cambios.map((c) => entradaDeCobertura(c, c.estadoPrevio, territoryId, userId))
}

export type Alcance =
  | { tipo: 'manzana'; etiqueta: string }
  /** `rumbo`: «de arriba», «de la izquierda»… cuando es el único de su manzana. */
  | { tipo: 'cuadra'; numero: number; etiqueta: string; rumbo?: string | null }

export function describirAlcance(alcance: Alcance) {
  const rotulo = alcance.etiqueta.trim().toUpperCase()
  const manzana = rotulo ? `la manzana ${rotulo}` : 'una manzana sin rótulo'
  if (alcance.tipo === 'manzana') return manzana
  // «La cuadra 3» no se ve en el mapa; «la de arriba», sí. El número queda
  // solo cuando dos cuadras de la manzana miran para el mismo lado.
  return alcance.rumbo ? `la cuadra ${alcance.rumbo} de ${manzana}` : `la cuadra ${alcance.numero} de ${manzana}`
}

/** Lo que se agrega al aviso cuando la barra volvió sola a «Recorrida». */
export const TEXTO_VUELVE_A_RECORRIDA = 'Seguís marcando Recorrida.'

/** «Manzana C», «Cuadra de arriba de la manzana C»: el alcance como sujeto. */
export function nombreDelAlcance(alcance: Alcance) {
  const donde = describirAlcance(alcance).replace(/^la /, '')
  return donde.charAt(0).toUpperCase() + donde.slice(1)
}

const EN_PALABRAS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez']
const numero = (n: number) => EN_PALABRAS[n] ?? String(n)
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Cómo se dice que una cuadra está en un estado: «recorrida», «en «No se pudo»». */
function enEstado(estado: EstadoDeCobertura, n: number) {
  switch (estado) {
    case 'recorrido': return n === 1 ? 'recorrida' : 'recorridas'
    case 'no_accesible': return 'en «No se pudo»'
    case 'revisitar': return 'en «Volver a pasar»'
    case 'sin_dato': return 'sin marca'
  }
}

/**
 * Cuando una marca cambia cuadras que ya tenían OTRA marca, se dice (auditoría
 * del marcado, M2): tocar la manzana entera en «Recorrida» pasaba a
 * recorridas también las «No se pudo», y el aviso era el mismo que con la
 * manzana vacía. «Quitar» no cuenta: sacar lo que había es lo que se pidió.
 *
 * «Dos cuadras estaban en «No se pudo» y ahora figuran recorridas. Si fue sin
 * querer, tocá Deshacer.» Sin pisadas, null.
 */
export function textoDePisada(estado: EstadoDeCobertura, cambios: readonly CambioDeMarca[]): string | null {
  if (estado === 'sin_dato') return null
  const cuenta = new Map<EstadoDeCobertura, number>()
  for (const c of cambios) {
    if (c.estadoPrevio === 'sin_dato' || c.estadoPrevio === estado) continue
    cuenta.set(c.estadoPrevio, (cuenta.get(c.estadoPrevio) ?? 0) + 1)
  }
  if (!cuenta.size) return null
  const grupos = [...cuenta]
  const total = grupos.reduce((suma, [, n]) => suma + n, 0)
  const partes = grupos.map(([previo, n], i) =>
    i === 0
      ? `${mayuscula(numero(n))} ${n === 1 ? 'cuadra estaba' : 'cuadras estaban'} ${enEstado(previo, n)}`
      : `${numero(n)} ${enEstado(previo, n)}`,
  )
  const ahora = `ahora ${total === 1 ? 'figura' : 'figuran'} ${enEstado(estado, total)}`
  return `${partes.join(' y ')}${grupos.length > 1 ? '; ' : ' y '}${ahora}. Si fue sin querer, tocá Deshacer.`
}

/**
 * "Marcaste la manzana B", dicho según el estado informado. «No se pudo»,
 * «Volver a pasar» y «Quitar» valen para un toque y la barra vuelve sola a
 * «Recorrida»: el aviso lo dice (auditoría del marcado, M1). Si la marca pisó
 * otras, también (M2, textoDePisada).
 */
export function textoDeMarca(estado: EstadoDeCobertura, alcance: Alcance, cambios: readonly CambioDeMarca[] = []) {
  const donde = describirAlcance(alcance)
  const sigue = TEXTO_VUELVE_A_RECORRIDA
  const pisada = textoDePisada(estado, cambios)
  const conPisada = pisada ? ` ${pisada}` : ''
  switch (estado) {
    case 'recorrido': return pisada ? `Marcaste ${donde}.${conPisada}` : `Marcaste ${donde}`
    case 'no_accesible': return `${nombreDelAlcance(alcance)}: no se pudo.${conPisada} ${sigue}`
    case 'revisitar': return `${nombreDelAlcance(alcance)}: volver a pasar.${conPisada} ${sigue}`
    case 'sin_dato': return `Quitaste la marca de ${donde}. ${sigue}`
  }
}

/**
 * Tocar algo que ya estaba así no cambia nada, pero se dice: antes no pasaba
 * nada a la vista y era un «error mudo» (un toque en el borde que eligió la
 * manzana de al lado, ya recorrida, y nadie se enteraba).
 */
export function textoSinCambio(estado: EstadoDeCobertura, alcance: Alcance) {
  const donde = describirAlcance(alcance)
  const inicio = donde.charAt(0).toUpperCase() + donde.slice(1)
  switch (estado) {
    case 'recorrido': return `${inicio} ya estaba recorrida: no cambió nada`
    case 'no_accesible': return `${inicio} ya estaba en «No se pudo»: no cambió nada`
    case 'revisitar': return `${inicio} ya estaba en «Volver a pasar»: no cambió nada`
    case 'sin_dato': return `${inicio} no tenía marca: no cambió nada`
  }
}

export const TEXTO_DESHECHO = 'Listo, quedó como estaba'

/**
 * Cuando el teléfono no pudo guardar la marca (memoria llena, navegación
 * privada): se dice en la barra, donde se está mirando, y no arriba de la
 * página, detrás del mapa (auditoría del marcado, M7).
 */
export const TEXTO_MARCA_NO_GUARDADA = 'No se pudo guardar esta marca. Probá de nuevo.'
export const TEXTO_NO_SE_DESHIZO = 'No se pudo deshacer. Probá de nuevo.'

export type MarcaReciente = {
  id: number
  texto: string
  cambios: CambioDeMarca[]
  /**
   * `deshecha`: ya se apretó el botón; se muestra la confirmación y nada más.
   * `sin-cambio`: el toque cayó en algo que ya estaba así; se dice y no hay
   * nada que deshacer.
   * `error`: no se pudo guardar (o deshacer) en el teléfono (M7).
   */
  fase: 'reciente' | 'deshecha' | 'sin-cambio' | 'error'
  /**
   * La marca pisó otras (M2), o es un error: el aviso no se va a los 12
   * segundos, se queda hasta el toque siguiente mientras se marca.
   */
  fija?: boolean
}
