// Aplica en la base el ajuste de manzanas ya calculado, por tandas (una por
// territorio), con la función ajustar_geometria_en_su_lugar_v1.
//
//   node scripts/ajuste-manzanas/aplicar.mjs
//       Sólo simula: arma las tandas con los datos revisados y muestra qué
//       cambiaría por territorio. No se conecta a nada.
//
//   node scripts/ajuste-manzanas/aplicar.mjs --comprobar
//       Le pide a la base que valide cada tanda SIN escribir (ids vigentes,
//       dibujo igual al de la copia, tope de movimiento). No cambia nada.
//
//   node scripts/ajuste-manzanas/aplicar.mjs --ejecutar --respaldo <carpeta>
//       1. Exige en <carpeta> un manifiesto de copia de este proyecto de menos
//          de 24 horas, con manzanas, lados y eventos de cobertura.
//       2. Hace validar TODAS las tandas; si la base rechazaría alguna, no
//          aplica ninguna.
//       3. Anota qué cuadras tienen marca y aplica tanda por tanda. Si una
//          falla, se detiene y dice cuáles quedaron aplicadas.
//       4. Deja un acta local con el identificador de cada tanda (hace falta
//          para verificar.mjs y revertir.mjs).
//
// Opciones: --solo 1,20   --menos 14   --acta <archivo>   --datos <carpeta>
// Con --acta de una corrida anterior, sigue donde quedó: repetir una tanda ya
// aplicada no cambia nada (la base reconoce el identificador).
//
// Hacen falta SUPABASE_PROJECT_REF=rkmioktcsgqqjshrlkmy y
// SUPABASE_SERVICE_ROLE_KEY_FILE (archivo con la clave; nunca se imprime).
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  FORMATO_ACTA, actaPorDefecto, argumentos, comprobarRespaldo, guardarActa, leerActa, lista, terminarCon,
} from './acta.mjs'
import { PROYECTO, armarPlan, filtrarTandas, leerDatos, leerExcluidas, textoDelPlan } from './plan.mjs'

const FUNCION = 'ajustar_geometria_en_su_lugar_v1'

try {
  await principal()
} catch (error) {
  terminarCon(error)
}

function excluidasDe(datos) {
  if (datos.revisados) return leerExcluidas()
  const propias = path.join(datos.carpeta, 'excluidas.json')
  return fs.existsSync(propias) ? leerExcluidas(propias) : []
}

