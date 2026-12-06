// Después de aplicar (o de revertir): compara lo que hay en la base con lo que
// tendría que haber, y cuenta que las cuadras marcadas sigan siendo las mismas.
//
//   node scripts/ajuste-manzanas/verificar.mjs --acta <archivo>
//
// Con el acta sabe qué tandas están aplicadas: para esas espera el dibujo
// ajustado, y para todo lo demás (también las tandas revertidas), la copia
// del 5-dic tal cual. Sólo lee. Sale con 1 si algo no coincide.
//
// Mira, sobre las manzanas y los lados vigentes:
//   - que sean los mismos identificadores que en la copia (ni uno más ni menos);
//   - que cada dibujo y sus datos derivados sean los esperados, y que no haya
//     cambiado territorio, letra, orden, manzana ni versión de geometría;
//   - que ningún dibujo sea inválido y cuánto se movió el que más;
//   - que toda cuadra que tenía marca antes de aplicar siga vigente y con marca.
//
// Hacen falta SUPABASE_PROJECT_REF=rkmioktcsgqqjshrlkmy y
// SUPABASE_SERVICE_ROLE_KEY_FILE (archivo con la clave; nunca se imprime).
import fs from 'node:fs'
import path from 'node:path'
import { argumentos, leerActa, terminarCon } from './acta.mjs'
import {
  PROYECTO, TOLERANCIA_M, TOPE_M, anilloDe, armarPlan, estadoEsperado, leerDatos, leerExcluidas, lineaDe,
  motivoInvalida, movimientoM,
} from './plan.mjs'

const mismasCoords = (a, b) =>
  Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1])
const coordsDe = (geom) => (geom?.type === 'Polygon' ? geom.coordinates?.[0] : geom?.coordinates)
const mismaGeometria = (a, b) => a?.type === b?.type && mismasCoords(coordsDe(a), coordsDe(b))

// Instante con microsegundos (Date sólo guarda milisegundos).
function micros(iso) {
  const partes = String(iso).match(/^(.*?)(?:\.(\d{1,6}))?(Z|[+-]\d\d(?::?\d\d)?)$/)
  if (!partes) return null
  return BigInt(Date.parse(partes[1] + partes[3])) * 1000n + BigInt((partes[2] || '').padEnd(6, '0'))
}

/**
 * Compara la base con lo esperado. `acta` dice qué tandas están aplicadas y
 * qué cuadras tenían marca. Devuelve { ok, numeros, lineas, problemas }.
 */
