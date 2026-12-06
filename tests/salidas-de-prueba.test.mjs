import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CLAVE_SALIDAS, CONDUCTOR_DE_PRUEBA, PREFIJO_DE_PRUEBA, SALIDA_DE_AYER, SALIDA_DE_HOY, SALIDA_DE_MANIANA,
  conFilasDePrueba, esDePrueba, filasDePrueba, leerMarcaDeSalidas,
} from '../src/lib/salidasDePrueba.ts'
import { juzgar, UUID } from '../src/lib/candadoSimulacion.ts'

const pagina = readFileSync(new URL('../src/pages/PredicacionPage.tsx', import.meta.url), 'utf8')
const simulacion = readFileSync(new URL('../src/lib/simulacion.ts', import.meta.url), 'utf8')

const territorios = [{ id: 't-7', name: '7' }, { id: 't-14', name: '14' }]
const datos = (mas = {}) => ({
  ahora: new Date(2026, 11, 6, 10, 7), territorios, driverId: 'c-1', groupId: 'g-1', nombre: 'Marta', ...mas,
})

function almacen(inicial = {}) {
  const m = new Map(Object.entries(inicial))
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  }
}

test('las filas inventadas tienen las mismas columnas que se le piden a la base', () => {
  const campos = pagina.match(/const CAMPOS_SALIDA =\s*'([^']+)'/)[1].split(',').map((c) => c.trim()).sort()
  const filas = [...filasDePrueba('proximas', datos()), ...filasDePrueba('previas', datos())]
  assert.equal(filas.length, 3)
  for (const fila of filas) assert.deepEqual(Object.keys(fila).sort(), campos)
})

test('los ids son UUID válidos y se reconocen por el prefijo', () => {
  for (const id of [SALIDA_DE_HOY, SALIDA_DE_MANIANA, SALIDA_DE_AYER, CONDUCTOR_DE_PRUEBA]) {
    assert.match(id, UUID)
    assert.ok(id.startsWith(PREFIJO_DE_PRUEBA))
    assert.ok(esDePrueba(id))
    assert.ok(esDePrueba(id.toUpperCase()))
  }
  assert.equal(esDePrueba('3f0b7a52-1c1e-4a57-9d3c-0d6f2c1b9a10'), false)
  assert.equal(esDePrueba(null), false)
})

test('la de hoy es dentro de un rato, del grupo, con el territorio 14 y la conduce quien mira', () => {
  const [hoy] = filasDePrueba('proximas', datos())
  const cuando = new Date(hoy.scheduled_for)
  assert.equal(hoy.id, SALIDA_DE_HOY)
  assert.equal(cuando.toDateString(), new Date(2026, 11, 6).toDateString())
  assert.equal(cuando.getHours(), 11)
  assert.equal(cuando.getMinutes(), 15)
  assert.equal(hoy.territory_id, 't-14')
  assert.equal(hoy.territorio_codigo, '14')
  assert.equal(hoy.group_id, 'g-1')
  assert.equal(hoy.driver_id, 'c-1')
  assert.equal(hoy.conductor_texto, 'Marta')
  assert.equal(hoy.tipo, null)
})

test('sin territorio 14 usa uno que exista; sin conductor la conduce otro; de noche no se pasa de hoy', () => {
  const [sin14] = filasDePrueba('proximas', datos({ territorios: [{ id: 't-7', name: '7' }] }))
  assert.equal(sin14.territory_id, 't-7')
  const [sinNada] = filasDePrueba('proximas', datos({ territorios: [] }))
  assert.equal(sinNada.territory_id, null)
  const [publicador] = filasDePrueba('proximas', datos({ driverId: null }))
  assert.equal(publicador.driver_id, null)
  assert.equal(publicador.conductor_texto, 'Hermano de Prueba')
  const [tarde] = filasDePrueba('proximas', datos({ ahora: new Date(2026, 11, 6, 23, 30) }))
  assert.equal(new Date(tarde.scheduled_for).toDateString(), new Date(2026, 11, 6).toDateString())
})

test('la de mañana es telefónica, sin territorio y la conduce otro', () => {
  const [, maniana] = filasDePrueba('proximas', datos())
  const cuando = new Date(maniana.scheduled_for)
  assert.equal(maniana.id, SALIDA_DE_MANIANA)
  assert.equal(cuando.toDateString(), new Date(2026, 11, 7).toDateString())
  assert.ok(cuando.getHours() < 12)
  assert.equal(maniana.tipo, 'telefonica')
  assert.equal(maniana.territory_id, null)
  assert.equal(maniana.driver_id, null)
  assert.equal(maniana.conductor_texto, 'Hermano de Prueba')
})

