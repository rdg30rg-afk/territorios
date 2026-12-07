// Ensaya scripts/puntos-encuentro/cargar-2-por-territorio.sql en una base local.
//
//   LC_ALL=en_US.UTF-8 node scripts/puntos-encuentro/ensayar-2.mjs /ruta/respaldos/AAAA-MM-DD-completo
//
// Levanta el Postgres descartable de la prueba de restauración
// (scripts/test-restore-backup.mjs), carga la copia y, con la base viva, corre
// X. Nunca toca la red ni Supabase, no
// escribe nada dentro de la carpeta de la copia y borra la base al terminar.
// PUNTOS_ESTADO_HOY: ruta al JSON con puntos_encuentro tal como está hoy.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const carpeta = process.argv[2] || process.env.SUPABASE_BACKUP_DIR
if (!carpeta) {
  console.error('Uso: node scripts/puntos-encuentro/ensayar-2.mjs /ruta/a/la/copia')
  process.exit(1)
}

const resultado = spawnSync(
  process.execPath,
  [
    path.join(aqui, '..', 'test-restore-backup.mjs'),
    path.resolve(carpeta),
    '--sin-informe',
    `--despues=${path.join(aqui, 'ensayo-2-en-base.mjs')}`,
  ],
  { stdio: 'inherit' },
)
process.exit(resultado.status ?? 1)