export function compararConLaBase({ datos, plan, acta, manzanasBD, ladosBD, eventosBD }) {
  const aplicadas = new Set(acta.tandas.filter((e) => e.estado === 'aplicada').map((e) => e.territory_id))
  const esperado = estadoEsperado(datos, plan, aplicadas)
  const problemas = []
  const anotar = (texto) => { if (problemas.length < 40) problemas.push(texto) }

  const M = new Map(manzanasBD.map((f) => [f.id, f]))
  const L = new Map(ladosBD.map((f) => [f.id, f]))
  const n = {
    tandas_aplicadas: aplicadas.size,
    manzanas_vigentes: M.size, lados_vigentes: L.size,
    manzanas_faltan: 0, manzanas_sobran: 0, lados_faltan: 0, lados_sobran: 0,
    manzanas_ajustadas: 0, lados_ajustados: 0,
    manzanas_distintas: 0, lados_distintos: 0, identidad_distinta: 0,
    invalidas: 0, mov_max_m: 0,
  }

  for (const id of M.keys()) if (!esperado.manzanas.has(id)) { n.manzanas_sobran++; anotar(`manzana vigente que no estaba en la copia: ${id}`) }
  for (const id of L.keys()) if (!esperado.lados.has(id)) { n.lados_sobran++; anotar(`lado vigente que no estaba en la copia: ${id}`) }

  for (const [id, e] of esperado.manzanas) {
    const f = M.get(id)
    if (!f) { n.manzanas_faltan++; anotar(`manzana de la copia que ya no está vigente: ${id}`); continue }
    if (e.ajustada) n.manzanas_ajustadas++
    if (f.territory_id !== e.territory_id || f.label !== e.label || f.orden !== e.orden || f.geometry_version !== e.geometry_version) {
      n.identidad_distinta++; anotar(`manzana ${id}: cambió territorio, letra, orden o versión de geometría`)
    }
    const igual = mismaGeometria(f.geometry_geojson, e.geometry_geojson) &&
      f.lat === e.lat && f.lng === e.lng && f.area_m2 === e.area_m2 &&
      (e.ajustada || micros(f.updated_at) === micros(e.updated_at))
    if (!igual) { n.manzanas_distintas++; anotar(`manzana ${id}: no está como se esperaba (${e.ajustada ? 'ajustada' : 'como en la copia'})`) }
    const anillo = coordsDe(f.geometry_geojson)
    const motivo = f.geometry_geojson?.type === 'Polygon' ? motivoInvalida(anillo, true) : 'no es un polígono'
    if (motivo) { n.invalidas++; anotar(`manzana ${id}: dibujo inválido (${motivo})`) }
  }
  for (const [id, e] of esperado.lados) {
    const f = L.get(id)
    if (!f) { n.lados_faltan++; anotar(`lado de la copia que ya no está vigente: ${id}`); continue }
    if (e.ajustado) n.lados_ajustados++
    if (f.manzana_id !== e.manzana_id || f.territory_id !== e.territory_id || f.orden !== e.orden || f.geometry_version !== e.geometry_version) {
      n.identidad_distinta++; anotar(`lado ${id}: cambió manzana, territorio, orden o versión de geometría`)
    }
    const igual = mismaGeometria(f.geometry_geojson, e.geometry_geojson) && f.largo_m === e.largo_m &&
      f.rumbo_grados === e.rumbo_grados && f.medio_lat === e.medio_lat && f.medio_lng === e.medio_lng
    if (!igual) { n.lados_distintos++; anotar(`lado ${id}: no está como se esperaba (${e.ajustado ? 'ajustado' : 'como en la copia'})`) }
    const motivo = f.geometry_geojson?.type === 'LineString' ? motivoInvalida(coordsDe(f.geometry_geojson), false) : 'no es una línea'
    if (motivo) { n.invalidas++; anotar(`lado ${id}: dibujo inválido (${motivo})`) }
  }

  // Cuánto se movió, contra la copia, lo que hay hoy en la base.
  for (const f of datos.manzanas0) {
    const b = M.get(f.id)
    if (b?.geometry_geojson?.type === 'Polygon') n.mov_max_m = Math.max(n.mov_max_m, movimientoM(anilloDe(f), coordsDe(b.geometry_geojson)))
  }
  for (const f of datos.lados0) {
    const b = L.get(f.id)
    if (b?.geometry_geojson?.type === 'LineString') n.mov_max_m = Math.max(n.mov_max_m, movimientoM(lineaDe(f), coordsDe(b.geometry_geojson)))
  }
  n.mov_max_m = Math.round(n.mov_max_m * 1000) / 1000
  if (n.mov_max_m > TOPE_M + TOLERANCIA_M) anotar(`hay un dibujo que se movió ${n.mov_max_m} m contra la copia`)

  // Marcas: mismas cuadras (mismo identificador de lado, vigente y con evento).
  const conEvento = new Set(eventosBD.map((e) => e.lado_id))
  const ahora = new Set([...conEvento].filter((id) => L.has(id)))
  const antes = acta.marcas_antes?.cuadras_marcadas || null
  const enLaCopia = new Set(datos.eventos.map((e) => e.lado_id).filter((id) => esperado.lados.has(id)))
  n.cuadras_marcadas_copia = enLaCopia.size
  n.cuadras_marcadas_antes = antes ? antes.length : null
  n.cuadras_marcadas_ahora = ahora.size
  const referencia = antes || [...enLaCopia]
  const perdidas = referencia.filter((id) => !ahora.has(id))
  n.cuadras_marcadas_perdidas = perdidas.length
  n.cuadras_marcadas_nuevas = [...ahora].filter((id) => !referencia.includes(id)).length
  for (const id of perdidas) anotar(`la cuadra ${id} tenía marca y ya no (o dejó de estar vigente)`)

  const ok = !n.manzanas_faltan && !n.manzanas_sobran && !n.lados_faltan && !n.lados_sobran &&
    !n.manzanas_distintas && !n.lados_distintos && !n.identidad_distinta && !n.invalidas &&
    !n.cuadras_marcadas_perdidas && n.mov_max_m <= TOPE_M + TOLERANCIA_M

  const lineas = [
    `Tandas aplicadas según el acta: ${n.tandas_aplicadas}`,
    `Manzanas vigentes: ${n.manzanas_vigentes} (copia: ${esperado.manzanas.size}; faltan ${n.manzanas_faltan}, sobran ${n.manzanas_sobran})`,
    `Lados vigentes: ${n.lados_vigentes} (copia: ${esperado.lados.size}; faltan ${n.lados_faltan}, sobran ${n.lados_sobran})`,
    `Ajustados: ${n.manzanas_ajustadas} manzanas y ${n.lados_ajustados} lados; el resto, como en la copia`,
    `No están como se esperaba: ${n.manzanas_distintas} manzanas y ${n.lados_distintos} lados`,
    `Con territorio, letra, orden, manzana o versión de geometría cambiados: ${n.identidad_distinta}`,
    `Dibujos inválidos: ${n.invalidas}`,
    `Movimiento máximo contra la copia: ${n.mov_max_m.toFixed(2)} m (tope ${TOPE_M} m + ${TOLERANCIA_M} m de redondeo)`,
    `Cuadras con marca: ${antes ? `${antes.length} antes de aplicar, ` : ''}${n.cuadras_marcadas_ahora} ahora ` +
      `(${n.cuadras_marcadas_copia} en la copia del 5-dic); perdidas ${n.cuadras_marcadas_perdidas}, nuevas ${n.cuadras_marcadas_nuevas}`,
  ]
  return { ok, numeros: n, lineas, problemas }
}

