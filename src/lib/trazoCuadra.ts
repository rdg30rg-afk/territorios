/**
 * Dónde se dibuja una cuadra: corrida EN PARALELO hacia adentro de su manzana.
 *
 * Los lados se guardan sobre el borde real de la manzana, que llega hasta el
 * eje de la calle: la cuadra de esta manzana y la de enfrente comparten la
 * misma línea. Para que se vean (y se puedan tocar) por separado, cada cuadra
 * se dibuja unos metros hacia adentro de SU manzana.
 *
 * Antes cada vértice se corría 9 m «hacia el centro» de la manzana. Un punto
 * que va en diagonal se mete menos que uno que va de frente, así que la línea
 * salía inclinada (22 % de las cuadras), quebrada en V donde había vértices
 * intermedios (24 %) y a veces afuera de su propia manzana (270 cuadras).
 * Ver docs/mapas-hermano-2026-12/03-dibujos-y-ajuste.md, punto 4.
 *
 * Acá cada tramo se corre por su normal, los quiebres se unen en la
 * intersección de las rectas corridas, y cada punta termina en la bisectriz
 * de la esquina de la manzana: dos cuadras de una misma esquina se encuentran
 * en un punto. El resultado se comprueba contra el polígono (todo punto queda
 * adentro y lejos del borde); si no entra (cuadra corta, manzana angosta o
 * puntiaguda) se achica la corrida, nunca se deforma la línea.
 *
 * Pura: sin Leaflet, sin el navegador. Las coordenadas van como las usa
 * Leaflet, [lat, lng].
 */
export type LatLng = [number, number]
/** Lo que se acepta de entrada: [lat, lng] (lo que sobre, como la altura, no se mira). */
type Entrada = ReadonlyArray<readonly (number | undefined)[]>
type XY = [number, number]

/** Corrida pensada: la misma que usa el editor (`corridaAdentro(..., 7)`). */
export const CORRIDA_MAX_M = 7
/** En manzanas chicas, como mucho esta fracción del medio ancho. */
export const CORRIDA_FRACCION = 0.35
/** Por debajo de esto ya no se separa de la de enfrente: se deja de achicar. */
export const CORRIDA_MIN_M = 1
/** Lo que se achica la corrida en cada intento. */
const ACHICAR = 0.7
/** La cuadra dibujada no puede quedar más corta que esta parte de la real. */
const LARGO_MIN_FRACCION = 0.4
/** Hasta dónde puede estirarse una punta en una esquina hacia adentro (× corrida). */
const ESTIRAR_MAX = 2

export type Trazo = {
  /** La línea a dibujar, [lat, lng]. */
  linea: LatLng[]
  /** Metros que se corrió. 0 = no entró ninguna corrida y quedó sobre el borde. */
  metros: number
}

// ------------------------------------------------------------ metros

const M_POR_GRADO_LAT = 110540
const M_POR_GRADO_LNG = 111320

/** Plano local en metros alrededor de un punto (alcanza para una manzana). */
function plano(origen: readonly (number | undefined)[]) {
  const lat0 = origen[0] ?? 0, lng0 = origen[1] ?? 0
  const kx = Math.cos((lat0 * Math.PI) / 180) * M_POR_GRADO_LNG
  const ky = M_POR_GRADO_LAT
  return {
    a: (p: readonly (number | undefined)[]): XY => [((p[1] ?? 0) - lng0) * kx, ((p[0] ?? 0) - lat0) * ky],
    b: ([x, y]: XY): LatLng => [lat0 + y / ky, lng0 + x / kx],
  }
}

const resta = (p: XY, q: XY): XY => [p[0] - q[0], p[1] - q[1]]
const suma = (p: XY, q: XY): XY => [p[0] + q[0], p[1] + q[1]]
const por = (p: XY, k: number): XY => [p[0] * k, p[1] * k]
const punto = (p: XY, q: XY) => p[0] * q[0] + p[1] * q[1]
const cruz = (p: XY, q: XY) => p[0] * q[1] - p[1] * q[0]
const largoDe = (p: XY) => Math.hypot(p[0], p[1])
const dist = (p: XY, q: XY) => Math.hypot(p[0] - q[0], p[1] - q[1])
const unitario = (p: XY): XY => {
  const l = largoDe(p)
  return l ? [p[0] / l, p[1] / l] : [0, 0]
}

function distASegmento(p: XY, a: XY, b: XY): number {
  const ab = resta(b, a)
  const l2 = punto(ab, ab)
  const t = l2 ? Math.max(0, Math.min(1, punto(resta(p, a), ab) / l2)) : 0
  return dist(p, suma(a, por(ab, t)))
}

