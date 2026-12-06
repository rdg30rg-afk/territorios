import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { withCluster } from './helpers/postgres-local.mjs'
import { levantarPostgrestLocal } from './helpers/postgrest-local.mjs'
import { comprobarRespaldo } from '../scripts/ajuste-manzanas/acta.mjs'
import { MIGRACION_AJUSTE, RAIZ, armarBase, migraciones, psqlEn } from '../scripts/ajuste-manzanas/base-local.mjs'
import {
  ADMIN_DE_ENSAYO, CLAVE_DE_ENSAYO, HERMANO_DE_ENSAYO, archivoDeClave, cargarCopia, correrGuion, entornoDeEnsayo,
  huellasDeTablas, json, respaldoDeEnsayo, sql, sqlComo, tablasDistintas,
} from '../scripts/ajuste-manzanas/ensayo-lib.mjs'
import {
  PROYECTO, TOLERANCIA_M, TOPE_M, armarPlan, leerDatos, leerExcluidas, lineaSobreAnillo, motivoInvalida, movimientoM,
} from '../scripts/ajuste-manzanas/plan.mjs'

// Ajuste de los dibujos de las manzanas en su lugar (migración 20261206010000
// y guiones de scripts/ajuste-manzanas/). Todo corre en esta máquina: un
// Postgres descartable con el esquema entero y un PostgREST de mentira. Nunca
// usa Supabase ni credenciales reales.
//
// La muestra son los territorios 1 y 45 de la copia del 5-dic (14 manzanas,
// 71 lados, 4 cuadras marcadas). El ensayo con la copia entera es
// scripts/ajuste-manzanas/ensayo.mjs.
const port = process.env.TEST_AJUSTE_GEOMETRIA_POSTGRES_PORT || '55470'
const MUESTRA = path.resolve('tests/fixtures/ajuste-geometria')
const HISTORIAL = ['geometria_ajustes', 'geometria_ajustes_historial']
const TODO_LO_QUE_CAMBIA = [...HISTORIAL, 'manzana_lados', 'territorio_manzanas']
const copia = (valor) => structuredClone(valor)

test('la cadena local saltea 20260906020000 y aplica las dos 20260908050000 en orden de nombre', () => {
  const lista = migraciones()
  assert.ok(!lista.some((nombre) => nombre.startsWith('20260906020000_')))
  const dobles = lista.filter((nombre) => nombre.startsWith('20260908050000_'))
  assert.deepEqual(dobles, [
    '20260908050000_editor_candidatas_y_borrador_v2.sql',
    '20260908050000_informar_salidas_y_programar_grupo.sql',
  ])
  assert.ok(lista.includes(MIGRACION_AJUSTE), 'la del ajuste está en la cadena')
  assert.deepEqual(lista, [...lista].sort())
})

test('geometría: validez, cuadra sobre el borde y movimiento, como los mide la base', () => {
  const cuadrado = [[-68.5, -31.5], [-68.499, -31.5], [-68.499, -31.499], [-68.5, -31.499], [-68.5, -31.5]]
  assert.equal(motivoInvalida(cuadrado, true), null)
  // Un vértice repetido seguido se tolera: hoy ya los hay.
  assert.equal(motivoInvalida([cuadrado[0], cuadrado[0], ...cuadrado.slice(1)], true), null)
  assert.equal(motivoInvalida(cuadrado.slice(0, 4), true), 'el anillo no está cerrado')
  // Un pico que sale y vuelve a entrar cruzando el lado este.
  const cruzado = [...cuadrado.slice(0, 4), [-68.4985, -31.4995], cuadrado[0]]
  assert.equal(motivoInvalida(cruzado, true), 'el borde se cruza')
  const moño = [cuadrado[0], cuadrado[2], cuadrado[1], cuadrado[3], cuadrado[0]]
  assert.equal(motivoInvalida(moño, true), 'no tiene superficie')
  assert.equal(motivoInvalida([cuadrado[0], cuadrado[1], cuadrado[0], cuadrado[1], cuadrado[0]], true), 'el anillo tiene menos de tres vértices distintos')
  assert.equal(motivoInvalida([cuadrado[0], cuadrado[0]], false), 'todos los puntos son el mismo')
  assert.equal(motivoInvalida([cuadrado[0], [200, 0]], false), 'hay una coordenada fuera del rango geográfico')

  assert.equal(lineaSobreAnillo(cuadrado, [cuadrado[1], cuadrado[2]]), true)
  assert.equal(lineaSobreAnillo(cuadrado, [cuadrado[2], cuadrado[1]]), true, 'en el otro sentido también')
  assert.equal(lineaSobreAnillo(cuadrado, [cuadrado[3], cuadrado[0], cuadrado[1]]), true, 'pasando por el cierre')
  assert.equal(lineaSobreAnillo(cuadrado, [cuadrado[0], cuadrado[2]]), false, 'saltea un vértice')
  assert.equal(lineaSobreAnillo(cuadrado, [cuadrado[0], [-68.4995, -31.5]]), false, 'punto que no es vértice')

  // 0,00001° de latitud son 1,1054 m.
  const corrido = cuadrado.map(([lng, lat], i) => (i === 2 ? [lng, lat + 0.00001] : [lng, lat]))
  assert.ok(Math.abs(movimientoM(cuadrado, corrido) - 1.1054) < 0.001)
  assert.ok(TOPE_M + TOLERANCIA_M < 1.6)
})

