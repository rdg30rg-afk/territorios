// Arma docs/mapas-hermano-2026-12/tablero-datos.js para comparar-ajuste.html.
//
//   node scripts/ajuste-manzanas/tablero.mjs
//
// Va como <script> y no como fetch de un .json para que el tablero se pueda
// abrir con doble clic (file://), sin servidor.

import fs from 'node:fs'
import path from 'node:path'
import intersect from '@turf/intersect'
import { featureCollection, polygon } from '@turf/helpers'
import { medir } from './medir.mjs'
import { aLL, r1, r2 } from './geo.mjs'

const RAIZ = path.resolve(import.meta.dirname, '../../docs/mapas-hermano-2026-12')
const DIR = path.join(RAIZ, 'datos')
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'))

const mA = leer('manzanas.geojson'), lA = leer('lados.geojson')
const mD = leer('ajustado/manzanas.geojson'), lD = leer('ajustado/lados.geojson')
const territorios = leer('territorios.json').territorios
const eventos = leer('cobertura-eventos.json').eventos
const osm = leer('osm-calles.json')
const cambios = leer('ajustado/cambios.json')

const antes = medir({ manzanasFC: mA, ladosFC: lA, osm, territorios, eventos })
const despues = medir({ manzanasFC: mD, ladosFC: lD, osm, territorios, eventos })

const ll = (xy) => { const [x, y] = aLL(xy); return [Number(y.toFixed(6)), Number(x.toFixed(6))] }
const anillo = (g) => g.coordinates[0].slice(0, -1).map(([x, y]) => [y, x])
const linea = (g) => g.coordinates.map(([x, y]) => [y, x])

const conMarca = new Set(eventos.map((e) => e.lado_id))
const terrDe = new Map(mA.features.map((f) => [f.id, f.properties.territory_id]))
const adjM = new Map(mD.features.map((f) => [f.id, f]))
const adjL = new Map(lD.features.map((f) => [f.id, f]))
const cambio = new Map(cambios.manzanas.map((c) => [c.id, c]))

const manzanas = mA.features.map((f) => {
  const d = adjM.get(f.id), c = cambio.get(f.id)
  return {
    id: f.id, t: f.properties.territory_id, letra: f.properties.label,
    a: anillo(f.geometry), d: anillo(d.geometry),
    ca: [Number(f.properties.lat), Number(f.properties.lng)], cd: [d.properties.lat, d.properties.lng],
    c: { va: c.vertices_antes, vd: c.vertices_despues, max: c.mov_max_m, prom: c.mov_prom_m, q: c.quitados, man: c.manual, rev: c.revertida, area: c.area_cambio_pct },
  }
})
const lados = lA.features.map((f) => ({
  id: f.id, m: f.properties.manzana_id, o: f.properties.orden,
  a: linea(f.geometry), d: linea(adjL.get(f.id).geometry), marca: conMarca.has(f.id),
}))

function encimadosGeo(med, fc) {
  const g = new Map(fc.features.map((f) => [f.id, f.geometry]))
  return med.encimados.map((e) => {
    let poly = null
    try {
      const i = intersect(featureCollection([polygon(g.get(e.a).coordinates), polygon(g.get(e.b).coordinates)]))
      const cs = i.geometry.type === 'Polygon' ? [i.geometry.coordinates] : i.geometry.coordinates
      poly = cs.map((p) => p[0].map(([x, y]) => [Number(y.toFixed(6)), Number(x.toFixed(6))]))
    } catch { /* sin geometría */ }
    return { t: [...new Set([terrDe.get(e.a), terrDe.get(e.b)])], m2: e.m2, prof: e.profundidad_m, poly }
  })
}
const pares = (med) => med.pares.map((p) => ({
  t: terrDe.get(p.a), c: ll(p.centro),
  tipo: p.calleTapada ? 'tapada' : p.rendija ? 'rendija' : p.pegadaSinCalle ? null : (p.contraCalle != null && Math.abs(p.contraCalle) > 2) ? 'distinta' : null,
  ancho: r1(p.medio), dif: r1(p.contraCalle), calle: p.calle,
})).filter((p) => p.tipo)

const nombre = new Map(territorios.map((t) => [t.id, t.name]))
const resumen = cambios.territorios.map((t) => ({ ...t, nombre: nombre.get(t.territory_id) }))

// Calles de OSM, solo geometría y nombre, a 5 decimales (~1 m).
const calles = osm.elements.filter((e) => e.geometry).map((e) => ({
  n: e.tags.name || '', h: e.tags.highway,
  g: e.geometry.map((p) => [Number(p.lat.toFixed(5)), Number(p.lon.toFixed(5))]),
}))

const datos = {
  generado: new Date().toISOString(),
  fuente: { manzanas: mA.metadata, lados: lA.metadata, osm: osm.osm3s?.timestamp_osm_base },
  parametros: cambios.global.parametros,
  global: cambios.global,
  territorios: resumen,
  manzanas, lados,
  problemas: {
    antes: { encimados: encimadosGeo(antes, mA), pares: pares(antes) },
    despues: { encimados: encimadosGeo(despues, mD), pares: pares(despues) },
  },
  calles,
}
const js = 'window.DATOS = ' + JSON.stringify(datos) + ';\n'
fs.writeFileSync(path.join(RAIZ, 'tablero-datos.js'), js)
console.log('tablero-datos.js', (js.length / 1e6).toFixed(2), 'MB', manzanas.length, 'manzanas', lados.length, 'lados')
