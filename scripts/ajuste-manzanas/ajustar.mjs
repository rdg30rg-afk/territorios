// Ajuste conservador de los dibujos de manzanas y lados.
//
//   node scripts/ajuste-manzanas/ajustar.mjs [--max 1.5] [carpeta-de-datos]
//
// Lee la copia de solo lectura de docs/mapas-hermano-2026-12/datos/ y
// escribe en datos/ajustado/:
//   manzanas.geojson   mismas filas, mismos id, misma letra y orden
//   lados.geojson      mismos id, misma manzana, mismo orden, misma cantidad
//   cambios.json       cuánto se movió cada manzana y qué no se pudo
//   analisis.json      la misma medición que analizar.mjs, sobre lo ajustado
//
// NO escribe en la base. Es determinista: mismos datos, mismo resultado.
//
// Qué hace, en este orden, y nunca mueve un vértice más de --max metros:
//   1. Quita vértices de sobra: duplicados, casi alineados (giro < 8° y a
//      menos de 0,3 m de la recta de sus vecinos), y picos o tramos de menos
//      de 1 m si quitarlos no mueve el borde más de --max. Nunca quita un
//      extremo de un lado (cuadra) ni un vértice que otra manzana usa como
//      esquina.
//   2. Une las esquinas de manzanas distintas que están a menos de 2·max
//      (cada una se mueve como mucho max hasta el punto medio).
//   3. Lleva a una línea media común los bordes de vecinas que se enciman o
//      dejan una rendija de menos de 2·max: cada vértice va a la mitad entre
//      donde está y el borde de la otra (o entero, si el borde de la otra no
//      se va a mover). Con --eje, el borde que está sobre el eje de OSM manda.
//   4. Ortogonaliza esquinas que están a menos de 5° de 90°, si la esquina no
//      la comparte otra manzana y el movimiento entra en max.
//   5. Valida cada manzana (sin cruces, área ±3 %, lados completos). La que
//      no pasa vuelve a su dibujo original y queda anotada.
// Las manzanas metidas una dentro de otra (encimado de más del 20 % de la
// chica) o con encimados de más de 2·max no se tocan: van a la lista manual.

import fs from 'node:fs'
import path from 'node:path'
import intersect from '@turf/intersect'
import area from '@turf/area'
import { featureCollection, polygon } from '@turf/helpers'
import {
  aXY, aLL, aLL6, abrir, areaFirmada, distSeg, dentro, autointersecciones, anguloInterior,
  sub, add, mul, dist, prom, r2, caja, cajasSeTocan, Grilla, distAnillo, rumbo180, difRumbo180,
} from './geo.mjs'
import { medir } from './medir.mjs'

const args = process.argv.slice(2)
// --eje: si uno de los dos bordes está sobre el eje de OSM, el otro va hasta
// él en vez de encontrarse en la línea media. Probado el 5/12/2026: mejora
// el calce con el eje 0,2 puntos y cierra menos rendijas (157 contra 72).
// Queda apagado.
const iEje = args.indexOf('--eje')
const USAR_EJE = iEje >= 0
if (USAR_EJE) args.splice(iEje, 1)
const iMax = args.indexOf('--max')
const X = iMax >= 0 ? Number(args.splice(iMax, 2)[1]) : 1.5
const DIR = args[0] || path.resolve(import.meta.dirname, '../../docs/mapas-hermano-2026-12/datos')
const OUT = path.join(DIR, 'ajustado')
fs.mkdirSync(OUT, { recursive: true })
const leer = (n) => JSON.parse(fs.readFileSync(path.join(DIR, n), 'utf8'))

const P = {
  max: X,
  alineadoGiro: 8,
  alineadoDesvio: 0.3,
  mismoNodo: 0.05,
  unirEsquinas: 2 * X,
  lineaMedia: 2 * X,
  ortoGrados: 5,
  ortoLadoMin: 15,
  areaTolerancia: 0.03,
  anidadaFraccion: 0.2,
}

const manzanasFC = leer('manzanas.geojson')
const ladosFC = leer('lados.geojson')
const territorios = leer('territorios.json').territorios
const eventos = leer('cobertura-eventos.json').eventos
const osm = fs.existsSync(path.join(DIR, 'osm-calles.json')) ? leer('osm-calles.json') : null

// ---------------------------------------------------------------- bloques
// Cada manzana es una lista de vértices en el orden ORIGINAL de la base
// (no se invierte: así los lados se reconstruyen sin traducir índices).
const B = manzanasFC.features.map((f, k) => {
  const ll = abrir(f.geometry.coordinates[0])
  const xy = ll.map(aXY)
  return { k, id: f.id, f, ll, xy, n: xy.length, ccw: areaFirmada(xy) > 0, area0: Math.abs(areaFirmada(xy)), bbox: caja(xy, 5) }
})
const porId = new Map(B.map((b) => [b.id, b]))

