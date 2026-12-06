import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  COLOR_HALO,
  COLOR_LETRA,
  FUENTE_NOMBRES,
  HALO_PX,
  LETRA_NOMBRES,
  PANEL_NOMBRES_Z,
  TOPE_TESELAS_NOMBRES,
  contraste,
  estiloNombresDeCalles,
  plantillasNombresDeCalles,
  rellenoMultiplicado,
  repartirTope,
  tamanioNombres,
  urlsNombresSinSenal,
  zoomMapLibre,
} from '../src/lib/nombresCalles.ts'
import { TOPE_TESELAS } from '../src/lib/teselasPrecarga.ts'

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const leer = (ruta) => readFile(join(repoRoot, ruta), 'utf8')

// El recuadro del territorio 14 (aprox.), con margen.
const recuadro = { sur: -31.5480, oeste: -68.5810, norte: -31.5435, este: -68.5735 }

test('la capa usa la misma clave y el mismo host que el fondo (MapTiler)', () => {
  const p = plantillasNombresDeCalles('K')
  assert.equal(p.teselas, 'https://api.maptiler.com/tiles/v3/{z}/{x}/{y}.pbf?key=K')
  assert.equal(p.glifos, 'https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=K')
})

test('el estilo dibuja solo nombres de calle: gris oscuro, letra común, con halo blanco', () => {
  const estilo = estiloNombresDeCalles(plantillasNombresDeCalles('K'))
  assert.equal(estilo.layers.length, 2, 'ni fondo, ni edificios: eso ya lo pinta el fondo')
  const [calles, capa] = estilo.layers
  // Las calles están solo para saber por dónde pasan: no se ven.
  assert.equal(calles.type, 'line')
  assert.equal(calles['source-layer'], 'transportation_name')
  assert.equal(calles.paint['line-opacity'], 0)
  assert.equal(capa.type, 'symbol')
  assert.equal(capa.source, FUENTE_NOMBRES)
  assert.deepEqual(capa.layout['text-font'], [LETRA_NOMBRES])
  assert.doesNotMatch(LETRA_NOMBRES, /Bold|Black/, 'los nombres van en segundo plano')
  assert.equal(capa.paint['text-color'], COLOR_LETRA)
  assert.equal(capa.paint['text-halo-color'], COLOR_HALO)
  assert.ok(capa.paint['text-halo-width'] >= 1.5 && capa.paint['text-halo-width'] <= 13 / 4)
  assert.equal(estilo.sources.calles.maxzoom, 14)
  assert.equal(estilo.sources.calles.tiles[0], plantillasNombresDeCalles('K').teselas)
})

