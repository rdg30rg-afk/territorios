import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

// La prueba de restauración (scripts/test-restore-backup.mjs) tiene que decir
// que NO cuando la copia está mal. Acá se le da una copia inventada, sin datos
// de nadie: una sana, una con una fila huérfana y un conteo falso, y una con un
// archivo tocado después de copiar. Nunca usa Supabase ni ninguna base remota.
const puerto = process.env.TEST_RESPALDO_POSTGRES_PORT || '55481'
const CONDUCTOR = '11111111-1111-4111-8111-111111111111'
const GRUPO = '22222222-2222-4222-8222-222222222222'
const NADIE = '99999999-9999-4999-8999-999999999999'

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex')

function copiaInventada({ conductorDelGrupo = CONDUCTOR, conductoresSegunManifiesto = 1 } = {}) {
  const carpeta = mkdtempSync(join(tmpdir(), 'territorios-copia-inventada-'))
  const archivos = {
    'public/conductores.json': JSON.stringify([
      {
        id: CONDUCTOR,
        full_name: 'Conductor de prueba',
        phone: null,
        notes: null,
        availability: {},
        status: 'activo',
        created_at: '2026-01-01T00:00:00+00:00',
      },
    ]),
    'public/grupos_servicio.json': JSON.stringify([
      {
        id: GRUPO,
        group_name: 'Grupo de prueba',
        group_number: 1,
        driver_id: conductorDelGrupo,
        manager_name: 'Encargado de prueba',
        manager_role: 'siervo',
        created_at: '2026-01-01T00:00:00+00:00',
      },
    ]),
    'auth/users.json': '[]',
  }
  for (const [archivo, contenido] of Object.entries(archivos)) {
    mkdirSync(join(carpeta, archivo, '..'), { recursive: true })
    writeFileSync(join(carpeta, archivo), contenido)
  }
  const tabla = (nombre, filas) => ({
    tabla: nombre,
    archivo: `public/${nombre}.json`,
    filas,
    sha256: sha256(archivos[`public/${nombre}.json`]),
  })
  writeFileSync(
    join(carpeta, 'manifest.json'),
    JSON.stringify({
      format: 'territorios-supabase-application-backup-v2',
      projectRef: 'copia-inventada',
      createdAt: '2026-01-01T00:00:00.000Z',
      completo: true,
      tablas: [tabla('conductores', conductoresSegunManifiesto), tabla('grupos_servicio', 1)],
      authUsers: { usuarios: 0 },
      checksums: Object.fromEntries(Object.entries(archivos).map(([archivo, contenido]) => [archivo, sha256(contenido)])),
    }),
  )
  return carpeta
}

function probar(carpeta) {
  try {
    const { status, stdout, stderr } = spawnSync(process.execPath, [resolve('scripts/test-restore-backup.mjs'), carpeta], {
      encoding: 'utf8',
      env: { ...process.env, RESTORE_POSTGRES_PORT: puerto },
    })
    return { status, salida: `${stdout}${stderr}` }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
}

test('una copia sana se restaura y la prueba termina en 0', () => {
  const { status, salida } = probar(copiaInventada())
  assert.match(salida, /Veredicto: RESTAURA/)
  assert.match(salida, /✓ conductores · 1 · 1 · 0/)
  assert.match(salida, /✓ grupos_servicio · 1 · 1 · 0/)
  assert.match(salida, /con filas huérfanas: 0/)
  assert.equal(status, 0, salida)
})

test('una fila huérfana y un conteo que no coincide hacen fallar la prueba', () => {
  const { status, salida } = probar(copiaInventada({ conductorDelGrupo: NADIE, conductoresSegunManifiesto: 2 }))
  assert.match(salida, /Veredicto: FALLÓ/)
  assert.match(salida, /✗ conductores · 2 · 1/)
  assert.match(salida, /grupos_servicio\(driver_id\) → public\.conductores\(id\): 1 filas/)
  assert.equal(status, 1, salida)
})

test('un archivo tocado después de copiar se detecta antes de restaurar nada', () => {
  const carpeta = copiaInventada()
  writeFileSync(join(carpeta, 'public/conductores.json'), '[]')
  const { status, salida } = probar(carpeta)
  assert.match(salida, /conductores\.json cambió desde que se copió/)
  assert.match(salida, /Veredicto: FALLÓ/)
  assert.equal(status, 1, salida)
})