// Lados por manzana, con los índices del anillo que recorren.
const ladosDe = new Map()
for (const f of ladosFC.features) {
  const b = porId.get(f.properties.manzana_id)
  const idx = new Map(b.ll.map((p, i) => [p[0] + ',' + p[1], i]))
  const ii = f.geometry.coordinates.map((p) => idx.get(p[0] + ',' + p[1]))
  if (ii.some((i) => i == null)) throw new Error('Lado con vértice fuera de su manzana: ' + f.id)
  // Sentido en que recorre el anillo (+1 o -1).
  const paso = ii.length > 1 && (ii[1] - ii[0] + b.n) % b.n === 1 ? 1 : -1
  if (!ladosDe.has(b.id)) ladosDe.set(b.id, [])
  ladosDe.get(b.id).push({ f, ii, paso })
}
for (const b of B) {
  b.lados = ladosDe.get(b.id) || []
  b.extremos = new Set(b.lados.flatMap((l) => [l.ii[0], l.ii[l.ii.length - 1]]))
}

// ---------------------------------------------------------------- nodos
// Un nodo es un punto que pueden compartir varias manzanas. Moverlo mueve a
// todas juntas, así lo que hoy coincide sigue coincidiendo.
const V = [] // vértices: { b, i, nodo }
for (const b of B) { b.v = b.xy.map((p, i) => { const v = { b: b.k, i, p }; V.push(v); return V.length - 1 }) }
const padre = V.map((_, i) => i)
const raiz = (i) => (padre[i] === i ? i : (padre[i] = raiz(padre[i])))
const manzanasDe = new Map(V.map((_, i) => [i, new Set([V[i].b])]))
function unir(a, b) {
  a = raiz(a); b = raiz(b)
  if (a === b) return true
  const A = manzanasDe.get(a), Bm = manzanasDe.get(b)
  for (const x of A) if (Bm.has(x)) return false // dos vértices de la misma manzana: no
  padre[b] = a
  for (const x of Bm) A.add(x)
  return true
}
const gv = new Map()
const celda = (p, c) => Math.floor(p[0] / c) + ',' + Math.floor(p[1] / c)
V.forEach((v, i) => { const k = celda(v.p, 5); if (!gv.has(k)) gv.set(k, []); gv.get(k).push(i) })
function vecinosDe(p, r) {
  const out = []
  const c = 5
  for (let x = Math.floor((p[0] - r) / c); x <= Math.floor((p[0] + r) / c); x++)
    for (let y = Math.floor((p[1] - r) / c); y <= Math.floor((p[1] + r) / c); y++)
      for (const j of gv.get(x + ',' + y) || []) if (dist(V[j].p, p) <= r) out.push(j)
  return out
}
V.forEach((v, i) => { for (const j of vecinosDe(v.p, P.mismoNodo)) if (V[j].b !== v.b) unir(i, j) })

// ---------------------------------------------------------------- congeladas
// Manzanas anidadas o con encimados profundos: no se tocan, van a mano.
const congeladas = new Map()
for (let i = 0; i < B.length; i++) {
  for (let j = i + 1; j < B.length; j++) {
    const a = B[i], b = B[j]
    if (!cajasSeTocan(a.bbox, b.bbox)) continue
    let inter = null
    try { inter = intersect(featureCollection([polygon([[...a.ll, a.ll[0]]]), polygon([[...b.ll, b.ll[0]]])])) } catch { continue }
    if (!inter) continue
    const s = area(inter)
    if (s < 0.5) continue
    let prof = 0
    for (const p of a.xy) if (dentro(p, b.xy)) prof = Math.max(prof, distAnillo(p, b.xy))
    for (const p of b.xy) if (dentro(p, a.xy)) prof = Math.max(prof, distAnillo(p, a.xy))
    const chica = Math.min(a.area0, b.area0)
    let motivo = null
    if (s > P.anidadaFraccion * chica) motivo = `encimada ${Math.round((100 * s) / chica)} % con la otra`
    else if (prof > P.lineaMedia) motivo = `encimado de ${prof.toFixed(1)} m de profundidad`
    if (motivo) {
      for (const [x, y] of [[a, b], [b, a]]) {
        if (!congeladas.has(x.id)) congeladas.set(x.id, [])
        congeladas.get(x.id).push(`${motivo} (${y.f.properties.territorio}/${y.f.properties.label})`)
      }
    }
  }
}
const congelada = (k) => congeladas.has(B[k].id)

