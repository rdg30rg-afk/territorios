// Del ajuste ya calculado (datos/ y datos/ajustado/) a las tandas que se le
// mandan a la base: una por territorio, sólo con las manzanas y los lados cuya
// geometría cambia. No calcula nada del ajuste y no usa la red.
//
// Repite en JavaScript las mismas comprobaciones que hace el servidor
// (supabase/migrations/20261206010000_ajuste_geometria_en_su_lugar.sql), para
// enterarse acá, y no a mitad de camino, de lo que la base va a rechazar.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

export const PROYECTO = 'rkmioktcsgqqjshrlkmy'
export const TOPE_M = 1.5
// Lo que puede sumar el redondeo a 6 decimales de grado (media diagonal de la celda).
export const TOLERANCIA_M = 0.08
export const DATOS_REVISADOS = path.resolve(import.meta.dirname, '../../docs/mapas-hermano-2026-12/datos')
export const ARCHIVO_EXCLUIDAS = path.resolve(import.meta.dirname, 'excluidas.json')

// SHA-256 de lo que vio el dueño (copia del 5-dic y su ajuste). Con la carpeta
// por defecto, si un archivo no coincide no se arma ningún plan.
export const HUELLAS = {
  'manzanas.geojson': 'f3169de083b8aae4f2a0fddecdb3fe7bebd68ac79138854039a5f86c6e9bb089',
  'lados.geojson': 'c568a055b55ad682403c696b290cf93fc3d8526725e3b24fa68267b2d3e9f549',
  'territorios.json': '8ad9c4956268f8d4dc61881c2eaa7089f0d71a35a584c6fc8931f732e65c1c94',
  'cobertura-eventos.json': '366088a448d9ca38d6fa230c13a9f67f41f169a8564bad3d4e5030c537fe937f',
  'ajustado/manzanas.geojson': '5bf8e4928929578ea8cdcb3389650162a2c5530301b708c611f2d11d5b70a046',
  'ajustado/lados.geojson': 'bdb5a50d72269a07c634e0999af069b283a5aef70109ab91aa5ae62ebae57a95',
}

// El 14 está dibujado a mano y tiene 43 cuadras marcadas: va último (§6 del documento).
const AL_FINAL = ['14']

// ------------------------------------------------------------- geometría
const KY = 110540
const kx = (lat) => Math.cos((lat * Math.PI) / 180) * 111320
const metros = (coords, origen) => {
  const k = kx(origen[1])
  return coords.map(([lng, lat]) => [(lng - origen[0]) * k, (lat - origen[1]) * KY])
}
const distSeg = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}

/** Mayor distancia, entre los puntos de `desde`, al tramo (o vértice) más cercano de `hasta`. */
export function desvioM(desde, hasta, aVertices) {
  const A = metros(desde, hasta[0]), B = metros(hasta, hasta[0])
  let max = 0
  for (const p of A) {
    let min = Infinity
    for (let j = 0; j < B.length; j++) {
      const d = aVertices || j === 0 ? Math.hypot(p[0] - B[j][0], p[1] - B[j][1]) : distSeg(p, B[j - 1], B[j])
      if (d < min) min = d
    }
    if (min > max) max = min
  }
  return max
}

/** Cuánto se mueve una geometría, medido como lo mide el servidor. */
export const movimientoM = (antes, despues) =>
  Math.max(desvioM(antes, despues, false), desvioM(despues, antes, true))