test('el plan con los datos revisados: 79 tandas, lo excluido declarado y el 14 al final', () => {
  const datos = leerDatos()
  assert.equal(datos.revisados, true)
  assert.throws(() => armarPlan(datos, []), /10\/i .*no pasaría las comprobaciones de la base.*cambia de recorrido/)

  const plan = armarPlan(datos, leerExcluidas())
  assert.equal(plan.tandas.length, 79)
  assert.equal(plan.totales.manzanas, 627)
  assert.equal(plan.totales.lados, 2093)
  assert.equal(plan.totales.cuadras_marcadas, 120)
  assert.ok(plan.totales.mov_max_m <= TOPE_M + TOLERANCIA_M)
  assert.deepEqual(plan.excluidas.map((e) => `${e.territorio}/${e.letra}`), ['10/i', '62/e'])
  assert.ok(plan.excluidas.every((e) => e.cuadras_marcadas === 0), 'lo excluido no tiene cuadras marcadas')
  // Primero los que no tienen marcas; después 1, 20 y 59; el 14, último.
  assert.deepEqual(plan.tandas.slice(-4).map((t) => t.territorio), ['1', '20', '59', '14'])
  assert.ok(plan.tandas.slice(0, -4).every((t) => t.resumen.cuadras_marcadas === 0))
  // Una tanda lleva sólo lo que cambia, con el punto de partida y los mismos identificadores.
  const ids = new Set(datos.manzanas0.map((f) => f.id))
  const idsLados = new Set(datos.lados0.map((f) => f.id))
  for (const tanda of plan.tandas) {
    assert.ok(tanda.cambios.manzanas.every((m) => ids.has(m.id) && m.antes && m.despues))
    assert.ok(tanda.cambios.lados.every((l) => idsLados.has(l.id) && tanda.cambios.manzanas.some((m) => m.id === l.manzana_id)))
  }
})