test('D3: cada nombre va donde lo pone `ubicarNombres`, no donde lo repite MapLibre', async () => {
  const capa = estiloNombresDeCalles(plantillasNombresDeCalles('K')).layers[1]
  assert.equal(capa.layout['symbol-placement'], undefined, 'un punto por nombre, no «cada tantos píxeles» de la calle')
  assert.deepEqual(capa.layout['text-field'], ['get', 'nombre'])
  assert.deepEqual(capa.layout['text-rotate'], ['get', 'angulo'])
  assert.equal(capa.layout['text-rotation-alignment'], 'map')
  assert.ok(capa.layout['text-max-width'] >= 50, 'un nombre es un renglón')
  assert.equal(capa.layout['text-allow-overlap'], true)
  const pegado = await leer('src/lib/capaNombresCalles.ts')
  assert.match(pegado, /export const NO_PISAR = '\.etiquetaMz, \.recorrido-mapa-etiqueta, \.leaflet-control'/)
  assert.match(pegado, /mapa\.on\('moveend zoomend resize layeradd layerremove', programar\)/, 'se rehace cuando cambian las manzanas')
  assert.match(pegado, /ubicarNombres\(calles, \{/)
  assert.match(pegado, /if \(firma === puesta\) return/, 'lo mismo no se manda dos veces')
})

test('D3: 13 px con el territorio entero, 15 en el 17 y 16 del 18 en adelante; crece con «Letra grande»', () => {
  assert.equal(tamanioNombres(1, 15), 13)
  assert.equal(tamanioNombres(1, 16), 13)
  assert.equal(tamanioNombres(1, 16.5), 14)
  assert.equal(tamanioNombres(1, 17), 15)
  assert.equal(tamanioNombres(1, 18), 16)
  assert.equal(tamanioNombres(1, 20), 16)
  // N2: 14 px o más en el 17 y en el 18.
  assert.ok(tamanioNombres(1, 17) >= 14 && tamanioNombres(1, 18) >= 14)
  assert.equal(tamanioNombres(1), 16)
  assert.equal(tamanioNombres(1.15), 18.4)
  assert.equal(tamanioNombres(1.3), 20.8)
  assert.equal(tamanioNombres(0.8), 16)
  assert.equal(tamanioNombres(Number.NaN), 16)
  const cuerpo = (escalon) => estiloNombresDeCalles(plantillasNombresDeCalles('K'), { escalon }).layers[1].layout['text-size']
  assert.deepEqual(cuerpo(1), ['interpolate', ['linear'], ['zoom'], 15, 13, 16, 15, 17, 16])
  assert.deepEqual(cuerpo(1.3), ['interpolate', ['linear'], ['zoom'], 15, 16.9, 16, 19.5, 17, 20.8])
})

// Lo que hoy pinta la vista del hermano (01-como-funciona-hoy.md, `pinta()`),
// multiplicado sobre el gris claro del fondo `dataviz-light`.
const FONDO = '#eeeeee'
const RELLENOS = [
  ['sin recorrer', '#e4e8ec', 0.75],
  ['empezada', '#ffd79a', 0.9],
  ['completa', '#8fe0b6', 0.9],
  ['no accesible', '#f1c2c2', 0.85],
  ['revisitar', '#b9d4f5', 0.85],
  ['manzanas de hoy', '#cbea5b', 0.8],
]

test('N3: el nombre se lee ≥ 4,5:1 contra su halo y aun sin halo sobre cada relleno', () => {
  assert.ok(contraste(COLOR_LETRA, COLOR_HALO) >= 7, `letra/halo ${contraste(COLOR_LETRA, COLOR_HALO).toFixed(1)}`)
  assert.ok(HALO_PX >= 1.5, 'con halo, el halo mide 1,5 px o más')
  // Segundo plano: gris oscuro, no el negro de la letra de las manzanas.
  assert.ok(contraste(COLOR_LETRA, COLOR_HALO) < contraste('#111111', COLOR_HALO))
  assert.ok(contraste(COLOR_LETRA, FONDO) >= 4.5)
  for (const [nombre, color, opacidad] of RELLENOS) {
    const debajo = rellenoMultiplicado(FONDO, color, opacidad)
    assert.ok(contraste(COLOR_LETRA, debajo) >= 4.5, `${nombre}: ${contraste(COLOR_LETRA, debajo).toFixed(2)}`)
  }
})

test('U5: el punto azul (con borde blanco) se distingue ≥ 3:1 de los rellenos y de la calle', async () => {
  const gancho = await leer('src/lib/useDondeEstoy.tsx')
  const azul = gancho.match(/const AZUL = '(#[0-9a-f]{6})'/i)[1]
  assert.ok(contraste(azul, FONDO) >= 3)
  for (const [nombre, color, opacidad] of RELLENOS) {
    const debajo = rellenoMultiplicado(FONDO, color, opacidad)
    assert.ok(contraste(azul, debajo) >= 3, `${nombre}: ${contraste(azul, debajo).toFixed(2)}`)
  }
  // Y el botón: letra blanca sobre el mismo azul.
  assert.ok(contraste('#ffffff', azul) >= 4.5)
})

test('la cuenta de contraste es la de WCAG', () => {
  assert.equal(Math.round(contraste('#000000', '#ffffff') * 10) / 10, 21)
  assert.equal(contraste('#777777', '#777777'), 1)
  assert.deepEqual(rellenoMultiplicado('#ffffff', '#808080', 1), [128, 128, 128])
  assert.deepEqual(rellenoMultiplicado('#ffffff', '#000000', 0), [255, 255, 255])
})

// Ronda «después» (A y B): `maplibre-gl-worker.mjs` daba 404 en desarrollo
// (MapLibre 6 lo busca al lado de su archivo, y Vite lo junta en .vite/deps),
// y como el trabajador no avisa con `error`, la capa quedaba vacía para siempre.
test('el trabajador de MapLibre se pide a Vite (?worker&url) y se fija antes de crear el mapa', async () => {
  const capa = await leer('src/lib/capaNombresCalles.ts')
  assert.match(capa, /import\('maplibre-gl\/dist\/maplibre-gl-worker\.mjs\?worker&url'\)/)
  const fijar = capa.indexOf('setWorkerUrl(urlDelTrabajador)')
  const crear = capa.indexOf('gl = new Map(')
  assert.ok(fijar > 0 && crear > fijar, 'setWorkerUrl va antes de new Map')
})

test('plan B: si MapLibre no carga a tiempo, la capa se saca sola (sin depender de un «error»)', async () => {
  const capa = await leer('src/lib/capaNombresCalles.ts')
  assert.match(capa, /export const ESPERA_CARGA_NOMBRES_MS = 20_000/)
  assert.match(capa, /vigia = setTimeout\(quitar, ESPERA_CARGA_NOMBRES_MS\)/)
  assert.match(capa, /gl\.once\('load', \(\) => clearTimeout\(vigia\)\)/)
  assert.match(capa, /clearTimeout\(vigia\)\n\s+mapa\.off/)
})

test('en un worktree (node_modules enlazado) Vite puede servir el trabajador en desarrollo', async () => {
  const vite = await leer('vite.config.ts')
  assert.match(vite, /fs: \{ allow: carpetasQueSirveVite\(\) \}/)
  assert.match(vite, /searchForWorkspaceRoot\(process\.cwd\(\)\)/)
  assert.match(vite, /realpathSync\(resolve\(__dirname, 'node_modules'\)\)/)
})
