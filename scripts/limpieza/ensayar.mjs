// Ensaya scripts/limpieza/borrar-datos-de-prueba.sql en una base local.
//
//   node scripts/limpieza/ensayar.mjs /ruta/respaldos/AAAA-MM-DD-completo
//
// Levanta el Postgres descartable de la prueba de restauración
// (scripts/test-restore-backup.mjs), carga la copia y, con la base viva, corre
// scripts/limpieza/ensayo-en-base.mjs. Nunca toca la red ni Supabase, no
// escribe nada dentro de la carpeta de la copia y borra la base al terminar.
// Termina con código 0 solo si la copia restaura y el ensayo pasa entero.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const carpeta = process.argv[2] || process.env.SUPABASE_BACKUP_DIR
if (!carpeta) {
  console.error('Uso: node scripts/limpieza/ensayar.mjs /ruta/a/la/copia')
  process.exit(1)
}

const resultado = spawnSync(
  process.execPath,
  [
    path.join(aqui, '..', 'test-restore-backup.mjs'),
    path.resolve(carpeta),
    '--sin-informe',
    `--despues=${path.join(aqui, 'ensayo-en-base.mjs')}`,
  ],
  { stdio: 'inherit' },
)
process.exit(resultado.status ?? 1)