// ---------------------------------------------------------------- 1. quitar vértices de sobra
// Se decide por manzana sobre el dibujo original. Un vértice compartido con
// otra manzana solo se quita si en todas es de sobra.
function deSobra(b, i) {
  const n = b.n
  if (b.extremos.has(i)) return null
  const prev = b.xy[(i - 1 + n) % n], p = b.xy[i], next = b.xy[(i + 1) % n]
  const dPrev = dist(p, prev), dNext = dist(p, next)
  if (dPrev < P.mismoNodo || dNext < P.mismoNodo) return { motivo: 'duplicado', desvio: Math.min(dPrev, dNext) }
  const ang = anguloInterior(b.xy, i, b.ccw)
  const giro = Math.abs(180 - ang)
  const desvio = distSeg(p, prev, next).d
  if (giro < P.alineadoGiro && desvio < P.alineadoDesvio) return { motivo: 'alineado', desvio }
  if ((dPrev < 1 || dNext < 1) && desvio <= P.max) return { motivo: 'tramo<1m', desvio }
  if ((ang < 30 || ang > 330) && Math.min(dPrev, dNext) < 3 && desvio <= P.max) return { motivo: 'pico', desvio }
  return null
}
const candidatos = new Map() // vid -> motivo
for (const b of B) {
  if (congelada(b.k)) continue
  for (let i = 0; i < b.n; i++) { const s = deSobra(b, i); if (s) candidatos.set(b.v[i], s) }
}
// Compartidos: todos los vértices del nodo tienen que ser candidatos.
const grupos = new Map()
V.forEach((_, i) => { const r = raiz(i); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(i) })
for (const [, vs] of grupos) {
  if (vs.length > 1 && !vs.every((i) => candidatos.has(i))) for (const i of vs) candidatos.delete(i)
}
// Dentro de cada manzana, una racha de candidatos seguidos no puede alejar
// el borde más de lo permitido: si pasa, se conserva el que más se aparta.
for (const b of B) {
  b.quitar = new Set()
  if (congelada(b.k)) continue
  const marcados = new Set([...Array(b.n).keys()].filter((i) => candidatos.has(b.v[i])))
  if (marcados.size >= b.n - 3) { // nunca dejar menos de 3 vértices
    const sobran = [...marcados].sort((x, y) => candidatos.get(b.v[x]).desvio - candidatos.get(b.v[y]).desvio)
    marcados.clear()
    for (const i of sobran.slice(0, Math.max(0, b.n - 4))) marcados.add(i)
  }
  let cambio = true
  while (cambio) {
    cambio = false
    for (const i of marcados) {
      // Vecinos conservados a cada lado.
      let a = (i - 1 + b.n) % b.n; while (marcados.has(a)) a = (a - 1 + b.n) % b.n
      let c = (i + 1) % b.n; while (marcados.has(c)) c = (c + 1) % b.n
      const tol = candidatos.get(b.v[i]).motivo === 'alineado' ? P.alineadoDesvio : P.max
      // Todos los quitados entre a y c tienen que quedar cerca de la recta a-c.
      let peor = null, peorD = -1
      for (let j = (a + 1) % b.n; j !== c; j = (j + 1) % b.n) {
        const d = distSeg(b.xy[j], b.xy[a], b.xy[c]).d
        if (d > peorD) { peorD = d; peor = j }
      }
      if (peorD > tol) { marcados.delete(peor); cambio = true; break }
    }
  }
  b.quitar = marcados
}
// Un nodo compartido se quita solo si lo quitan todas sus manzanas.
for (const [, vs] of grupos) {
  if (vs.length > 1 && !vs.every((i) => B[V[i].b].quitar.has(V[i].i))) for (const i of vs) B[V[i].b].quitar.delete(V[i].i)
}

// ---------------------------------------------------------------- posiciones de nodo
const pos0 = new Map()
for (const [r, vs] of grupos) pos0.set(r, [prom(vs.map((i) => V[i].p[0])), prom(vs.map((i) => V[i].p[1]))])
const pos = new Map([...pos0].map(([k, p]) => [k, p.slice()]))
const nodoCongelado = (r) => grupos.get(r).some((i) => congelada(V[i].b))
const nodoVivo = (r) => grupos.get(r).some((i) => !B[V[i].b].quitar.has(V[i].i))

// ---------------------------------------------------------------- 2. unir esquinas cercanas
// Pares de nodos de manzanas distintas a menos de 2·max, del más cerca al
// más lejos. Se unen si ninguna manzana queda con dos vértices en el mismo
// nodo y si ninguno se mueve más de max.
const nodos = [...grupos.keys()].filter((r) => nodoVivo(r) && !nodoCongelado(r))
const gn = new Map()
for (const r of nodos) { const k = celda(pos0.get(r), 5); if (!gn.has(k)) gn.set(k, []); gn.get(k).push(r) }
const pares = []
for (const r of nodos) {
  const p = pos0.get(r)
  for (let x = Math.floor((p[0] - P.unirEsquinas) / 5); x <= Math.floor((p[0] + P.unirEsquinas) / 5); x++)
    for (let y = Math.floor((p[1] - P.unirEsquinas) / 5); y <= Math.floor((p[1] + P.unirEsquinas) / 5); y++)
      for (const s of gn.get(x + ',' + y) || []) {
        if (s <= r) continue
        const d = dist(p, pos0.get(s))
        if (d > P.mismoNodo && d <= P.unirEsquinas) pares.push([d, r, s])
      }
}
pares.sort((a, b) => a[0] - b[0])
const cluster = new Map(nodos.map((r) => [r, { miembros: [r], manzanas: new Set(grupos.get(r).map((i) => V[i].b)) }]))
const clusterDe = new Map(nodos.map((r) => [r, r]))
let esquinasUnidas = 0
for (const [, r, s] of pares) {
  const cr = clusterDe.get(r), cs = clusterDe.get(s)
  if (cr === cs) continue
  const A = cluster.get(cr), Bc = cluster.get(cs)
  if ([...A.manzanas].some((m) => Bc.manzanas.has(m))) continue
  const miembros = [...A.miembros, ...Bc.miembros]
  const c = [prom(miembros.map((m) => pos0.get(m)[0])), prom(miembros.map((m) => pos0.get(m)[1]))]
  if (miembros.some((m) => dist(pos0.get(m), c) > P.max)) continue
  A.miembros = miembros
  for (const m of Bc.manzanas) A.manzanas.add(m)
  for (const m of Bc.miembros) clusterDe.set(m, cr)
  cluster.delete(cs)
  esquinasUnidas++
}
for (const [, c] of cluster) {
  if (c.miembros.length < 2) continue
  const p = [prom(c.miembros.map((m) => pos0.get(m)[0])), prom(c.miembros.map((m) => pos0.get(m)[1]))]
  for (const m of c.miembros) pos.set(m, p.slice())
}

