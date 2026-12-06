// Mide un juego de manzanas y lados: forma, vecinas, calles, lados y cómo
// los pinta la vista del hermano. Lo usan analizar.mjs (sobre lo de la base)
// y ajustar.mjs (para comparar antes y después con la misma vara).

import intersect from '@turf/intersect'
import area from '@turf/area'
import { featureCollection, polygon } from '@turf/helpers'
import {
  aXY, aLL, abrir, areaFirmada, centroide, perimetro, distSeg, distAnillo, dentro,
  autointersecciones, anguloInterior, rumbo180, difRumbo180, rayoSegmento, sub, add, mul,
  dot, len, dist, norm, cuantil, prom, r1, r2, caja, cajasSeTocan, Grilla,
} from './geo.mjs'

export const UMBRAL = {
  duplicado: 0.05, // m entre vértices seguidos
  segCorto: 1, // m
  agudo: 30, // grados de ángulo interior
  alineadoGiro: 8, // grados de giro en el vértice
  alineadoDesvio: 0.3, // m del vértice a la cuerda de sus vecinos
  casiRecto: 10, // grados de 90 para contar como esquina casi recta
  calleMax: 45, // m: más que esto no es una calle entre dos manzanas
  encimado: 0.5, // m² de superficie compartida para contarlo
  encimadoProf: 0.1, // m
  rendija: 0.1, // m: menos que esto se cuenta como pegadas
}

/** Prepara las manzanas: anillo métrico antihorario y el mapeo de índices. */
export function preparar(manzanasFC) {
  return manzanasFC.features.map((f) => {
    const ll = abrir(f.geometry.coordinates[0])
    let xy = ll.map(aXY)
    let inv = false
    if (areaFirmada(xy) < 0) { xy = xy.slice().reverse(); inv = true }
    return {
      id: f.id, p: f.properties, ll, xy, inv,
      bbox: caja(xy), area: Math.abs(areaFirmada(xy)),
      centro: aXY([Number(f.properties.lng), Number(f.properties.lat)]),
    }
  })
}

function formaDeManzana(m) {
  const pts = m.xy, n = pts.length
  const r = { n, duplicados: 0, segCortos: 0, agudos: 0, casiAlineados: 0, autoint: 0, casiRectas: 0, desvioRectas: [] }
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n]
    const l = dist(a, b)
    if (l < UMBRAL.duplicado) r.duplicados++
    else if (l < UMBRAL.segCorto) r.segCortos++
    const ang = anguloInterior(pts, i)
    if (ang < UMBRAL.agudo || ang > 360 - UMBRAL.agudo) r.agudos++
    const giro = Math.abs(180 - ang)
    const prev = pts[(i - 1 + n) % n], next = pts[(i + 1) % n]
    if (giro < UMBRAL.alineadoGiro && distSeg(pts[i], prev, next).d < UMBRAL.alineadoDesvio) r.casiAlineados++
    if (Math.abs(ang - 90) < UMBRAL.casiRecto && Math.abs(ang - 90) > 0.5) { r.casiRectas++; r.desvioRectas.push(Math.abs(ang - 90)) }
  }
  r.autoint = autointersecciones(pts)
  r.valido = r.autoint === 0 && m.area > 1
  return r
}

/** Superficie y profundidad de los encimados entre pares de manzanas. */
function encimados(ms) {
  const out = []
  for (let i = 0; i < ms.length; i++) {
    for (let j = i + 1; j < ms.length; j++) {
      const A = ms[i], B = ms[j]
      if (!cajasSeTocan(A.bbox, B.bbox)) continue
      let inter = null
      try {
        inter = intersect(featureCollection([polygon([[...A.ll, A.ll[0]]]), polygon([[...B.ll, B.ll[0]]])]))
      } catch { continue }
      if (!inter) continue
      const s = area(inter)
      if (s < UMBRAL.encimado) continue
      let prof = 0
      for (const p of A.xy) if (dentro(p, B.xy)) prof = Math.max(prof, distAnillo(p, B.xy))
      for (const p of B.xy) if (dentro(p, A.xy)) prof = Math.max(prof, distAnillo(p, A.xy))
      // Menos de 10 cm de profundidad no se ve ni con el zoom al máximo
      // (0,25 m por píxel); salvo que una esté dentro de la otra.
      if (prof < UMBRAL.encimadoProf && s < 0.2 * Math.min(A.area, B.area)) continue
      out.push({ a: A.id, b: B.id, m2: r1(s), profundidad_m: r2(prof) })
    }
  }
  return out
}

