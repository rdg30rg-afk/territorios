/**
 * Dónde se DIBUJA una cuadra marcada: sobre el borde de su manzana, una sola
 * línea por lado, con las esquinas cerradas.
 *
 * Antes cada manzana se veía dos veces: el marco del polígono y, unos metros
 * adentro, un trazo grueso por cuadra (`trazoCuadra.ts`). El dueño lo vio como
 * una vía de tren: «tenés doble línea… vos deberías ver un cuadrado». Ahora el
 * lado sin marcar es el marco fino de la manzana y el lado marcado es ESA
 * MISMA línea, más gruesa y con su estado.
 *
 * Las manzanas llegan hasta el eje de la calle y la de enfrente empieza en la
 * misma línea. Para que la cuadra marcada de una no pise a la de enfrente, se
 * corre MEDIO GROSOR hacia adentro: el canto de afuera queda justo sobre el
 * borde y todo el trazo, dentro de su manzana. Cuánto es medio grosor en
 * metros depende del zoom; lo calcula quien dibuja (`estiloTrazo.ts`).
 *
 * Las esquinas cierran por construcción: se corre el marco entero de la
 * manzana (cada vértice va por la bisectriz de su esquina) y cada cuadra es
 * el tramo de ese marco entre sus dos puntas. Dos cuadras vecinas terminan en
 * el mismo punto exacto.
 *
 * El toque NO usa esto: sigue eligiendo con `trazoCuadra.ts` (misma manzana,
 * misma cuadra que antes).
 *
 * Pura: sin Leaflet, sin el navegador. Coordenadas como las usa Leaflet,
 * [lat, lng].
 */
export type LatLng = [number, number]
type Entrada = ReadonlyArray<readonly (number | undefined)[]>
type XY = [number, number]

/** Nodos casi alineados (ruido del dibujo) no quiebran el marco. */
const TOLERANCIA_M = 0.1
/** En una esquina muy aguda la punta no se estira más que esto (× corrida). */
const LIMITE_DE_PUNTA = 4
/** En manzanas chicas, como mucho esta parte del medio ancho. */
const CORRIDA_FRACCION = 0.3
/** Una cuadra que no está sobre el borde de su manzana se dibuja como vino. */
const LEJOS_DEL_BORDE_M = 1.5

const M_POR_GRADO_LAT = 110540
const M_POR_GRADO_LNG = 111320

const resta = (p: XY, q: XY): XY => [p[0] - q[0], p[1] - q[1]]
const suma = (p: XY, q: XY): XY => [p[0] + q[0], p[1] + q[1]]
const por = (p: XY, k: number): XY => [p[0] * k, p[1] * k]
const punto = (p: XY, q: XY) => p[0] * q[0] + p[1] * q[1]
const dist = (p: XY, q: XY) => Math.hypot(p[0] - q[0], p[1] - q[1])
const unitario = (p: XY): XY => {
  const l = Math.hypot(p[0], p[1])
  return l ? [p[0] / l, p[1] / l] : [0, 0]
}

function distASegmento(p: XY, a: XY, b: XY): { d: number; t: number } {
  const ab = resta(b, a)
  const l2 = punto(ab, ab)
  const t = l2 ? Math.max(0, Math.min(1, punto(resta(p, a), ab) / l2)) : 0
  return { d: dist(p, suma(a, por(ab, t))), t }
}

function dentro(p: XY, anillo: readonly XY[]): boolean {
  let r = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const a = anillo[i], b = anillo[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r
  }
  return r
}

/** Douglas-Peucker sobre una cadena abierta; devuelve qué índices quedan. */
function quedan(pts: readonly XY[], desde: number, hasta: number, tolerancia: number, marca: boolean[]) {
  const pila: Array<[number, number]> = [[desde, hasta]]
  while (pila.length) {
    const [i, j] = pila.pop()!
    let peor = -1, lejos = tolerancia
    for (let k = i + 1; k < j; k++) {
      const d = distASegmento(pts[k], pts[i], pts[j]).d
      if (d > lejos) { lejos = d; peor = k }
    }
    if (peor >= 0) { marca[peor] = true; pila.push([i, peor], [peor, j]) }
  }
}

/** El anillo sin puntos repetidos, sin el cierre y sin nodos alineados. */
function limpiar(pts: readonly XY[]): XY[] {
  const r: XY[] = []
  for (const p of pts) if (!r.length || dist(r[r.length - 1], p) > 0.01) r.push(p)
  while (r.length > 1 && dist(r[0], r[r.length - 1]) <= 0.01) r.pop()
  if (r.length < 4) return r
  // Dos anclas: el primero y el más lejano a él. Cada mitad se simplifica.
  let lejos = 0
  for (let k = 1; k < r.length; k++) if (dist(r[k], r[0]) > dist(r[lejos], r[0])) lejos = k
  const doble = [...r, r[0]]
  const marca = new Array<boolean>(doble.length).fill(false)
  marca[0] = marca[lejos] = marca[doble.length - 1] = true
  quedan(doble, 0, lejos, TOLERANCIA_M, marca)
  quedan(doble, lejos, doble.length - 1, TOLERANCIA_M, marca)
  const limpio = r.filter((_, k) => marca[k])
  return limpio.length >= 3 ? limpio : r
}