// ---------------------------------------------------------------- anillos vigentes
const nodoDe = (b, i) => raiz(b.v[i])
const anillo = (b) => [...Array(b.n).keys()].filter((i) => !b.quitar.has(i)).map((i) => pos.get(nodoDe(b, i)))
const nodosDeAnillo = (b) => [...Array(b.n).keys()].filter((i) => !b.quitar.has(i)).map((i) => nodoDe(b, i))

// ---------------------------------------------------------------- 3. línea media
function bordesCerca() {
  const g = new Grilla(40)
  for (const b of B) {
    const nn = nodosDeAnillo(b)
    nn.forEach((r, i) => g.agregarSeg(pos.get(r), pos.get(nn[(i + 1) % nn.length]), { k: b.k, r1: r, r2: nn[(i + 1) % nn.length] }))
  }
  return g
}
// Las posiciones se mutan en el lugar: la grilla y los anillos guardan
// referencias a los mismos arreglos y ven el cambio sin reconstruirse.
const mover = (r, destino) => {
  const o = pos0.get(r)
  let v = sub(destino, o)
  const l = Math.hypot(v[0], v[1])
  if (l > P.max) v = mul(v, P.max / l) // tope: nunca más de max del original
  const p = pos.get(r)
  const antes = [p[0], p[1]]
  p[0] = o[0] + v[0]; p[1] = o[1] + v[1]
  return dist(antes, p) > 0.005
}
// Un nodo que está sobre el eje de una calle de OSM (a menos de 0,5 m) se
// toma como referencia: si la vecina no lo está, va ella hasta él y no al
// revés. La mayor parte del dibujo salió de la red de OSM y ahí está bien.
const osmG = new Grilla(60)
if (osm) for (const e of osm.elements) {
  if (!e.geometry) continue
  const q = e.geometry.map((x) => aXY([x.lon, x.lat]))
  for (let i = 0; i < q.length - 1; i++) osmG.agregarSeg(q[i], q[i + 1], 1)
}
// Un tramo está "sobre el eje" si su punto medio y sus cuartos caen a menos
// de 0,6 m de una calle de OSM paralela (±10°).
function tramoEnEje(a, b) {
  if (!osm) return false
  const rb = rumbo180(a, b)
  return [0.25, 0.5, 0.75].every((t) => {
    const p = add(a, mul(sub(b, a), t))
    return osmG.cerca(p, 1).some((o) => difRumbo180(rumbo180(o.a, o.b), rb) < 10 && distSeg(p, o.a, o.b).d < 0.6)
  })
}
// Vecinos de cada nodo en el anillo de cada manzana (se arma por pasada).
let vecinosNodo = new Map()
function armarVecinos() {
  vecinosNodo = new Map()
  for (const b of B) {
    const nn = nodosDeAnillo(b)
    nn.forEach((r, i) => {
      if (!vecinosNodo.has(r)) vecinosNodo.set(r, [])
      vecinosNodo.get(r).push(nn[(i - 1 + nn.length) % nn.length], nn[(i + 1) % nn.length])
    })
  }
}
// ¿El borde de r que corre paralelo al tramo s está sobre el eje?
function miBordeEnEje(r, s) {
  const rs = rumbo180(s.a, s.b)
  return (vecinosNodo.get(r) || []).some((v) => {
    const a = pos0.get(r), b = pos0.get(v)
    return dist(a, b) > 2 && difRumbo180(rumbo180(a, b), rs) < 15 && tramoEnEje(a, b)
  })
}
function objetivosDe(r, g, anillos, tol, mitadPermitida) {
  const p = pos.get(r)
  const mias = new Set(grupos.get(r).map((i) => V[i].b))
  const mejorPorManzana = new Map()
  for (const s of g.cerca(p, tol + 2)) {
    if (mias.has(s.dato.k) || congelada(s.dato.k)) continue
    if (s.dato.r1 === r || s.dato.r2 === r) continue
    const { d, t } = distSeg(p, s.a, s.b)
    if (d < 0.01 || d > tol) continue
    const m = mejorPorManzana.get(s.dato.k)
    if (!m || d < m.d) mejorPorManzana.set(s.dato.k, { d, t, s })
  }
  const out = []
  for (const [k, m] of mejorPorManzana) {
    const q = add(m.s.a, mul(sub(m.s.b, m.s.a), m.t))
    // ¿Rendija o encimado de verdad? El punto medio entre los dos tiene que
    // caer en la calle (fuera de ambas) o en el encimado (dentro de ambas).
    const medio = mul(add(p, q), 0.5)
    const enOtra = dentro(medio, anillos.get(k))
    const enMias = [...mias].some((x) => dentro(medio, anillos.get(x)))
    if (enOtra !== enMias) continue
    // Si el borde de la otra también se acerca (sus extremos están cerca de
    // una manzana mía), cada uno hace la mitad; si no, este va entero.
    // Ir hasta el eje solo si alcanza con max; si no, línea media.
    const alcanza = USAR_EJE && m.d <= P.max
    const otraEnEje = alcanza && tramoEnEje(pos0.get(m.s.dato.r1), pos0.get(m.s.dato.r2))
    const yoEnEje = alcanza && miBordeEnEje(r, m.s)
    if (yoEnEje && !otraEnEje) continue // la otra viene hasta acá
    const seMueve = (rr) => !nodoCongelado(rr) && [...mias].some((x) => distAnillo(pos.get(rr), anillos.get(x)) <= tol)
    const mitad = mitadPermitida && !otraEnEje && seMueve(m.s.dato.r1) && seMueve(m.s.dato.r2)
    out.push(mitad ? medio : q)
  }
  return out
}
let movidosMedia = 0
const nodosMedia = new Set()
// Primero en simultáneo y a mitad (los dos bordes van a la línea media);
// después, de a uno y entero, para cerrar lo que quedó (centímetros a
// decímetros), siempre con el tope de max desde el dibujo original.
for (const [tol, mitad] of [[P.lineaMedia, true], [P.max, true], [1, false], [0.5, false], [0.25, false]]) {
  const g = bordesCerca()
  const anillos = new Map(B.map((b) => [b.k, anillo(b)]))
  armarVecinos()
  if (mitad) {
    const objetivo = new Map()
    for (const r of nodos) {
      if (!nodoVivo(r)) continue
      const ds = objetivosDe(r, g, anillos, tol, true)
      if (ds.length) objetivo.set(r, [prom(ds.map((q) => q[0])), prom(ds.map((q) => q[1]))])
    }
    for (const [r, d] of objetivo) if (mover(r, d)) { movidosMedia++; nodosMedia.add(r) }
  } else {
    for (const r of nodos) {
      if (!nodoVivo(r)) continue
      const ds = objetivosDe(r, g, anillos, tol, false)
      if (ds.length && mover(r, [prom(ds.map((q) => q[0])), prom(ds.map((q) => q[1]))])) { movidosMedia++; nodosMedia.add(r) }
    }
  }
}