function grillaOsm(osm) {
  const g = new Grilla(60)
  for (const e of osm.elements) {
    if (!e.geometry) continue
    const pts = e.geometry.map((p) => aXY([p.lon, p.lat]))
    const nombre = e.tags.name || `#${e.id}`
    for (let i = 0; i < pts.length - 1; i++) g.agregarSeg(pts[i], pts[i + 1], { id: e.id, nombre, tipo: e.tags.highway })
  }
  return g
}

/**
 * Ancho de las calles: desde cada borde se tira un rayo hacia afuera cada
 * 4 m y se mide hasta el borde de enfrente de otra manzana.
 */
function calles(ms, osmG) {
  const g = new Grilla(50)
  ms.forEach((m, k) => m.xy.forEach((a, i) => g.agregarSeg(a, m.xy[(i + 1) % m.xy.length], { k, i })))
  const muestras = []
  ms.forEach((A, kA) => {
    const n = A.xy.length
    for (let i = 0; i < n; i++) {
      const a = A.xy[i], b = A.xy[(i + 1) % n]
      const L = dist(a, b)
      if (L < 6) continue
      const u = norm(sub(b, a))
      const nOut = [u[1], -u[0]]
      for (let s = 2; s <= L - 2; s += 4) {
        const p = add(a, mul(u, s))
        let mejor = null
        for (const seg of g.cerca(add(p, mul(nOut, UMBRAL.calleMax / 2)), UMBRAL.calleMax / 2 + 5)) {
          if (seg.dato.k === kA) continue
          const t = rayoSegmento(p, nOut, seg.a, seg.b)
          if (t != null && t <= UMBRAL.calleMax && (!mejor || t < mejor.t)) mejor = { t, seg }
        }
        if (!mejor) continue
        const B = ms[mejor.seg.dato.k]
        // Pegada (borde común) o encimada: el rayo arranca adentro de la otra.
        const pegada = dentro(add(p, mul(nOut, 0.05)), B.xy)
        const ang = difRumbo180(rumbo180(a, b), rumbo180(mejor.seg.a, mejor.seg.b))
        if (!pegada && ang > 20) continue // T o esquina: no es el borde de enfrente
        const ancho = pegada ? 0 : mejor.t
        const medio = add(p, mul(nOut, ancho / 2))
        let osmMejor = null
        if (osmG) {
          for (const o of osmG.cerca(medio, 20)) {
            if (difRumbo180(rumbo180(o.a, o.b), rumbo180(a, b)) > 20) continue
            const d = distSeg(medio, o.a, o.b).d
            if (d <= 20 && (!osmMejor || d < osmMejor.d)) osmMejor = { d, o }
          }
        }
        if (pegada && !(osmMejor && osmMejor.d <= 8)) continue // borde común sin calle: está bien
        muestras.push({
          a: A.id, ia: i, b: B.id, ib: pegada ? -1 : mejor.seg.dato.i, ancho, ang, pegada,
          calle: osmMejor ? osmMejor.o.dato.nombre : null,
          tipo: osmMejor ? osmMejor.o.dato.tipo : null,
          desvioOsm: osmMejor ? osmMejor.d : null,
          p, medio,
        })
      }
    }
  })
  return muestras
}