type Preparado = {
  aLatLng: (p: XY) => LatLng
  aXY: (p: readonly (number | undefined)[]) => XY
  /** El borde, abierto y limpio, en metros. */
  r: XY[]
  /** Largo del borde hasta cada vértice; el último es el perímetro. */
  acum: number[]
  /** Por vértice: hacia dónde y cuánto se corre por cada metro de corrida. */
  bisectriz: XY[]
  /** La corrida más grande que entra sin dar vuelta la manzana. */
  tope: number
}

function preparar(anillo: Entrada): Preparado | null {
  if (anillo.length < 3) return null
  const lat0 = anillo[0][0] ?? 0, lng0 = anillo[0][1] ?? 0
  const kx = Math.cos((lat0 * Math.PI) / 180) * M_POR_GRADO_LNG
  const ky = M_POR_GRADO_LAT
  const aXY = (p: readonly (number | undefined)[]): XY => [((p[1] ?? 0) - lng0) * kx, ((p[0] ?? 0) - lat0) * ky]
  const aLatLng = ([x, y]: XY): LatLng => [lat0 + y / ky, lng0 + x / kx]
  const r = limpiar(anillo.map(aXY))
  const n = r.length
  if (n < 3) return null
  let area2 = 0
  const acum = [0]
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n]
    area2 += a[0] * b[1] - b[0] * a[1]
    acum.push(acum[i] + dist(a, b))
  }
  if (!area2 || !acum[n]) return null
  // Con el borde en sentido antihorario la manzana queda a la izquierda.
  const mano = area2 > 0 ? 1 : -1
  const normal = (i: number): XY => {
    const u = unitario(resta(r[(i + 1) % n], r[i]))
    return [-u[1] * mano, u[0] * mano]
  }
  const bisectriz: XY[] = []
  for (let i = 0; i < n; i++) {
    const antes = normal((i - 1 + n) % n), despues = normal(i)
    let m = unitario(suma(antes, despues))
    // El borde vuelve sobre sí mismo (un pico del dibujo): alcanza una normal.
    if (!m[0] && !m[1]) m = despues
    const coseno = Math.max(punto(m, despues), 1 / LIMITE_DE_PUNTA)
    bisectriz.push(por(m, 1 / coseno))
  }
  return { aLatLng, aXY, r, acum, bisectriz, tope: (CORRIDA_FRACCION * Math.abs(area2)) / acum[n] }
}

/** El vértice `i` del marco corrido `d` metros hacia adentro. */
function corrido(p: Preparado, i: number, d: number): XY {
  const q = suma(p.r[i], por(p.bisectriz[i], d))
  // Un pico o un sliver puede sacar la punta de la manzana: ahí, sobre el borde.
  return dentro(q, p.r) ? q : p.r[i]
}

type Lugar = { i: number; t: number; s: number; d: number }

/** El lugar del borde más cercano a un punto: tramo, fracción y largo recorrido. */
function ubicar(p: Preparado, q: XY): Lugar {
  const n = p.r.length
  let mejor: Lugar = { i: 0, t: 0, s: 0, d: Infinity }
  for (let i = 0; i < n; i++) {
    const { d, t } = distASegmento(q, p.r[i], p.r[(i + 1) % n])
    if (d < mejor.d) mejor = { i, t, d, s: p.acum[i] + t * (p.acum[i + 1] - p.acum[i]) }
  }
  return mejor
}

function enElMarco(p: Preparado, lugar: Lugar, d: number): XY {
  const a = corrido(p, lugar.i, d), b = corrido(p, (lugar.i + 1) % p.r.length, d)
  return suma(a, por(resta(b, a), lugar.t))
}

function puntoA(linea: readonly XY[], s: number): XY {
  let acc = 0
  for (let i = 1; i < linea.length; i++) {
    const l = dist(linea[i - 1], linea[i])
    if (acc + l >= s && l > 0) return suma(linea[i - 1], por(resta(linea[i], linea[i - 1]), (s - acc) / l))
    acc += l
  }
  return linea[linea.length - 1]
}

type Tramo = { desde: Lugar; hasta: Lugar; adelante: boolean; entero: boolean }

