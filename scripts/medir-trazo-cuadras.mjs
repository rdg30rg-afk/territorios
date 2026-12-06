// Mide cómo quedan dibujadas las cuadras: el pintado viejo («hacia el centro»)
// contra el nuevo (paralela hacia adentro, src/lib/trazoCuadra.ts).
//
//   node --experimental-strip-types scripts/medir-trazo-cuadras.mjs [carpeta-de-datos] [--json salida.json]
//
// Lee manzanas.geojson y lados.geojson de la copia de solo lectura de la base
// (docs/mapas-hermano-2026-12/datos/ por defecto). No escribe nada en la base.
//
// Para las dos maneras se usa la misma vara (medirTrazo): la separación es la
// distancia de cada punto del trazo, cada 0,5 m, a la cuadra real.
//   inclinada: las dos puntas difieren en más de 2 m;
//   quebrada:  se aparta más de 1 m del recto entre las puntas;
//   afuera:    algún punto cae fuera de su propia manzana (más de 5 cm).

import fs from 'node:fs'
import path from 'node:path'
import { trazoCuadra, corridaDeManzana, medirTrazo, CORRIDA_MAX_M } from '../src/lib/trazoCuadra.ts'

const args = process.argv.slice(2)
const json = args.includes('--json') ? args[args.indexOf('--json') + 1] : null
const DIR = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') ||
  path.resolve(import.meta.dirname, '../docs/mapas-hermano-2026-12/datos')
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'))

const manzanas = leer('manzanas.geojson').features
const lados = leer('lados.geojson').features
const ladosDe = new Map()
for (const f of lados) {
  const k = f.properties.manzana_id
  if (!ladosDe.has(k)) ladosDe.set(k, [])
  ladosDe.get(k).push(f)
}

// Réplica exacta del pintado viejo (PredicacionPage.tsx, haciaAdentro).
function haciaAdentro(punto, centro) {
  const d = Math.hypot(
    (centro[1] - punto[1]) * Math.cos((punto[0] * Math.PI) / 180) * 111320,
    (centro[0] - punto[0]) * 110540,
  )
  const k = d ? Math.min(9 / d, 0.35) : 0
  return [punto[0] + (centro[0] - punto[0]) * k, punto[1] + (centro[1] - punto[1]) * k]
}

const ll = (c) => [c[1], c[0]]
const cuantil = (v, q) => {
  if (!v.length) return null
  const s = [...v].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))]
}
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100)

const viejo = { inclinadas: 0, quebradas1: 0, quebradas2: 0, afuera: 0, sep: [], variacion: [] }
const nuevo = { inclinadas: 0, quebradas1: 0, quebradas2: 0, afuera: 0, sep: [], variacion: [], achicadas: 0, sobreElBorde: 0, uniformes: 0, corridas: [] }
let total = 0
const peores = []
// Esquinas: dos cuadras de la misma manzana que comparten un extremo (T3).
const esquinas = []
const KX = Math.cos((31.54 * Math.PI) / 180) * 111320, KY = 110540
const metros = (a, b) => Math.hypot((a[1] - b[1]) * KX, (a[0] - b[0]) * KY)
const t0 = performance.now()
for (const mz of manzanas) {
  const anillo = mz.geometry.coordinates[0].map(ll)
  const centro = [Number(mz.properties.lat), Number(mz.properties.lng)]
  const corrida = corridaDeManzana(anillo)
  const dibujadas = []
  for (const f of ladosDe.get(mz.id) || []) {
    total++
    const lado = f.geometry.coordinates.map(ll)
    for (const [que, acc, linea] of [
      ['viejo', viejo, lado.map((p) => haciaAdentro(p, centro))],
      ['nuevo', nuevo, null],
    ]) {
      let dibujo = linea
      if (que === 'nuevo') {
        const t = trazoCuadra(anillo, lado, corrida)
        dibujo = t.linea
        dibujadas.push({ lado, linea: t.linea })
        acc.corridas.push(t.metros)
        if (t.metros === 0) acc.sobreElBorde++
        else if (t.metros < corrida - 1e-9) acc.achicadas++
      }
      const m = medirTrazo(anillo, lado, dibujo)
      if (m.inclinacion > 2) acc.inclinadas++
      if (m.quiebre > 1) acc.quebradas1++
      if (m.quiebre > 2) acc.quebradas2++
      if (m.afuera > 0.05) acc.afuera++
      if (m.separaciones.length) {
        acc.sep.push(...m.separaciones)
        const v = Math.max(...m.separaciones) - Math.min(...m.separaciones)
        acc.variacion.push(v)
        if (que === 'nuevo' && v <= 0.2 + 1e-9) acc.uniformes++
      }
      if (que === 'nuevo' && (m.quiebre > 1 || m.inclinacion > 2 || m.afuera > 0.05)) {
        peores.push({ t: mz.properties.territorio, mz: mz.properties.label, orden: f.properties.orden, largo: f.properties.largo_m,
          inclinacion: r2(m.inclinacion), quiebre: r2(m.quiebre), afuera: r2(m.afuera) })
      }
    }
  }
  for (const a of dibujadas) for (const b of dibujadas) {
    if (a !== b && metros(a.lado.at(-1), b.lado[0]) < 0.2) esquinas.push(metros(a.linea.at(-1), b.linea[0]))
  }
}
const ms = performance.now() - t0

const fila = (nombre, a) => ({
  pintado: nombre,
  inclinadas: a.inclinadas,
  quebradas_1m: a.quebradas1,
  quebradas_2m: a.quebradas2,
  afuera: a.afuera,
  separacion_p10: r2(cuantil(a.sep, 0.1)),
  separacion_p50: r2(cuantil(a.sep, 0.5)),
  separacion_p90: r2(cuantil(a.sep, 0.9)),
  variacion_en_la_cuadra_p50: r2(cuantil(a.variacion, 0.5)),
  variacion_en_la_cuadra_p90: r2(cuantil(a.variacion, 0.9)),
})
const res = {
  datos: DIR,
  manzanas: manzanas.length,
  cuadras: total,
  corrida_max_m: CORRIDA_MAX_M,
  viejo: fila('hacia el centro (9 m, tope 35 %)', viejo),
  nuevo: {
    ...fila('paralela hacia adentro', nuevo),
    uniformes_0_2m: nuevo.uniformes,
    achicadas: nuevo.achicadas,
    sobre_el_borde: nuevo.sobreElBorde,
    corrida_p10: r2(cuantil(nuevo.corridas, 0.1)),
    corrida_p50: r2(cuantil(nuevo.corridas, 0.5)),
    corrida_min: r2(Math.min(...nuevo.corridas)),
    esquinas: esquinas.length,
    esquinas_hueco_p50: r2(cuantil(esquinas, 0.5)),
    esquinas_hueco_p90: r2(cuantil(esquinas, 0.9)),
    esquinas_hueco_mas_de_0_5m: esquinas.filter((x) => x > 0.5).length,
    esquinas_hueco_mas_de_2m: esquinas.filter((x) => x > 2).length,
  },
  peores_nuevo: peores.sort((a, b) => b.quiebre - a.quiebre).slice(0, 20),
  ms_total: Math.round(ms),
}
console.log(JSON.stringify(res, null, 2))
if (json) fs.writeFileSync(json, JSON.stringify(res, null, 2) + '\n')
