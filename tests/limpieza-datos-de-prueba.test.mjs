import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

// scripts/limpieza/borrar-datos-de-prueba.sql contra el esquema de las
// migraciones, con una copia inventada (sin datos de nadie y sin el territorio
// QA DEV): tiene que entender el esquema, no borrar nada y decirlo; y abortar
// si aparece un disparador de borrado que no conoce. De paso prueba las
// opciones --despues y --sin-informe de la prueba de restauración, que son las
// que usa scripts/limpieza/ensayar.mjs. El ensayo completo, con los datos de
// prueba de verdad, necesita la copia real: node scripts/limpieza/ensayar.mjs.
const puerto = process.env.TEST_LIMPIEZA_POSTGRES_PORT || '55482'
const SQL = resolve('scripts/limpieza/borrar-datos-de-prueba.sql')

const sha256 = (texto) => createHash('sha256').update(texto).digest('hex')

function copiaInventada() {
  const carpeta = mkdtempSync(join(tmpdir(), 'territorios-copia-inventada-'))
  const archivos = {
    'public/conductores.json': JSON.stringify([
      {
        id: '11111111-1111-4111-8111-111111111111',
        full_name: 'Conductor de prueba',
        phone: null,
        notes: null,
        availability: {},
        status: 'activo',
        created_at: '2026-01-01T00:00:00+00:00',
      },
    ]),
    'auth/users.json': '[]',
  }
  for (const [archivo, contenido] of Object.entries(archivos)) {
    mkdirSync(join(carpeta, archivo, '..'), { recursive: true })
    writeFileSync(join(carpeta, archivo), contenido)
  }
  writeFileSync(
    join(carpeta, 'manifest.json'),
    JSON.stringify({
      format: 'territorios-supabase-application-backup-v2',
      projectRef: 'copia-inventada',
      createdAt: '2026-01-01T00:00:00.000Z',
      completo: true,
      tablas: [{ tabla: 'conductores', archivo: 'public/conductores.json', filas: 1, sha256: sha256(archivos['public/conductores.json']) }],
      authUsers: { usuarios: 0 },
      checksums: Object.fromEntries(Object.entries(archivos).map(([archivo, contenido]) => [archivo, sha256(contenido)])),
    }),
  )
  return carpeta
}

/** Restaura la copia inventada y, con la base viva, corre `gancho` (código de un módulo). */
function restaurarYCorrer(gancho, opciones = []) {
  const carpeta = copiaInventada()
  const carpetaDelGancho = mkdtempSync(join(tmpdir(), 'territorios-gancho-'))
  const modulo = join(carpetaDelGancho, 'gancho.mjs')
  writeFileSync(modulo, gancho)
  try {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [resolve('scripts/test-restore-backup.mjs'), carpeta, `--despues=${modulo}`, ...opciones],
      { encoding: 'utf8', env: { ...process.env, RESTORE_POSTGRES_PORT: puerto, LIMPIEZA_SQL: SQL } },
    )
    return { status, salida: `${stdout}${stderr}`, escribioInforme: existsSync(join(carpeta, 'restauracion')) }
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
    rmSync(carpetaDelGancho, { recursive: true, force: true })
  }
}

const GANCHO_LIMPIEZA = `
export default async function ({ pg, base }) {
  const correr = () => pg.psql(base, ['-q', '-At', '-F', '|', '-f', process.env.LIMPIEZA_SQL])
  const contar = () => pg.consulta(base, 'select count(*) from public.conductores')
  const antes = contar()
  const resumen = correr().trim().split('\\n').map((linea) => linea.split('|').slice(0, 3).join(':'))
  console.log('GANCHO resumen ' + resumen.join(' '))
  console.log('GANCHO conductores ' + antes + ' -> ' + contar())
  pg.consulta(base, 'create function public._nada() returns trigger language plpgsql as $$ begin return old; end $$')
  pg.consulta(base, 'create trigger _desconocido before delete on public.salidas for each row execute function public._nada()')
  try {
    correr()
    console.log('GANCHO con un disparador desconocido: no abortó')
  } catch (error) {
    const aborto = /ABORTADO, no se borró nada\\. Hay disparadores de borrado que este guion no contempla: salidas\\._desconocido/.test(String(error.message))
    console.log('GANCHO con un disparador desconocido: ' + (aborto ? 'abortó' : 'falló por otra cosa'))
  }
}
`

test('sin los datos de prueba, el SQL de limpieza no borra nada y lo dice; con un disparador desconocido, aborta', () => {
  const { status, salida, escribioInforme } = restaurarYCorrer(GANCHO_LIMPIEZA, ['--sin-informe'])
  assert.match(
    salida,
    /GANCHO resumen cobertura_eventos:6:0 salida_resultados:4:0 salidas:7:0 manzana_lados:1:0 territorio_manzanas:1:0 territorios:1:0 errores_cliente:4:0 TOTAL:24:0/,
  )
  assert.match(salida, /GANCHO conductores 1 -> 1/)
  assert.match(salida, /GANCHO con un disparador desconocido: abortó/)
  assert.match(salida, /Veredicto: RESTAURA/)
  assert.equal(escribioInforme, false, '--sin-informe no tiene que escribir en la carpeta de la copia')
  assert.equal(status, 0, salida)
})

test('si lo que corre con --despues falla, la prueba de restauración termina en 1', () => {
  const { status, salida, escribioInforme } = restaurarYCorrer(
    `export default async function () { throw new Error('el gancho se rompió a propósito') }\n`,
  )
  assert.match(salida, /La prueba se cortó: el gancho se rompió a propósito/)
  assert.match(salida, /Veredicto: FALLÓ/)
  assert.equal(escribioInforme, true, 'sin --sin-informe el informe se sigue escribiendo')
  assert.equal(status, 1, salida)
})
