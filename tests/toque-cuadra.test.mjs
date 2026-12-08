// El toque elige la cuadra del lado correcto de la calle (caso B8 del plan de
// pruebas), con la geometría real de la d y la e del territorio 14.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { elegirCuadraDelLado, textoToqueDudoso, preguntaToqueDudoso, TEXTO_TOQUE_DUDOSO, BANDA_DUDOSA_PX, MARGEN_LINEA_PX } from '../src/lib/toqueCuadra.ts'
import { elegirCuadra } from '../src/lib/elegirCuadra.ts'
import { trazoCuadra } from '../src/lib/trazoCuadra.ts'

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/trazo-cuadra-manzanas.json', import.meta.url), 'utf8'))
const ll = (c) => [c[1], c[0]]

// Web Mercator, como Leaflet: píxeles de pantalla a un zoom dado.
const proyectar = (zoom) => ([lat, lng]) => {
  const escala = 256 * 2 ** zoom
  const s = Math.sin((lat * Math.PI) / 180)
  return { x: (escala * (lng + 180)) / 360, y: escala * (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) }
}

function territorio14(zoom) {
  const px = proyectar(zoom)
  return fixture.manzanas.filter((m) => m.territorio === '14').map((m) => {
    const ring = m.anillo.map(ll)
    return {
      item: m.label,
      anillo: ring.map(px),
      cuadras: m.lados.map((l) => ({ item: `${m.label}${l.orden}`, linea: trazoCuadra(ring, l.linea.map(ll)).linea.map(px) })),
    }
  })
}

// El borde compartido d/e (cuadra 0 de la d, cuadra 2 de la e): su punto medio
// y la normal que apunta hacia la e, en píxeles.
function bordeDE(zoom) {
  const px = proyectar(zoom)
  const d = fixture.manzanas.find((m) => m.territorio === '14' && m.label === 'd')
  const linea = d.lados.find((l) => l.orden === 0).linea.map(ll).map(px)
  const a = linea[0], b = linea[linea.length - 1]
  const medio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  const largo = Math.hypot(b.x - a.x, b.y - a.y)
  let n = { x: -(b.y - a.y) / largo, y: (b.x - a.x) / largo }
  const e = territorio14(zoom).find((m) => m.item === 'e')
  // Que apunte hacia la e.
  const prueba = { x: medio.x + n.x * 3, y: medio.y + n.y * 3 }
  const dentroDeE = elegirCuadraDelLado(prueba, [e]).tipo !== 'nada'
  if (!dentroDeE) n = { x: -n.x, y: -n.y }
  return { medio, n }
}

for (const zoom of [17, 18]) {
  test(`B8 a zoom ${zoom}: justo en el borde no marca; corrido 6 o 12 px hacia la e, marca la e`, () => {
    const manzanas = territorio14(zoom)
    const { medio, n } = bordeDE(zoom)
    const en = (k) => ({ x: medio.x + n.x * k, y: medio.y + n.y * k })
    // 2 toques justo en el borde: ni la d ni la e, y el aviso las nombra.
    for (const k of [0, 0.5]) {
      const r = elegirCuadraDelLado(en(k), manzanas)
      assert.equal(r.tipo, 'dudoso', `en el borde (${k} px)`)
      assert.deepEqual([...r.manzanas].sort(), ['d', 'e'])
      const aviso = textoToqueDudoso(r.manzanas)
      assert.match(aviso, /^Tocá más cerca de la manzana/)
      assert.match(aviso, /la d\b/)
      assert.match(aviso, /la e\b/)
    }
    // 4 corridos 6 px y 4 corridos 12 px hacia la e (a lo largo del borde, para no repetir).
    for (const k of [6, 12]) {
      for (const corrido of [-20, -7, 7, 20]) {
        const t = { x: medio.x + n.x * k - n.y * corrido, y: medio.y + n.y * k + n.x * corrido }
        const r = elegirCuadraDelLado(t, manzanas)
        assert.equal(r.tipo, 'cuadra', `${k} px hacia la e`)
        assert.equal(r.cuadra, 'e2', `${k} px hacia la e eligió ${r.cuadra}`)
      }
      // Y para el otro lado, la d.
      const r = elegirCuadraDelLado(en(-k), manzanas)
      assert.equal(r.tipo === 'cuadra' && r.cuadra, 'd0')
    }
  })
}

// Dos manzanas de 100 × 100 px que comparten el borde x = 100 (el eje de la calle).
const cuadrado = (x, y, l) => [{ x, y }, { x: x + l, y }, { x: x + l, y: y + l }, { x, y: y + l }]
const dosManzanas = (lineaD, lineaE) => [
  { item: 'd', anillo: cuadrado(0, 0, 100), cuadras: [{ item: 'd-este', linea: lineaD }] },
  { item: 'e', anillo: cuadrado(100, 0, 100), cuadras: [{ item: 'e-oeste', linea: lineaE }] },
]

test('del lado correcto aunque la línea de enfrente quede más cerca', () => {
  // Una e con su cuadra muy metida (manzana grande) y una d con la suya cerca
  // del eje: un toque a 5 px adentro de la e está más cerca de la línea de la
  // d. Por «la línea más cercana» se marcaba la de enfrente.
  const lineaD = [{ x: 98, y: 10 }, { x: 98, y: 90 }]
  const lineaE = [{ x: 114, y: 10 }, { x: 114, y: 90 }]
  const toque = { x: 105, y: 50 }
  assert.equal(elegirCuadra(toque, [{ item: 'd-este', linea: lineaD }, { item: 'e-oeste', linea: lineaE }]), 'd-este')
  const r = elegirCuadraDelLado(toque, dosManzanas(lineaD, lineaE))
  assert.equal(r.tipo === 'cuadra' && r.cuadra, 'e-oeste')
})

