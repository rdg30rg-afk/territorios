// Deshace tandas del ajuste de manzanas con revertir_ajuste_geometria_v1: cada
// manzana y cada lado de la tanda vuelve a como estaba antes de aplicarla.
//
//   node scripts/ajuste-manzanas/revertir.mjs --acta <archivo>
//       Sólo muestra qué tandas del acta se revertirían. No se conecta.
//
//   node scripts/ajuste-manzanas/revertir.mjs --acta <archivo> --ejecutar
//       Revierte TODAS las tandas aplicadas del acta, de la última a la
//       primera. Antes hace validar todas; si la base no puede devolver
//       alguna (por ejemplo, porque ese territorio se volvió a publicar desde
//       el editor), no revierte ninguna.
//
//   node scripts/ajuste-manzanas/revertir.mjs --tanda <uuid> [--acta <archivo>] --ejecutar
//       Revierte una sola tanda.
//
// Opciones: --solo 14,59 (con --acta: sólo esos territorios).
// Cada tanda es todo o nada, y revertir dos veces la misma no cambia nada.
//
// Hacen falta SUPABASE_PROJECT_REF=rkmioktcsgqqjshrlkmy y
// SUPABASE_SERVICE_ROLE_KEY_FILE (archivo con la clave; nunca se imprime).
import path from 'node:path'
import { argumentos, guardarActa, leerActa, lista, terminarCon } from './acta.mjs'
import { PROYECTO } from './plan.mjs'

const FUNCION = 'revertir_ajuste_geometria_v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

try {
  await principal()
} catch (error) {
  terminarCon(error)
}

async function principal() {
  const op = argumentos(['acta', 'tanda', 'solo'], ['ejecutar'])
  if (!op.acta && !op.tanda) throw new Error('Decime qué revertir: --acta <archivo> (todas las de un acta) o --tanda <uuid>.')
  if (op.tanda && !UUID.test(op.tanda)) throw new Error('--tanda tiene que ser el identificador (UUID) de una tanda.')
  if (op.tanda && op.solo) throw new Error('--solo va con --acta, no con --tanda.')

  const archivoActa = op.acta ? path.resolve(op.acta) : null
  const acta = archivoActa ? leerActa(archivoActa) : null

  // Qué tandas: la pedida, o las aplicadas del acta, de la última a la primera.
  let tandas
  if (op.tanda) {
    const enActa = acta?.tandas.find((e) => e.operation_id === op.tanda)
    if (acta && !enActa) throw new Error('Esa tanda no está en el acta.')
    tandas = [enActa || { operation_id: op.tanda, territorio: '?', estado: 'aplicada' }]
  } else {
    const solo = lista(op.solo)
    for (const nombre of solo || []) {
      if (!acta.tandas.some((e) => e.territorio === nombre)) throw new Error(`El acta no tiene una tanda del territorio «${nombre}».`)
    }
    tandas = acta.tandas
      .filter((e) => ['aplicada', 'incierta'].includes(e.estado))
      .filter((e) => !solo || solo.includes(e.territorio))
      .reverse()
  }
  if (!tandas.length) {
    console.log('No hay tandas aplicadas para revertir.')
    return
  }
  console.log(`Tandas a revertir (${tandas.length}): territorios ${tandas.map((e) => e.territorio).join(', ')}.`)
  if (!op.ejecutar) {
    console.log('\nSIMULACIÓN: no se conectó a la base y no cambió nada. Para revertir de verdad: --ejecutar.')
    return
  }

  const { conectar } = await import('./conexion.mjs')
  const base = await conectar()
  console.log(`Base: ${base.ensayo ? `ENSAYO LOCAL (${base.base})` : `proyecto ${PROYECTO}`}`)

  // 1. Que la base diga si puede devolver todas, antes de devolver ninguna.
  const rechazos = []
  for (const entrada of tandas) {
    try {
      await base.rpc(FUNCION, { p_operation_id: entrada.operation_id, p_solo_validar: true })
    } catch (error) {
      if (error.sinRespuesta) throw error
      // Una tanda «incierta» que nunca llegó a aplicarse no tiene nada que devolver.
      if (entrada.estado === 'incierta' && /No existe una tanda/.test(error.message)) {
        entrada.noAplicada = true
        continue
      }
      rechazos.push(`  territorio ${entrada.territorio} (${entrada.operation_id}): ${error.message}`)
    }
  }
  if (rechazos.length) {
    console.error(`\nLa base no puede revertir ${rechazos.length} de ${tandas.length} tandas:`)
    console.error(rechazos.join('\n'))
    throw new Error('no se revirtió ninguna. Dejá esas afuera con --solo, o volvé con el respaldo.')
  }

  // 2. Revertir.
  let hechas = 0
  for (const entrada of tandas) {
    if (entrada.noAplicada) {
      Object.assign(entrada, { estado: 'pendiente', error: undefined, noAplicada: undefined })
      if (acta) guardarActa(archivoActa, acta)
      console.log(`  territorio ${entrada.territorio}: no había llegado a aplicarse`)
      continue
    }
    try {
      const r = await base.rpc(FUNCION, { p_operation_id: entrada.operation_id, p_solo_validar: false })
      Object.assign(entrada, { estado: 'revertida', revertida_at: r.revertido_at, error: undefined })
      if (acta) guardarActa(archivoActa, acta)
      hechas++
      console.log(`  territorio ${entrada.territorio}: ${r.manzanas} manzanas y ${r.lados} lados devueltos  (${entrada.operation_id})${r.ya_revertida ? ' [ya estaba]' : ''}`)
    } catch (error) {
      console.error(`\nSE DETUVO en el territorio ${entrada.territorio}: ${error.message}`)
      console.error(`Se revirtieron ${hechas} tandas; el resto sigue aplicado. Se puede volver a correr: no repite las ya revertidas.`)
      process.exit(1)
    }
  }
  console.log(`\nREVERTIDO: ${hechas} tandas.`)
  if (archivoActa) console.log(`Verificá:  node scripts/ajuste-manzanas/verificar.mjs --acta "${archivoActa}"`)
}
