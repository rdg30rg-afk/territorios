// Ensaya las dos migraciones de la versión 2 sobre una copia de producción.
//
//   LC_ALL=en_US.UTF-8 node scripts/v2/ensayar-migraciones-grupo.mjs /ruta/respaldos/AAAA-MM-DD-pre-v2
//
// Restaura la copia SIN esas dos migraciones (como está producción hoy) en el
// Postgres descartable de scripts/test-restore-backup.mjs y corre
// scripts/v2/ensayo-migraciones-grupo-en-base.mjs. No toca la red ni Supabase.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const carpeta = process.argv[2] || process.env.SUPABASE_BACKUP_DIR
if (!carpeta) {
  console.error('Uso: node scripts/v2/ensayar-migraciones-grupo.mjs /ruta/a/la/copia')
  process.exit(1)
}
const resultado = spawnSync(
  process.execPath,
  [
    path.join(aqui, '..', 'test-restore-backup.mjs'),
    path.resolve(carpeta),
    '--sin-informe',
    '--omitir=20261206020000_,20261206030000_',
    `--despues=${path.join(aqui, 'ensayo-migraciones-grupo-en-base.mjs')}`,
  ],
  { stdio: 'inherit' },
)
process.exit(resultado.status ?? 1)