/** Distancia al borde del anillo (cerrado). */
function distAlBorde(p: XY, anillo: readonly XY[]): number {
  let d = Infinity
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) d = Math.min(d, distASegmento(p, anillo[j], anillo[i]))
  return d
}

function dentro(p: XY, anillo: readonly XY[]): boolean {
  let r = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const a = anillo[i], b = anillo[j]
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) r = !r
  }
  return r
}

function largoTotal(pts: readonly XY[]): number {
  let l = 0
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i])
  return l
}

/** Saca puntos repetidos (y el cierre del anillo, si viene). */
function sinRepetidos(pts: readonly XY[], cerrado: boolean): XY[] {
  const r: XY[] = []
  for (const p of pts) if (!r.length || dist(r[r.length - 1], p) > 0.01) r.push(p)
  if (cerrado) while (r.length > 1 && dist(r[0], r[r.length - 1]) <= 0.01) r.pop()
  return r
}

/** Douglas-Peucker: los nodos de OSM casi alineados no quiebran la línea. */
function simplificar(pts: readonly XY[], tolerancia: number): XY[] {
  if (pts.length < 3) return [...pts]
  const queda = new Array<boolean>(pts.length).fill(false)
  queda[0] = queda[pts.length - 1] = true
  const pila: Array<[number, number]> = [[0, pts.length - 1]]
  while (pila.length) {
    const [i, j] = pila.pop()!
    let peor = -1, lejos = tolerancia
    for (let k = i + 1; k < j; k++) {
      const d = distASegmento(pts[k], pts[i], pts[j])
      if (d > lejos) { lejos = d; peor = k }
    }
    if (peor >= 0) { queda[peor] = true; pila.push([i, peor], [peor, j]) }
  }
  return pts.filter((_, k) => queda[k])
}

/** Área y perímetro, en m² y m. */
function areaYPerimetro(anillo: readonly XY[]) {
  let a = 0, p = 0
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    a += cruz(anillo[j], anillo[i])
    p += dist(anillo[j], anillo[i])
  }
  return { area: Math.abs(a) / 2, perimetro: p }
}

// ------------------------------------------------------------ la corrida

/**
 * Cuánto se corre cada cuadra de una manzana: 7 m, o menos en las manzanas
 * chicas (35 % del medio ancho, 2·área/perímetro). Es una por manzana, así
 * todas sus cuadras quedan a la misma distancia del borde.
 */
export function corridaDeManzana(anillo: Entrada): number {
  if (anillo.length < 3) return 0
  const P = plano(anillo[0])
  const r = sinRepetidos(anillo.map(P.a), true)
  if (r.length < 3) return 0
  const { area, perimetro } = areaYPerimetro(r)
  return perimetro ? Math.min(CORRIDA_MAX_M, (CORRIDA_FRACCION * 2 * area) / perimetro) : 0
}

/** De qué mano de la línea queda la manzana: +1 izquierda, -1 derecha. */
function manoDeAdentro(pts: readonly XY[], anillo: readonly XY[]): 1 | -1 {
  let i = 0
  for (let k = 1; k < pts.length - 1; k++) if (dist(pts[k], pts[k + 1]) > dist(pts[i], pts[i + 1])) i = k
  const u = unitario(resta(pts[i + 1], pts[i]))
  const n: XY = [-u[1], u[0]]
  const medio = por(suma(pts[i], pts[i + 1]), 0.5)
  for (const e of [0.3, 1, 3]) {
    const izq = dentro(suma(medio, por(n, e)), anillo)
    const der = dentro(suma(medio, por(n, -e)), anillo)
    if (izq !== der) return izq ? 1 : -1
  }
  // Por las dudas: hacia donde queda el promedio de los vértices.
  let c: XY = [0, 0]
  for (const p of anillo) c = suma(c, por(p, 1 / anillo.length))
  return cruz(u, resta(c, pts[i])) >= 0 ? 1 : -1
}

/**
 * Hacia dónde sigue el borde de la manzana en la esquina `C`, del otro lado
 * de la cuadra (que sale de C hacia `haciaLaCuadra`). Se mira un punto a unos
 * metros, no el vértice vecino: los nodos de OSM a 30 cm no dicen nada.
 */
