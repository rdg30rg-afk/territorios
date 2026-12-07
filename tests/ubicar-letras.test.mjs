import test from 'node:test'
import assert from 'node:assert/strict'
import { centroDelAnillo, paresQueSePisan, ubicarLetras } from '../src/lib/ubicarLetras.ts'

const caja = (id, x, y, ancho, alto) => ({
  id,
  anillo: [{ x, y }, { x: x + ancho, y }, { x: x + ancho, y: y + alto }, { x, y: y + alto }],
})

test('el centro de un rectángulo es su medio', () => {
  assert.deepEqual(centroDelAnillo(caja('a', 10, 20, 100, 40).anillo), { x: 60, y: 40 })
})

test('si nada se pisa, ninguna letra se mueve', () => {
  const manzanas = [caja('a', 0, 0, 100, 100), caja('b', 200, 0, 100, 100)]
  const r = ubicarLetras(manzanas, 28)
  assert.deepEqual([...r.values()], [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }])
})

test('manzanas finas apiladas: las letras se alternan a los lados y dejan de pisarse', () => {
  // Cuatro manzanas de 50×22 px, una debajo de la otra: el círculo mide 28.
  const manzanas = ['b', 'c', 'd', 'e'].map((id, i) => caja(id, 0, i * 22, 50, 22))
  assert.equal(paresQueSePisan(manzanas, new Map(), 28), 3)
  const r = ubicarLetras(manzanas, 28)
  assert.equal(paresQueSePisan(manzanas, r, 28), 0)
  // Se corren a lo ancho, no hacia arriba ni abajo, y no más de 15 px.
  for (const k of r.values()) {
    assert.equal(k.dy, 0)
    assert.ok(Math.abs(k.dx) <= 15)
  }
})

test('dos columnas pegadas, como el territorio 14 a 375 px: no queda ningún par pisado', () => {
  const izquierda = ['b', 'c', 'd', 'e'].map((id, i) => caja(id, 0, i * 23, 50, 23))
  const derecha = ['i', 'h', 'g', 'f'].map((id, i) => caja(id, 52, i * 23, 50, 23))
  const manzanas = [...izquierda, ...derecha]
  assert.ok(paresQueSePisan(manzanas, new Map(), 28) >= 6)
  assert.equal(paresQueSePisan(manzanas, ubicarLetras(manzanas, 28), 28), 0)
})

test('la letra corrida queda dentro de su manzana', () => {
  const manzanas = ['b', 'c', 'd'].map((id, i) => caja(id, 0, i * 20, 60, 20))
  const r = ubicarLetras(manzanas, 28)
  for (const m of manzanas) {
    const c = centroDelAnillo(m.anillo)
    const k = r.get(m.id)
    assert.ok(c.x + k.dx > 0 && c.x + k.dx < 60)
  }
})

test('manzanas altas y angostas se corren hacia arriba y abajo', () => {
  const manzanas = ['a', 'b', 'c'].map((id, i) => caja(id, i * 22, 0, 22, 60))
  const r = ubicarLetras(manzanas, 28)
  assert.ok([...r.values()].some((k) => k.dy !== 0))
  assert.ok([...r.values()].every((k) => k.dx === 0))
  assert.equal(paresQueSePisan(manzanas, r, 28), 0)
})

test('una manzana demasiado chica no se mueve: no hay dónde', () => {
  const manzanas = [caja('a', 0, 0, 20, 20), caja('b', 0, 20, 20, 20)]
  const r = ubicarLetras(manzanas, 28)
  assert.deepEqual([...r.values()], [{ dx: 0, dy: 0 }, { dx: 0, dy: 0 }])
})

test('datos rotos no rompen nada', () => {
  const r = ubicarLetras([{ id: 'x', anillo: [] }, caja('a', 0, 0, 50, 50), { id: 'y', anillo: [{ x: NaN, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }] }], 28)
  assert.deepEqual([...r.entries()], [['a', { dx: 0, dy: 0 }]])
})
