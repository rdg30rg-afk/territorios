/**
 * Lo que se decide al corregir los puntos de encuentro, sin React ni base.
 *
 * Tres reglas que vienen de cómo se usan los puntos:
 *
 *  - Un punto nunca se borra y su código no cambia, salvo que pase a otro
 *    territorio. Las salidas guardan el id del punto y, aparte, una copia en
 *    texto del código («61.2»). Si un código liberado se le diera a otro
 *    punto, esa copia vieja pasaría a nombrar un lugar distinto. Por eso el
 *    número que sigue es siempre el más alto usado más uno, y no el primer
 *    hueco: los huecos quedan como están.
 *  - Los desactivados cuentan: siguen en la tabla y ocupan su código y su
 *    orden (la base tiene índices únicos sobre los dos).
 *  - El territorio que se sugiere sale de las manzanas vigentes y no del
 *    contorno guardado del territorio, que está desactualizado.
 */
import { compararTerritorios } from './ordenarTerritorios.ts'
import { normalizarCodigo, sinTildes, territorioDelCodigo } from './puntosEncuentro.ts'

export type PuntoEditable = {
  id: string
  nombre: string
  barrio: string | null
  lat: number | null
  lng: number | null
  territory_id: string | null
  activo: boolean
  notas: string | null
  codigo: string | null
  orden: number | null
  tipo: string | null
  gps_origen?: string | null
}

export type TerritorioSimple = { id: string; name: string }

/** Las columnas que lee y devuelve la pantalla de puntos. */
export const CAMPOS_DEL_PUNTO =
  'id, nombre, barrio, lat, lng, territory_id, activo, notas, codigo, orden, tipo, gps_origen'

function numeroONulo(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null
  const numero = Number(valor)
  return Number.isFinite(numero) ? numero : null
}

/** Una fila de la base tal como la usa la pantalla (lat y lng son numeric). */
export function comoPuntoEditable(fila: Record<string, unknown>): PuntoEditable {
  const texto = (valor: unknown) => (typeof valor === 'string' ? valor : null)
  return {
    id: String(fila.id),
    nombre: texto(fila.nombre) ?? '',
    barrio: texto(fila.barrio),
    lat: numeroONulo(fila.lat),
    lng: numeroONulo(fila.lng),
    territory_id: texto(fila.territory_id),
    activo: fila.activo !== false,
    notas: texto(fila.notas),
    codigo: texto(fila.codigo),
    orden: numeroONulo(fila.orden),
    tipo: texto(fila.tipo),
    gps_origen: texto(fila.gps_origen),
  }
}

// ------------------------------------------------------------ sin comprobar

/** La frase que dejó la carga del 7 de diciembre en los puntos propuestos. */
export const FRASE_SIN_COMPROBAR = 'Sin comprobar en la calle.'

// Sin distinguir mayúsculas ni tildes, con o sin el punto final.
const PATRON_SIN_COMPROBAR = /\s*sin comprobar en la calle\.?/gi

export function estaSinComprobar(nota: string | null | undefined): boolean {
  if (!nota) return false
  return sinTildes(nota).includes('sin comprobar en la calle')
}

/**
 * La nota sin la frase «Sin comprobar en la calle.». Lo demás queda igual.
 * Si no queda nada, devuelve null: una nota vacía no es una nota.
 */
export function quitarSinComprobar(nota: string | null | undefined): string | null {
  if (!nota) return null
  const plana = sinTildes(nota)
  // La frase se busca sin tildes ni mayúsculas y se corta en la original. Si
  // pasar a minúsculas cambió el largo (letras raras), se corta en la original.
  const limpia = plana.length === nota.length
    ? cortarLaFrase(nota, plana)
    : nota.replace(PATRON_SIN_COMPROBAR, '')
  return limpiarNota(limpia)
}

function cortarLaFrase(nota: string, plana: string): string {
  let salida = ''
  let desde = 0
  for (const encontrado of plana.matchAll(PATRON_SIN_COMPROBAR)) {
    const inicio = encontrado.index ?? 0
    salida += nota.slice(desde, inicio)
    desde = inicio + encontrado[0].length
  }
  return salida + nota.slice(desde)
}

