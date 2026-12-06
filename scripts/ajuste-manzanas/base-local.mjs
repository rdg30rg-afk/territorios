// Arma, en un Postgres local descartable, el esquema completo de la app:
// lo mínimo de Supabase, `supabase/schema.sql` y TODAS las migraciones en
// orden de nombre, menos las que nunca se aplicaron en producción.
//
// Lo usan el ensayo del ajuste (ensayo.mjs) y su test. Nunca toca Supabase.
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { run } from '../../tests/helpers/postgres-local.mjs'

export const RAIZ = path.resolve(import.meta.dirname, '../..')
export const MIGRACION_AJUSTE = '20261206010000_ajuste_geometria_en_su_lugar.sql'

// 20260906020000 no se aplicó nunca en producción y hoy volvería para atrás
// lo que cambiaron las migraciones siguientes (ver 20261113010000).
const NO_APLICAR = [/^20260906020000_/]

/** Migraciones a aplicar, en orden de nombre (hay dos 20260908050000: van las dos). */
export function migraciones({ hasta } = {}) {
  return readdirSync(path.join(RAIZ, 'supabase/migrations'))
    .filter((nombre) => nombre.endsWith('.sql'))
    .filter((nombre) => !NO_APLICAR.some((patron) => patron.test(nombre)))
    .filter((nombre) => !hasta || nombre < hasta)
    .sort()
}

/**
 * Aplica el esquema en la base `base` del cluster. Con `sinAjuste`, se detiene
 * antes de la migración del ajuste (para probar que se puede aplicar dos veces).
 * Devuelve la lista de archivos aplicados.
 */
export function armarBase(cluster, { base = 'postgres', sinAjuste = false } = {}) {
  const archivos = [
    path.join(RAIZ, 'tests/sql/ajuste-geometria/00-supabase-local.sql'),
    path.join(RAIZ, 'supabase/schema.sql'),
    ...migraciones({ hasta: sinAjuste ? MIGRACION_AJUSTE : undefined }).map((nombre) =>
      path.join(RAIZ, 'supabase/migrations', nombre),
    ),
  ]
  for (const archivo of archivos) {
    try {
      psqlEn(cluster, base, ['-q', '-f', archivo])
    } catch (error) {
      error.message = `No se pudo aplicar ${path.basename(archivo)}\n${error.message}`
      throw error
    }
  }
  return archivos.map((archivo) => path.basename(archivo))
}

/** psql contra otra base del mismo cluster. */
export function psqlEn(cluster, base, extra) {
  const args = cluster.psqlArgs(extra).map((valor, i, todos) => (todos[i - 1] === '-d' ? base : valor))
  // La copia entera vuelve como un solo JSON de varios megas.
  return run('psql', args, { maxBuffer: 512 * 1024 * 1024 })
}