// ---------------------------------------------------------------- 3b. limpiar lo que dejó el ajuste
// Al llevar bordes a la línea media pueden quedar vértices pegados, picos o
// nuevos casi alineados. Se quitan con la misma regla (nunca extremos de un
// lado; compartidos solo si todas sus manzanas los quitan).
let limpiados = 0
for (let vuelta = 0; vuelta < 3; vuelta++) {
  const propuesta = new Map() // vid -> true
  for (const b of B) {
    if (congelada(b.k)) continue
    const keep = [...Array(b.n).keys()].filter((i) => !b.quitar.has(i))
    if (keep.length <= 4) continue
    const pts = keep.map((i) => pos.get(nodoDe(b, i)))
    const ccw = areaFirmada(pts) > 0
    for (let j = 0; j < keep.length; j++) {
      const i = keep[j]
      if (b.extremos.has(i)) continue
      const prev = pts[(j - 1 + pts.length) % pts.length], p = pts[j], next = pts[(j + 1) % pts.length]
      const dP = dist(p, prev), dN = dist(p, next)
      const desvio = distSeg(p, prev, next).d
      const ang = anguloInterior(pts, j, ccw)
      const sobra = dP < P.mismoNodo || dN < P.mismoNodo ||
        (Math.abs(180 - ang) < P.alineadoGiro && desvio < P.alineadoDesvio) ||
        ((dP < 1 || dN < 1) && desvio < 0.5) ||
        ((ang < 30 || ang > 330) && Math.min(dP, dN) < 3 && desvio < 0.5)
      // Si quitarlo aleja del borde nuevo un vértice ORIGINAL más de max, no.
      if (sobra && dist(b.xy[i], add(prev, mul(sub(next, prev), distSeg(b.xy[i], prev, next).t))) <= P.max) propuesta.set(b.v[i], true)
    }
  }
  let alguno = false
  const hechos = new Set()
  for (const b of B) {
    // Uno por manzana y por vuelta: dos seguidos podrían sumar desvío.
    for (const i of [...Array(b.n).keys()].filter((i) => !b.quitar.has(i))) {
      const vid = b.v[i]
      if (!propuesta.has(vid)) continue
      const r = raiz(vid)
      if (hechos.has(r)) continue
      const vs = grupos.get(r).filter((x) => !B[V[x].b].quitar.has(V[x].i))
      if (!vs.every((x) => propuesta.has(x))) continue
      if (vs.some((x) => [...hechos].some((h) => grupos.get(h).some((y) => V[y].b === V[x].b)))) continue
      for (const x of vs) B[V[x].b].quitar.add(V[x].i)
      hechos.add(r); limpiados++; alguno = true
    }
  }
  if (!alguno) break
}