/** Espacios de más afuera y adentro; vacía pasa a null. */
export function limpiarNota(nota: string | null | undefined): string | null {
  if (nota == null) return null
  const limpia = nota
    .split('\n')
    .map((renglon) => renglon.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return limpia ? limpia : null
}

/** El nombre como se va a guardar: sin espacios de más. Vacío es null. */
export function limpiarNombre(nombre: string | null | undefined): string | null {
  const limpio = (nombre ?? '').replace(/\s+/g, ' ').trim()
  return limpio ? limpio : null
}

// ------------------------------------------------------------ código y orden

/** «61» → «61». Un territorio sin número (de prueba, «12 bis») no da código. */
export function numeroDeTerritorio(nombre: string | null | undefined): string | null {
  const limpio = (nombre ?? '').trim()
  return /^\d+$/.test(limpio) ? String(Number(limpio)) : null
}

type PuntoParaCodigo = Pick<PuntoEditable, 'territory_id' | 'codigo' | 'orden'>

/**
 * El código y el orden que siguen en un territorio: el más alto usado más uno,
 * mirando el orden de los puntos de ese territorio y los códigos «N.k» de
 * cualquier punto (activo o no, de ese territorio o de otro). `desde` sirve
 * para saltar números que la base ya rechazó.
 */
export function siguienteCodigoLibre(
  territorio: TerritorioSimple,
  puntos: readonly PuntoParaCodigo[],
  desde = 1,
): { codigo: string; orden: number } | null {
  const numero = numeroDeTerritorio(territorio.name)
  if (!numero) return null

  const codigos = new Set<string>()
  let mayor = 0
  for (const punto of puntos) {
    const codigo = normalizarCodigo(punto.codigo)
    if (codigo) codigos.add(codigo)
    if (punto.territory_id === territorio.id && typeof punto.orden === 'number') {
      mayor = Math.max(mayor, punto.orden)
    }
    const decimal = codigo.match(/^(\d+)\.(\d+)$/)
    if (decimal && String(Number(decimal[1])) === numero) {
      mayor = Math.max(mayor, Number(decimal[2]))
    }
  }

  let orden = Math.max(mayor + 1, Math.floor(desde))
  // Por las dudas: un código suelto con otro formato («61.07») no se pisa.
  while (codigos.has(`${numero}.${orden}`)) orden += 1
  return { codigo: `${numero}.${orden}`, orden }
}

type ErrorConCodigo = { code?: string | null; message?: string | null; details?: string | null } | null | undefined

/**
 * La base rechazó por repetido el código, o el territorio y el orden. Un
 * repetido por nombre (un índice viejo que alguna base todavía tenga) no se
 * arregla cambiando el número, así que no cuenta.
 */
export function esCodigoRepetido(error: ErrorConCodigo): boolean {
  if (error?.code !== '23505') return false
  return !/nombre/i.test(`${error.message ?? ''} ${error.details ?? ''}`)
}

/**
 * Guarda con el código que sigue y, si la base contesta que ya existe (otro
 * administrador cargó uno al mismo tiempo), prueba con el siguiente. No
 * insiste para siempre: después de `intentos` devuelve `agotado`.
 */
export async function guardarConCodigoLibre<T, E extends ErrorConCodigo>(
  proponer: (desde: number) => { codigo: string; orden: number } | null,
  intentar: (propuesta: { codigo: string; orden: number }) => PromiseLike<{ data: T | null; error: E }>,
  intentos = 4,
): Promise<
  | { ok: true; data: T | null; codigo: string; orden: number }
  | { ok: false; motivo: 'sin-codigo' | 'agotado' }
  | { ok: false; motivo: 'error'; error: E }
> {
  let desde = 1
  for (let vez = 0; vez < intentos; vez += 1) {
    const propuesta = proponer(desde)
    if (!propuesta) return { ok: false, motivo: 'sin-codigo' }
    const { data, error } = await intentar(propuesta)
    if (!error) return { ok: true, data, ...propuesta }
    if (!esCodigoRepetido(error)) return { ok: false, motivo: 'error', error }
    desde = propuesta.orden + 1
  }
  return { ok: false, motivo: 'agotado' }
}

// ------------------------------------------------------------ territorio sugerido

type Anillo = readonly (readonly number[])[]
export type ManzanaDeTerritorio = {
  territoryId: string
  geom: { coordinates: readonly Anillo[] }
}

const METROS_POR_GRADO_LAT = 110_540
const METROS_POR_GRADO_LNG_ECUADOR = 111_320

function adentroDelAnillo(x: number, y: number, anillo: Anillo): boolean {
  let adentro = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i, i += 1) {
    const [xi, yi] = anillo[i]
    const [xj, yj] = anillo[j]
    const cruza = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
    if (cruza) adentro = !adentro
  }
  return adentro
}

