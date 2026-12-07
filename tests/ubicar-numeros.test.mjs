import test from 'node:test'
import assert from 'node:assert/strict'
import { EMPUJE_MAXIMO, encimadoTotal, paresDeNumerosQueSePisan, separarRoces, ubicarNumeros } from '../src/lib/ubicarNumeros.ts'

const numero = (id, candidatos, extra = {}) => ({ id, radio: 13, candidatos: candidatos.map(([x, y]) => ({ x, y })), ...extra })

test('si nada se pisa, cada número queda en su manzana preferida', () => {
  const numeros = [numero('1', [[0, 0], [50, 0]]), numero('2', [[100, 0], [150, 0]])]
  const r = ubicarNumeros(numeros)
  assert.deepEqual([...r.values()], [0, 0])
  assert.equal(paresDeNumerosQueSePisan(numeros, r), 0)
})

test('dos territorios con la manzana grande pegada: uno se pasa a su otra manzana', () => {
  const numeros = [numero('1', [[0, 0], [-40, 0]]), numero('2', [[10, 0], [60, 0]])]
  assert.equal(paresDeNumerosQueSePisan(numeros, new Map()), 1)
  const r = ubicarNumeros(numeros)
  assert.equal(paresDeNumerosQueSePisan(numeros, r), 0)
  // Se mueve uno solo: el otro sigue en su preferida.
  assert.equal([...r.values()].filter((i) => i === 0).length, 1)
})

test('prefiere la manzana que sigue en tamaño: no salta a la última si la segunda ya está libre', () => {
  const numeros = [numero('1', [[0, 0]]), numero('2', [[5, 0], [40, 0], [400, 0]])]
  assert.equal(ubicarNumeros(numeros).get('2'), 1)
})

test('el territorio elegido no se mueve: se corren los vecinos', () => {
  const numeros = [numero('elegido', [[0, 0], [100, 100]], { radio: 17, fijo: true }), numero('vecino', [[10, 0], [80, 0]])]
  const r = ubicarNumeros(numeros)
  assert.equal(r.get('elegido'), 0)
  assert.equal(r.get('vecino'), 1)
})

test('sin otro lugar donde ir, el número se queda: no se inventa una posición', () => {
  const numeros = [numero('1', [[0, 0]]), numero('2', [[5, 0]])]
  const r = ubicarNumeros(numeros)
  assert.deepEqual([...r.values()], [0, 0])
  assert.equal(paresDeNumerosQueSePisan(numeros, r), 1)
})

test('un número sin manzanas no rompe ni cuenta', () => {
  const numeros = [numero('1', []), numero('2', [[0, 0]])]
  assert.equal(paresDeNumerosQueSePisan(numeros, ubicarNumeros(numeros)), 0)
})

test('nunca deja más pares pisados que al empezar, y no se mueve nadie que no chocaba', () => {
  // Una grilla apretada de 30 territorios con 4 manzanas cada uno, armada con números fijos.
  let semilla = 7
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647
  const numeros = Array.from({ length: 30 }, (_, i) => {
    const cx = (i % 6) * 30
    const cy = Math.floor(i / 6) * 30
    return numero(String(i), Array.from({ length: 4 }, () => [cx + azar() * 40, cy + azar() * 40]))
  })
  const antes = paresDeNumerosQueSePisan(numeros, new Map())
  const r = ubicarNumeros(numeros)
  const despues = paresDeNumerosQueSePisan(numeros, r)
  assert.ok(antes > 0)
  assert.ok(despues < antes, `${antes} → ${despues}`)
  assert.ok(encimadoTotal(numeros, r) < encimadoTotal(numeros, new Map()) / 2, 'lo encimado baja a menos de la mitad')
  const lugar = (n, i) => n.candidatos[i]
  for (const n of numeros) {
    if (r.get(n.id) === 0) continue
    const chocaba = numeros.some((m) => m !== n && Math.hypot(lugar(n, 0).x - lugar(m, 0).x, lugar(n, 0).y - lugar(m, 0).y) < 27)
    const chocaConMovidos = numeros.some((m) => m !== n && Math.hypot(lugar(n, 0).x - lugar(m, r.get(m.id)).x, lugar(n, 0).y - lugar(m, r.get(m.id)).y) < 27)
    assert.ok(chocaba || chocaConMovidos, `el ${n.id} se movió sin chocar con nadie`)
  }
})

test('si ningún lugar queda libre del todo, elige el que menos pisa', () => {
  // El 2 pisa 22 px al 1 en su manzana grande; en la otra lo roza apenas 2 px.
  const numeros = [numero('1', [[0, 0]]), numero('2', [[5, 0], [25, 0]])]
  const r = ubicarNumeros(numeros)
  assert.equal(r.get('2'), 1)
  assert.ok(encimadoTotal(numeros, r) <= 2)
})

test('no cambia de manzana por una mejora que no se ve', () => {
  // Pasar de 2,0 px a 1,8 px de encimado no justifica sacarlo de su manzana preferida.
  const numeros = [numero('1', [[0, 0]]), numero('2', [[25, 0], [25.2, 0]])]
  assert.equal(ubicarNumeros(numeros).get('2'), 0)
})

test('un roce de 3 px se separa empujando a los dos, mitad cada uno', () => {
  const numeros = [numero('1', [[0, 0]]), numero('2', [[24, 0]])]
  const corrido = separarRoces(numeros, new Map())
  assert.ok(Math.abs(corrido.get('1').x + 1.5) < 0.01 && Math.abs(corrido.get('2').x - 1.5) < 0.01)
  assert.equal(corrido.get('1').y, 0)
})

test('nadie se aleja más del tope, y un par muy encimado no se toca', () => {
  const rozados = [numero('1', [[0, 0]]), numero('2', [[22, 0]]), numero('3', [[44, 0]])]
  for (const p of separarRoces(rozados, new Map()).values()) assert.ok(Math.hypot(p.x, p.y) <= EMPUJE_MAXIMO + 1e-9)
  const encimados = [numero('1', [[0, 0]]), numero('2', [[5, 0]])]
  assert.equal(separarRoces(encimados, new Map()).size, 0)
})

test('si nada se roza no devuelve corrimientos; y el elegido no se empuja', () => {
  assert.equal(separarRoces([numero('1', [[0, 0]]), numero('2', [[60, 0]])], new Map()).size, 0)
  const corrido = separarRoces([numero('elegido', [[0, 0]], { fijo: true }), numero('2', [[24, 0]])], new Map())
  assert.equal(corrido.has('elegido'), false)
  assert.ok(Math.abs(corrido.get('2').x - 3) < 0.01)
})