// ---------------------------------------------------------------- 4. esquinas casi rectas
let ortogonalizadas = 0
{
  const g = bordesCerca()
  for (const b of B) {
    if (congelada(b.k)) continue
    const nn = nodosDeAnillo(b)
    const pts = nn.map((r) => pos.get(r))
    const ccw = areaFirmada(pts) > 0
    for (let i = 0; i < nn.length; i++) {
      const r = nn[i]
      if (grupos.get(r).length > 1) continue // la comparte otra manzana
      const a = pts[(i - 1 + pts.length) % pts.length], c = pts[(i + 1) % pts.length], p = pts[i]
      if (dist(a, p) < P.ortoLadoMin || dist(p, c) < P.ortoLadoMin) continue
      const ang = anguloInterior(pts, i, ccw)
      if (Math.abs(ang - 90) > P.ortoGrados || Math.abs(ang - 90) < 0.3) continue
      // ¿Está pegada al borde de otra manzana? Entonces no se toca.
      if (g.cerca(p, 1).some((s) => s.dato.k !== b.k && distSeg(p, s.a, s.b).d < 0.3)) continue
      // Tales: los puntos que ven a-c en ángulo recto están en el círculo de diámetro a-c.
      const m = mul(add(a, c), 0.5), rad = dist(a, c) / 2
      const v = sub(p, m), l = Math.hypot(v[0], v[1])
      const q = add(m, mul(v, rad / l))
      if (dist(q, pos0.get(r)) > P.max) continue
      const pr = pos.get(r); pr[0] = q[0]; pr[1] = q[1]; pts[i] = pr
      ortogonalizadas++
    }
  }
}

// ---------------------------------------------------------------- 5. validar
const revertidas = new Map()
function revertir(b, motivo) {
  revertidas.set(b.id, motivo)
  b.quitar = new Set()
  for (let i = 0; i < b.n; i++) pos.set(nodoDe(b, i), pos0.get(nodoDe(b, i)).slice())
  // Las vecinas que se habían corrido hacia esta vuelven también, si no
  // quedaría una rendija o un encimado nuevo donde antes no había.
  for (const r of nodos) {
    if (dist(pos.get(r), pos0.get(r)) < 0.005) continue
    if (distAnillo(pos0.get(r), b.xy) <= P.lineaMedia + 0.5) pos.set(r, pos0.get(r).slice())
  }
}
function validar(b) {
  const pts = anillo(b)
  if (pts.length < 3) return 'menos de 3 vértices'
  if (autointersecciones(pts) > 0) return 'el borde se cruza'
  const a1 = Math.abs(areaFirmada(pts))
  if (Math.abs(a1 - b.area0) / b.area0 > P.areaTolerancia) return `el área cambia ${((100 * (a1 - b.area0)) / b.area0).toFixed(1)} %`
  // El ajuste no puede pegar dos vértices que antes estaban separados
  // (pasa cuando dos esquinas van al mismo punto del borde de la vecina).
  const keep = [...Array(b.n).keys()].filter((i) => !b.quitar.has(i))
  for (let j = 0; j < keep.length; j++) {
    const i1 = keep[j], i2 = keep[(j + 1) % keep.length]
    if (dist(pts[j], pts[(j + 1) % pts.length]) < 0.3 && dist(b.xy[i1], b.xy[i2]) >= 0.3) return 'dos vértices quedarían pegados'
  }
  // Ningún vértice original puede quedar a más de max del borde nuevo.
  const lejos = b.xy.reduce((m, p) => Math.max(m, distAnillo(p, pts)), 0)
  if (lejos > P.max + 0.01) return `el borde se aleja ${lejos.toFixed(2)} m`
  return null
}
// Encimado entre dos anillos métricos: superficie y profundidad.
function encimado(pa, pb) {
  const la = pa.map(aLL), lb = pb.map(aLL)
  let inter = null
  try { inter = intersect(featureCollection([polygon([[...la, la[0]]]), polygon([[...lb, lb[0]]])])) } catch { return { m2: 0, prof: 0 } }
  if (!inter) return { m2: 0, prof: 0 }
  let prof = 0
  for (const p of pa) if (dentro(p, pb)) prof = Math.max(prof, distAnillo(p, pb))
  for (const p of pb) if (dentro(p, pa)) prof = Math.max(prof, distAnillo(p, pa))
  return { m2: area(inter), prof }
}
const vecinas = []
for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
  if (!cajasSeTocan(B[i].bbox, B[j].bbox)) continue
  vecinas.push({ a: B[i], b: B[j], antes: encimado(B[i].xy, B[j].xy) })
}
const tocada = (b) => b.quitar.size > 0 || [...Array(b.n).keys()].some((i) => dist(pos.get(nodoDe(b, i)), b.xy[i]) > 0.005)
for (let vuelta = 0; vuelta < 8; vuelta++) {
  let alguna = false
  for (const b of B) {
    if (revertidas.has(b.id)) continue
    const motivo = validar(b)
    if (motivo) { revertir(b, motivo); alguna = true }
  }
  // Un ajuste que crea un encimado visible (o lo agranda) no se acepta.
  for (const v of vecinas) {
    if (!tocada(v.a) && !tocada(v.b)) continue
    const ahora = encimado(anillo(v.a), anillo(v.b))
    const visible = ahora.m2 >= 0.5 && ahora.prof >= 0.1
    if (visible && (v.antes.m2 < 0.5 || ahora.prof > v.antes.prof + 0.05)) {
      for (const [x, y] of [[v.a, v.b], [v.b, v.a]]) {
        if (!congelada(x.k) && tocada(x)) revertir(x, `crearía un encimado de ${ahora.prof.toFixed(2)} m con ${y.f.properties.territorio}/${y.f.properties.label}`)
      }
      alguna = true
    }
  }
  if (!alguna) break
}

