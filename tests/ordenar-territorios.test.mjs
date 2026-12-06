import test from 'node:test'
import assert from 'node:assert/strict'
import {
  dejarAlFinal,
  ordenarPorLoQueToca,
  ordenarTerritorios,
} from '../src/lib/ordenarTerritorios.ts'

const nombres = (lista) => ordenarTerritorios(lista.map((name) => ({ name }))).map((t) => t.name)

test('ordena por número y no como texto: el 9 va antes que el 10', () => {
  assert.deepEqual(nombres(['10', '9', '2', '69', '1']), ['1', '2', '9', '10', '69'])
})

test('el desorden real de la base queda en orden', () => {
  // Lo que mostraba el selector de cobertura, tal cual.
  assert.deepEqual(
    nombres(['66', '37', '58', '2', '3', '27', '54', '50', '49']),
    ['2', '3', '27', '37', '49', '50', '54', '58', '66'],
  )
})

test('lo que no empieza con número va al final, no entre medio', () => {
  const orden = nombres(['12', 'QA DEV dff41e61', '3', 'Centro'])
  assert.deepEqual(orden, ['3', '12', 'Centro', 'QA DEV dff41e61'])
})

test('mismo número: el escueto primero', () => {
  assert.deepEqual(nombres(['12 bis', '12']), ['12', '12 bis'])
})

test('no toca el arreglo que recibe', () => {
  const original = [{ name: '9' }, { name: '1' }]
  ordenarTerritorios(original)
  assert.deepEqual(original.map((t) => t.name), ['9', '1'])
})

/* ---------- el selector de territorio de «Armar programa» ---------- */

const territorios = (lista) => lista.map((name) => ({ id: `t-${name}`, name }))
const loQueToca = (lista, dias = {}) =>
  ordenarPorLoQueToca(territorios(lista), (id) => dias[id.slice(2)]).map((t) => t.name)

test('selector del programa: sin rotación ordena por número, no 1, 10, 11, 12', () => {
  // Así salía en pantalla: orden de texto.
  assert.deepEqual(
    loQueToca(['1', '10', '11', '12', '2', '3', '20', '9']),
    ['1', '2', '3', '9', '10', '11', '12', '20'],
  )
})

test('selector del programa: primero los que nunca se programaron, después los de más días', () => {
  const orden = loQueToca(['1', '2', '3', '10', '11'], { 1: 5, 3: 120, 10: 40 })
  // 2 y 11 nunca se programaron (por número entre ellos); después 120, 40 y 5 días.
  assert.deepEqual(orden, ['2', '11', '3', '10', '1'])
})

test('selector del programa: con los mismos días desempata el número', () => {
  assert.deepEqual(loQueToca(['10', '2', '1'], { 1: 30, 2: 30, 10: 30 }), ['1', '2', '10'])
})

test('selector del programa: «se hizo hoy» (0 días) va último, no cuenta como nunca', () => {
  assert.deepEqual(loQueToca(['1', '2', '3'], { 1: 0, 2: 7 }), ['3', '2', '1'])
})

test('selector del programa: no toca el arreglo que recibe', () => {
  const original = territorios(['9', '1'])
  ordenarPorLoQueToca(original, () => null)
  assert.deepEqual(original.map((t) => t.name), ['9', '1'])
})

test('los que ya están en el programa van abajo sin perder el orden', () => {
  const lista = ['2', '11', '3', '10', '1']
  assert.deepEqual(dejarAlFinal(lista, (n) => n === '2' || n === '3'), ['11', '10', '1', '2', '3'])
  assert.deepEqual(dejarAlFinal(lista, () => false), lista)
})