test('el respaldo tiene que ser de este proyecto, de menos de 24 horas, con las tres tablas y enteras', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'territorios-respaldo-'))
  try {
    const armar = (nombre, cambios = {}, tablas = ['territorio_manzanas', 'manzana_lados', 'cobertura_eventos']) => {
      const carpeta = path.join(dir, nombre)
      fs.mkdirSync(path.join(carpeta, 'public'), { recursive: true })
      const checksums = {}, publicTables = {}
      for (const tabla of tablas) {
        const texto = `[{"id":"${tabla}"}]\n`
        fs.writeFileSync(path.join(carpeta, 'public', `${tabla}.json`), texto)
        checksums[`public/${tabla}.json`] = createHash('sha256').update(texto).digest('hex')
        publicTables[tabla] = 1
      }
      const manifiesto = { projectRef: PROYECTO, createdAt: new Date().toISOString(), publicTables, checksums, ...cambios }
      fs.writeFileSync(path.join(carpeta, 'manifest.json'), JSON.stringify(manifiesto))
      return carpeta
    }
    assert.throws(() => comprobarRespaldo(path.join(dir, 'no-existe')), /no hay un manifiesto/)
    assert.throws(() => comprobarRespaldo(armar('ajeno', { projectRef: 'otro' })), /hace falta uno de rkmioktcsgqqjshrlkmy/)
    assert.throws(() => comprobarRespaldo(armar('viejo', { createdAt: new Date(Date.now() - 24.5 * 3600000).toISOString() })), /menos de 24/)
    assert.throws(() => comprobarRespaldo(armar('futuro', { createdAt: new Date(Date.now() + 3600000).toISOString() })), /fecha futura/)
    assert.throws(() => comprobarRespaldo(armar('sin-fecha', { createdAt: undefined })), /no dice cuándo/)
    assert.throws(() => comprobarRespaldo(armar('sin-lados', {}, ['territorio_manzanas', 'cobertura_eventos'])), /no incluye la tabla manzana_lados/)
    const entero = armar('entero')
    assert.deepEqual(comprobarRespaldo(entero).tablas, { territorio_manzanas: 1, manzana_lados: 1, cobertura_eventos: 1 })
    fs.appendFileSync(path.join(entero, 'public', 'cobertura_eventos.json'), ' ')
    assert.throws(() => comprobarRespaldo(entero), /public\/cobertura_eventos\.json del respaldo no coincide con su manifiesto/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('los guiones no se conectan a otro proyecto ni con una clave que no sea la de servicio de éste', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'territorios-clave-'))
  const b64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url')
  const jwt = (datos) => `${b64({ alg: 'HS256' })}.${b64(datos)}.firma`
  const correr = (ref, clave) => correrGuion('aplicar.mjs', ['--comprobar', '--datos', MUESTRA], {
    SUPABASE_PROJECT_REF: ref,
    SUPABASE_SERVICE_ROLE_KEY_FILE: clave === null ? '' : archivoDeClave(dir, clave),
    // Aunque algo fallara, nada sale de esta máquina.
    AJUSTE_ENSAYO_URL: 'http://127.0.0.1:9',
  })
  try {
    let r = await correr('otroproyectoxxxxxxxxx', CLAVE_DE_ENSAYO)
    assert.match(r.errores, /no se conecta a ningún otro proyecto/)
    r = await correr(PROYECTO, null)
    assert.match(r.errores, /Falta SUPABASE_SERVICE_ROLE_KEY_FILE/)
    r = await correr(PROYECTO, jwt({ ref: 'otroproyectoxxxxxxxxx', role: 'service_role' }))
    assert.match(r.errores, /La clave de servicio es de otro proyecto/)
    const anonima = jwt({ ref: PROYECTO, role: 'anon' })
    r = await correr(PROYECTO, anonima)
    assert.match(r.errores, /no es la de servicio/)
    assert.ok(!`${r.salida}${r.errores}`.includes(anonima), 'la clave no se imprime')
    r = await correrGuion('aplicar.mjs', ['--comprobar', '--datos', MUESTRA], {
      SUPABASE_PROJECT_REF: PROYECTO,
      SUPABASE_SERVICE_ROLE_KEY_FILE: archivoDeClave(dir),
      AJUSTE_ENSAYO_URL: 'https://example.com',
    })
    assert.match(r.errores, /sólo puede apuntar a esta máquina/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('ajuste en su lugar sobre el esquema real: reglas del servidor, guiones y vuelta atrás exacta', async () => {
  const datos = leerDatos(MUESTRA)
  const plan = armarPlan(datos)
  assert.deepEqual(plan.tandas.map((t) => t.territorio), ['45', '1'], 'primero el territorio sin marcas')
  const [t45, t1] = plan.tandas

  await withCluster({ prefix: 'territorios-ajuste-geometria', port }, async (cluster) => {
    const BASE = 'postgres'
    armarBase(cluster, { base: BASE, sinAjuste: true })
    const migracion = path.join(RAIZ, 'supabase/migrations', MIGRACION_AJUSTE)
    psqlEn(cluster, BASE, ['-q', '-f', migracion])
    psqlEn(cluster, BASE, ['-q', '-f', migracion]) // idempotente
    const carga = cargarCopia(cluster, BASE, datos)
    assert.deepEqual([carga.manzanas, carga.lados, carga.eventos], [14, 71, 12])

    // Una marca guardada ANTES del ajuste, sobre una cuadra que el ajuste cambia.
    const cuadra = t45.cambios.lados[0]
    const version = datos.lados0.find((f) => f.id === cuadra.id).properties.geometry_version
    const marcaVieja = randomUUID()
    const marcar = (evento) =>
      `select public.informar_cobertura('${evento}', '${cuadra.id}', 'recorrido', 'admin', null, null, null, ${version})`
    assert.equal(sqlComo(cluster, BASE, ADMIN_DE_ENSAYO, marcar(marcaVieja)), marcaVieja)

    const inicio = huellasDeTablas(cluster, BASE)
    const sinCambios = (mensaje) => assert.deepEqual(tablasDistintas(inicio, huellasDeTablas(cluster, BASE)), [], mensaje)

    let fallarEn = null
    const servidor = await levantarPostgrestLocal(cluster, {
      base: BASE,
      clave: CLAVE_DE_ENSAYO,
      interceptar: (pedido) => { if (fallarEn?.(pedido)) throw Object.assign(new Error('falla de ensayo en la base'), { codigo: '40001' }) },
    })
    const trabajo = fs.mkdtempSync(path.join(cluster.directory, 'guiones-'))
    const entorno = entornoDeEnsayo(servidor.url, archivoDeClave(trabajo))
    const rpc = async (nombre, args, clave = CLAVE_DE_ENSAYO) => {
      const respuesta = await fetch(`${servidor.url}/rest/v1/rpc/${nombre}`, {
        method: 'POST',
        headers: { apikey: clave, Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      })
      return { estado: respuesta.status, cuerpo: await respuesta.json() }
    }
    const ajustar = (cambios, operacion = randomUUID(), soloValidar = false) =>
      rpc('ajustar_geometria_en_su_lugar_v1', { p_operation_id: operacion, p_cambios: cambios, p_solo_validar: soloValidar })
    const rechaza = async (cambios, codigo, mensaje) => {
      const r = await ajustar(cambios)
      assert.equal(r.cuerpo.code, codigo, r.cuerpo.message)
      assert.match(r.cuerpo.message, mensaje)
    }

    try {
      // ------------------------------------------------ quién puede
      assert.equal((await ajustar(t45.cambios, randomUUID(), true)).estado, 200, 'la clave de servicio puede')
      assert.equal((await rpc('ajustar_geometria_en_su_lugar_v1', { p_operation_id: randomUUID(), p_cambios: t45.cambios }, 'otra-clave')).estado, 401)
      const llamada = (funcion, extra) => `select public.${funcion}('${randomUUID()}'${extra})`
      for (const [funcion, extra] of [['ajustar_geometria_en_su_lugar_v1', `, '{}'::jsonb`], ['revertir_ajuste_geometria_v1', '']]) {
        assert.throws(() => sqlComo(cluster, BASE, HERMANO_DE_ENSAYO, llamada(funcion, extra)),
          /Solo un administrador de territorios activo puede ajustar la geometría/, `${funcion}: un hermano no puede`)
        assert.throws(() => sqlComo(cluster, BASE, HERMANO_DE_ENSAYO, llamada(funcion, extra), 'anon'),
          /permission denied for function/, `${funcion}: sin sesión no se puede ni llamar`)
      }
      for (const ayuda of ['geometria_ajuste_actor()', `geometria_ajuste_coords('{}'::jsonb, 'Polygon', 'x')`]) {
        assert.throws(() => sqlComo(cluster, BASE, ADMIN_DE_ENSAYO, `select public.${ayuda}`), /permission denied for function/)
      }
      assert.throws(() => sql(cluster, BASE, [
        'begin;', 'set local role authenticated;',
        `select set_config('request.jwt.claim.sub', '${ADMIN_DE_ENSAYO}', true) is null;`,
        `delete from public.geometria_ajustes_historial;`, 'commit;',
      ].join('\n')), /permission denied for table/, 'nadie toca el historial a mano, tampoco un administrador')

      // ------------------------------------------------ qué rechaza, sin tocar nada
      const con = (cambio) => { const c = copia(t45.cambios); cambio(c); return c }
      await rechaza({ manzanas: [] }, '22023', /Tanda de ajuste inválida/)
      await rechaza(con((c) => { c.territory_id = randomUUID() }), '22023', /El territorio de la tanda no existe/)
      await rechaza(con((c) => { c.manzanas[0].id = randomUUID() }), '22023', /no existe\. No se aplicó nada/)
      await rechaza(con((c) => { c.territory_id = t1.territory_id }), '22023', /no es del territorio de esta tanda/)
      await rechaza(con((c) => { c.manzanas.push(copia(c.manzanas[0])) }), '22023', /repite la manzana/)
      await rechaza(con((c) => { c.manzanas[0].despues = copia(c.manzanas[0].antes) }), '22023', /No cambia la manzana 45\//)
      await rechaza(con((c) => { c.manzanas[0].despues.coordinates[0][1] = [-68.5, 'x'] }), '22023', /no es un par de números/)
      await rechaza(con((c) => { c.manzanas[0].despues.coordinates.push([]) }), '22023', /un solo anillo/)
      await rechaza(con((c) => { c.manzanas[0].despues.coordinates[0].pop() }), '22023', /el anillo no está cerrado/)
      await rechaza(con((c) => {
        const anillo = c.manzanas[0].despues.coordinates[0]
        ;[anillo[2], anillo[3]] = [anillo[3], anillo[2]] // las dos esquinas del sur, cruzadas
      }), '22023', /No es válido el dibujo nuevo de la manzana 45\/.*el borde se cruza/)
      // 0,00003° de latitud son 3,3 m: más que el tope.
      await rechaza(con((c) => { c.manzanas[0].despues.coordinates[0][1][1] += 0.00003 }), '22023', /Se mueve 3\.\d+ m la manzana 45\/.*más que el tope de 1\.5 m/)
      await rechaza(con((c) => {
        const anillo = copia(c.manzanas[0].antes.coordinates[0])
        anillo.splice(1, 0, [(anillo[0][0] + anillo[1][0]) / 2, (anillo[0][1] + anillo[1][1]) / 2])
        c.manzanas[0].despues.coordinates[0] = anillo
      }), '22023', /agrega vértices/)
      await rechaza(con((c) => { c.manzanas[0].area_m2 *= 2 }), '22023', /El área nueva de la manzana 45\/.*no coincide/)
      await rechaza(con((c) => { c.manzanas[0].lat += 1 }), '22023', /El centro nuevo .* cae fuera/)
      await rechaza(con((c) => { c.lados[0].id = randomUUID() }), '22023', /El lado .* no existe/)
      await rechaza(con((c) => { c.lados[0].despues.coordinates[0][1] += 0.00003 }), '22023', /Se mueve 3\.\d+ m la cuadra/)
      await rechaza(con((c) => { c.lados[0].largo_m += 30 }), '22023', /El largo nuevo .* no coincide/)
      await rechaza(con((c) => { c.lados.shift() }), '22023', /Quedaría fuera del borde nuevo de su manzana la cuadra/)
      await rechaza(con((c) => { const fuera = c.manzanas.shift(); c.lados = c.lados.filter((l) => l.manzana_id === fuera.id).slice(0, 1) }),
        '22023', /No pertenece a una manzana de esta tanda la cuadra/)
      sinCambios('ningún rechazo dejó nada escrito')

      // Alguien editó el mapa después de la copia: se rechaza la tanda entera.
      const editada = t45.cambios.manzanas[1]
      sql(cluster, BASE, `update public.territorio_manzanas set geometry_geojson = jsonb_set(geometry_geojson, '{coordinates,0,1,1}', to_jsonb((geometry_geojson #>> '{coordinates,0,1,1}')::numeric + 0.000001)) where id = '${editada.id}';`)
      await rechaza(t45.cambios, '40001', new RegExp(`Cambió en la base la manzana 45/\\w+ \\(${editada.id}\\).*alguien editó el mapa después de la copia.*No se aplicó nada de esta tanda`))
      assert.equal(json(cluster, BASE, `select count(*) from public.geometria_ajustes`), 0, 'todo o nada: tampoco se guardó la tanda')
      assert.equal(json(cluster, BASE, `select to_json(geometry_geojson) from public.territorio_manzanas where id = '${t45.cambios.manzanas[0].id}'`).coordinates[0].length,
        t45.cambios.manzanas[0].antes.coordinates[0].length, 'las otras manzanas de la tanda no se tocaron')
      sql(cluster, BASE, `update public.territorio_manzanas set geometry_geojson = '${JSON.stringify(editada.antes)}'::jsonb, updated_at = '${datos.manzanas0.find((f) => f.id === editada.id).properties.updated_at}' where id = '${editada.id}';`)
      sinCambios('se deshizo la edición de prueba')

      // El territorio se volvió a publicar: la manzana ya no está vigente.
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = '2026-12-06T00:00:00Z' where id = '${cuadra.id}';`)
      await rechaza(t45.cambios, '40001', /Ya no está vigente la cuadra .*se volvió a publicar/)
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = null where id = '${cuadra.id}';`)
      sinCambios('se deshizo el retiro de prueba')

      // ------------------------------------------------ un administrador aplica una tanda
      const operacion = randomUUID()
      const comoAdmin = (cambios, id = operacion) => sqlComo(cluster, BASE, ADMIN_DE_ENSAYO,
        `select public.ajustar_geometria_en_su_lugar_v1('${id}', $cambios$${JSON.stringify(cambios)}$cambios$::jsonb)`)
      const aplicado = JSON.parse(comoAdmin(t45.cambios))
      assert.equal(aplicado.manzanas, t45.resumen.manzanas)
      assert.equal(aplicado.lados, t45.resumen.lados)
      assert.ok(Math.abs(aplicado.mov_max_m - t45.resumen.mov_max_m) < 0.002, 'la base mide el mismo movimiento que el plan')
      assert.deepEqual(tablasDistintas(inicio, huellasDeTablas(cluster, BASE)), TODO_LO_QUE_CAMBIA,
        'sólo cambian manzanas, lados y el historial: ni eventos, ni territorios, ni reservas')
      const tanda = json(cluster, BASE, `select row_to_json(t) from public.geometria_ajustes t where operation_id = '${operacion}'`)
      assert.equal(tanda.actor_id, ADMIN_DE_ENSAYO)
      assert.equal(tanda.actor_rol, 'admin_territorios')
      assert.equal(tanda.etiqueta, 'ajuste-manzanas-2026-12 T45')
      assert.equal(json(cluster, BASE, `select count(*) from public.geometria_ajustes_historial where operation_id = '${operacion}'`),
        t45.resumen.manzanas + t45.resumen.lados, 'una fila de historial por manzana y por lado tocado')
      const guardada = json(cluster, BASE, `select row_to_json(m) from public.territorio_manzanas m where id = '${t45.cambios.manzanas[0].id}'`)
      assert.deepEqual(guardada.geometry_geojson, t45.cambios.manzanas[0].despues)
      assert.equal(guardada.geometry_version, datos.manzanas0.find((f) => f.id === guardada.id).properties.geometry_version,
        'la versión de geometría no sube')
      assert.equal(json(cluster, BASE, `select editor_revision from public.territorios where id = '${t45.territory_id}'`),
        datos.territorios.find((t) => t.id === t45.territory_id).editor_revision, 'la revisión del editor tampoco')

      // Repetir la misma operación no hace nada; con otro lote, se rechaza.
      const despuesDeAplicar = huellasDeTablas(cluster, BASE)
      assert.equal(JSON.parse(comoAdmin(t45.cambios)).repetida, true)
      assert.deepEqual(tablasDistintas(despuesDeAplicar, huellasDeTablas(cluster, BASE)), [])
      assert.throws(() => comoAdmin(t1.cambios), /El identificador de tanda ya se usó con otro lote/)
      // Aplicarla otra vez con otro identificador: la base ya no está en el punto de partida.
      await rechaza(t45.cambios, '40001', /Cambió en la base la manzana/)

      // Las marcas: la guardada antes se reconoce al reintentar y una nueva con la versión de antes vale.
      assert.equal(sqlComo(cluster, BASE, ADMIN_DE_ENSAYO, marcar(marcaVieja)), marcaVieja, 'el reintento de una marca ya guardada devuelve la misma')
      const marcaEnCola = randomUUID()
      assert.equal(sql(cluster, BASE, [
        'begin;', 'set local role authenticated;',
        `select set_config('request.jwt.claim.sub', '${ADMIN_DE_ENSAYO}', true) is null;`,
        `${marcar(marcaEnCola)};`, 'rollback;',
      ].join('\n')).split('\n').at(-1), marcaEnCola, 'una marca en cola con la versión de antes se acepta')

      // Sólo los administradores leen el historial.
      assert.equal(sqlComo(cluster, BASE, ADMIN_DE_ENSAYO, 'select count(*) from public.geometria_ajustes'), '1')
      assert.equal(sqlComo(cluster, BASE, HERMANO_DE_ENSAYO, 'select count(*) from public.geometria_ajustes_historial'), '0')

      // ------------------------------------------------ revertir
      const revertir = (id = operacion, soloValidar = false) =>
        rpc('revertir_ajuste_geometria_v1', { p_operation_id: id, p_solo_validar: soloValidar })
      assert.match((await revertir(randomUUID())).cuerpo.message, /No existe una tanda de ajuste con ese identificador/)
      // Si el territorio se volvió a publicar después del ajuste, no revierte nada y lo dice.
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = '2026-12-06T00:00:00Z' where id = '${cuadra.id}';`)
      let r = await revertir()
      assert.equal(r.cuerpo.code, '40001')
      assert.match(r.cuerpo.message, /Ya no está vigente la cuadra .*No se revirtió nada de esta tanda; para volver atrás hay que usar el respaldo/)
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = null where id = '${cuadra.id}';`)
      // Si una fila cambió después del ajuste, tampoco.
      sql(cluster, BASE, `update public.territorio_manzanas set lat = lat + 0.000001 where id = '${editada.id}';`)
      r = await revertir()
      assert.match(r.cuerpo.message, /Cambió después del ajuste la manzana/)
      sql(cluster, BASE, `update public.territorio_manzanas set lat = lat - 0.000001 where id = '${editada.id}';`)
      assert.deepEqual(tablasDistintas(despuesDeAplicar, huellasDeTablas(cluster, BASE)), [], 'los rechazos no revirtieron nada')

      assert.equal((await revertir(operacion, true)).cuerpo.solo_validar, true)
      assert.deepEqual(tablasDistintas(despuesDeAplicar, huellasDeTablas(cluster, BASE)), [], 'validar no revierte')
      r = await revertir()
      assert.equal(r.cuerpo.revertida, true)
      assert.deepEqual(tablasDistintas(inicio, huellasDeTablas(cluster, BASE)), HISTORIAL,
        'revertir deja manzanas y lados byte por byte como estaban (también updated_at)')
      assert.equal(sql(cluster, BASE, `select revertido_rol from public.geometria_ajustes where operation_id = '${operacion}';`), 'service_role')
      assert.equal((await revertir()).cuerpo.ya_revertida, true, 'revertir dos veces no cambia nada')
      assert.throws(() => comoAdmin(t45.cambios), /ya se aplicó y se revirtió/)
      const trasRevertir = huellasDeTablas(cluster, BASE)
      const sinCambiosDesdeRevertir = () => tablasDistintas(trasRevertir, huellasDeTablas(cluster, BASE))

      // ------------------------------------------------ los guiones, de punta a punta
      const acta = path.join(trabajo, 'acta.json')
      const respaldo = respaldoDeEnsayo(cluster, BASE, path.join(trabajo, 'respaldo'))
      const base = ['--datos', MUESTRA]
      r = await correrGuion('aplicar.mjs', base, { SUPABASE_PROJECT_REF: '', SUPABASE_SERVICE_ROLE_KEY_FILE: '' })
      assert.equal(r.codigo, 0, r.errores)
      assert.match(r.salida, /2 tandas \(una por territorio\): 13 manzanas y 46 lados cambian/)
      assert.match(r.salida, /SIMULACIÓN: no se conectó a la base y no cambió nada/)
      r = await correrGuion('aplicar.mjs', ['--comprobar', ...base], entorno)
      assert.equal(r.codigo, 0, r.errores)
      r = await correrGuion('aplicar.mjs', ['--ejecutar', ...base], entorno)
      assert.match(r.errores, /--ejecutar exige --respaldo/)
      assert.deepEqual(sinCambiosDesdeRevertir(), [], 'simular, comprobar y un --ejecutar sin respaldo no cambian nada')

      // La segunda tanda falla en la base: se detiene y dice cuál quedó aplicada.
      fallarEn = (pedido) => pedido.args.p_solo_validar === false && pedido.args.p_cambios?.territory_id === t1.territory_id
      r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', acta, ...base], entorno)
      fallarEn = null
      assert.equal(r.codigo, 1)
      assert.match(r.errores, /SE DETUVO en el territorio 1: falla de ensayo en la base/)
      assert.match(r.errores, /Quedaron aplicadas 1: territorios 45\./)
      let leida = JSON.parse(fs.readFileSync(acta, 'utf8'))
      assert.deepEqual(leida.tandas.map((e) => [e.territorio, e.estado]), [['45', 'aplicada'], ['1', 'fallida']])
      assert.equal(leida.marcas_antes.cuadras_marcadas.length, 5, 'las 4 de la copia y la de este test')
      assert.ok(!fs.readFileSync(acta, 'utf8').includes(CLAVE_DE_ENSAYO) && !`${r.salida}${r.errores}`.includes(CLAVE_DE_ENSAYO))
      r = await correrGuion('verificar.mjs', ['--acta', acta], entorno)
      assert.equal(r.codigo, 0, `${r.salida}${r.errores}`)
      assert.match(r.salida, /Ajustados: 3 manzanas y 18 lados; el resto, como en la copia/)

      // Se sigue con la misma acta: la aplicada no se repite y la que falló se aplica.
      r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', acta, ...base], entorno)
      assert.equal(r.codigo, 0, r.errores)
      assert.match(r.salida, /territorio 45: ya estaba aplicada/)
      assert.match(r.salida, /APLICADO: 2 tandas, 13 manzanas y 46 lados\./)
      r = await correrGuion('verificar.mjs', ['--acta', acta], entorno)
      assert.equal(r.codigo, 0, `${r.salida}${r.errores}`)
      assert.match(r.salida, /Manzanas vigentes: 14 \(copia: 14; faltan 0, sobran 0\)/)
      assert.match(r.salida, /Con territorio, letra, orden, manzana o versión de geometría cambiados: 0/)
      assert.match(r.salida, /Dibujos inválidos: 0/)
      assert.match(r.salida, /Cuadras con marca: 5 antes de aplicar, 5 ahora \(4 en la copia del 5-dic\); perdidas 0, nuevas 0/)

      // verificar.mjs avisa si una cuadra marcada deja de estar vigente o si un dibujo no es el esperado.
      const marcada = leida.marcas_antes.cuadras_marcadas.find((id) => id !== cuadra.id)
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = '2026-12-06T00:00:00Z' where id = '${marcada}';`)
      r = await correrGuion('verificar.mjs', ['--acta', acta], entorno)
      assert.equal(r.codigo, 1)
      assert.match(r.salida, /perdidas 1/)
      assert.match(r.errores, new RegExp(`la cuadra ${marcada} tenía marca y ya no`))
      sql(cluster, BASE, `update public.manzana_lados set vigente_hasta = null where id = '${marcada}';`)

      // Revertir todo el acta y comprobar que no quedó ninguna diferencia.
      r = await correrGuion('revertir.mjs', ['--acta', acta], { SUPABASE_PROJECT_REF: '', SUPABASE_SERVICE_ROLE_KEY_FILE: '' })
      assert.match(r.salida, /Tandas a revertir \(2\): territorios 1, 45\./)
      assert.match(r.salida, /SIMULACIÓN/)
      r = await correrGuion('revertir.mjs', ['--acta', acta, '--ejecutar'], entorno)
      assert.equal(r.codigo, 0, r.errores)
      assert.match(r.salida, /REVERTIDO: 2 tandas\./)
      assert.deepEqual(sinCambiosDesdeRevertir(), HISTORIAL, 'después de revertir sólo difiere el historial')
      assert.deepEqual(tablasDistintas(inicio, huellasDeTablas(cluster, BASE)), HISTORIAL)
      leida = JSON.parse(fs.readFileSync(acta, 'utf8'))
      assert.deepEqual(leida.tandas.map((e) => e.estado), ['revertida', 'revertida'])
      r = await correrGuion('verificar.mjs', ['--acta', acta], entorno)
      assert.equal(r.codigo, 0, `${r.salida}${r.errores}`)
      assert.match(r.salida, /Tandas aplicadas según el acta: 0/)
      // Con el acta revertida no se vuelve a aplicar por descuido.
      r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', acta, ...base], entorno)
      assert.match(r.errores, /ya se revirtió\. Para aplicarla de nuevo, empezá un acta nueva/)
      assert.deepEqual(tablasDistintas(inicio, huellasDeTablas(cluster, BASE)), HISTORIAL)
    } finally {
      await servidor.cerrar()
    }
  })
})