/** Motivo por el que una geometría no sirve, o null. Tolera vértices repetidos seguidos. */
export function motivoInvalida(coords, cerrada) {
  if (!Array.isArray(coords) || coords.length < 2) return 'tiene menos de dos puntos'
  if (coords.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) {
    return 'hay una coordenada que no es un par de números'
  }
  if (coords.some(([lng, lat]) => lng < -180 || lng > 180 || lat < -90 || lat > 90)) {
    return 'hay una coordenada fuera del rango geográfico'
  }
  let pts = metros(coords, coords[0])
  const distintos = new Set(pts.map((p) => p.join(','))).size
  if (!cerrada) {
    if (distintos < 2) return 'todos los puntos son el mismo'
    let largo = 0
    for (let i = 1; i < pts.length; i++) largo += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    return largo < 0.05 ? 'no tiene largo' : null
  }
  if (coords.length < 4) return 'el anillo tiene menos de cuatro puntos'
  const a = coords[0], z = coords[coords.length - 1]
  if (a[0] !== z[0] || a[1] !== z[1]) return 'el anillo no está cerrado'
  pts = pts.slice(0, -1)
  const n = pts.length
  if (new Set(pts.map((p) => p.join(','))).size < 3) return 'el anillo tiene menos de tres vértices distintos'
  let area = 0
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1] }
  if (Math.abs(area) / 2 < 1) return 'no tiene superficie'
  const cruz = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const p1 = pts[i], p2 = pts[(i + 1) % n], q1 = pts[j], q2 = pts[(j + 1) % n]
      const d1 = cruz(p1, p2, q1), d2 = cruz(p1, p2, q2), d3 = cruz(q1, q2, p1), d4 = cruz(q1, q2, p2)
      if (((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
          ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9))) return 'el borde se cruza'
    }
  }
  return null
}

/** ¿La línea recorre vértices seguidos del anillo, en un sentido o en el otro? */
export function lineaSobreAnillo(anillo, linea) {
  const n = anillo.length - 1, k = linea.length
  if (n < 3 || k < 2 || k > n + 1) return false
  const igual = (p, q) => p[0] === q[0] && p[1] === q[1]
  for (let s = 0; s < n; s++) {
    if (!igual(anillo[s], linea[0])) continue
    for (const d of [1, -1]) {
      let ok = true
      for (let j = 1; j < k && ok; j++) ok = igual(anillo[(((s + d * j) % n) + n) % n], linea[j])
      if (ok) return true
    }
  }
  return false
}

const mismasCoords = (a, b) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1])
export const anilloDe = (f) => f.geometry.coordinates[0]
export const lineaDe = (f) => f.geometry.coordinates

// ------------------------------------------------------------- lectura
const sha256 = (archivo) => createHash('sha256').update(fs.readFileSync(archivo)).digest('hex')

/** Lee la copia y su ajuste. Con la carpeta revisada, exige las huellas. */
export function leerDatos(dir = DATOS_REVISADOS) {
  const carpeta = path.resolve(dir)
  const revisados = carpeta === DATOS_REVISADOS
  const huellas = {}
  for (const nombre of Object.keys(HUELLAS)) {
    const archivo = path.join(carpeta, nombre)
    if (!fs.existsSync(archivo)) throw new Error(`Falta ${archivo}`)
    huellas[nombre] = sha256(archivo)
    if (revisados && huellas[nombre] !== HUELLAS[nombre]) {
      throw new Error(
        `${nombre} no es el archivo que se revisó (SHA-256 ${huellas[nombre].slice(0, 16)}, se esperaba ` +
          `${HUELLAS[nombre].slice(0, 16)}). No se arma ningún plan con datos distintos de los revisados.`,
      )
    }
  }
  const leer = (nombre) => JSON.parse(fs.readFileSync(path.join(carpeta, nombre), 'utf8'))
  return {
    carpeta,
    revisados,
    huellas,
    manzanas0: leer('manzanas.geojson').features,
    lados0: leer('lados.geojson').features,
    manzanas1: leer('ajustado/manzanas.geojson').features,
    lados1: leer('ajustado/lados.geojson').features,
    territorios: leer('territorios.json').territorios,
    eventos: leer('cobertura-eventos.json').eventos,
  }
}

export function leerExcluidas(archivo = ARCHIVO_EXCLUIDAS) {
  return JSON.parse(fs.readFileSync(archivo, 'utf8')).manzanas
}

// ------------------------------------------------------------- plan
const numero = (nombre) => (/^\d+(\.\d+)?$/.test(nombre) ? Number(nombre) : Infinity)
const porNombre = (a, b) => numero(a.territorio) - numero(b.territorio) || a.territorio.localeCompare(b.territorio)

/**
 * Arma las tandas. Falla si los datos no son coherentes o si alguna manzana
 * que no está en `excluidas` no pasaría las comprobaciones del servidor.
 */