function direccionVecina(C: XY, haciaLaCuadra: XY, anillo: readonly XY[]): XY | null {
  const n = anillo.length
  let i = -1, mejor = 1
  for (let k = 0; k < n; k++) {
    const d = dist(anillo[k], C)
    if (d < mejor) { mejor = d; i = k }
  }
  if (i < 0) return null
  const lejos = (paso: 1 | -1): XY | null => {
    let ultimo: XY | null = null
    for (let k = 1; k < n; k++) {
      const q = anillo[(((i + paso * k) % n) + n) % n]
      if (dist(q, C) > 0.05) ultimo = q
      if (dist(q, C) >= 4) break
    }
    return ultimo ? unitario(resta(ultimo, C)) : null
  }
  const opciones = [lejos(1), lejos(-1)].filter((d): d is XY => d !== null)
  if (!opciones.length) return null
  // La de la cuadra va casi igual que ella; la vecina es la otra. Si las dos
  // van igual que la cuadra, es un pico del dibujo: no dice nada de la esquina.
  const vecina = opciones.reduce((a, b) => (punto(b, haciaLaCuadra) < punto(a, haciaLaCuadra) ? b : a))
  return punto(vecina, haciaLaCuadra) > 0.94 ? null : vecina
}

/** Recta (p + t·u) con recta (q + s·v). */
function cruce(p: XY, u: XY, q: XY, v: XY): XY | null {
  const den = cruz(u, v)
  if (Math.abs(den) < 1e-9) return null
  return suma(p, por(u, cruz(resta(q, p), v) / den))
}

/**
 * La paralela: cada tramo corrido por su normal y los quiebres en la
 * intersección de las rectas corridas. Si un tramo corto queda dado vuelta
 * (pasa en los quiebres hacia adentro), se saca y se vuelve a unir.
 */
function paralela(pts: readonly XY[], mano: 1 | -1, d: number): XY[] {
  type Recta = { p: XY; u: XY }
  let rectas: Recta[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const u = unitario(resta(pts[i + 1], pts[i]))
    rectas.push({ p: suma(pts[i], por([-u[1], u[0]], mano * d)), u })
  }
  const unir = (rs: Recta[]): XY[] => {
    const v: XY[] = [rs[0].p]
    for (let i = 1; i < rs.length; i++) v.push(cruce(rs[i - 1].p, rs[i - 1].u, rs[i].p, rs[i].u) ?? rs[i].p)
    const ult = rs[rs.length - 1]
    const finOriginal = pts[pts.length - 1]
    // El final: el extremo de la cuadra corrido por la normal del último tramo.
    v.push(suma(finOriginal, por([-ult.u[1], ult.u[0]], mano * d)))
    return v
  }
  for (let vuelta = 0; vuelta < pts.length; vuelta++) {
    const v = unir(rectas)
    const dadoVuelta = rectas.findIndex((r, i) => i > 0 && i < rectas.length - 1 && punto(resta(v[i + 1], v[i]), r.u) <= 0)
    if (dadoVuelta < 0) return v
    rectas = rectas.filter((_, i) => i !== dadoVuelta)
  }
  return unir(rectas)
}

/** Corta la línea (desde el principio) donde cruza la bisectriz de la esquina. */
function cortarEnBisectriz(linea: XY[], C: XY, haciaLaCuadra: XY, vecina: XY | null): XY[] {
  let b = vecina ? suma(haciaLaCuadra, vecina) : ([0, 0] as XY)
  // Sin dato de la esquina, o el borde sigue derecho: se corta a escuadra.
  if (largoDe(b) < 0.05) b = [-haciaLaCuadra[1], haciaLaCuadra[0]]
  b = unitario(b)
  // Normal de la bisectriz, apuntando hacia el lado de la cuadra.
  const nb = unitario(resta(haciaLaCuadra, por(b, punto(haciaLaCuadra, b))))
  const f = (p: XY) => punto(resta(p, C), nb)
  const k = linea.findIndex((p) => f(p) >= 0)
  if (k < 0) return []
  if (k === 0) return linea
  const a = linea[k - 1], c = linea[k]
  const t = f(a) / (f(a) - f(c))
  return [suma(a, por(resta(c, a), t)), ...linea.slice(k)]
}