async function principal() {
  const op = argumentos(['respaldo', 'acta', 'solo', 'menos', 'datos'], ['ejecutar', 'comprobar'])
  if (op.ejecutar && op.comprobar) throw new Error('Elegí --comprobar o --ejecutar, no los dos.')

  const datos = leerDatos(op.datos)
  const plan = armarPlan(datos, excluidasDe(datos))
  const tandas = filtrarTandas(plan.tandas, { solo: lista(op.solo), menos: lista(op.menos) })
  if (!tandas.length) throw new Error('No queda ninguna tanda para aplicar.')

  console.log(datos.revisados
    ? 'Datos: la copia del 5-dic y el ajuste que se revisó (huellas comprobadas).'
    : `Datos: ${datos.carpeta} (OJO: no es la carpeta revisada).`)
  console.log(textoDelPlan(plan, tandas))

  if (!op.ejecutar && !op.comprobar) {
    console.log('\nSIMULACIÓN: no se conectó a la base y no cambió nada.')
    console.log('Para que la base valide sin escribir: --comprobar. Para aplicar: --ejecutar --respaldo <carpeta>.')
    return
  }

  let respaldo = null
  if (op.ejecutar) {
    if (!op.respaldo) throw new Error('--ejecutar exige --respaldo <carpeta> con una copia de menos de 24 horas.')
    respaldo = comprobarRespaldo(op.respaldo)
    console.log(`\nRespaldo: ${respaldo.carpeta}, de hace ${respaldo.horas} h ` +
      `(${Object.entries(respaldo.tablas).map(([t, n]) => `${t}: ${n}`).join(', ')}).`)
  }

  // El acta: la de una corrida anterior (para seguir) o una nueva.
  const archivoActa = path.resolve(op.acta || actaPorDefecto())
  const acta = fs.existsSync(archivoActa)
    ? leerActa(archivoActa)
    : { formato: FORMATO_ACTA, proyecto: PROYECTO, creada: new Date().toISOString(), tandas: [] }
  if (acta.datos && JSON.stringify(acta.datos.huellas) !== JSON.stringify(datos.huellas)) {
    throw new Error('El acta es de una corrida con otros datos. Usá un acta nueva.')
  }
  acta.datos = { carpeta: datos.carpeta, revisados: datos.revisados, huellas: datos.huellas }
  acta.excluidas = plan.excluidas.map(({ id, territorio, letra, motivo }) => ({ id, territorio, letra, motivo }))
  if (respaldo) acta.respaldo = respaldo
  const entradaDe = (tanda) => {
    let entrada = acta.tandas.find((e) => e.territory_id === tanda.territory_id)
    if (!entrada) {
      entrada = {
        territorio: tanda.territorio, territory_id: tanda.territory_id, operation_id: randomUUID(),
        estado: 'pendiente', manzanas: tanda.resumen.manzanas, lados: tanda.resumen.lados,
      }
      acta.tandas.push(entrada)
    }
    return entrada
  }

  const { conectar } = await import('./conexion.mjs')
  const base = await conectar()
  console.log(`\nBase: ${base.ensayo ? `ENSAYO LOCAL (${base.base})` : `proyecto ${PROYECTO}`}`)

  // 1. Que la base valide todo antes de escribir nada.
  console.log(`\nValidando ${tandas.length} tandas en la base (sin escribir)…`)
  const rechazos = []
  for (const tanda of tandas) {
    const entrada = entradaDe(tanda)
    if (entrada.estado === 'revertida') {
      throw new Error(`La tanda del territorio ${tanda.territorio} de esta acta ya se revirtió. Para aplicarla de nuevo, empezá un acta nueva.`)
    }
    try {
      const r = await base.rpc(FUNCION, { p_operation_id: entrada.operation_id, p_cambios: tanda.cambios, p_solo_validar: true })
      if (r.manzanas !== tanda.resumen.manzanas || r.lados !== tanda.resumen.lados) {
        throw new Error(`la base contó ${r.manzanas} manzanas y ${r.lados} lados, y la tanda trae ${tanda.resumen.manzanas} y ${tanda.resumen.lados}`)
      }
    } catch (error) {
      if (error.sinRespuesta) throw error
      rechazos.push(`  territorio ${tanda.territorio}: ${error.message}`)
    }
  }
  if (rechazos.length) {
    console.error(`\nLa base rechazaría ${rechazos.length} de ${tandas.length} tandas:`)
    console.error(rechazos.join('\n'))
    throw new Error('no se aplicó ninguna tanda. Arreglá lo de arriba, o dejá esos territorios afuera con --menos.')
  }
  console.log(`Las ${tandas.length} tandas pasan la validación de la base.`)
  if (op.comprobar) {
    console.log('\nCOMPROBACIÓN: la base no cambió. Para aplicar: --ejecutar --respaldo <carpeta>.')
    return
  }

  // 2. Qué cuadras tienen marca ahora (para comprobar después que son las mismas).
  if (!acta.marcas_antes) {
    const vigentes = new Set((await base.leer('manzana_lados', ['id'], { vigentes: true })).map((f) => f.id))
    const eventos = await base.leer('cobertura_eventos', ['id', 'lado_id'])
    const marcadas = [...new Set(eventos.map((e) => e.lado_id))].filter((id) => vigentes.has(id)).sort()
    acta.marcas_antes = { tomada: new Date().toISOString(), eventos: eventos.length, lados_vigentes: vigentes.size, cuadras_marcadas: marcadas }
  }
  guardarActa(archivoActa, acta)
  console.log(`\nAntes de aplicar: ${acta.marcas_antes.cuadras_marcadas.length} cuadras vigentes con marca (${acta.marcas_antes.eventos} eventos).`)
  console.log(`Acta: ${archivoActa}`)

  // 3. Aplicar, tanda por tanda.
  console.log('')
  let fallo = null
  for (const tanda of tandas) {
    const entrada = entradaDe(tanda)
    if (entrada.estado === 'aplicada') {
      console.log(`  territorio ${tanda.territorio}: ya estaba aplicada (${entrada.operation_id})`)
      continue
    }
    try {
      const r = await base.rpc(FUNCION, { p_operation_id: entrada.operation_id, p_cambios: tanda.cambios, p_solo_validar: false })
      Object.assign(entrada, { estado: 'aplicada', aplicada_at: r.aplicado_at, mov_max_m: r.mov_max_m, error: undefined })
      guardarActa(archivoActa, acta)
      console.log(`  territorio ${tanda.territorio}: ${r.manzanas} manzanas y ${r.lados} lados, mov. máx ${Number(r.mov_max_m).toFixed(2)} m  (${entrada.operation_id})${r.repetida ? ' [ya estaba]' : ''}`)
    } catch (error) {
      Object.assign(entrada, { estado: error.sinRespuesta ? 'incierta' : 'fallida', error: error.message })
      guardarActa(archivoActa, acta)
      fallo = { tanda, error }
      break
    }
  }

  const aplicadas = acta.tandas.filter((e) => e.estado === 'aplicada')
  if (fallo) {
    console.error(`\nSE DETUVO en el territorio ${fallo.tanda.territorio}: ${fallo.error.message}`)
    if (fallo.error.sinRespuesta) {
      console.error('No se sabe si esa tanda llegó a aplicarse. Volvé a correr con la misma acta: repetirla no cambia nada.')
    } else {
      console.error('Esa tanda no se aplicó (cada tanda es todo o nada).')
    }
    console.error(`Quedaron aplicadas ${aplicadas.length}: territorios ${aplicadas.map((e) => e.territorio).join(', ') || '(ninguno)'}.`)
    console.error(`Para seguir:   node scripts/ajuste-manzanas/aplicar.mjs --ejecutar --respaldo <carpeta> --acta "${archivoActa}"`)
    console.error(`Para deshacer: node scripts/ajuste-manzanas/revertir.mjs --acta "${archivoActa}" --ejecutar`)
    process.exit(1)
  }

  console.log(`\nAPLICADO: ${aplicadas.length} tandas, ${aplicadas.reduce((s, e) => s + e.manzanas, 0)} manzanas y ` +
    `${aplicadas.reduce((s, e) => s + e.lados, 0)} lados.`)
  console.log(`Ahora verificá:  node scripts/ajuste-manzanas/verificar.mjs --acta "${archivoActa}"`)
  console.log(`Para deshacer:   node scripts/ajuste-manzanas/revertir.mjs --acta "${archivoActa}" --ejecutar`)
}