function distanciaAlSegmento(
  px: number, py: number, ax: number, ay: number, bx: number, by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const largo = dx * dx + dy * dy
  const t = largo === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / largo))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * El territorio de la manzana vigente donde cae el punto o, si no cae en
 * ninguna, el de la más cercana. Las distancias se miden en metros con una
 * proyección plana alrededor del punto: para unas cuadras alcanza y sobra.
 */
export function sugerirTerritorio(
  punto: { lat: number; lng: number },
  manzanas: readonly ManzanaDeTerritorio[],
): { territoryId: string; metros: number; adentro: boolean } | null {
  const escalaLng = METROS_POR_GRADO_LNG_ECUADOR * Math.cos((punto.lat * Math.PI) / 180)
  const aMetros = (lng: number, lat: number): [number, number] => [
    (lng - punto.lng) * escalaLng,
    (lat - punto.lat) * METROS_POR_GRADO_LAT,
  ]

  let mejor: { territoryId: string; metros: number; adentro: boolean } | null = null
  for (const manzana of manzanas) {
    const anillo = manzana.geom.coordinates[0]
    if (!anillo || anillo.length < 3) continue
    const enMetros = anillo.map(([lng, lat]) => aMetros(lng, lat))
    if (adentroDelAnillo(0, 0, enMetros)) {
      return { territoryId: manzana.territoryId, metros: 0, adentro: true }
    }
    for (let i = 0; i < enMetros.length; i += 1) {
      const [ax, ay] = enMetros[i]
      const [bx, by] = enMetros[(i + 1) % enMetros.length]
      const metros = distanciaAlSegmento(0, 0, ax, ay, bx, by)
      if (!mejor || metros < mejor.metros) {
        mejor = { territoryId: manzana.territoryId, metros, adentro: false }
      }
    }
  }
  return mejor ? { ...mejor, metros: Math.round(mejor.metros) } : null
}

/** Seis decimales: unos 10 cm. Más no cambia nada y ensucia la tabla. */
export function redondearCoordenada(valor: number): number {
  return Math.round(valor * 1e6) / 1e6
}

// ------------------------------------------------------------ buscar y agrupar

export type FiltroDeEstado = 'todos' | 'sin-comprobar' | 'desactivados'

export function pasaElFiltro(punto: PuntoEditable, filtro: FiltroDeEstado): boolean {
  if (filtro === 'desactivados') return !punto.activo
  if (filtro === 'sin-comprobar') return punto.activo && estaSinComprobar(punto.notas)
  return true
}

/**
 * Busca por número de territorio («61»), por código («61,2» o «61.2») o por
 * nombre, sin tildes. El número busca el territorio del punto, no el código:
 * un punto que se pasó de territorio aparece en el nuevo.
 */
export function buscarParaEditar<T extends PuntoEditable>(
  puntos: readonly T[],
  consulta: string,
  nombreDelTerritorio: (id: string | null) => string | null,
): T[] {
  const cruda = consulta.trim()
  if (!cruda) return [...puntos]
  const codigo = normalizarCodigo(cruda)

  if (/^\d+$/.test(codigo)) {
    const numero = String(Number(codigo))
    return puntos.filter((punto) => {
      const delTerritorio = numeroDeTerritorio(nombreDelTerritorio(punto.territory_id))
      if (delTerritorio) return delTerritorio === numero
      const delCodigo = territorioDelCodigo(normalizarCodigo(punto.codigo))
      return delCodigo !== null && String(Number(delCodigo)) === numero
    })
  }

  if (/^\d+\.\d+$/.test(codigo)) {
    return puntos.filter((punto) => normalizarCodigo(punto.codigo) === codigo)
  }

  const texto = sinTildes(cruda)
  return puntos.filter((punto) =>
    sinTildes([punto.nombre, punto.barrio, punto.codigo].filter(Boolean).join(' ')).includes(texto),
  )
}