async function principal() {
  const op = argumentos(['acta', 'datos', 'json'], [])
  if (!op.acta) throw new Error('Falta --acta <archivo> (la que dejó aplicar.mjs).')
  const acta = leerActa(path.resolve(op.acta))
  const datos = leerDatos(op.datos || acta.datos?.carpeta)
  if (acta.datos && JSON.stringify(acta.datos.huellas) !== JSON.stringify(datos.huellas)) {
    throw new Error('Los datos no son los de la corrida del acta.')
  }
  const propias = path.join(datos.carpeta, 'excluidas.json')
  const plan = armarPlan(datos, datos.revisados ? leerExcluidas() : fs.existsSync(propias) ? leerExcluidas(propias) : [])

  const { conectar } = await import('./conexion.mjs')
  const base = await conectar()
  console.log(`Base: ${base.ensayo ? `ENSAYO LOCAL (${base.base})` : `proyecto ${PROYECTO}`} (sólo lectura)`)
  const manzanasBD = await base.leer('territorio_manzanas',
    ['id', 'territory_id', 'label', 'orden', 'lat', 'lng', 'area_m2', 'geometry_geojson', 'geometry_version', 'updated_at'], { vigentes: true })
  const ladosBD = await base.leer('manzana_lados',
    ['id', 'manzana_id', 'territory_id', 'orden', 'geometry_geojson', 'largo_m', 'rumbo_grados', 'medio_lat', 'medio_lng', 'geometry_version'], { vigentes: true })
  const eventosBD = await base.leer('cobertura_eventos', ['id', 'lado_id'])

  const r = compararConLaBase({ datos, plan, acta, manzanasBD, ladosBD, eventosBD })
  console.log(r.lineas.join('\n'))
  if (op.json) fs.writeFileSync(path.resolve(op.json), `${JSON.stringify({ ok: r.ok, ...r.numeros, problemas: r.problemas }, null, 1)}\n`)
  if (!r.ok) {
    console.error(`\nNO COINCIDE. Primeros problemas:\n  ${r.problemas.join('\n  ')}`)
    process.exit(1)
  }
  console.log('\nTODO COINCIDE: mismos identificadores, dibujos esperados y mismas cuadras marcadas.')
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    await principal()
  } catch (error) {
    terminarCon(error)
  }
}
