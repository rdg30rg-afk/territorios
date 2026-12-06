// Ensayo completo del ajuste de manzanas, en esta máquina y sin tocar Supabase.
//
//   LC_ALL=en_US.UTF-8 node scripts/ajuste-manzanas/ensayo.mjs [--datos <carpeta>] [--json <archivo>]
//
// Levanta un Postgres descartable con el esquema entero (todas las
// migraciones), carga la copia de la base, y corre LOS MISMOS guiones que se
// usarían en producción (aplicar.mjs, verificar.mjs, revertir.mjs) contra un
// PostgREST local que entra con el rol de la clave de servicio. Comprueba:
//   - que la migración se puede aplicar dos veces;
//   - mismos identificadores de manzana y de lado, y misma versión de geometría;
//   - mismas cuadras marcadas;
//   - 0 dibujos inválidos y movimiento máximo dentro del tope;
//   - encimados y rendijas antes → después, medidos sobre lo que quedó en la base;
//   - que una marca con la versión de dibujo de antes se sigue aceptando;
//   - que nada fuera de manzanas, lados e historial cambia;
//   - que repetir la aplicación no cambia nada;
//   - que revertir deja TODAS las tablas byte por byte como estaban.
// Sale con 1 si algo no da.
import fs from 'node:fs'
import path from 'node:path'
import { withCluster } from '../../tests/helpers/postgres-local.mjs'
import { levantarPostgrestLocal } from '../../tests/helpers/postgrest-local.mjs'
import { argumentos } from './acta.mjs'
import { MIGRACION_AJUSTE, RAIZ, armarBase, psqlEn } from './base-local.mjs'
import {
  ADMIN_DE_ENSAYO, CLAVE_DE_ENSAYO, archivoDeClave, cargarCopia, comoGeoJSON, correrGuion, entornoDeEnsayo,
  estadoDeLaBase, huellasDeTablas, json, respaldoDeEnsayo, sql, tablasDistintas,
} from './ensayo-lib.mjs'
import { medir } from './medir.mjs'
import { armarPlan, leerDatos, leerExcluidas } from './plan.mjs'

const op = argumentos(['datos', 'json', 'puerto'], [])
const datos = leerDatos(op.datos)
const propias = path.join(datos.carpeta, 'excluidas.json')
const plan = armarPlan(datos, datos.revisados ? leerExcluidas() : fs.existsSync(propias) ? leerExcluidas(propias) : [])
const BASE = 'postgres'
const HISTORIAL = ['geometria_ajustes', 'geometria_ajustes_historial']
const GEOMETRIA = ['manzana_lados', 'territorio_manzanas']

const fallas = []
const informe = {}
const paso = (texto) => console.log(`\n== ${texto}`)
function exigir(condicion, texto) {
  console.log(`${condicion ? '  ok   ' : '  FALLA'} ${texto}`)
  if (!condicion) fallas.push(texto)
}
const medirBase = (estado) => {
  const r = medir({ ...comoGeoJSON(estado), osm: null, territorios: datos.territorios, eventos: estado.eventos })
  return {
    encimados: r.encimados.length,
    rendijas: r.pares.filter((p) => p.rendija).length,
    autointersecciones: [...r.forma.values()].reduce((s, f) => s + f.autoint, 0),
    vertices: [...r.forma.values()].reduce((s, f) => s + f.n, 0),
  }
}