function compararOrden(a: PuntoEditable, b: PuntoEditable): number {
  const oa = a.orden ?? Number.POSITIVE_INFINITY
  const ob = b.orden ?? Number.POSITIVE_INFINITY
  if (oa !== ob) return oa < ob ? -1 : 1
  return (a.codigo ?? a.nombre).localeCompare(b.codigo ?? b.nombre, 'es', { numeric: true })
}

/**
 * La lista por territorio, en orden de número (1, 2… 10). Los puntos sin
 * territorio (Asambleas, Zoom, Telefónica) van al final, juntos.
 */
export function agruparPorTerritorio<T extends PuntoEditable>(
  puntos: readonly T[],
  territorios: readonly TerritorioSimple[],
): { territorio: TerritorioSimple | null; puntos: T[] }[] {
  const porId = new Map(territorios.map((territorio) => [territorio.id, territorio]))
  const grupos = new Map<string, { territorio: TerritorioSimple | null; puntos: T[] }>()
  for (const punto of puntos) {
    const territorio = punto.territory_id ? porId.get(punto.territory_id) ?? null : null
    const clave = territorio?.id ?? ''
    const grupo = grupos.get(clave) ?? { territorio, puntos: [] }
    grupo.puntos.push(punto)
    grupos.set(clave, grupo)
  }
  const lista = [...grupos.values()]
  for (const grupo of lista) grupo.puntos.sort(compararOrden)
  return lista.sort((a, b) => {
    if (!a.territorio) return 1
    if (!b.territorio) return -1
    return compararTerritorios(a.territorio, b.territorio)
  })
}

/** Cuántos hay en cada filtro, para decirlo en los botones. */
export function contarPorEstado(puntos: readonly PuntoEditable[]): Record<FiltroDeEstado, number> {
  let sinComprobar = 0
  let desactivados = 0
  for (const punto of puntos) {
    if (!punto.activo) desactivados += 1
    else if (estaSinComprobar(punto.notas)) sinComprobar += 1
  }
  return { todos: puntos.length, 'sin-comprobar': sinComprobar, desactivados }
}

// ------------------------------------------------------------ para el mapa

export type EstadoDelPunto = 'activo' | 'sin-comprobar' | 'desactivado'

/** Un solo estado por punto: desactivado manda sobre «sin comprobar». */
export function estadoDelPunto(punto: Pick<PuntoEditable, 'activo' | 'notas'>): EstadoDelPunto {
  if (!punto.activo) return 'desactivado'
  return estaSinComprobar(punto.notas) ? 'sin-comprobar' : 'activo'
}

/** [[latSur, lngOeste], [latNorte, lngEste]] */
export type Limites = [[number, number], [number, number]]

/** Los límites de unas coordenadas [lat, lng], o null si no hay ninguna. */
export function limitesDe(coordenadas: Iterable<readonly [number, number]>): Limites | null {
  let minLat = Infinity
  let minLng = Infinity
  let maxLat = -Infinity
  let maxLng = -Infinity
  for (const [lat, lng] of coordenadas) {
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue
    minLat = Math.min(minLat, lat)
    minLng = Math.min(minLng, lng)
    maxLat = Math.max(maxLat, lat)
    maxLng = Math.max(maxLng, lng)
  }
  return Number.isFinite(minLat) ? [[minLat, minLng], [maxLat, maxLng]] : null
}

/** Los vértices de unas manzanas como [lat, lng], para encuadrar o centrar. */
export function* verticesDe(manzanas: Iterable<ManzanaDeTerritorio>): Generator<[number, number]> {
  for (const manzana of manzanas) {
    for (const [lng, lat] of manzana.geom.coordinates[0] ?? []) yield [lat, lng]
  }
}