export function armarPlan(datos, excluidas = []) {
  const { manzanas0, lados0, manzanas1, lados1, territorios, eventos } = datos
  const M1 = new Map(manzanas1.map((f) => [f.id, f]))
  const L1 = new Map(lados1.map((f) => [f.id, f]))
  const nombreDe = new Map(territorios.map((t) => [t.id, String(t.name)]))
  if (M1.size !== manzanas0.length || L1.size !== lados0.length) {
    throw new Error('El ajuste no tiene la misma cantidad de manzanas o de lados que la copia.')
  }

  const ladosDe = new Map()
  for (const l of lados0) {
    const n = L1.get(l.id)
    if (!n) throw new Error(`El ajuste no trae el lado ${l.id}`)
    for (const clave of ['manzana_id', 'territory_id', 'orden', 'geometry_version']) {
      if (n.properties[clave] !== l.properties[clave]) throw new Error(`El ajuste cambia ${clave} del lado ${l.id}`)
    }
    if (!ladosDe.has(l.properties.manzana_id)) ladosDe.set(l.properties.manzana_id, [])
    ladosDe.get(l.properties.manzana_id).push({ antes: l, despues: n, cambia: !mismasCoords(lineaDe(l), lineaDe(n)) })
  }
  const conMarca = new Set(eventos.map((e) => e.lado_id))
  const fuera = new Map(excluidas.map((e) => [e.id, e]))
  const limite = TOPE_M + TOLERANCIA_M

  const porTerritorio = new Map()
  const excluidasUsadas = []
  const sinCambio = []
  for (const m of manzanas0) {
    const n = M1.get(m.id)
    if (!n) throw new Error(`El ajuste no trae la manzana ${m.id}`)
    for (const clave of ['territory_id', 'label', 'orden', 'geometry_version']) {
      if (n.properties[clave] !== m.properties[clave]) throw new Error(`El ajuste cambia ${clave} de la manzana ${m.id}`)
    }
    const territorio = nombreDe.get(m.properties.territory_id)
    if (territorio == null) throw new Error(`La manzana ${m.id} es de un territorio que no está en la copia`)
    const que = `${territorio}/${m.properties.label}`
    const lados = (ladosDe.get(m.id) || []).sort((a, b) => a.antes.properties.orden - b.antes.properties.orden)
    const cambia = !mismasCoords(anilloDe(m), anilloDe(n))
    if (!cambia) {
      if (lados.some((l) => l.cambia)) throw new Error(`En ${que} cambia un lado pero no la manzana`)
      sinCambio.push(m.id)
      continue
    }

    // Las mismas comprobaciones que el servidor.
    const problemas = []
    let mov = movimientoM(anilloDe(m), anilloDe(n))
    const motivo = motivoInvalida(anilloDe(n), true)
    if (motivo) problemas.push(`el dibujo nuevo no es válido: ${motivo}`)
    if (anilloDe(n).length > anilloDe(m).length) problemas.push('el dibujo nuevo agrega vértices')
    if (mov > limite) problemas.push(`se mueve ${mov.toFixed(2)} m`)
    for (const l of lados) {
      const orden = l.antes.properties.orden
      const linea = lineaDe(l.cambia ? l.despues : l.antes)
      if (!lineaSobreAnillo(anilloDe(n), linea)) problemas.push(`la cuadra ${orden} queda fuera del borde nuevo`)
      if (!l.cambia) continue
      const motivoL = motivoInvalida(linea, false)
      if (motivoL) problemas.push(`la cuadra ${orden} no es válida: ${motivoL}`)
      if (linea.length > lineaDe(l.antes).length) problemas.push(`la cuadra ${orden} gana vértices`)
      const movL = movimientoM(lineaDe(l.antes), linea)
      if (movL > limite) problemas.push(`la cuadra ${orden} cambia de recorrido (${movL.toFixed(1)} m)`)
      mov = Math.max(mov, movL)
    }

    const excluida = fuera.get(m.id)
    if (excluida) {
      if (!problemas.length) throw new Error(`excluidas.json nombra ${que}, pero su ajuste ya pasa las comprobaciones`)
      excluidasUsadas.push({
        id: m.id, territorio, letra: m.properties.label, motivo: excluida.motivo, problemas,
        cuadras_marcadas: lados.filter((l) => conMarca.has(l.antes.id)).length,
      })
      continue
    }
    if (problemas.length) {
      throw new Error(
        `El ajuste de ${que} (${m.id}) no pasaría las comprobaciones de la base: ${problemas.join('; ')}. ` +
          'Hay que corregir el ajuste o anotar la manzana en excluidas.json.',
      )
    }

    if (!porTerritorio.has(m.properties.territory_id)) {
      porTerritorio.set(m.properties.territory_id, { manzanas: [], lados: [], mov: 0, marcadas: 0 })
    }
    const t = porTerritorio.get(m.properties.territory_id)
    t.mov = Math.max(t.mov, mov)
    t.manzanas.push({
      id: m.id,
      antes: m.geometry,
      despues: n.geometry,
      lat: n.properties.lat,
      lng: n.properties.lng,
      area_m2: n.properties.area_m2,
    })
    for (const l of lados) {
      if (!l.cambia) continue
      if (conMarca.has(l.antes.id)) t.marcadas++
      t.lados.push({
        id: l.antes.id,
        manzana_id: m.id,
        antes: l.antes.geometry,
        despues: l.despues.geometry,
        largo_m: l.despues.properties.largo_m,
        rumbo_grados: l.despues.properties.rumbo_grados,
        medio_lat: l.despues.properties.medio_lat,
        medio_lng: l.despues.properties.medio_lng,
      })
    }
  }
  for (const e of excluidas) {
    if (!excluidasUsadas.some((u) => u.id === e.id)) {
      throw new Error(`excluidas.json nombra la manzana ${e.id}, que no cambia o no está en la copia`)
    }
  }

  // Cuadras con marca por territorio (de todo el territorio, cambien o no).
  const marcadasPorTerritorio = new Map()
  for (const l of lados0) {
    if (!conMarca.has(l.id)) continue
    marcadasPorTerritorio.set(l.properties.territory_id, (marcadasPorTerritorio.get(l.properties.territory_id) || 0) + 1)
  }

  const tandas = [...porTerritorio].map(([territory_id, t]) => {
    const territorio = nombreDe.get(territory_id)
    const etiqueta = `ajuste-manzanas-2026-12 T${territorio}`
    const porId = (a, b) => a.id.localeCompare(b.id)
    return {
      territory_id,
      territorio,
      cambios: { territory_id, etiqueta, manzanas: t.manzanas.sort(porId), lados: t.lados.sort(porId) },
      resumen: {
        manzanas: t.manzanas.length,
        lados: t.lados.length,
        mov_max_m: Math.round(t.mov * 1000) / 1000,
        cuadras_marcadas: marcadasPorTerritorio.get(territory_id) || 0,
        cuadras_marcadas_que_cambian: t.marcadas,
      },
    }
  })

  // Orden de aplicación: primero los territorios sin cuadras marcadas; después
  // los que tienen, de menos a más; el 14, último.
  const peso = (t) => (AL_FINAL.includes(t.territorio) ? 2 : t.resumen.cuadras_marcadas > 0 ? 1 : 0)
  tandas.sort((a, b) => peso(a) - peso(b) ||
    (peso(a) === 1 ? a.resumen.cuadras_marcadas - b.resumen.cuadras_marcadas : 0) || porNombre(a, b))

  return {
    tandas,
    excluidas: excluidasUsadas,
    totales: {
      manzanas_en_la_copia: manzanas0.length,
      lados_en_la_copia: lados0.length,
      manzanas: tandas.reduce((s, t) => s + t.resumen.manzanas, 0),
      lados: tandas.reduce((s, t) => s + t.resumen.lados, 0),
      mov_max_m: Math.max(0, ...tandas.map((t) => t.resumen.mov_max_m)),
      territorios: tandas.length,
      manzanas_sin_cambio: sinCambio.length,
      cuadras_marcadas: [...marcadasPorTerritorio.values()].reduce((s, n) => s + n, 0),
    },
  }
}