/** Frentes de la misma calle que, cruzando la esquina, no siguen la misma línea. */
function escalones(ms) {
  const segs = []
  ms.forEach((m, k) => {
    const n = m.xy.length
    for (let i = 0; i < n; i++) {
      const a = m.xy[i], b = m.xy[(i + 1) % n]
      const L = dist(a, b)
      if (L < 15) continue
      const u = norm(sub(b, a))
      segs.push({ k, i, a, b, u, nOut: [u[1], -u[0]], L })
    }
  })
  const g = new Grilla(60)
  segs.forEach((s, idx) => { g.agregarSeg(s.a, s.b, idx) })
  const out = []
  segs.forEach((s, idx) => {
    for (const fin of [s.a, s.b]) {
      const dir = fin === s.b ? s.u : mul(s.u, -1)
      for (const c of g.cerca(add(fin, mul(dir, 22)), 30)) {
        const t = segs[c.dato]
        if (c.dato <= idx || t.k === s.k) continue
        if (dot(t.nOut, s.nOut) < Math.cos((6 * Math.PI) / 180)) continue
        // El extremo de t más cercano a `fin`, hacia adelante.
        const F = dist(t.a, fin) < dist(t.b, fin) ? t.a : t.b
        const ade = dot(sub(F, fin), dir)
        if (ade < 5 || ade > 40) continue
        const lat = Math.abs(dot(sub(F, s.a), s.nOut))
        if (lat > 6) continue
        out.push({ a: ms[s.k].id, ia: s.i, b: ms[t.k].id, ib: t.i, lateral_m: lat, cruce_m: ade })
      }
    }
  })
  // Un mismo par puede aparecer dos veces (desde cada punta): quedarse con uno.
  const vistos = new Set()
  return out.filter((e) => { const k = [e.a, e.ia, e.b, e.ib].join('|'); if (vistos.has(k)) return false; vistos.add(k); return true })
}

/** Réplica exacta de haciaAdentro() de PredicacionPage.tsx (en [lat, lng]). */
export function haciaAdentro(punto, centro) {
  const d = Math.hypot(
    (centro[1] - punto[1]) * Math.cos((punto[0] * Math.PI) / 180) * 111320,
    (centro[0] - punto[0]) * 110540,
  )
  const k = d ? Math.min(9 / d, 0.35) : 0
  return [punto[0] + (centro[0] - punto[0]) * k, punto[1] + (centro[1] - punto[1]) * k]
}

function lados(ms, ladosFC) {
  const porM = new Map()
  for (const f of ladosFC.features) {
    if (!porM.has(f.properties.manzana_id)) porM.set(f.properties.manzana_id, [])
    porM.get(f.properties.manzana_id).push(f)
  }
  const res = new Map()
  for (const m of ms) {
    const ls = (porM.get(m.id) || []).sort((a, b) => a.properties.orden - b.properties.orden)
    const per = perimetro(m.xy)
    let largo = 0, conInteriores = 0, fueraDelBorde = 0, envuelvenEsquina = 0, cortadosEnRecta = 0
    const usoSeg = new Map()
    let pisados = 0
    const pintado = []
    const centroLL = [Number(m.p.lat), Number(m.p.lng)]
    const n = m.xy.length
    const idx = new Map(m.xy.map((p, i) => [p[0].toFixed(3) + ',' + p[1].toFixed(3), i]))
    for (const f of ls) {
      const c = f.geometry.coordinates
      const xy = c.map(aXY)
      for (let i = 1; i < xy.length; i++) largo += dist(xy[i - 1], xy[i])
      if (xy.length > 2) conInteriores++
      if (xy.some((p) => distAnillo(p, m.xy) > 0.2)) fueraDelBorde++
      // Segmentos del anillo que usa: si dos lados usan el mismo, se pisan.
      for (let i = 1; i < xy.length; i++) {
        const ia = idx.get(xy[i - 1][0].toFixed(3) + ',' + xy[i - 1][1].toFixed(3))
        const ib = idx.get(xy[i][0].toFixed(3) + ',' + xy[i][1].toFixed(3))
        if (ia == null || ib == null) continue
        const k = Math.min(ia, ib) + '-' + Math.max(ia, ib)
        if (usoSeg.has(k)) pisados++
        usoSeg.set(k, f.id)
      }
      const r0 = rumbo180(xy[0], xy[1]), r1_ = rumbo180(xy[xy.length - 2], xy[xy.length - 1])
      if (difRumbo180(r0, r1_) > 35) envuelvenEsquina++
      // ¿Termina en medio de una recta? (vértice del anillo con giro < 10°)
      for (const extremo of [xy[0], xy[xy.length - 1]]) {
        const i = idx.get(extremo[0].toFixed(3) + ',' + extremo[1].toFixed(3))
        if (i == null) continue
        if (Math.abs(180 - anguloInterior(m.xy, i)) < 10) cortadosEnRecta++
      }
      // Cómo se pinta: corrido hacia el centro guardado de la manzana.
      const dib = c.map(([x, y]) => haciaAdentro([y, x], centroLL)).map(([la, ln]) => aXY([ln, la]))
      const u = norm(sub(xy[xy.length - 1], xy[0]))
      let nIn = [-u[1], u[0]]
      // Hacia adentro de la manzana: el lado de la cuerda donde está el centroide.
      if (dot(sub(centroide(m.xy), xy[0]), nIn) < 0) nIn = mul(nIn, -1)
      const ins = xy.map((p, i) => dot(sub(dib[i], p), nIn))
      const L = dist(xy[0], xy[xy.length - 1]) || 1
      let quiebre = 0
      for (let i = 1; i < xy.length - 1; i++) {
        const t = dot(sub(xy[i], xy[0]), u) / L
        quiebre = Math.max(quiebre, Math.abs(ins[i] - (ins[0] + (ins[ins.length - 1] - ins[0]) * t)))
      }
      pintado.push({
        id: f.id, insetMin: Math.min(...ins), insetMax: Math.max(...ins),
        inclinacion: Math.abs(ins[0] - ins[ins.length - 1]), quiebre,
        tope35: c.some(([x, y]) => {
          const p = [y, x]
          const d = Math.hypot((centroLL[1] - p[1]) * Math.cos((p[0] * Math.PI) / 180) * 111320, (centroLL[0] - p[0]) * 110540)
          return d && 9 / d > 0.35
        }),
      })
    }
    res.set(m.id, {
      cantidad: ls.length, cobertura: per ? largo / per : 0, conInteriores, fueraDelBorde,
      pisados, envuelvenEsquina, cortadosEnRecta, pintado,
      centroFuera: !dentro(m.centro, m.xy),
      centroDesvio: dist(m.centro, centroide(m.xy)),
    })
  }
  return res
}

