import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import { run, withCluster } from './helpers/postgres-local.mjs'

// «El territorio del grupo» y «el código de grupo espera aprobación»
// (migraciones del 6 de diciembre de 2026).
//
// Cada etapa corre en una base nueva del mismo cluster descartable: el fixture
// de noviembre (esquema mínimo + migraciones reales), las migraciones de
// noviembre que faltaban, la migración nueva aplicada DOS VECES y las
// aserciones. Nunca usa Supabase ni ninguna base remota.
const port = process.env.TEST_GRUPO_TERRITORIO_POSTGRES_PORT || '55463'
const base = resolve('tests/sql/base')
const carpeta = resolve('tests/sql/grupo')

const ETAPAS = [
  ['20-territorio-del-grupo.sql', /PASS: el territorio del grupo/],
  ['21-datos-que-chocan.sql', /PASS: datos que chocan/],
  ['22-codigo-espera.sql', /PASS: el código de grupo espera la aprobación/],
]

// Cada etapa corre dos veces: sobre el fixture completo (con `retired_at`, como
// queda donde se aplicó el retiro de territorios) y «como producción», donde
// 20260921010000 no está aplicada y esa columna no existe.
const VARIANTES = [
  ['completa', [], /con retiro/],
  ['como_produccion', ['01-como-produccion.sql'], /como producción: sin retiro/],
]

const migracion = (nombre) => readFileSync(resolve('supabase/migrations', nombre), 'utf8')

test('la del territorio se puede aplicar ya; la del código va con la versión 2', () => {
  const territorio = migracion('20261206020000_grupo_territorio.sql')
  const codigo = migracion('20261206030000_grupo_codigo_espera.sql')
  assert.match(codigo.split('\n')[0], /APLICAR JUNTO CON LA PUBLICACIÓN DE LA VERSIÓN 2/)
  assert.doesNotMatch(territorio, /APLICAR JUNTO CON LA PUBLICACIÓN/)
  // La del territorio no toca el ingreso por código ni la activación de cuentas.
  assert.doesNotMatch(territorio, /unirme_a_grupo|confirmar_miembro|access_status\s*=\s*'active'\s*,/)
  // Y no crea un modelo paralelo: usa la tabla que ya existía.
  assert.doesNotMatch(territorio, /create table/i)
  for (const sql of [territorio, codigo]) {
    // Ninguna depende del retiro de territorios (20260921010000, sin aplicar en
    // producción) ni de las salidas por RPC (20260906020000, que nunca se aplica).
    const sinComentarios = sql.replace(/^\s*--.*$/gm, '')
    assert.doesNotMatch(sinComentarios, /\.retired_at|\bretired_at\s+(is|=|into|from)|select\s+retired_at/i)
    assert.doesNotMatch(sinComentarios, /territorio_esta_retirado|retiro_territorio|grupo_territorio_apunta_a_retirado|retirar_territorio/)
    assert.doesNotMatch(sinComentarios, /salidas_rpc|crear_salida|editar_salida/)
    assert.match(sql, /^begin;$/m)
    assert.match(sql, /^commit;$/m)
    assert.doesNotMatch(sql, /^\s*(drop table|truncate|delete from public\.(profiles|grupo_miembros|grupo_territorio))/im)
  }
})

test('diciembre 2026: territorio del grupo y código que espera, con y sin el retiro de territorios, dos veces', async () => {
  await withCluster({ prefix: 'territorios-grupo-2026-12', port }, async (cluster) => {
    for (const [variante, previos, marca] of VARIANTES) {
      for (const [indice, [archivo, esperado]] of ETAPAS.entries()) {
        const nombre = `${variante}_${indice}`
        cluster.query(`create database ${nombre}`)
        const args = cluster
          .psqlArgs([
            '-f', resolve(base, '00-fixture.sql'),
            '-f', resolve(carpeta, '00-preparar.sql'),
            ...previos.flatMap((previo) => ['-f', resolve(carpeta, previo)]),
            '-f', resolve(carpeta, archivo),
          ])
          .map((valor, i, todos) => (todos[i - 1] === '-d' ? nombre : valor))
        const salida = run('psql', args)
        assert.match(salida, esperado, `${archivo} (${variante}): las aserciones no informaron PASS`)
        // La etapa del territorio dice sobre qué esquema corrió.
        if (indice === 0) assert.match(salida, marca, `${archivo} (${variante}): no corrió sobre el esquema esperado`)
      }
    }
  })
})