/** El tramo de la línea entre dos distancias medidas desde el principio. */
function tramoEntre(linea: readonly XY[], desde: number, hasta: number): XY[] {
  const r: XY[] = []
  let acc = 0
  for (let i = 1; i < linea.length; i++) {
    const a = linea[i - 1], b = linea[i], l = dist(a, b)
    const s0 = Math.max(desde, acc), s1 = Math.min(hasta, acc + l)
    if (s1 >= s0 && l > 0) {
      const p0 = suma(a, por(resta(b, a), (s0 - acc) / l))
      const p1 = suma(a, por(resta(b, a), (s1 - acc) / l))
      if (!r.length || dist(r[r.length - 1], p0) > 1e-6) r.push(p0)
      if (dist(r[r.length - 1], p1) > 1e-6) r.push(p1)
    }
    acc += l
  }
  return r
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

/**
 * Deja solo la parte de la línea que está adentro de la manzana y a más de
 * `minimo` del borde. Las puntas se recortan; si falla en el medio, null.
 */
function recortarAlInterior(linea: readonly XY[], anillo: readonly XY[], minimo: number): XY[] | null {
  const total = largoTotal(linea)
  if (total <= 0) return null
  // Muestras densas: entre dos muestras buenas no puede asomar el borde.
  const paso = Math.max(0.05, Math.min(0.5, minimo / 2))
  const n = Math.max(1, Math.ceil(total / paso))
  const s = (k: number) => (total * k) / n
  const ok = (x: number) => {
    const p = puntoA(linea, x)
    return dentro(p, anillo) && distAlBorde(p, anillo) >= minimo
  }
  const buenas: boolean[] = []
  for (let k = 0; k <= n; k++) buenas.push(ok(s(k)))
  const primera = buenas.indexOf(true)
  if (primera < 0) return null
  const ultima = buenas.lastIndexOf(true)
  for (let k = primera; k <= ultima; k++) if (!buenas[k]) return null
  // Afinar el corte entre la última mala y la primera buena.
  const afinar = (mala: number, buena: number) => {
    for (let i = 0; i < 12; i++) {
      const m = (mala + buena) / 2
      if (ok(m)) buena = m
      else mala = m
    }
    return buena
  }
  const desde = primera === 0 ? 0 : afinar(s(primera - 1), s(primera))
  const hasta = ultima === n ? total : afinar(s(ultima + 1), s(ultima))
  return tramoEntre(linea, desde, hasta)
}

/** Un intento con una corrida dada. null si no entra. */
function intentar(
  pts: readonly XY[],
  anillo: readonly XY[],
  d: number,
  largoMinimo: number,
): XY[] | null {
  const tolerancia = Math.min(0.4, 0.15 * d)
  const linea = simplificar(pts, tolerancia)
  if (linea.length < 2) return null
  const mano = manoDeAdentro(linea, anillo)
  let corrida = paralela(linea, mano, d)
  // Las puntas se estiran (sirve en las esquinas hacia adentro, como la de
  // una manzana en L) y después se cortan en la bisectriz de cada esquina.
  const u0 = unitario(resta(linea[1], linea[0]))
  const u1 = unitario(resta(linea[linea.length - 1], linea[linea.length - 2]))
  corrida = [
    suma(corrida[0], por(u0, -ESTIRAR_MAX * d)),
    ...corrida,
    suma(corrida[corrida.length - 1], por(u1, ESTIRAR_MAX * d)),
  ]
  const C0 = linea[0], C1 = linea[linea.length - 1]
  corrida = cortarEnBisectriz(corrida, C0, u0, direccionVecina(C0, u0, anillo))
  if (corrida.length < 2) return null
  corrida = cortarEnBisectriz(corrida.reverse(), C1, por(u1, -1), direccionVecina(C1, por(u1, -1), anillo)).reverse()
  if (corrida.length < 2) return null
  // Lo que resta lo decide el polígono: nada afuera ni pegado al borde.
  const minimo = d - Math.min(0.5, 0.3 * d)
  const adentro = recortarAlInterior(corrida, anillo, minimo)
  if (!adentro || adentro.length < 2) return null
  if (largoTotal(adentro) < largoMinimo * largoTotal(linea)) return null
  return adentro
}

/**
 * La línea de una cuadra, corrida en paralelo hacia adentro de su manzana.
 *
 * @param anillo  el borde de la manzana, [lat, lng] (cerrado o no).
 * @param lado    la cuadra tal como se guardó, sobre ese borde, [lat, lng].
 * @param metros  la corrida pedida; por defecto la de la manzana.
 */
export function trazoCuadra(
  anillo: Entrada,
  lado: Entrada,
  metros: number = corridaDeManzana(anillo),
): Trazo {
  const original = lado.map((p): LatLng => [p[0] ?? 0, p[1] ?? 0])
  if (anillo.length < 3 || lado.length < 2) return { linea: original, metros: 0 }
  const P = plano(anillo[0])
  const r = sinRepetidos(anillo.map(P.a), true)
  const pts = sinRepetidos(lado.map(P.a), false)
  if (r.length < 3 || pts.length < 2) return { linea: original, metros: 0 }
  for (let d = Math.min(metros, CORRIDA_MAX_M); d >= CORRIDA_MIN_M - 1e-9; d *= ACHICAR) {
    const t = intentar(pts, r, d, LARGO_MIN_FRACCION)
    if (t) return { linea: t.map(P.b), metros: d }
  }
  // Último intento: una corrida mínima, aunque quede corta.
  const ultimo = CORRIDA_MIN_M / 2
  const t = intentar(pts, r, ultimo, 0)
  if (t) return { linea: t.map(P.b), metros: ultimo }
  // No entra nada: sobre el borde, que tampoco sale de la manzana.
  return { linea: original, metros: 0 }
}

// ------------------------------------------------------------ con GeoJSON

type PoligonoGeo = { coordinates: ReadonlyArray<ReadonlyArray<ReadonlyArray<number>>> }
type LineaGeo = { coordinates: ReadonlyArray<ReadonlyArray<number>> }

const corridas = new WeakMap<object, number>()
const trazos = new WeakMap<object, { poligono: object; linea: LatLng[] }>()

const aLatLng = (c: ReadonlyArray<number>): LatLng => [c[1], c[0]]

/**
 * La línea a dibujar para una cuadra guardada (GeoJSON, [lng, lat]), con su
 * manzana. Devuelve [lat, lng] para Leaflet. Se guarda por geometría: pintar
 * y elegir con el toque calculan lo mismo una sola vez.
 */
export function trazoDeLado(poligono: PoligonoGeo, linea: LineaGeo): LatLng[] {
  const guardado = trazos.get(linea)
  if (guardado && guardado.poligono === poligono) return guardado.linea
  const anillo = (poligono.coordinates[0] ?? []).map(aLatLng)
  let metros = corridas.get(poligono)
  if (metros === undefined) {
    metros = corridaDeManzana(anillo)
    corridas.set(poligono, metros)
  }
  const t = trazoCuadra(anillo, linea.coordinates.map(aLatLng), metros).linea
  trazos.set(linea, { poligono, linea: t })
  return t
}

// ------------------------------------------------------------ medir

export type MedidaTrazo = {
  /** Separación del borde de la cuadra en cada muestra, en metros. */
  separaciones: number[]
  /** Diferencia de separación entre las dos puntas. */
  inclinacion: number
  /** Cuánto se aparta del recto entre las dos puntas (la «V»). */
  quiebre: number
  /** Metros que sale de la manzana (0 = nada). */
  afuera: number
}

/**
 * Mide un trazo contra su cuadra y su manzana. La separación es la distancia
 * de cada punto del trazo a la cuadra real; no cuentan los puntos que caen
 * pasando la punta (los de una esquina hacia adentro), que no tienen frente.
 */
export function medirTrazo(anillo: Entrada, lado: Entrada, trazo: Entrada): MedidaTrazo {
  const P = plano(anillo[0])
  const r = sinRepetidos(anillo.map(P.a), true)
  const l = sinRepetidos(lado.map(P.a), false)
  const t = trazo.map(P.a)
  const total = largoTotal(t)
  const n = Math.max(1, Math.ceil(total / 0.5))
  const separaciones: number[] = []
  const posiciones: number[] = []
  let afuera = 0
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n
    const p = total ? puntoA(t, s) : t[0]
    if (!dentro(p, r)) afuera = Math.max(afuera, distAlBorde(p, r))
    let mejor = Infinity, enPunta = false
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], ab = resta(b, a), l2 = punto(ab, ab)
      const tt = l2 ? punto(resta(p, a), ab) / l2 : 0
      const d = distASegmento(p, a, b)
      if (d < mejor) {
        mejor = d
        enPunta = (i === 1 && tt < 0) || (i === l.length - 1 && tt > 1)
      }
    }
    if (!enPunta) { separaciones.push(mejor); posiciones.push(s) }
  }
  let inclinacion = 0, quiebre = 0
  if (separaciones.length >= 2) {
    const s0 = separaciones[0], s1 = separaciones[separaciones.length - 1]
    const x0 = posiciones[0], x1 = posiciones[posiciones.length - 1]
    inclinacion = Math.abs(s0 - s1)
    for (let k = 0; k < separaciones.length; k++) {
      const f = x1 > x0 ? (posiciones[k] - x0) / (x1 - x0) : 0
      quiebre = Math.max(quiebre, Math.abs(separaciones[k] - (s0 + (s1 - s0) * f)))
    }
  }
  return { separaciones, inclinacion, quiebre, afuera }
}