/** Qué parte del borde ocupa una cuadra. null si no está sobre el borde. */
function tramoDe(p: Preparado, pts: readonly XY[]): Tramo | null {
  if (pts.length < 2) return null
  const desde = ubicar(p, pts[0]), hasta = ubicar(p, pts[pts.length - 1])
  if (desde.d > LEJOS_DEL_BORDE_M || hasta.d > LEJOS_DEL_BORDE_M) return null
  const perimetro = p.acum[p.r.length]
  let largo = 0
  for (let i = 1; i < pts.length; i++) largo += dist(pts[i - 1], pts[i])
  // Una sola cuadra que da toda la vuelta (una plaza): el marco entero.
  if (dist(pts[0], pts[pts.length - 1]) < 0.05 && largo > 0.5 * perimetro) return { desde, hasta: desde, adelante: true, entero: true }
  // De las dos maneras de ir de una punta a la otra, la que pasa por el medio.
  const vuelta = (s: number) => (((s - desde.s) % perimetro) + perimetro) % perimetro
  const adelante = vuelta(ubicar(p, puntoA(pts, largo / 2)).s) <= vuelta(hasta.s) + 1e-6
  return { desde, hasta, adelante, entero: false }
}

function lineaDelTramo(p: Preparado, tramo: Tramo, d: number): XY[] {
  const n = p.r.length
  const perimetro = p.acum[n]
  const { desde, hasta, adelante, entero } = tramo
  const linea: XY[] = [enElMarco(p, desde, d)]
  const cuanto = (s: number) => {
    const v = (((adelante ? s - desde.s : desde.s - s) % perimetro) + perimetro) % perimetro
    return v
  }
  const total = entero ? perimetro : cuanto(hasta.s)
  // Los vértices del borde que quedan entre las dos puntas, en orden.
  for (let k = 1; k <= n; k++) {
    const i = adelante ? (desde.i + k) % n : (((desde.i + 1 - k) % n) + n) % n
    const v = cuanto(p.acum[i])
    if (v <= 1e-6) { if (entero && k === n) break; continue }
    if (v >= total - 1e-6) break
    linea.push(corrido(p, i, d))
  }
  linea.push(entero ? linea[0] : enElMarco(p, hasta, d))
  return linea
}

const preparados = new WeakMap<object, Preparado | null>()
function preparadoDe(clave: object, anillo: () => Entrada): Preparado | null {
  let p = preparados.get(clave)
  if (p === undefined) {
    p = preparar(anillo())
    preparados.set(clave, p)
  }
  return p
}

const corridaQueEntra = (p: Preparado, metros: number) => Math.max(0, Math.min(Number.isFinite(metros) ? metros : 0, p.tope))

/**
 * El marco de una manzana corrido `metros` hacia adentro, cerrado (el primer
 * punto se repite al final).
 */
export function marcoDeManzana(anillo: Entrada, metros: number): LatLng[] {
  const p = preparadoDe(anillo, () => anillo)
  if (!p) return anillo.map((q): LatLng => [q[0] ?? 0, q[1] ?? 0])
  const d = corridaQueEntra(p, metros)
  const marco = p.r.map((_, i) => p.aLatLng(corrido(p, i, d)))
  return [...marco, marco[0]]
}

/**
 * La línea de una cuadra sobre el borde de su manzana, corrida `metros`
 * (medio grosor) hacia adentro.
 *
 * @param anillo  el borde de la manzana, [lat, lng] (cerrado o no).
 * @param lado    la cuadra tal como se guardó, sobre ese borde, [lat, lng].
 */
export function ladoSobreElBorde(anillo: Entrada, lado: Entrada, metros: number): LatLng[] {
  const original = lado.map((q): LatLng => [q[0] ?? 0, q[1] ?? 0])
  const p = preparadoDe(anillo, () => anillo)
  if (!p) return original
  const tramo = tramoDe(p, lado.map(p.aXY))
  if (!tramo) return original
  return lineaDelTramo(p, tramo, corridaQueEntra(p, metros)).map(p.aLatLng)
}

// ------------------------------------------------------------ con GeoJSON

type PoligonoGeo = { coordinates: ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>> }
type LineaGeo = { coordinates: ReadonlyArray<ReadonlyArray<number>> }

const aLatLngGeo = (c: ReadonlyArray<number>): LatLng => [c[1], c[0]]
const tramos = new WeakMap<object, { poligono: object; tramo: Tramo | null }>()

/**
 * Lo mismo para una cuadra guardada (GeoJSON, [lng, lat]) con su manzana.
 * Devuelve una función de la corrida: al cambiar el zoom cambia medio grosor
 * en metros y la línea se vuelve a pedir, sin recalcular dónde va la cuadra.
 */
export function bordeDeLado(poligono: PoligonoGeo, linea: LineaGeo): (metros: number) => LatLng[] {
  const original = linea.coordinates.map(aLatLngGeo)
  const p = preparadoDe(poligono, () => (poligono.coordinates[0] ?? []).map(aLatLngGeo))
  if (!p) return () => original
  let guardado = tramos.get(linea)
  if (!guardado || guardado.poligono !== poligono) {
    guardado = { poligono, tramo: tramoDe(p, original.map(p.aXY)) }
    tramos.set(linea, guardado)
  }
  const tramo = guardado.tramo
  if (!tramo) return () => original
  return (metros) => lineaDelTramo(p, tramo, corridaQueEntra(p, metros)).map(p.aLatLng)
}