// ---------------------------------------------------------------- salida
const editorRumbo = (a, b) => (Math.atan2(b[0] - a[0], (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180)) * 180) / Math.PI
const mts = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180) * 111320, (b[0] - a[0]) * 110540)

const manzanasOut = [], ladosOut = [], cambios = []
for (const b of B) {
  const keep = [...Array(b.n).keys()].filter((i) => !b.quitar.has(i))
  const nuevoLL = new Map(keep.map((i) => [i, aLL6(pos.get(nodoDe(b, i)))]))
  // Si los 6 decimales devuelven exactamente lo de antes, se deja lo de antes.
  for (const i of keep) {
    const o = b.ll[i], q = nuevoLL.get(i)
    if (dist(aXY(o), aXY(q)) < 0.02) nuevoLL.set(i, o)
  }
  const ring = keep.map((i) => nuevoLL.get(i))
  const geom = { type: 'Polygon', coordinates: [[...ring, ring[0]]] }
  const latlng = ring.map(([x, y]) => [y, x])
  const lat = Number((latlng.reduce((t, q) => t + q[0], 0) / latlng.length).toFixed(6))
  const lng = Number((latlng.reduce((t, q) => t + q[1], 0) / latlng.length).toFixed(6))
  // Área con la misma cuenta que el editor (areaM2De).
  const lat0 = latlng.reduce((t, q) => t + q[0], 0) / latlng.length
  const kk = Math.cos((lat0 * Math.PI) / 180) * 111320
  let acc = 0
  for (let i = 0; i < latlng.length; i++) {
    const a = latlng[i], c = latlng[(i + 1) % latlng.length]
    acc += (a[1] * kk) * (c[0] * 110540) - (c[1] * kk) * (a[0] * 110540)
  }
  const props = { ...b.f.properties, lat, lng, area_m2: Number((Math.abs(acc) / 2).toFixed(2)) }
  manzanasOut.push({ type: 'Feature', id: b.id, geometry: geom, properties: props })

  // Movimiento de cada vértice original: el conservado, cuánto se corrió;
  // el quitado, a qué distancia quedó del borde nuevo.
  const ptsNuevos = ring.map(aXY)
  const mov = b.xy.map((p, i) => (b.quitar.has(i) ? distAnillo(p, ptsNuevos) : dist(p, aXY(nuevoLL.get(i)))))
  for (const l of b.lados) {
    const ii = []
    for (let i = l.ii[0]; ; i = (i + l.paso + b.n) % b.n) {
      if (!b.quitar.has(i)) ii.push(i)
      if (i === l.ii[l.ii.length - 1]) break
    }
    const coords = ii.map((i) => nuevoLL.get(i))
    const puntos = coords.map(([x, y]) => [y, x])
    let largo = 0
    for (let i = 1; i < puntos.length; i++) largo += mts(puntos[i - 1], puntos[i])
    const medio = puntos[Math.floor(puntos.length / 2)]
    ladosOut.push({
      type: 'Feature', id: l.f.id,
      geometry: { type: 'LineString', coordinates: coords },
      properties: {
        ...l.f.properties,
        largo_m: Number(largo.toFixed(2)),
        rumbo_grados: Number((((editorRumbo(puntos[0], puntos[puntos.length - 1]) % 180) + 180) % 180).toFixed(2)),
        medio_lat: Number(medio[0].toFixed(6)),
        medio_lng: Number(medio[1].toFixed(6)),
      },
    })
  }
  const motivos = {}
  for (const i of b.quitar) { const m = candidatos.get(b.v[i])?.motivo || 'alineado'; motivos[m] = (motivos[m] || 0) + 1 }
  cambios.push({
    id: b.id, territorio: b.f.properties.territorio, territory_id: b.f.properties.territory_id, letra: b.f.properties.label,
    vertices_antes: b.n, vertices_despues: keep.length, quitados: motivos,
    mov_max_m: r2(Math.max(...mov)), mov_prom_m: r2(prom(mov)),
    vertices_movidos_10cm: mov.filter((d) => d > 0.1).length,
    area_antes: r2(b.area0), area_cambio_pct: r2((100 * (Math.abs(areaFirmada(ptsNuevos)) - b.area0)) / b.area0),
    lados: b.lados.length,
    manual: congeladas.get(b.id) || null,
    revertida: revertidas.get(b.id) || null,
  })
}

