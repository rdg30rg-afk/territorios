/**
 * Dónde va el nombre de cada calle en la pantalla.
 *
 * MapLibre repite el nombre cada tantos píxeles a lo largo de la calle: con el
 * territorio entero a la vista salía dos veces la misma calle, o ninguna, o
 * debajo de la letra de una manzana. Acá se decide a mano, con tres reglas:
 *
 *  1. Una sola vez por calle: en el tramo más largo que se ve, centrado.
 *  2. Nunca sobre una letra de manzana ni debajo de un botón del mapa: si el
 *     centro está ocupado, el nombre se corre por la misma calle hasta que
 *     entra; si no entra en ningún lado, esa calle queda sin nombre.
 *  3. Dos nombres no se pisan: la calle más larga elige primero.
 *
 * Todo en píxeles de pantalla y sin DOM, para poder probarlo en Node. El
 * pegado a Leaflet y a MapLibre vive en `capaNombresCalles.ts`.
 */

export type Px = readonly [number, number]
export type Caja = { x: number; y: number; ancho: number; alto: number }
export type Calle = { nombre: string; linea: readonly Px[] }
export type NombreUbicado = {
  nombre: string
  x: number
  y: number
  /** Grados en el sentido del reloj, entre −90 y 90: nunca queda cabeza abajo. */
  angulo: number
  largo: number
  alto: number
}

/** Ancho medio de una letra de Noto Sans, en partes del cuerpo, con holgura. */
const ANCHO_DE_LETRA = 0.58
const ALTO_DE_RENGLON = 1.25
/** Aire entre un nombre y lo que no puede pisar. */
export const AIRE_NOMBRE_PX = 4
/** Los nombres no llegan al borde del mapa. */
const MARGEN_PX = 6
/** Dos pedazos de la misma calle se pegan si sus puntas están a esto o menos. */
const PEGAR_PX = 3
/** Cuánto se puede apartar la calle de la recta del nombre (en altos de letra). */
const CURVA_MAXIMA = 0.35
const TRAMOS_A_PROBAR = 3

export function largoDelNombre(nombre: string, tamanio: number) {
  return nombre.length * tamanio * ANCHO_DE_LETRA + tamanio * 0.5
}

type Marco = { x0: number; y0: number; x1: number; y1: number }

/** Liang–Barsky: la parte del segmento que cae dentro del marco, o nada. */
function recorteDeSegmento(a: Px, b: Px, m: Marco): [number, number] | null {
  let t0 = 0
  let t1 = 1
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const pares: [number, number][] = [
    [-dx, a[0] - m.x0],
    [dx, m.x1 - a[0]],
    [-dy, a[1] - m.y0],
    [dy, m.y1 - a[1]],
  ]
  for (const [p, q] of pares) {
    if (p === 0) {
      if (q < 0) return null
      continue
    }
    const r = q / p
    if (p < 0) {
      if (r > t1) return null
      if (r > t0) t0 = r
    } else {
      if (r < t0) return null
      if (r < t1) t1 = r
    }
  }
  return t1 > t0 ? [t0, t1] : null
}

const entre = (a: Px, b: Px, t: number): Px => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const distancia = (a: Px, b: Px) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Los tramos de la línea que se ven dentro del marco. */
export function recortarAlMarco(linea: readonly Px[], m: Marco): Px[][] {
  const tramos: Px[][] = []
  let actual: Px[] | null = null
  for (let i = 0; i < linea.length - 1; i++) {
    const a = linea[i]
    const b = linea[i + 1]
    const corte = recorteDeSegmento(a, b, m)
    if (!corte) {
      actual = null
      continue
    }
    const fin = entre(a, b, corte[1])
    if (actual && corte[0] === 0) actual.push(fin)
    else {
      actual = [entre(a, b, corte[0]), fin]
      tramos.push(actual)
    }
    if (corte[1] < 1) actual = null
  }
  return tramos
}

const largoDe = (linea: readonly Px[]) => {
  let total = 0
  for (let i = 0; i < linea.length - 1; i++) total += distancia(linea[i], linea[i + 1])
  return total
}

/** ¿`b` sigue a `a` para el mismo lado? (No pegar la ida con la vuelta de una avenida.) */
function sigueDerecho(a: readonly Px[], b: readonly Px[]) {
  const [p, q] = [a[a.length - 2], a[a.length - 1]]
  const [r, s] = [b[0], b[1]]
  const d1 = [q[0] - p[0], q[1] - p[1]]
  const d2 = [s[0] - r[0], s[1] - r[1]]
  const largo = Math.hypot(d1[0], d1[1]) * Math.hypot(d2[0], d2[1])
  return largo > 0 && (d1[0] * d2[0] + d1[1] * d2[1]) / largo > 0.5
}

