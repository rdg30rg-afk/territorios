// Diagnóstico de los dibujos de manzanas y lados, sin tocar nada.
//
//   node scripts/ajuste-manzanas/analizar.mjs [carpeta-de-datos]
//
// Lee manzanas.geojson, lados.geojson, territorios.json, cobertura-eventos.json
// y osm-calles.json de docs/mapas-hermano-2026-12/datos/ (la copia de solo
// lectura de la base) y escribe analisis.json en la misma carpeta.

import fs from 'node:fs'
import path from 'node:path'
import { medir } from './medir.mjs'
import { cuantil, prom, r1, r2 } from './geo.mjs'

const DIR = process.argv[2] || path.resolve(import.meta.dirname, '../../docs/mapas-hermano-2026-12/datos')
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'))

const manzanasFC = leer('manzanas.geojson')
const ladosFC = leer('lados.geojson')
const territorios = leer('territorios.json').territorios
const eventos = leer('cobertura-eventos.json').eventos
const osm = fs.existsSync(path.join(DIR, 'osm-calles.json')) ? leer('osm-calles.json') : null

const r = medir({ manzanasFC, ladosFC, osm, territorios, eventos })
const T = r.territorios
const suma = (k) => T.reduce((a, t) => a + (t[k] || 0), 0)

const pintado = [...r.lados.values()].flatMap((l) => l.pintado)
const calleP = r.pares.filter((p) => !p.calleTapada && !p.rendija && !p.pegadaSinCalle)
const anchos = calleP.map((p) => p.medio)
const global = {
  manzanas: r.ms.length,
  lados: pintado.length,
  vertices: suma('vertices'),
  duplicados: suma('duplicados'),
  seg_menos_1m: suma('seg_menos_1m'),
  picos_agudos: suma('picos_agudos'),
  casi_alineados: suma('casi_alineados'),
  autointersecciones: suma('autointersecciones'),
  invalidas: suma('invalidas'),
  esquinas_casi_rectas: suma('esquinas_casi_rectas'),
  desvio_esquina_mediana: r1(cuantil([...r.forma.values()].flatMap((f) => f.desvioRectas), 0.5)),
  encimados: r.encimados.length,
  encimado_m2_total: r1(r.encimados.reduce((a, e) => a + e.m2, 0)),
  encimado_prof_mediana: r2(cuantil(r.encimados.map((e) => e.profundidad_m), 0.5)),
  encimado_prof_max: r2(Math.max(0, ...r.encimados.map((e) => e.profundidad_m))),
  pares_enfrentados: r.pares.length,
  pares_calle_tapada: r.pares.filter((p) => p.calleTapada).length,
  eje_desvio_p50_p90: [0.5, 0.9].map((q) => r1(cuantil(r.pares.filter((p) => p.desvioEje != null).map((p) => p.desvioEje), q))),
  eje_desvio_mas_3m: r.pares.filter((p) => p.desvioEje != null && p.desvioEje > 3).length,
  pares_rendija_menos_3m: r.pares.filter((p) => p.rendija).length,
  pares_calle: calleP.length,
  ancho_calle_p10_p50_p90: [cuantil(anchos, 0.1), cuantil(anchos, 0.5), cuantil(anchos, 0.9)].map(r1),
  frentes_conicos_1_5m: calleP.filter((p) => p.conico > 1.5).length,
  frentes_conicos_3m: calleP.filter((p) => p.conico > 3).length,
  frentes_comparables_con_cuadra_vecina: calleP.filter((p) => p.contraCalle != null).length,
  frentes_distintos_a_la_cuadra_vecina_1m: calleP.filter((p) => p.contraCalle != null && Math.abs(p.contraCalle) > 1).length,
  frentes_distintos_a_la_cuadra_vecina_2m: calleP.filter((p) => p.contraCalle != null && Math.abs(p.contraCalle) > 2).length,
  frentes_distintos_a_la_cuadra_vecina_4m: calleP.filter((p) => p.contraCalle != null && Math.abs(p.contraCalle) > 4).length,
  frentes_con_calle_osm_5a25m: calleP.filter((p) => p.desvioOsm != null).length,
  desvio_osm_p50_p90: [cuantil(r.pares.filter((p) => p.desvioOsm != null).map((p) => p.desvioOsm), 0.5), cuantil(r.pares.filter((p) => p.desvioOsm != null).map((p) => p.desvioOsm), 0.9)].map(r1),
  escalones_medidos: r.escalones.length,
  escalones_1m: r.escalones.filter((e) => e.lateral_m > 1).length,
  escalones_0_3m: r.escalones.filter((e) => e.lateral_m > 0.3).length,
  escalon_mediana: r2(cuantil(r.escalones.map((e) => e.lateral_m), 0.5)),
  lados_fuera_del_borde: suma('lados_fuera_del_borde'),
  lados_pisados: suma('lados_pisados'),
  lados_doblan_esquina: suma('lados_doblan_esquina'),
  lados_cortados_en_recta: suma('lados_cortados_en_recta'),
  cobertura_lados_mediana: r2(cuantil([...r.lados.values()].map((l) => l.cobertura), 0.5)),
  manzanas_con_cobertura_lados_menor_90: [...r.lados.values()].filter((l) => l.cobertura < 0.9).length,
  lados_con_vertices_interiores: suma('lados_con_vertices_interiores'),
  pintado_inset_p10_p50_p90: [0.1, 0.5, 0.9].map((q) => r1(cuantil(pintado.flatMap((p) => [p.insetMin, p.insetMax]), q))),
  pintado_inclinados_2m: pintado.filter((p) => p.inclinacion > 2).length,
  pintado_quebrados_1m: pintado.filter((p) => p.quiebre > 1).length,
  pintado_quebrados_2m: pintado.filter((p) => p.quiebre > 2).length,
  pintado_tope_35: pintado.filter((p) => p.tope35).length,
  centro_guardado_fuera: suma('centro_guardado_fuera'),
  centro_desvio_p90: r1(cuantil([...r.lados.values()].map((l) => l.centroDesvio), 0.9)),
  lados_con_marca: suma('lados_con_marca'),
  eventos_en_lados_vigentes: suma('eventos'),
  eventos_totales: eventos.length,
}

