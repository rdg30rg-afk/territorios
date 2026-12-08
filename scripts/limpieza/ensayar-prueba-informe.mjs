// Ensaya scripts/limpieza/borrar-prueba-informe.sql en una base local.
//
//   node scripts/limpieza/ensayar-prueba-informe.mjs /ruta/respaldos/AAAA-MM-DD-completo
//
// Igual que ensayar.mjs: levanta el Postgres descartable de la prueba de
// restauración, carga la copia y corre ensayo-prueba-informe-en-base.mjs. Nunca toca
// la red ni Supabase y borra la base al terminar.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const carpeta = process.argv[2] || process.env.SUPABASE_BACKUP_DIR
if (!carpeta) {
  console.error('Uso: node scripts/limpieza/ensayar-prueba-informe.mjs /ruta/a/la/copia')
  process.exit(1)
}

const resultado = spawnSync(
  process.execPath,
  [
    path.join(aqui, '..', 'test-restore-backup.mjs'),
    path.resolve(carpeta),
    '--sin-informe',
    `--despues=${path.join(aqui, 'ensayo-prueba-informe-en-base.mjs')}`,
  ],
  { stdio: 'inherit' },
)
process.exit(resultado.status ?? 1)
