// D3 de la limpieza visual: el nombre de cada calle sale una sola vez, en el
// tramo que se ve, y nunca sobre la letra de una manzana ni bajo un botón.
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AIRE_NOMBRE_PX,
  largoDelNombre,
  nombrePisaCaja,
  nombresSePisan,
  pegarTramos,
  recortarAlMarco,
  ubicarNombres,
} from '../src/lib/ubicarNombres.ts'

// Un teléfono con una cuadrícula de 4 × 5 manzanas de 80 px, calles cada 90 px.
const ANCHO = 375
const ALTO = 480
const PASO = 90
const horizontales = ['Mendoza', 'Entre Ríos', 'Sarmiento', 'Avenida Rioja', 'Tucumán', 'General Acha']
const verticales = ['Laprida', 'Mitre', 'Santa Fe', 'Córdoba', '9 de Julio']
function cuadricula({ partida = false } = {}) {
  const calles = []
  horizontales.forEach((nombre, i) => {
    const y = 15 + i * PASO
    if (!partida) calles.push({ nombre, linea: [[-200, y], [ANCHO + 200, y]] })
    // Como llegan de las teselas: un pedazo por cuadra, y alguno al revés.
    else for (let x = -180; x < ANCHO + 180; x += PASO) calles.push({ nombre, linea: x % 180 ? [[x + PASO, y], [x, y]] : [[x, y], [x + PASO, y]] })
  })
  verticales.forEach((nombre, i) => calles.push({ nombre, linea: [[7 + i * PASO, -300], [7 + i * PASO, ALTO + 300]] }))
  return calles
}
// La letra de cada manzana: una pastilla de 32 px en el medio.
const letras = []
for (let f = 0; f < 5; f++) for (let c = 0; c < 4; c++) letras.push({ x: 7 + c * PASO + 45 - 16, y: 15 + f * PASO + 45 - 16, ancho: 32, alto: 32 })
// La franja de abajo: «Dónde estoy» a la izquierda y el zoom a la derecha.
const botones = [
  { x: 0, y: ALTO - 78, ancho: 180, alto: 78 },
  { x: ANCHO - 132, y: ALTO - 68, ancho: 120, alto: 56 },
]
const opciones = { ancho: ANCHO, alto: ALTO, tamanio: 13, obstaculos: [...letras, ...botones] }

test('una vez por calle: ningún nombre repetido, aunque la calle llegue partida por cuadra', () => {
  for (const partida of [false, true]) {
    const puestos = ubicarNombres(cuadricula({ partida }), opciones)
    const nombres = puestos.map((p) => p.nombre)
    assert.equal(new Set(nombres).size, nombres.length, `repetidos (partida: ${partida}): ${nombres.join(', ')}`)
    // N1: toda calle que cruza la pantalla tiene su nombre. Quedan sin él las
    // que corren pegadas al borde (Laprida, 9 de Julio) y la que pasa por
    // debajo de los botones (General Acha): ahí el nombre saldría cortado.
    assert.deepEqual(
      [...nombres].sort(),
      ['Avenida Rioja', 'Córdoba', 'Entre Ríos', 'Mendoza', 'Mitre', 'Santa Fe', 'Sarmiento', 'Tucumán'],
      `partida: ${partida}`,
    )
  }
})

test('ningún nombre pisa una letra de manzana ni un botón, y dos nombres no se pisan', () => {
  const puestos = ubicarNombres(cuadricula(), opciones)
  for (const p of puestos) {
    for (const caja of opciones.obstaculos) assert.equal(nombrePisaCaja(p, caja, AIRE_NOMBRE_PX - 0.01), false, `${p.nombre} pisa una caja`)
  }
  for (let i = 0; i < puestos.length; i++) {
    for (let j = i + 1; j < puestos.length; j++) {
      assert.equal(nombresSePisan(puestos[i], puestos[j]), false, `${puestos[i].nombre} / ${puestos[j].nombre}`)
    }
  }
})

