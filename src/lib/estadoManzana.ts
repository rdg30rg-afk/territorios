/**
 * Cómo está una manzana según lo informado en sus cuadras (H9).
 *
 * «No accesible» y «Para revisitar» son cuadras resueltas: alguien ya fue y
 * dejó dicho qué pasó. No cuentan como «te falta» (si no, un territorio con un
 * barrio cerrado nunca llega a «Terminaste»), pero tampoco como recorridas:
 * la manzana se pinta aparte para que se vea.
 */
export type TipoDeManzana = 'completa' | 'aparte' | 'media' | 'falta'

export type ResumenDeManzana = {
  total: number
  recorridas: number
  noAccesibles: number
  revisitar: number
  sinDato: number
  tipo: TipoDeManzana
  /** Para `aparte`: qué dejó la manzana fuera de «recorrida». «Para revisitar» gana, porque pide volver. */
  aparte: 'revisitar' | 'no_accesible' | null
  /**
   * `aparte` con cuadras recorridas: la G con 2 recorridas, 1 para revisitar
   * y 1 no accesible. Se pintaba entera de azul «revisitar», como si hubiera
   * que volver a toda (ronda «antes», D). Cuenta igual que `aparte` (no le
   * falta nada), pero se pinta como lo que es: casi toda hecha.
   */
  mixta: boolean
}

export function resumirManzana(
  ladoIds: readonly string[],
  estados: Readonly<Record<string, string>>,
): ResumenDeManzana {
  let recorridas = 0, noAccesibles = 0, revisitar = 0
  for (const id of ladoIds) {
    const e = estados[id]
    if (e === 'recorrido') recorridas++
    else if (e === 'no_accesible') noAccesibles++
    else if (e === 'revisitar') revisitar++
  }
  const total = ladoIds.length
  const sinDato = total - recorridas - noAccesibles - revisitar
  let tipo: TipoDeManzana
  if (total > 0 && recorridas === total) tipo = 'completa'
  else if (total > 0 && sinDato === 0) tipo = 'aparte'
  else if (recorridas + noAccesibles + revisitar > 0) tipo = 'media'
  else tipo = 'falta'
  return {
    total, recorridas, noAccesibles, revisitar, sinDato, tipo,
    aparte: tipo === 'aparte' ? (revisitar > 0 ? 'revisitar' : 'no_accesible') : null,
    mixta: tipo === 'aparte' && recorridas > 0,
  }
}

export function avanceDeManzanas(resumenes: readonly ResumenDeManzana[]) {
  const completas = resumenes.filter((r) => r.tipo === 'completa').length
  const aparte = resumenes.filter((r) => r.tipo === 'aparte').length
  const empezadas = resumenes.filter((r) => r.tipo === 'media').length
  // Una manzana sin cuadras cargadas sigue faltando: no es un logro.
  return { completas, aparte, empezadas, faltan: resumenes.length - completas - aparte }
}

/**
 * Las cuadras de una manzana dichas completas: «0 recorridas · 1 que no se
 * pudo · 3 sin marcar». Antes decía «1 de 4 cuadras», que se leía como
 * recorrida cuando era una «No se pudo» o una «Volver a pasar». Las palabras
 * son las de la barra de marcado.
 */
export function textoDeCuadras(r: Pick<ResumenDeManzana, 'total' | 'recorridas' | 'noAccesibles' | 'revisitar' | 'sinDato'>): string {
  if (r.total === 0) return 'sin cuadras cargadas'
  const partes = [`${r.recorridas} ${r.recorridas === 1 ? 'recorrida' : 'recorridas'}`]
  if (r.noAccesibles > 0) partes.push(`${r.noAccesibles} que no se ${r.noAccesibles === 1 ? 'pudo' : 'pudieron'}`)
  if (r.revisitar > 0) partes.push(`${r.revisitar} para volver a pasar`)
  if (r.sinDato > 0) partes.push(`${r.sinDato} sin marcar`)
  return partes.join(' · ')
}

/**
 * La leyenda del mapa: una muestra y una palabra por cada estado que se ve.
 * Las palabras son las de la barra de marcado («No se pudo», «Volver a pasar»): la
 * misma cosa no puede llamarse de dos maneras en la misma pantalla.
 */
export type ClaveDeLeyenda = 'recorrida' | 'empezada' | 'sin_marcar' | 'no_se_pudo' | 'revisitar'

export const LEYENDA_DE_ESTADOS: ReadonlyArray<{ clave: ClaveDeLeyenda; texto: string; signo: string }> = [
  { clave: 'recorrida', texto: 'Recorrida', signo: '' },
  { clave: 'empezada', texto: 'Empezada', signo: '' },
  { clave: 'sin_marcar', texto: 'Sin marcar', signo: '' },
  { clave: 'no_se_pudo', texto: 'No se pudo', signo: '✕' },
  { clave: 'revisitar', texto: 'Volver a pasar', signo: '↻' },
]

/**
 * Qué estados hay en el mapa, en el orden de la leyenda. Solo los que se ven:
 * explicar un color que no está es ruido. Una cuadra «no se pudo» o «para
 * revisitar» cuenta aunque su manzana esté apenas empezada: su trazo se ve.
 */
export function estadosALaVista(resumenes: readonly ResumenDeManzana[]): ClaveDeLeyenda[] {
  const hay = new Set<ClaveDeLeyenda>()
  for (const r of resumenes) {
    if (r.tipo === 'completa') hay.add('recorrida')
    else if (r.tipo === 'media') hay.add('empezada')
    else if (r.tipo === 'falta') hay.add('sin_marcar')
    if (r.noAccesibles > 0) hay.add('no_se_pudo')
    if (r.revisitar > 0) hay.add('revisitar')
  }
  return LEYENDA_DE_ESTADOS.map((e) => e.clave).filter((clave) => hay.has(clave))
}