await withCluster({ prefix: 'territorios-ensayo-ajuste', port: Number(op.puerto || 55480) }, async (cluster) => {
  paso('Esquema: todas las migraciones sobre un Postgres vacío')
  const aplicadas = armarBase(cluster, { base: BASE, sinAjuste: true })
  const migracion = path.join(RAIZ, 'supabase/migrations', MIGRACION_AJUSTE)
  psqlEn(cluster, BASE, ['-q', '-f', migracion])
  psqlEn(cluster, BASE, ['-q', '-f', migracion])
  exigir(true, `${aplicadas.length - 2} migraciones anteriores y ${MIGRACION_AJUSTE} dos veces`)
  informe.migraciones = aplicadas.length - 2 + 1

  paso('Carga de la copia')
  const carga = cargarCopia(cluster, BASE, datos)
  console.log(`  ${carga.territorios} territorios, ${carga.manzanas} manzanas, ${carga.lados} lados, ${carga.eventos} eventos` +
    ` (${carga.eventos_de_lados_retirados} eventos de lados retirados no están en la copia y no se cargan)`)
  informe.carga = carga

  const huellaAntes = huellasDeTablas(cluster, BASE)
  const estadoAntes = estadoDeLaBase(cluster, BASE)
  const marcadasAntes = new Set(estadoAntes.eventos.map((e) => e.lado_id))
  const medidaAntes = medirBase(estadoAntes)

  const trabajo = fs.mkdtempSync(path.join(cluster.directory, 'guiones-'))
  const servidor = await levantarPostgrestLocal(cluster, { base: BASE, clave: CLAVE_DE_ENSAYO })
  const entorno = entornoDeEnsayo(servidor.url, archivoDeClave(trabajo))
  const respaldo = respaldoDeEnsayo(cluster, BASE, path.join(trabajo, 'respaldo'))
  const acta = path.join(trabajo, 'acta.json')
  const conDatos = datos.revisados ? [] : ['--datos', datos.carpeta]
  const mostrar = (r) => console.log(`${r.salida}${r.errores}`.trim().split('\n').map((l) => `  | ${l}`).join('\n'))

  try {
    paso('aplicar.mjs sin opciones: sólo simula')
    let r = await correrGuion('aplicar.mjs', conDatos, { SUPABASE_PROJECT_REF: '', SUPABASE_SERVICE_ROLE_KEY_FILE: '' })
    exigir(r.codigo === 0 && /SIMULACIÓN/.test(r.salida) && servidor.pedidos.length === 0, 'muestra el resumen y no se conecta')
    exigir(tablasDistintas(huellaAntes, huellasDeTablas(cluster, BASE)).length === 0, 'la base no cambió')

    paso('aplicar.mjs --comprobar: la base valida todo sin escribir')
    r = await correrGuion('aplicar.mjs', ['--comprobar', ...conDatos], entorno)
    mostrar({ salida: r.salida.split('\n').slice(-4).join('\n'), errores: r.errores })
    exigir(r.codigo === 0, `las ${plan.tandas.length} tandas pasan la validación del servidor`)
    exigir(tablasDistintas(huellaAntes, huellasDeTablas(cluster, BASE)).length === 0, 'la base no cambió')

    paso('aplicar.mjs --ejecutar sin respaldo, y con un respaldo viejo o de otro proyecto')
    r = await correrGuion('aplicar.mjs', ['--ejecutar', ...conDatos], entorno)
    exigir(r.codigo !== 0 && /exige --respaldo/.test(r.errores), 'sin --respaldo no ejecuta')
    const viejo = respaldoDeEnsayo(cluster, BASE, path.join(trabajo, 'respaldo-viejo'), { creado: new Date(Date.now() - 25 * 3600000) })
    r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', viejo, ...conDatos], entorno)
    exigir(r.codigo !== 0 && /menos de 24/.test(r.errores), 'con un respaldo de 25 horas no ejecuta')
    const ajeno = respaldoDeEnsayo(cluster, BASE, path.join(trabajo, 'respaldo-ajeno'), { proyecto: 'otroproyectoxxxxxxxxx' })
    r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', ajeno, ...conDatos], entorno)
    exigir(r.codigo !== 0 && /hace falta uno de/.test(r.errores), 'con un respaldo de otro proyecto no ejecuta')
    r = await correrGuion('aplicar.mjs', ['--comprobar', ...conDatos], { ...entorno, SUPABASE_PROJECT_REF: 'otroproyectoxxxxxxxxx' })
    exigir(r.codigo !== 0 && /no se conecta a ningún otro proyecto/.test(r.errores), 'con otra referencia de proyecto no se conecta')
    exigir(tablasDistintas(huellaAntes, huellasDeTablas(cluster, BASE)).length === 0, 'la base no cambió')

    paso('aplicar.mjs --ejecutar')
    r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', acta, ...conDatos], entorno)
    mostrar({ salida: r.salida.split('\n').slice(-4).join('\n'), errores: r.errores })
    exigir(r.codigo === 0, 'aplicó todas las tandas')
    exigir(!`${r.salida}${r.errores}`.includes(CLAVE_DE_ENSAYO), 'la clave no aparece en la salida')
    exigir(!fs.readFileSync(acta, 'utf8').includes(CLAVE_DE_ENSAYO), 'la clave no queda en el acta')
    const actaLeida = JSON.parse(fs.readFileSync(acta, 'utf8'))
    exigir(actaLeida.tandas.length === plan.tandas.length && actaLeida.tandas.every((e) => e.estado === 'aplicada'),
      `el acta tiene las ${plan.tandas.length} tandas aplicadas, con su identificador`)

    const huellaDespues = huellasDeTablas(cluster, BASE)
    const estadoDespues = estadoDeLaBase(cluster, BASE)
    const cambiaron = tablasDistintas(huellaAntes, huellaDespues)
    exigir(JSON.stringify(cambiaron) === JSON.stringify([...HISTORIAL, ...GEOMETRIA].sort()),
      `sólo cambiaron manzanas, lados y el historial (cambiaron: ${cambiaron.join(', ')})`)

    paso('verificar.mjs después de aplicar')
    const numeros = path.join(trabajo, 'verificacion.json')
    r = await correrGuion('verificar.mjs', ['--acta', acta, '--json', numeros, ...conDatos], entorno)
    mostrar(r)
    exigir(r.codigo === 0, 'todo coincide con lo esperado')
    const v = JSON.parse(fs.readFileSync(numeros, 'utf8'))
    informe.despues = v

    paso('Comprobaciones directas sobre la base')
    const ids = (filas) => JSON.stringify(filas.map((f) => f.id))
    exigir(ids(estadoAntes.manzanas) === ids(estadoDespues.manzanas), `mismos ${estadoDespues.manzanas.length} identificadores de manzana`)
    exigir(ids(estadoAntes.lados) === ids(estadoDespues.lados), `mismos ${estadoDespues.lados.length} identificadores de lado`)
    const identidad = (filas, claves) => JSON.stringify(filas.map((f) => claves.map((c) => f[c])))
    exigir(identidad(estadoAntes.manzanas, ['id', 'territory_id', 'label', 'orden', 'geometry_version', 'vigente_desde', 'vigente_hasta']) ===
      identidad(estadoDespues.manzanas, ['id', 'territory_id', 'label', 'orden', 'geometry_version', 'vigente_desde', 'vigente_hasta']),
      'manzanas: mismo territorio, letra, orden, versión de geometría y vigencia')
    exigir(identidad(estadoAntes.lados, ['id', 'manzana_id', 'territory_id', 'orden', 'geometry_version', 'vigente_desde', 'vigente_hasta']) ===
      identidad(estadoDespues.lados, ['id', 'manzana_id', 'territory_id', 'orden', 'geometry_version', 'vigente_desde', 'vigente_hasta']),
      'lados: misma manzana, orden, versión de geometría y vigencia')
    const marcadasDespues = new Set(estadoDespues.eventos.map((e) => e.lado_id))
    exigir(marcadasAntes.size === marcadasDespues.size && [...marcadasAntes].every((id) => marcadasDespues.has(id)),
      `mismas cuadras marcadas: ${marcadasAntes.size} antes = ${marcadasDespues.size} después (${estadoDespues.eventos.length} eventos)`)
    const invalidas = json(cluster, BASE, `
      select json_build_object(
        'manzanas', (select count(*) from public.territorio_manzanas m where m.vigente_hasta is null
          and public.geometria_ajuste_motivo_invalida(public.geometria_ajuste_coords(m.geometry_geojson, 'Polygon', 'manzana'), true) is not null),
        'lados', (select count(*) from public.manzana_lados l where l.vigente_hasta is null
          and public.geometria_ajuste_motivo_invalida(public.geometria_ajuste_coords(l.geometry_geojson, 'LineString', 'lado'), false) is not null),
        'lados_fuera', (select count(*) from public.manzana_lados l join public.territorio_manzanas m on m.id = l.manzana_id
          where l.vigente_hasta is null and not public.geometria_ajuste_linea_sobre_anillo(
            public.geometria_ajuste_coords(m.geometry_geojson, 'Polygon', 'manzana'),
            public.geometria_ajuste_coords(l.geometry_geojson, 'LineString', 'lado'))))`)
    exigir(invalidas.manzanas === 0 && invalidas.lados === 0, `0 dibujos inválidos según la base (${invalidas.manzanas} manzanas, ${invalidas.lados} lados)`)
    exigir(invalidas.lados_fuera === 0, 'todas las cuadras siguen sobre el borde de su manzana')
    const tandas = json(cluster, BASE, `
      select json_build_object('tandas', count(*), 'manzanas', sum(manzanas), 'lados', sum(lados), 'mov_max_m', max(mov_max_m),
        'historial', (select count(*) from public.geometria_ajustes_historial)) from public.geometria_ajustes`)
    exigir(tandas.manzanas === plan.totales.manzanas && tandas.lados === plan.totales.lados,
      `tocados: ${tandas.manzanas} manzanas y ${tandas.lados} lados en ${tandas.tandas} tandas`)
    exigir(tandas.historial === tandas.manzanas + tandas.lados, `el historial guarda las ${tandas.historial} filas tocadas`)
    exigir(Number(tandas.mov_max_m) <= 1.58, `movimiento máximo según la base: ${Number(tandas.mov_max_m).toFixed(3)} m`)
    const medidaDespues = medirBase(estadoDespues)
    exigir(medidaDespues.autointersecciones === 0, 'ningún borde se cruza (medir.mjs)')
    exigir(medidaDespues.encimados <= medidaAntes.encimados && medidaDespues.rendijas <= medidaAntes.rendijas,
      `encimados ${medidaAntes.encimados} → ${medidaDespues.encimados}; rendijas ${medidaAntes.rendijas} → ${medidaDespues.rendijas}; ` +
      `vértices ${medidaAntes.vertices} → ${medidaDespues.vertices}`)
    Object.assign(informe, { tandas, medida_antes: medidaAntes, medida_despues: medidaDespues, invalidas })

    paso('Una marca hecha con el dibujo de antes se sigue aceptando')
    const cuadra = json(cluster, BASE, `
      select row_to_json(x) from (
        select h.fila_id as id, l.geometry_version from public.geometria_ajustes_historial h
        join public.manzana_lados l on l.id = h.fila_id
        where h.tabla = 'manzana_lados'
        order by exists (select 1 from public.cobertura_eventos e where e.lado_id = h.fila_id) desc, h.fila_id limit 1) x`)
    const versionDeLaCopia = datos.lados0.find((f) => f.id === cuadra.id).properties.geometry_version
    const marca = sql(cluster, BASE, [
      'begin;',
      'set local role authenticated;',
      `select set_config('request.jwt.claim.sub', '${ADMIN_DE_ENSAYO}', true) is null;`,
      `select '@@' || public.informar_cobertura(gen_random_uuid(), '${cuadra.id}', 'recorrido', 'admin', null, null, null, ${versionDeLaCopia});`,
      'rollback;',
    ].join('\n'))
    exigir(/@@[0-9a-f-]{36}/.test(marca), `informar_cobertura aceptó una marca con la versión ${versionDeLaCopia} sobre una cuadra ajustada (se deshizo)`)
    exigir(tablasDistintas(huellaDespues, huellasDeTablas(cluster, BASE)).length === 0, 'la prueba de la marca no dejó nada')

    paso('Repetir aplicar.mjs --ejecutar con la misma acta')
    r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', acta, ...conDatos], entorno)
    exigir(r.codigo === 0, 'termina bien')
    exigir(tablasDistintas(huellaDespues, huellasDeTablas(cluster, BASE)).length === 0, 'la base no cambió (idempotente)')

    paso('Un acta nueva sobre lo ya ajustado: la base lo rechaza entero')
    r = await correrGuion('aplicar.mjs', ['--ejecutar', '--respaldo', respaldo, '--acta', path.join(trabajo, 'acta-2.json'), ...conDatos], entorno)
    exigir(r.codigo !== 0 && /Cambió en la base/.test(r.errores) && /no se aplicó ninguna tanda/.test(r.errores),
      'rechaza porque el dibujo ya no es el punto de partida, y no aplica ninguna')
    exigir(tablasDistintas(huellaDespues, huellasDeTablas(cluster, BASE)).length === 0, 'la base no cambió')

    paso('revertir.mjs --acta --ejecutar')
    r = await correrGuion('revertir.mjs', ['--acta', acta], { SUPABASE_PROJECT_REF: '', SUPABASE_SERVICE_ROLE_KEY_FILE: '' })
    exigir(r.codigo === 0 && /SIMULACIÓN/.test(r.salida), 'sin --ejecutar sólo muestra qué revertiría')
    r = await correrGuion('revertir.mjs', ['--acta', acta, '--ejecutar'], entorno)
    mostrar({ salida: r.salida.split('\n').slice(-3).join('\n'), errores: r.errores })
    exigir(r.codigo === 0, 'revirtió todas las tandas')
    const huellaVuelta = huellasDeTablas(cluster, BASE)
    const distintas = tablasDistintas(huellaAntes, huellaVuelta)
    exigir(JSON.stringify(distintas) === JSON.stringify(HISTORIAL),
      `revertir exacto: todas las tablas quedaron byte por byte como antes; sólo difiere el historial (${distintas.join(', ')})`)
    informe.revertir_exacto = JSON.stringify(distintas) === JSON.stringify(HISTORIAL)
    informe.huella_manzanas = [huellaAntes.get('territorio_manzanas'), huellaVuelta.get('territorio_manzanas')]
    informe.huella_lados = [huellaAntes.get('manzana_lados'), huellaVuelta.get('manzana_lados')]
    r = await correrGuion('verificar.mjs', ['--acta', acta, ...conDatos], entorno)
    exigir(r.codigo === 0 && /Tandas aplicadas según el acta: 0/.test(r.salida), 'verificar.mjs: todo como en la copia')
    r = await correrGuion('revertir.mjs', ['--acta', acta, '--ejecutar'], entorno)
    exigir(r.codigo === 0 && tablasDistintas(huellaVuelta, huellasDeTablas(cluster, BASE)).length === 0, 'revertir de nuevo no cambia nada')
  } finally {
    await servidor.cerrar()
  }
})

informe.plan = plan.totales
informe.excluidas = plan.excluidas.map((e) => `${e.territorio}/${e.letra}`)
informe.fallas = fallas
if (op.json) fs.writeFileSync(path.resolve(op.json), `${JSON.stringify(informe, null, 1)}\n`)
console.log(`\n${fallas.length ? `ENSAYO CON ${fallas.length} FALLAS:\n  ${fallas.join('\n  ')}` : 'ENSAYO COMPLETO: todo dio bien.'}`)
process.exit(fallas.length ? 1 : 0)