/** Pega los pedazos de una misma calle que se continúan (las teselas la parten por cuadra). */
export function pegarTramos(tramos: Px[][]): Px[][] {
  const sueltos = tramos.filter((t) => t.length >= 2).map((t) => [...t])
  let pego = true
  while (pego) {
    pego = false
    buscar: for (let i = 0; i < sueltos.length; i++) {
      for (let j = 0; j < sueltos.length; j++) {
        if (i === j) continue
        const a = sueltos[i]
        for (const b of [sueltos[j], [...sueltos[j]].reverse()]) {
          if (distancia(a[a.length - 1], b[0]) <= PEGAR_PX && sigueDerecho(a, b)) {
            sueltos[i] = [...a, ...b.slice(1)]
            sueltos.splice(j, 1)
            pego = true
            break buscar
          }
        }
      }
    }
  }
  return sueltos
}

/** El punto que está a `s` píxeles del comienzo de la línea. */
function puntoEn(linea: readonly Px[], s: number): Px {
  let resto = s
  for (let i = 0; i < linea.length - 1; i++) {
    const tramo = distancia(linea[i], linea[i + 1])
    if (resto <= tramo || i === linea.length - 2) return entre(linea[i], linea[i + 1], tramo ? Math.min(1, resto / tramo) : 0)
    resto -= tramo
  }
  return linea[linea.length - 1]
}

/** A cuántos píxeles del comienzo queda el punto de la línea más cercano a `p`, y a qué distancia. */
function alLado(linea: readonly Px[], p: Px) {
  let mejor = { s: 0, d: Infinity }
  let andado = 0
  for (let i = 0; i < linea.length - 1; i++) {
    const a = linea[i]
    const b = linea[i + 1]
    const tramo = distancia(a, b)
    const t = tramo ? Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (tramo * tramo))) : 0
    const d = distancia(p, entre(a, b, t))
    if (d < mejor.d) mejor = { s: andado + tramo * t, d }
    andado += tramo
  }
  return mejor
}

type Puesto = NombreUbicado & { circulos: Px[]; radio: number }

function circulosDe(desde: Px, hasta: Px, radio: number): Px[] {
  const pasos = Math.max(1, Math.ceil(distancia(desde, hasta) / radio))
  return Array.from({ length: pasos + 1 }, (_, i) => entre(desde, hasta, i / pasos))
}

function tocaCaja(c: Px, radio: number, caja: Caja) {
  const dx = Math.max(caja.x - c[0], 0, c[0] - (caja.x + caja.ancho))
  const dy = Math.max(caja.y - c[1], 0, c[1] - (caja.y + caja.alto))
  return Math.hypot(dx, dy) < radio
}

/** ¿El nombre `a` pisa una caja? Sirve para el cálculo y para comprobarlo en los tests. */
export function nombrePisaCaja(a: NombreUbicado, caja: Caja, aire = 0) {
  const radio = a.alto / 2
  const rad = (a.angulo * Math.PI) / 180
  const dx = (Math.cos(rad) * (a.largo - a.alto)) / 2
  const dy = (Math.sin(rad) * (a.largo - a.alto)) / 2
  return circulosDe([a.x - dx, a.y - dy], [a.x + dx, a.y + dy], radio).some((c) => tocaCaja(c, radio + aire, caja))
}

/** ¿Dos nombres se pisan? */
export function nombresSePisan(a: NombreUbicado, b: NombreUbicado, aire = 0) {
  const puntos = (n: NombreUbicado) => {
    const rad = (n.angulo * Math.PI) / 180
    const dx = (Math.cos(rad) * (n.largo - n.alto)) / 2
    const dy = (Math.sin(rad) * (n.largo - n.alto)) / 2
    return circulosDe([n.x - dx, n.y - dy], [n.x + dx, n.y + dy], n.alto / 2)
  }
  const limite = a.alto / 2 + b.alto / 2 + aire
  const pb = puntos(b)
  return puntos(a).some((p) => pb.some((q) => distancia(p, q) < limite))
}

