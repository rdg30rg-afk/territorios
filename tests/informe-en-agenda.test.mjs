// 7 de diciembre de 2026: en la agenda del panel una salida informada como
// cancelada seguía figurando «Próxima» o «Pasada».
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { enTandas, informeEnAgenda } from '../src/lib/informeEnAgenda.ts'

test('la pastilla dice lo que se informó', () => {
  assert.deepEqual(informeEnAgenda('cancelada'), { key: 'inactivo', label: 'Cancelada' })
  assert.deepEqual(informeEnAgenda('no_realizada'), { key: 'inactivo', label: 'No se hizo' })
  assert.deepEqual(informeEnAgenda('parcial'), { key: 'pendiente', label: 'Parcial' })
  assert.deepEqual(informeEnAgenda('realizada'), { key: 'activo', label: 'Realizada' })
})

test('sin resultado, o con uno que no dice nada, queda la fecha', () => {
  for (const estado of [undefined, null, '', 'sin_dato', 'otra_cosa']) assert.equal(informeEnAgenda(estado), null)
})

test('las consultas se parten en tandas sin perder ni repetir', () => {
  const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`)
  const tandas = enTandas(ids, 100)
  assert.deepEqual(tandas.map((tanda) => tanda.length), [100, 100, 50])
  assert.deepEqual(tandas.flat(), ids)
  assert.deepEqual(enTandas([], 100), [])
  assert.deepEqual(enTandas([1, 2, 3], 0), [[1], [2], [3]])
})

test('la agenda del panel lee el resultado y lo muestra en la fila y en la ficha', async () => {
  const pagina = await readFile(new URL('../src/pages/SalidasPage.tsx', import.meta.url), 'utf8')
  assert.match(pagina, /\.from\('salida_resultado_actual'\)\s*\.select\('salida_id, estado'\)/)
  assert.match(pagina, /informe: informeEnAgenda\(resultadosDeSalidas\.get\(outing\.id\)\)/)
  assert.match(pagina, /\(outing\.informe \?\? outing\.scheduleStatus\)\.label/)
  assert.match(pagina, /\(selectedOuting\.informe \?\? selectedOuting\.scheduleStatus\)\.label/)
})