// Comprobaciones duras: nada de lo que identifica cambió.
const ladosAntes = new Map(ladosFC.features.map((f) => [f.id, f.properties]))
if (manzanasOut.length !== manzanasFC.features.length) throw new Error('cambió la cantidad de manzanas')
if (ladosOut.length !== ladosFC.features.length) throw new Error('cambió la cantidad de lados')
for (const l of ladosOut) {
  const a = ladosAntes.get(l.id)
  if (!a || a.manzana_id !== l.properties.manzana_id || a.orden !== l.properties.orden) throw new Error('lado cambiado: ' + l.id)
}

const fcM = { type: 'FeatureCollection', metadata: { ...manzanasFC.metadata, ajuste: { generado: new Date().toISOString(), parametros: P } }, features: manzanasOut }
const fcL = { type: 'FeatureCollection', metadata: { ...ladosFC.metadata, ajuste: { generado: new Date().toISOString(), parametros: P } }, features: ladosOut }
fs.writeFileSync(path.join(OUT, 'manzanas.geojson'), JSON.stringify(fcM))
fs.writeFileSync(path.join(OUT, 'lados.geojson'), JSON.stringify(fcL))

// Medición antes y después con la misma vara.
const antes = medir({ manzanasFC, ladosFC, osm, territorios, eventos })
const despues = medir({ manzanasFC: fcM, ladosFC: fcL, osm, territorios, eventos })
const clave = ['vertices', 'duplicados', 'seg_menos_1m', 'picos_agudos', 'casi_alineados', 'autointersecciones', 'esquinas_casi_rectas',
  'encimados', 'encimado_m2', 'rendijas_menos_3m', 'calles_tapadas', 'escalones_1m', 'lados_con_vertices_interiores',
  'pintado_lados_inclinados_2m', 'pintado_lados_quebrados_1m']
const porT = new Map()
for (const c of cambios) {
  if (!porT.has(c.territory_id)) porT.set(c.territory_id, { territorio: c.territorio, territory_id: c.territory_id, manzanas: 0, tocadas: 0, mov: [], movMax: 0, quitados: 0, manual: [], revertidas: [] })
  const t = porT.get(c.territory_id)
  t.manzanas++
  if (c.mov_max_m > 0.02 || c.vertices_despues !== c.vertices_antes) t.tocadas++
  t.mov.push(c.mov_prom_m); t.movMax = Math.max(t.movMax, c.mov_max_m)
  t.quitados += c.vertices_antes - c.vertices_despues
  if (c.manual) t.manual.push(`${c.letra}: ${c.manual.join('; ')}`)
  if (c.revertida) t.revertidas.push(`${c.letra}: ${c.revertida}`)
}
const territoriosRes = [...porT.values()].map((t) => {
  const a = antes.territorios.find((x) => x.territory_id === t.territory_id)
  const d = despues.territorios.find((x) => x.territory_id === t.territory_id)
  return {
    territorio: t.territorio, territory_id: t.territory_id, manzanas: t.manzanas, manzanas_tocadas: t.tocadas,
    vertices_quitados: t.quitados, mov_max_m: r2(t.movMax), mov_prom_m: r2(prom(t.mov)),
    antes: Object.fromEntries(clave.map((k) => [k, a[k]])), despues: Object.fromEntries(clave.map((k) => [k, d[k]])),
    manual: t.manual, revertidas: t.revertidas,
    lados_con_marca: a.lados_con_marca,
  }
}).sort((a, b) => Number(a.territorio) - Number(b.territorio) || String(a.territorio).localeCompare(String(b.territorio)))

const suma = (arr, k) => arr.reduce((s, t) => s + (t[k] || 0), 0)
const global = {
  parametros: { ...P, eje: USAR_EJE },
  esquinas_unidas: esquinasUnidas, nodos_a_linea_media: nodosMedia.size, movimientos_linea_media: movidosMedia, vertices_limpiados_despues: limpiados, esquinas_ortogonalizadas: ortogonalizadas,
  manzanas_tocadas: territoriosRes.reduce((s, t) => s + t.manzanas_tocadas, 0),
  vertices_quitados: territoriosRes.reduce((s, t) => s + t.vertices_quitados, 0),
  mov_max_m: r2(Math.max(...cambios.map((c) => c.mov_max_m))),
  mov_prom_m_por_vertice: r2(prom(cambios.map((c) => c.mov_prom_m))),
  manzanas_manual: [...congeladas.keys()].length,
  manzanas_revertidas: revertidas.size,
  antes: Object.fromEntries(clave.map((k) => [k, suma(antes.territorios, k)])),
  despues: Object.fromEntries(clave.map((k) => [k, suma(despues.territorios, k)])),
}
fs.writeFileSync(path.join(OUT, 'cambios.json'), JSON.stringify({ generado: new Date().toISOString(), global, territorios: territoriosRes, manzanas: cambios }, null, 1))
console.log(JSON.stringify(global, null, 1))