export type OpcionesDeUbicar = {
  ancho: number
  alto: number
  /** Cuerpo de la letra, en píxeles. */
  tamanio: number
  /** Letras de manzana y botones del mapa: lo que un nombre no puede pisar. */
  obstaculos?: readonly Caja[]
  /** Dónde estaba cada nombre: si ahí sigue entrando, no se mueve. */
  previos?: ReadonlyMap<string, Px>
}

export function ubicarNombres(calles: readonly Calle[], o: OpcionesDeUbicar): NombreUbicado[] {
  const alto = o.tamanio * ALTO_DE_RENGLON
  const radio = alto / 2
  const borde = MARGEN_PX + radio
  const marco: Marco = { x0: borde, y0: borde, x1: o.ancho - borde, y1: o.alto - borde }
  if (marco.x1 <= marco.x0 || marco.y1 <= marco.y0) return []
  const obstaculos = o.obstaculos ?? []

  const porNombre = new Map<string, Px[][]>()
  for (const calle of calles) {
    const nombre = calle.nombre.trim()
    if (!nombre) continue
    const tramos = recortarAlMarco(calle.linea, marco)
    if (!tramos.length) continue
    porNombre.set(nombre, [...(porNombre.get(nombre) ?? []), ...tramos])
  }

  const candidatas = [...porNombre].map(([nombre, sueltos]) => {
    const tramos = pegarTramos(sueltos)
      .map((linea) => ({ linea, largo: largoDe(linea) }))
      .sort((a, b) => b.largo - a.largo)
    return { nombre, tramos, largo: tramos[0]?.largo ?? 0 }
  })
  // La calle que más se ve elige primero; a igual largo, por nombre (siempre el mismo orden).
  candidatas.sort((a, b) => b.largo - a.largo || a.nombre.localeCompare(b.nombre))

  const puestos: Puesto[] = []
  for (const { nombre, tramos } of candidatas) {
    const largo = largoDelNombre(nombre, o.tamanio)
    const previo = o.previos?.get(nombre)
    let puesto: Puesto | null = null
    for (const tramo of tramos.slice(0, TRAMOS_A_PROBAR)) {
      const desde = largo / 2
      const hasta = tramo.largo - largo / 2
      if (hasta < desde) continue
      const lugares: number[] = []
      if (previo) {
        const cerca = alLado(tramo.linea, previo)
        if (cerca.d <= radio && cerca.s >= desde && cerca.s <= hasta) lugares.push(cerca.s)
      }
      const medio = tramo.largo / 2
      lugares.push(medio)
      for (let k = 1; medio - k * o.tamanio >= desde; k++) lugares.push(medio - k * o.tamanio, medio + k * o.tamanio)
      for (const s of lugares) {
        const a = puntoEn(tramo.linea, s - largo / 2)
        const b = puntoEn(tramo.linea, s + largo / 2)
        const cuerda = distancia(a, b)
        if (cuerda < largo * 0.9) continue
        // La calle no se puede apartar de la recta del nombre.
        const pasos = Math.max(2, Math.ceil(largo / o.tamanio))
        let derecha = true
        for (let i = 1; i < pasos && derecha; i++) {
          const p = puntoEn(tramo.linea, s - largo / 2 + (largo * i) / pasos)
          const cruz = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / cuerda
          if (cruz > alto * CURVA_MAXIMA) derecha = false
        }
        if (!derecha) continue
        const ux = (b[0] - a[0]) / cuerda
        const uy = (b[1] - a[1]) / cuerda
        const centro: Px = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        const medioLargo = (largo - alto) / 2
        const circulos = circulosDe(
          [centro[0] - ux * medioLargo, centro[1] - uy * medioLargo],
          [centro[0] + ux * medioLargo, centro[1] + uy * medioLargo],
          radio,
        )
        if (circulos.some((c) => obstaculos.some((caja) => tocaCaja(c, radio + AIRE_NOMBRE_PX, caja)))) continue
        if (puestos.some((otro) => circulos.some((c) => otro.circulos.some((q) => distancia(c, q) < radio + otro.radio + AIRE_NOMBRE_PX)))) continue
        let angulo = (Math.atan2(uy, ux) * 180) / Math.PI
        if (angulo >= 90) angulo -= 180
        if (angulo < -90) angulo += 180
        puesto = { nombre, x: centro[0], y: centro[1], angulo, largo, alto, circulos, radio }
        break
      }
      if (puesto) break
    }
    if (puesto) puestos.push(puesto)
  }
  return puestos.map(({ nombre, x, y, angulo, largo, alto: a }) => ({ nombre, x, y, angulo, largo, alto: a }))
}
