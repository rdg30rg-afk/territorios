import test from 'node:test'
import assert from 'node:assert/strict'
import { conduccionAparte } from '../src/lib/conduccionAparte.ts'

const comun = (id) => ({ id, tipo: null })
const empezadas = (...lista) => (s) => lista.includes(s)

test('si no conducís ninguna salida no hay tarjeta', () => {
  assert.equal(conduccionAparte({ mia: null, destacada: comun('a'), otras: [], yaEmpezo: () => false }), null)
})

test('si la que conducís es la destacada no se repite en otra tarjeta', () => {
  const mia = comun('a')
  assert.equal(conduccionAparte({ mia, destacada: mia, otras: [], yaEmpezo: () => false }), null)
})

test('la tuya ya empezó y la destacada es otra más tarde: tarjeta con el botón a la vista', () => {
  const mia = comun('a')
  const otra = comun('b')
  assert.equal(conduccionAparte({ mia, destacada: otra, otras: [mia], yaEmpezo: empezadas(mia) }), mia)
})

test('la tuya de hoy es telefónica y ya empezó: tarjeta, porque nunca es la destacada', () => {
  const mia = { id: 't', tipo: 'telefonica' }
  assert.equal(conduccionAparte({ mia, destacada: comun('b'), otras: [mia], yaEmpezo: empezadas(mia) }), mia)
})

test('la tuya de hoy todavía no empezó y está en «También hoy»: se queda como fila', () => {
  const mia = comun('a')
  assert.equal(conduccionAparte({ mia, destacada: comun('b'), otras: [mia], yaEmpezo: () => false }), null)
})

test('una de hoy sin identificador no se puede informar: se queda como fila', () => {
  const mia = { id: null, tipo: null }
  assert.equal(conduccionAparte({ mia, destacada: comun('b'), otras: [mia], yaEmpezo: empezadas(mia) }), null)
})

test('la tuya es de otro día y la destacada es otra: tarjeta', () => {
  const mia = comun('a')
  assert.equal(conduccionAparte({ mia, destacada: comun('b'), otras: [], yaEmpezo: () => false }), mia)
})

test('una de tipo «grupos» no se dibuja arriba: siempre tiene su tarjeta', () => {
  const mia = { id: 'g', tipo: 'grupos' }
  assert.equal(conduccionAparte({ mia, destacada: mia, otras: [], yaEmpezo: () => false }), mia)
  assert.equal(conduccionAparte({ mia, destacada: comun('b'), otras: [mia], yaEmpezo: () => false }), mia)
})