/** Se queda con los territorios pedidos (`solo`) y saca los de `menos`. Por nombre. */
export function filtrarTandas(tandas, { solo, menos } = {}) {
  const nombres = new Set(tandas.map((t) => t.territorio))
  for (const n of [...(solo || []), ...(menos || [])]) {
    if (!nombres.has(n)) throw new Error(`No hay una tanda para el territorio «${n}»`)
  }
  return tandas.filter((t) => (!solo || solo.includes(t.territorio)) && !(menos || []).includes(t.territorio))
}

/**
 * Cómo tiene que estar la base: lo ajustado para las manzanas y los lados de
 * las tandas aplicadas (`aplicadas`: ids de territorio) y la copia para el resto.
 */
export function estadoEsperado(datos, plan, aplicadas) {
  const nuevasM = new Map(), nuevosL = new Map()
  for (const t of plan.tandas) {
    if (!aplicadas.has(t.territory_id)) continue
    for (const m of t.cambios.manzanas) nuevasM.set(m.id, m)
    for (const l of t.cambios.lados) nuevosL.set(l.id, l)
  }
  const manzanas = new Map(datos.manzanas0.map((f) => {
    const n = nuevasM.get(f.id), p = f.properties
    return [f.id, n
      ? { ajustada: true, territory_id: p.territory_id, label: p.label, orden: p.orden, geometry_version: p.geometry_version, geometry_geojson: n.despues, lat: n.lat, lng: n.lng, area_m2: n.area_m2 }
      : { ajustada: false, territory_id: p.territory_id, label: p.label, orden: p.orden, geometry_version: p.geometry_version, geometry_geojson: f.geometry, lat: p.lat, lng: p.lng, area_m2: p.area_m2, updated_at: p.updated_at }]
  }))
  const lados = new Map(datos.lados0.map((f) => {
    const n = nuevosL.get(f.id), p = f.properties
    const base = { manzana_id: p.manzana_id, territory_id: p.territory_id, orden: p.orden, geometry_version: p.geometry_version }
    return [f.id, n
      ? { ...base, ajustado: true, geometry_geojson: n.despues, largo_m: n.largo_m, rumbo_grados: n.rumbo_grados, medio_lat: n.medio_lat, medio_lng: n.medio_lng }
      : { ...base, ajustado: false, geometry_geojson: f.geometry, largo_m: p.largo_m, rumbo_grados: p.rumbo_grados, medio_lat: p.medio_lat, medio_lng: p.medio_lng }]
  }))
  return { manzanas, lados }
}