/** Mide todo y devuelve un resumen por manzana y por territorio. */
export function medir({ manzanasFC, ladosFC, osm, territorios, eventos }) {
  const ms = preparar(manzanasFC)
  const forma = new Map(ms.map((m) => [m.id, formaDeManzana(m)]))
  const enc = encimados(ms)
  const osmG = osm ? grillaOsm(osm) : null
  const mu = calles(ms, osmG)
  const esc = escalones(ms)
  const la = lados(ms, ladosFC)

  // Ancho típico de cada calle (por nombre de OSM).
  const porCalle = new Map()
  for (const s of mu) if (s.calle) { if (!porCalle.has(s.calle)) porCalle.set(s.calle, []); porCalle.get(s.calle).push(s.ancho) }
  const anchoCalle = new Map([...porCalle].map(([k, v]) => [k, { mediana: cuantil(v, 0.5), p10: cuantil(v, 0.1), p90: cuantil(v, 0.9), n: v.length }]))

  // Pares enfrentados: ancho medio, variación a lo largo y contra la calle.
  const pares = new Map()
  for (const s of mu) {
    const k = [s.a, s.ia, s.b, s.ib].join('|')
    if (!pares.has(k)) pares.set(k, { a: s.a, ia: s.ia, b: s.b, ib: s.ib, calle: s.calle, anchos: [], desvios: [] })
    const p = pares.get(k)
    p.anchos.push(s.ancho)
    if (s.desvioOsm != null) p.desvios.push(s.desvioOsm)
  }
  for (const s of mu) {
    const p = pares.get([s.a, s.ia, s.b, s.ib].join('|'))
    ;(p.medios ??= []).push(s.medio)
  }
  for (const p of pares.values()) {
    p.medio = prom(p.anchos)
    p.conico = Math.max(...p.anchos) - Math.min(...p.anchos)
    p.desvioOsm = p.desvios.length && p.medio >= 5 && p.medio <= 25 ? prom(p.desvios) : null
    // Manzanas dibujadas hasta el eje de la calle: cuánto se aparta ese
    // borde común del eje de OSM.
    p.desvioEje = p.ib === -1 && p.desvios.length ? prom(p.desvios) : null
    p.centro = [prom(p.medios.map((q) => q[0])), prom(p.medios.map((q) => q[1]))]
    const A = ms.find((m) => m.id === p.a)
    p.rumbo = rumbo180(A.xy[p.ia], A.xy[(p.ia + 1) % A.xy.length])
    p.calleTapada = p.ib === -1 // pegadas sobre una calle de OSM
    p.rendija = !p.calleTapada && p.medio < 3
    p.pegadaSinCalle = p.rendija && p.medio < UMBRAL.rendija
    if (p.pegadaSinCalle) p.rendija = false
  }
  // Ancho de la misma calle en las cuadras de al lado (hasta 160 m, mismo
  // nombre, misma dirección y sobre la misma línea).
  const lista = [...pares.values()].filter((p) => !p.calleTapada && !p.rendija && !p.pegadaSinCalle && p.calle)
  for (const p of lista) {
    const vec = lista.filter((q) => q !== p && q.calle === p.calle && dist(q.centro, p.centro) < 160 &&
      difRumbo180(q.rumbo, p.rumbo) < 10 &&
      Math.abs(dot(sub(q.centro, p.centro), [-Math.sin((p.rumbo * Math.PI) / 180), Math.cos((p.rumbo * Math.PI) / 180)])) < 8)
    p.vecinos = vec.length
    p.contraCalle = vec.length >= 2 ? p.medio - cuantil(vec.map((q) => q.medio), 0.5) : null
  }

  const terrDe = new Map(ms.map((m) => [m.id, m.p.territory_id]))
  const nombre = new Map((territorios || []).map((t) => [t.id, t.name]))
  const evLado = new Map()
  for (const e of eventos || []) evLado.set(e.lado_id, (evLado.get(e.lado_id) || 0) + 1)
  const ladosConMarca = new Set((eventos || []).map((e) => e.lado_id))

  const porT = new Map()
  const T = (id) => {
    if (!porT.has(id)) porT.set(id, {
      territorio: nombre.get(id) || id, territory_id: id, manzanas: 0, vertices: 0, lados: 0,
      duplicados: 0, segCortos: 0, agudos: 0, casiAlineados: 0, autoint: 0, invalidas: 0,
      casiRectas: 0, desvioRectas: [], encimados: 0, encimadoM2: 0, encimadoProfMax: 0,
      anchos: [], conicos: 0, contraCalle2m: 0, desvioOsm: [], escalones1m: 0, escalonesMax: 0,
      ladosFuera: 0, ladosPisados: 0, ladosEnvuelven: 0, ladosCortadosEnRecta: 0, coberturaLados: [],
      ladosConInteriores: 0, pintadoInset: [], pintadoInclinados: 0, pintadoQuebrados: 0, pintadoTope: 0,
      centroFuera: 0, ladosConMarca: 0, eventos: 0, callesTapadas: 0, rendijas: 0, desvioEje: [],
    })
    return porT.get(id)
  }
  for (const m of ms) {
    const t = T(m.p.territory_id), f = forma.get(m.id), l = la.get(m.id)
    t.manzanas++; t.vertices += f.n
    for (const k of ['duplicados', 'segCortos', 'agudos', 'casiAlineados', 'autoint', 'casiRectas']) t[k] += f[k]
    if (!f.valido) t.invalidas++
    t.desvioRectas.push(...f.desvioRectas)
    t.lados += l.cantidad; t.ladosFuera += l.fueraDelBorde; t.ladosPisados += l.pisados
    t.ladosEnvuelven += l.envuelvenEsquina; t.ladosCortadosEnRecta += l.cortadosEnRecta
    t.coberturaLados.push(l.cobertura); t.ladosConInteriores += l.conInteriores
    if (l.centroFuera) t.centroFuera++
    for (const p of l.pintado) {
      t.pintadoInset.push(p.insetMin, p.insetMax)
      if (p.inclinacion > 2) t.pintadoInclinados++
      if (p.quiebre > 1) t.pintadoQuebrados++
      if (p.tope35) t.pintadoTope++
      if (ladosConMarca.has(p.id)) { t.ladosConMarca++; t.eventos += evLado.get(p.id) }
    }
  }
  for (const e of enc) {
    for (const id of new Set([terrDe.get(e.a), terrDe.get(e.b)])) {
      const t = T(id); t.encimados++; t.encimadoM2 += e.m2; t.encimadoProfMax = Math.max(t.encimadoProfMax, e.profundidad_m)
    }
  }
  for (const p of pares.values()) {
    const t = T(terrDe.get(p.a))
    if (p.calleTapada) { t.callesTapadas++; if (p.desvioEje != null) t.desvioEje.push(p.desvioEje); continue }
    if (p.rendija) { t.rendijas++; continue }
    if (p.pegadaSinCalle) continue
    t.anchos.push(p.medio)
    if (p.conico > 1.5) t.conicos++
    if (p.contraCalle != null && Math.abs(p.contraCalle) > 2) t.contraCalle2m++
    if (p.desvioOsm != null) t.desvioOsm.push(p.desvioOsm)
  }
  for (const e of esc) {
    const t = T(terrDe.get(e.a))
    if (e.lateral_m > 1) t.escalones1m++
    t.escalonesMax = Math.max(t.escalonesMax, e.lateral_m)
  }

  const territoriosRes = [...porT.values()].map((t) => ({
    territorio: t.territorio, territory_id: t.territory_id, manzanas: t.manzanas, vertices: t.vertices, lados: t.lados,
    duplicados: t.duplicados, seg_menos_1m: t.segCortos, picos_agudos: t.agudos, casi_alineados: t.casiAlineados,
    autointersecciones: t.autoint, invalidas: t.invalidas,
    esquinas_casi_rectas: t.casiRectas, desvio_esquina_med: r1(cuantil(t.desvioRectas, 0.5)),
    encimados: t.encimados, encimado_m2: r1(t.encimadoM2), encimado_prof_max_m: r2(t.encimadoProfMax),
    ancho_calle_med: r1(cuantil(t.anchos, 0.5)), ancho_calle_p10: r1(cuantil(t.anchos, 0.1)), ancho_calle_p90: r1(cuantil(t.anchos, 0.9)),
    calles_tapadas: t.callesTapadas, eje_desvio_med_m: r1(cuantil(t.desvioEje, 0.5)), eje_desvio_p90_m: r1(cuantil(t.desvioEje, 0.9)), rendijas_menos_3m: t.rendijas, frentes_conicos_1_5m: t.conicos, frentes_distintos_a_la_cuadra_vecina_2m: t.contraCalle2m,
    desvio_osm_med_m: r1(cuantil(t.desvioOsm, 0.5)), desvio_osm_p90_m: r1(cuantil(t.desvioOsm, 0.9)),
    escalones_1m: t.escalones1m, escalon_max_m: r2(t.escalonesMax),
    lados_fuera_del_borde: t.ladosFuera, lados_pisados: t.ladosPisados, lados_doblan_esquina: t.ladosEnvuelven,
    lados_cortados_en_recta: t.ladosCortadosEnRecta, cobertura_lados_med: r2(cuantil(t.coberturaLados, 0.5)),
    lados_con_vertices_interiores: t.ladosConInteriores,
    pintado_inset_min_m: r1(Math.min(...t.pintadoInset)), pintado_inset_max_m: r1(Math.max(...t.pintadoInset)),
    pintado_lados_inclinados_2m: t.pintadoInclinados, pintado_lados_quebrados_1m: t.pintadoQuebrados,
    pintado_lados_tope_35: t.pintadoTope, centro_guardado_fuera: t.centroFuera,
    lados_con_marca: t.ladosConMarca, eventos: t.eventos,
  })).sort((a, b) => Number(a.territorio) - Number(b.territorio) || String(a.territorio).localeCompare(String(b.territorio)))

  return {
    ms, forma, encimados: enc, muestras: mu, pares: [...pares.values()], anchoCalle, escalones: esc, lados: la,
    territorios: territoriosRes,
  }
}
