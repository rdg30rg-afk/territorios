import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import { limpiarTeselasOpacas, NOMBRE_CACHE } from '../src/lib/limpiarTeselasOpacas.ts'
import { NOMBRE_CACHE_TESELAS } from '../src/lib/teselasPrecarga.ts'

const leer = (ruta) => fs.readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8')

function cacheDePrueba(entradas) {
  const mapa = new Map(entradas)
  return {
    mapa,
    keys: async () => [...mapa.keys()],
    match: async (k) => mapa.get(k),
    delete: async (k) => mapa.delete(k),
  }
}

test('borra solo las copias opacas y lo hace una sola vez', async () => {
  const cache = cacheDePrueba([
    ['a', { type: 'opaque' }],
    ['b', { type: 'cors' }],
    ['c', { type: 'opaque' }],
    ['d', { type: 'basic' }],
  ])
  let limpio = false
  const deps = { yaLimpio: () => limpio, marcarLimpio: () => { limpio = true }, abrirCache: async () => cache }
  assert.equal(await limpiarTeselasOpacas(deps), 2)
  assert.deepEqual([...cache.mapa.keys()], ['b', 'd'])
  assert.equal(limpio, true)
  cache.mapa.set('e', { type: 'opaque' })
  assert.equal(await limpiarTeselasOpacas(deps), -1)
  assert.equal(cache.mapa.has('e'), true)
})

test('sin caché o con un error no rompe nada', async () => {
  let limpio = false
  assert.equal(await limpiarTeselasOpacas({ yaLimpio: () => false, marcarLimpio: () => { limpio = true }, abrirCache: async () => null }), 0)
  assert.equal(limpio, true)
  assert.equal(await limpiarTeselasOpacas({ yaLimpio: () => false, marcarLimpio: () => {}, abrirCache: async () => { throw new Error('x') } }), -1)
})

test('Leaflet pide las teselas con CORS y la limpieza corre al arrancar sobre el caché acordado', () => {
  assert.equal(NOMBRE_CACHE, NOMBRE_CACHE_TESELAS)
  assert.match(leer('src/lib/fondoMapa.ts'), /L\.tileLayer\(FONDO_MAPA\.url, \{[\s\S]*?crossOrigin: 'anonymous'/)
  assert.match(leer('src/main.tsx'), /limpiarTeselasOpacasDelNavegador\(\)/)
})