/** Tabla de texto del plan: qué cambia por territorio, en el orden en que se aplicaría. */
export function textoDelPlan(plan, tandas = plan.tandas) {
  const filas = [['Territorio', 'Manzanas', 'Lados', 'Mov. máx (m)', 'Cuadras marcadas']]
  for (const t of tandas) {
    filas.push([t.territorio, t.resumen.manzanas, t.resumen.lados, t.resumen.mov_max_m.toFixed(2), t.resumen.cuadras_marcadas || ''])
  }
  const anchos = filas[0].map((_, i) => Math.max(...filas.map((f) => String(f[i]).length)))
  const lineas = filas.map((f) => f.map((v, i) => String(v).padStart(anchos[i])).join('  '))
  const total = {
    manzanas: tandas.reduce((s, t) => s + t.resumen.manzanas, 0),
    lados: tandas.reduce((s, t) => s + t.resumen.lados, 0),
    mov: Math.max(0, ...tandas.map((t) => t.resumen.mov_max_m)),
  }
  lineas.push('')
  lineas.push(
    `${tandas.length} tandas (una por territorio): ${total.manzanas} manzanas y ${total.lados} lados cambian; ` +
      `movimiento máximo ${total.mov.toFixed(2)} m (tope ${TOPE_M} m + ${TOLERANCIA_M} m de redondeo).`,
  )
  lineas.push(
    `La copia tiene ${plan.totales.manzanas_en_la_copia} manzanas y ${plan.totales.lados_en_la_copia} lados; ` +
      `${plan.totales.cuadras_marcadas} cuadras con marca.`,
  )
  for (const e of plan.excluidas) {
    lineas.push(`Queda como está ${e.territorio}/${e.letra}: ${e.motivo}`)
  }
  return lineas.join('\n')
}