// Calles con el ancho más disparejo.
const callesDisparejas = [...new Set(calleP.map((p) => p.calle).filter(Boolean))].map((c) => [c, (() => { const v = calleP.filter((p) => p.calle === c).flatMap((p) => p.anchos); return { n: v.length, mediana: cuantil(v, 0.5), p10: cuantil(v, 0.1), p90: cuantil(v, 0.9) } })()]).filter(([, c]) => c.n >= 12)
  .map(([nombre, c]) => ({ calle: nombre, muestras: c.n, mediana: r1(c.mediana), p10: r1(c.p10), p90: r1(c.p90), rango_p10_p90: r1(c.p90 - c.p10) }))
  .sort((a, b) => b.rango_p10_p90 - a.rango_p10_p90)

const salida = {
  generado: new Date().toISOString(),
  datos: { manzanas: manzanasFC.metadata, lados: ladosFC.metadata, osm: osm?.osm3s?.timestamp_osm_base },
  global,
  territorios: T,
  calles_disparejas: callesDisparejas.slice(0, 30),
  encimados: r.encimados.sort((a, b) => b.m2 - a.m2),
  calles_tapadas: r.pares.filter((p) => p.calleTapada).map((p) => ({ a: p.a, ia: p.ia, calle: p.calle, muestras: p.anchos.length })),
  rendijas: r.pares.filter((p) => p.rendija).map((p) => ({ a: p.a, b: p.b, ancho_m: r2(p.medio), calle: p.calle })),
  frentes_distintos: calleP.filter((p) => p.contraCalle != null && Math.abs(p.contraCalle) > 2).map((p) => ({ a: p.a, ia: p.ia, b: p.b, ib: p.ib, calle: p.calle, ancho_m: r1(p.medio), contra_vecinas_m: r1(p.contraCalle), conico_m: r1(p.conico) })),
  escalones: r.escalones.filter((e) => e.lateral_m > 1).sort((a, b) => b.lateral_m - a.lateral_m).map((e) => ({ ...e, lateral_m: r2(e.lateral_m), cruce_m: r1(e.cruce_m) })),
}
fs.writeFileSync(path.join(DIR, 'analisis.json'), JSON.stringify(salida, null, 1))
console.log(JSON.stringify(global, null, 1))
console.log('calles más disparejas:', callesDisparejas.slice(0, 8).map((c) => `${c.calle} ${c.p10}-${c.p90} (med ${c.mediana}, n ${c.muestras})`).join(' | '))