test('la de ayer sin informar solo existe para quien conduce', () => {
  const [ayer] = filasDePrueba('previas', datos())
  assert.equal(ayer.id, SALIDA_DE_AYER)
  assert.equal(ayer.driver_id, 'c-1')
  assert.equal(new Date(ayer.scheduled_for).toDateString(), new Date(2026, 11, 5).toDateString())
  assert.deepEqual(filasDePrueba('previas', datos({ driverId: null })), [])
})

test('se mezclan con lo leído en el orden de la base y sin repetirse', () => {
  const real = { id: 'real', scheduled_for: new Date(2026, 11, 6, 18, 0).toISOString() }
  const proximas = conFilasDePrueba([real], 'proximas', datos())
  assert.deepEqual(proximas.map((f) => f.id), [SALIDA_DE_HOY, 'real', SALIDA_DE_MANIANA])
  assert.equal(conFilasDePrueba(proximas, 'proximas', datos()).length, 3)
  const vieja = { id: 'vieja', scheduled_for: new Date(2026, 11, 3, 9, 0).toISOString() }
  assert.deepEqual(conFilasDePrueba([vieja], 'previas', datos()).map((f) => f.id), [SALIDA_DE_AYER, 'vieja'])
})

test('la marca se enciende con ?salidas=prueba, queda en la pestaña y se apaga con ?salidas=no', () => {
  const a = almacen()
  assert.equal(leerMarcaDeSalidas('', a), false)
  assert.equal(leerMarcaDeSalidas('?salidas=otra', a), false)
  assert.equal(leerMarcaDeSalidas('?como=conductor&salidas=prueba', a), true)
  assert.equal(a.getItem(CLAVE_SALIDAS), 'prueba')
  assert.equal(leerMarcaDeSalidas('?como=conductor', a), true)
  assert.equal(leerMarcaDeSalidas('?salidas=no', a), false)
  assert.equal(leerMarcaDeSalidas('', a), false)
})

test('solo aparecen en la simulación y con la marca', () => {
  assert.equal(pagina.match(/modoSimulacion \? conSalidasDePrueba\(/g)?.length, 2)
  assert.equal(pagina.match(/conSalidasDePrueba\(/g)?.length, 2)
  assert.match(simulacion, /if \(!modoSimulacion \|\| !salidasDePrueba\) return filas/)
  assert.match(simulacion, /function leerSalidasDePrueba\(\): boolean \{\s*if \(!modoSimulacion/)
})

const base = 'https://base.supabase.co'
const rpc = (nombre, cuerpo, creados = new Set()) =>
  juzgar(new URL(`${base}/rest/v1/rpc/${nombre}`), 'POST', JSON.stringify(cuerpo), () => creados)

test('nada se guarda sobre una salida inventada', () => {
  for (const id of [SALIDA_DE_HOY, SALIDA_DE_MANIANA, SALIDA_DE_AYER]) {
    for (const nombre of ['informar_resultado_salida', 'editar_salida', 'borrar_salida']) {
      assert.equal(rpc(nombre, { p_salida_id: id }).tipo, 'bloqueada', `${nombre} ${id}`)
    }
    assert.equal(rpc('informar_cobertura', { p_origen: 'cierre_salida', p_salida_id: id }).tipo, 'bloqueada')
    assert.equal(rpc('informar_cobertura', { p_origen: 'app_hermano', p_salida_id: id }).tipo, 'bloqueada')
    // Ni aunque el id se hubiera colado entre lo creado durante la simulación.
    const colado = new Set([id])
    assert.equal(rpc('informar_resultado_salida', { p_salida_id: id }, colado).tipo, 'bloqueada')
    assert.equal(rpc('informar_cobertura', { p_origen: 'cierre_salida', p_salida_id: id }, colado).tipo, 'bloqueada')
    for (const metodo of ['PATCH', 'DELETE', 'POST']) {
      const url = new URL(`${base}/rest/v1/salidas?id=eq.${id}`)
      assert.equal(juzgar(url, metodo, '{}', () => colado).tipo, 'bloqueada', metodo)
    }
  }
})

test('el candado sigue igual para lo demás', () => {
  const nacida = '3f0b7a52-1c1e-4a57-9d3c-0d6f2c1b9a10'
  assert.equal(juzgar(new URL(`${base}/rest/v1/salidas?select=id`), 'GET', null, () => new Set()).tipo, 'lectura')
  assert.equal(rpc('informar_resultado_salida', { p_salida_id: nacida }).tipo, 'bloqueada')
  assert.equal(rpc('informar_resultado_salida', { p_salida_id: nacida }, new Set([nacida])).tipo, 'permitida')
  assert.equal(rpc('informar_cobertura', { p_origen: 'cierre_salida', p_salida_id: nacida }, new Set([nacida])).tipo, 'permitida')
  assert.equal(rpc('informar_cobertura', { p_origen: 'app_hermano' }).tipo, 'permitida')
  assert.equal(rpc('crear_salida', {}).tipo, 'permitida')
})