test('el nombre entra entero en la pantalla y sigue a su calle sin quedar cabeza abajo', () => {
  const puestos = ubicarNombres(cuadricula(), opciones)
  for (const p of puestos) {
    assert.ok(p.angulo >= -90 && p.angulo < 90, `${p.nombre}: ${p.angulo}`)
    const rad = (p.angulo * Math.PI) / 180
    for (const lado of [-1, 1]) {
      const x = p.x + (lado * Math.cos(rad) * p.largo) / 2
      const y = p.y + (lado * Math.sin(rad) * p.largo) / 2
      assert.ok(x >= 0 && x <= ANCHO && y >= 0 && y <= ALTO, `${p.nombre} se sale: ${x.toFixed(0)}, ${y.toFixed(0)}`)
    }
    const horizontal = horizontales.includes(p.nombre)
    assert.equal(Math.abs(p.angulo), horizontal ? 0 : 90)
    // Va sobre su calle, no al costado.
    if (horizontal) assert.equal((p.y - 15) % PASO, 0)
    else assert.equal((p.x - 7) % PASO, 0)
  }
})

test('si el medio de la calle está ocupado, el nombre se corre por la misma calle', () => {
  const calle = [{ nombre: 'Mendoza', linea: [[-50, 100], [425, 100]] }]
  const libre = ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13 })
  assert.equal(Math.round(libre[0].x), Math.round(ANCHO / 2))
  const tapa = { x: ANCHO / 2 - 20, y: 84, ancho: 40, alto: 32 }
  const corrido = ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13, obstaculos: [tapa] })
  assert.equal(corrido.length, 1)
  assert.equal(corrido[0].y, 100)
  assert.equal(nombrePisaCaja(corrido[0], tapa, AIRE_NOMBRE_PX - 0.01), false)
  // Y si no entra en ningún lado, esa calle queda sin nombre antes que encimada.
  const todo = { x: 0, y: 84, ancho: ANCHO, alto: 32 }
  assert.deepEqual(ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13, obstaculos: [todo] }), [])
})

test('una calle que se ve menos que su nombre no lleva nombre (nunca cortado)', () => {
  const corta = [{ nombre: 'Avenida Libertador General San Martín', linea: [[100, 50], [220, 50]] }]
  assert.deepEqual(ubicarNombres(corta, { ancho: ANCHO, alto: 300, tamanio: 13 }), [])
  assert.ok(largoDelNombre('Mitre', 16) > largoDelNombre('Mitre', 13))
})

test('al mover un poco el mapa, el nombre que sigue entrando no salta de lugar', () => {
  const calle = [{ nombre: 'Mendoza', linea: [[-500, 100], [900, 100]] }]
  const antes = ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13 })[0]
  // El hermano corrió el mapa 60 px a la derecha: el nombre viaja con la calle.
  const previos = new Map([['Mendoza', [antes.x + 60, antes.y]]])
  const despues = ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13, previos })[0]
  assert.equal(Math.round(despues.x), Math.round(antes.x + 60))
  // Si ya no entra (quedó fuera de la pantalla), vuelve al medio de lo que se ve.
  const lejos = new Map([['Mendoza', [antes.x + 400, antes.y]]])
  assert.equal(Math.round(ubicarNombres(calle, { ancho: ANCHO, alto: 300, tamanio: 13, previos: lejos })[0].x), Math.round(antes.x))
})

test('recorte y pegado: solo lo que se ve, y la ida no se pega con la vuelta', () => {
  const marco = { x0: 0, y0: 0, x1: 100, y1: 100 }
  assert.deepEqual(recortarAlMarco([[-50, 50], [150, 50]], marco), [[[0, 50], [100, 50]]])
  assert.deepEqual(recortarAlMarco([[-50, -50], [-10, 200]], marco), [])
  // Entra, sale y vuelve a entrar: dos tramos.
  assert.equal(recortarAlMarco([[10, 50], [50, 150], [90, 50]], marco).length, 2)
  // Dos pedazos seguidos se pegan; los dos carriles de una avenida, no.
  assert.equal(pegarTramos([[[0, 0], [50, 0]], [[100, 0], [50, 0]]]).length, 1)
  assert.equal(pegarTramos([[[0, 0], [50, 0]], [[50, 2], [0, 2]]]).length, 2)
})
