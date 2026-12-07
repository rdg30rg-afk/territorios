/**
 * Dónde va la letra de cada manzana para que no se pisen.
 *
 * En un teléfono, un territorio de manzanas finas apiladas deja los círculos
 * de las letras encimados: cada círculo mide más que el alto de la manzana.
 * Cuando dos se pisan, las letras se corren hacia los lados a lo largo de su
 * manzana, alternadas, sin salirse de ella. Si nada se pisa, nadie se mueve.
 *
 * Todo en píxeles de pantalla. Devuelve cuánto correr cada letra desde el
 * centro de su manzana.
 */
export type Punto = { x: number; y: number }
export type ManzanaEnPantalla = { id: string; anillo: readonly Punto[] }
export type Corrimiento = { dx: number; dy: number }

/** Cuánto puede asomar el círculo fuera de su manzana, en píxeles. */
const ASOMA_PX = 4
const PASOS = [0, 1 / 3, -1 / 3, 2 / 3, -2 / 3, 1, -1]
const VUELTAS = 6

/** Centro de masa del polígono (el mismo criterio que usa Leaflet para la etiqueta). */
export function centroDelAnillo(anillo: readonly Punto[]): Punto {
  let area2 = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < anillo.length; i += 1) {
    const a = anillo[i]
    const b = anillo[(i + 1) % anillo.length]
    const cruz = a.x * b.y - b.x * a.y
    area2 += cruz
    cx += (a.x + b.x) * cruz
    cy += (a.y + b.y) * cruz
  }
  if (Math.abs(area2) < 1e-9) {
    const n = Math.max(1, anillo.length)
    return { x: anillo.reduce((s, p) => s + p.x, 0) / n, y: anillo.reduce((s, p) => s + p.y, 0) / n }
  }
  return { x: cx / (3 * area2), y: cy / (3 * area2) }
}

function estaAdentro(p: Punto, anillo: readonly Punto[]): boolean {
  let adentro = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i, i += 1) {
    const a = anillo[i]
    const b = anillo[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) adentro = !adentro
  }
  return adentro
}

export function ubicarLetras(manzanas: readonly ManzanaEnPantalla[], diametro: number): Map<string, Corrimiento> {
  const resultado = new Map<string, Corrimiento>()
  const datos = manzanas
    .filter((m) => m.anillo.length >= 3 && m.anillo.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
    .map((m) => {
      const xs = m.anillo.map((p) => p.x)
      const ys = m.anillo.map((p) => p.y)
      const ancho = Math.max(...xs) - Math.min(...xs)
      const alto = Math.max(...ys) - Math.min(...ys)
      const aLoAncho = ancho >= alto
      // Hasta dónde se puede correr sin que el círculo se salga (casi) de la manzana.
      const tope = Math.max(0, Math.min((aLoAncho ? ancho : alto) * 0.3, (aLoAncho ? ancho : alto) / 2 - diametro / 2 + ASOMA_PX))
      return { id: m.id, anillo: m.anillo, centro: centroDelAnillo(m.anillo), aLoAncho, tope, corrido: 0 }
    })
  for (const d of datos) resultado.set(d.id, { dx: 0, dy: 0 })
  if (datos.length < 2 || !(diametro > 0)) return resultado

  const lugar = (d: (typeof datos)[number], corrido = d.corrido): Punto =>
    d.aLoAncho ? { x: d.centro.x + corrido, y: d.centro.y } : { x: d.centro.x, y: d.centro.y + corrido }
  const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y)

  // Solo se mueven las que se pisan con alguna en su lugar de siempre.
  const enConflicto = new Set<number>()
  for (let i = 0; i < datos.length; i += 1) {
    for (let j = i + 1; j < datos.length; j += 1) {
      if (distancia(datos[i].centro, datos[j].centro) < diametro) {
        enConflicto.add(i)
        enConflicto.add(j)
      }
    }
  }
  if (enConflicto.size === 0) return resultado

  // Cada letra prueba unos pocos lugares a lo largo de su manzana y se queda
  // con el que más la aleja de las demás. Se repite hasta que nadie se mueve.
  for (let vuelta = 0; vuelta < VUELTAS; vuelta += 1) {
    let cambio = false
    for (const i of enConflicto) {
      const d = datos[i]
      if (d.tope <= 0) continue
      let mejor = d.corrido
      let mejorAire = -Infinity
      for (const paso of PASOS) {
        const corrido = paso * d.tope
        const p = lugar(d, corrido)
        if (corrido !== 0 && !estaAdentro(p, d.anillo)) continue
        let aire = Infinity
        for (let j = 0; j < datos.length; j += 1) {
          if (j !== i) aire = Math.min(aire, distancia(p, lugar(datos[j])))
        }
        // Con aire de sobra no hace falta alejarse más: gana el que menos se corre.
        aire = Math.min(aire, diametro)
        if (aire > mejorAire + 1e-6) {
          mejorAire = aire
          mejor = corrido
        }
      }
      if (mejor !== d.corrido) {
        d.corrido = mejor
        cambio = true
      }
    }
    if (!cambio) break
  }
  for (const d of datos) {
    if (d.corrido !== 0) resultado.set(d.id, d.aLoAncho ? { dx: d.corrido, dy: 0 } : { dx: 0, dy: d.corrido })
  }
  return resultado
}

/** Cuántos pares de letras se pisan (para medir antes y después). */
export function paresQueSePisan(manzanas: readonly ManzanaEnPantalla[], corrimientos: Map<string, Corrimiento>, diametro: number): number {
  const lugares = manzanas.map((m) => {
    const c = centroDelAnillo(m.anillo)
    const k = corrimientos.get(m.id) ?? { dx: 0, dy: 0 }
    return { x: c.x + k.dx, y: c.y + k.dy }
  })
  let pares = 0
  for (let i = 0; i < lugares.length; i += 1) {
    for (let j = i + 1; j < lugares.length; j += 1) {
      if (Math.hypot(lugares[i].x - lugares[j].x, lugares[i].y - lugares[j].y) < diametro) pares += 1
    }
  }
  return pares
}