// Ronda «después» (D): antes, todo toque a menos de 4 px del eje preguntaba,
// aunque cayera claramente más cerca de una de las dos líneas pintadas (a 103
// px, con las líneas en 93 y 107, preguntaba). Ahora decide la línea: solo
// pregunta si el toque queda a menos de MARGEN_LINEA_PX de diferencia.
test('la franja dudosa es angosta y adentro decide la línea pintada más cercana', () => {
  const m = dosManzanas([{ x: 93, y: 10 }, { x: 93, y: 90 }], [{ x: 107, y: 10 }, { x: 107, y: 90 }])
  assert.equal(BANDA_DUDOSA_PX, 4)
  assert.equal(MARGEN_LINEA_PX, 3)
  assert.equal(elegirCuadraDelLado({ x: 100, y: 50 }, m).tipo, 'dudoso')
  assert.equal(elegirCuadraDelLado({ x: 101, y: 50 }, m).tipo, 'dudoso', '1 px del eje: 2 px de diferencia, no alcanza')
  const r = elegirCuadraDelLado({ x: 103, y: 50 }, m)
  assert.equal(r.tipo === 'cuadra' && r.cuadra, 'e-oeste', '3 px del eje: 6 px más cerca de la línea de la e')
  const izq = elegirCuadraDelLado({ x: 97, y: 50 }, m)
  assert.equal(izq.tipo === 'cuadra' && izq.cuadra, 'd-este')
  assert.equal(elegirCuadraDelLado({ x: 104.5, y: 50 }, m).tipo, 'cuadra')
  assert.equal(elegirCuadraDelLado({ x: 95.5, y: 50 }, m).tipo, 'cuadra')
})

test('dudoso trae una opción por manzana con su cuadra más cercana (los botones de la barra)', () => {
  const m = dosManzanas([{ x: 93, y: 10 }, { x: 93, y: 90 }], [{ x: 107, y: 10 }, { x: 107, y: 90 }])
  const r = elegirCuadraDelLado({ x: 100, y: 50 }, m)
  assert.equal(r.tipo, 'dudoso')
  assert.deepEqual(r.opciones.map((o) => `${o.manzana}:${o.cuadra}`).sort(), ['d:d-este', 'e:e-oeste'])
  // C8: marcando cuadras se pregunta por la cuadra, no por la manzana.
  assert.equal(preguntaToqueDudoso(['d', 'e']), '¿Cuál cuadra tocaste?')
})

for (const zoom of [16, 17]) {
  test(`D, zoom ${zoom}: tocar justo sobre la línea gris marca esa cuadra (antes fallaban 2 de 5)`, () => {
    const manzanas = territorio14(zoom)
    const linea = (letra, nombre) => manzanas.find((m) => m.item === letra).cuadras.find((c) => c.item === nombre).linea
    for (const [letra, nombre] of [['d', 'd0'], ['e', 'e2']]) {
      const l = linea(letra, nombre)
      // Cinco toques a lo largo de la línea pintada, lejos de las esquinas.
      for (const t of [0.3, 0.4, 0.5, 0.6, 0.7]) {
        const i = Math.min(l.length - 2, Math.floor(t * (l.length - 1)))
        const f = t * (l.length - 1) - i
        const p = { x: l[i].x + (l[i + 1].x - l[i].x) * f, y: l[i].y + (l[i + 1].y - l[i].y) * f }
        const r = elegirCuadraDelLado(p, manzanas)
        assert.equal(r.tipo === 'cuadra' && r.cuadra, nombre, `sobre la línea de la ${letra} (${t})`)
      }
    }
  })
}

test('en medio de una avenida con hueco entre manzanas también es dudoso; lejos, nada', () => {
  const m = [
    { item: 'a', anillo: cuadrado(0, 0, 100), cuadras: [{ item: 'a1', linea: [{ x: 93, y: 0 }, { x: 93, y: 100 }] }] },
    { item: 'b', anillo: cuadrado(130, 0, 100), cuadras: [{ item: 'b1', linea: [{ x: 137, y: 0 }, { x: 137, y: 100 }] }] },
  ]
  assert.equal(elegirCuadraDelLado({ x: 115, y: 50 }, m).tipo, 'dudoso')
  assert.equal(elegirCuadraDelLado({ x: 104, y: 50 }, m).tipo, 'cuadra')
  assert.equal(elegirCuadraDelLado({ x: 115, y: 500 }, m).tipo, 'nada')
  // En el centro de una manzana grande, lejos de toda cuadra: nada (no adivina).
  assert.equal(elegirCuadraDelLado({ x: 30, y: 50 }, m).tipo, 'nada')
})

test('el aviso dice qué hacer y nombra las dos manzanas', () => {
  assert.equal(TEXTO_TOQUE_DUDOSO, 'Tocá más cerca de la manzana')
  assert.equal(textoToqueDudoso(['d', 'e']), 'Tocá más cerca de la manzana que querés marcar: ¿la d o la e?')
  assert.equal(textoToqueDudoso([]), 'Tocá más cerca de la manzana que querés marcar.')
})
