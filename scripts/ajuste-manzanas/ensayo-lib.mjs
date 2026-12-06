// Piezas del ensayo local del ajuste: cargar una copia en el Postgres
// descartable, sacar la huella de todas las tablas, fabricar un respaldo y una
// clave de mentira, y correr los guiones de verdad contra el PostgREST local.
// Lo usan ensayo.mjs (copia entera) y tests/ajuste-geometria.test.mjs (muestra).
//
// Nunca toca Supabase ni ninguna base remota.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { psqlEn, RAIZ } from './base-local.mjs'
import { PROYECTO } from './plan.mjs'

export const ADMIN_DE_ENSAYO = '00000000-0000-4000-8000-0000000000a1'
export const HERMANO_DE_ENSAYO = '00000000-0000-4000-8000-0000000000b2'

const b64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url')
/** Un JWT sin firma válida, con la forma de la clave de servicio del proyecto. */
export const CLAVE_DE_ENSAYO = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ ref: PROYECTO, role: 'service_role' })}.ensayo-local`

export function archivoDeClave(directorio, clave = CLAVE_DE_ENSAYO) {
  const archivo = path.join(directorio, 'clave-de-ensayo')
  fs.writeFileSync(archivo, `${clave}\n`, { mode: 0o600 })
  return archivo
}

/** Corre un archivo SQL armado al vuelo y devuelve la salida. */
export function sql(cluster, base, guion) {
  const archivo = path.join(cluster.directory, `guion-${process.hrtime.bigint()}.sql`)
  fs.writeFileSync(archivo, guion)
  try {
    return psqlEn(cluster, base, ['-At', '-q', '-f', archivo]).trim()
  } finally {
    fs.rmSync(archivo, { force: true })
  }
}

/** Una consulta que devuelve un solo valor JSON. */
export const json = (cluster, base, consulta) => JSON.parse(sql(cluster, base, `${consulta};`))

/** Una consulta con la sesión de una cuenta de la app (rol authenticated, o el que se pida). */
export function sqlComo(cluster, base, usuario, consulta, rol = 'authenticated') {
  return sql(cluster, base, [
    'begin;',
    `set local role ${rol};`,
    `select set_config('request.jwt.claim.sub', '${usuario}', true) is null;`,
    `select '@@' || coalesce((${consulta})::text, 'null');`,
    'commit;',
  ].join('\n')).split('\n').find((l) => l.startsWith('@@')).slice(2)
}

/**
 * Carga la copia (territorios, manzanas, lados y los eventos de los lados que
 * están en la copia) con los mismos identificadores, y dos cuentas de prueba:
 * un administrador de territorios y un hermano sin permisos.
 */
export function cargarCopia(cluster, base, datos) {
  const lados = new Set(datos.lados0.map((f) => f.id))
  const filas = [
    ...datos.territorios.map((t) => ['territorio', t]),
    ...datos.manzanas0.map((f) => ['manzana', { ...f.properties, id: f.id, geom: f.geometry }]),
    ...datos.lados0.map((f) => ['lado', { ...f.properties, id: f.id, geom: f.geometry }]),
    ...datos.eventos.filter((e) => lados.has(e.lado_id)).map((e) => ['evento', e]),
  ]
  const archivo = path.join(cluster.directory, 'carga.csv')
  fs.writeFileSync(archivo, filas.map(([tipo, doc]) => `${tipo}\u0002${JSON.stringify(doc)}`).join('\n') + '\n')
  sql(cluster, base, `
create temp table carga (tipo text, doc jsonb);
\\copy carga from '${archivo}' with (format csv, delimiter E'\\x02', quote E'\\x01')

insert into public.territorios (id, name, polygon_geojson, code_text, kind, parent_id, editor_revision, updated_at)
select (doc ->> 'id')::uuid, doc ->> 'name', '{}'::jsonb, doc ->> 'code_text', doc ->> 'kind', null,
       (doc ->> 'editor_revision')::integer, (doc ->> 'updated_at')::timestamptz
from carga where tipo = 'territorio';

insert into public.territorio_manzanas
  (id, territory_id, label, lat, lng, geometry_geojson, geometry_version, area_m2, orden, vigente_desde, updated_at)
select (doc ->> 'id')::uuid, (doc ->> 'territory_id')::uuid, doc ->> 'label', (doc ->> 'lat')::numeric,
       (doc ->> 'lng')::numeric, doc -> 'geom', (doc ->> 'geometry_version')::integer, (doc ->> 'area_m2')::numeric,
       (doc ->> 'orden')::integer, (doc ->> 'vigente_desde')::timestamptz, (doc ->> 'updated_at')::timestamptz
from carga where tipo = 'manzana';

insert into public.manzana_lados
  (id, manzana_id, territory_id, orden, geometry_geojson, largo_m, rumbo_grados, medio_lat, medio_lng,
   geometry_version, vigente_desde)
select (doc ->> 'id')::uuid, (doc ->> 'manzana_id')::uuid, (doc ->> 'territory_id')::uuid, (doc ->> 'orden')::integer,
       doc -> 'geom', (doc ->> 'largo_m')::numeric, (doc ->> 'rumbo_grados')::numeric, (doc ->> 'medio_lat')::numeric,
       (doc ->> 'medio_lng')::numeric, (doc ->> 'geometry_version')::integer, (doc ->> 'vigente_desde')::timestamptz
from carga where tipo = 'lado';

insert into public.cobertura_eventos (id, lado_id, manzana_id, territory_id, estado, origen, informado_at)
select (doc ->> 'id')::uuid, (doc ->> 'lado_id')::uuid, (doc ->> 'manzana_id')::uuid, (doc ->> 'territory_id')::uuid,
       doc ->> 'estado', 'app_hermano', (doc ->> 'informado_at')::timestamptz
from carga where tipo = 'evento';

insert into auth.users (id, email) values
  ('${ADMIN_DE_ENSAYO}', 'admin@ensayo.invalid'),
  ('${HERMANO_DE_ENSAYO}', 'hermano@ensayo.invalid')
on conflict (id) do nothing;
insert into public.profiles (id, full_name, role, access_status, system_role) values
  ('${ADMIN_DE_ENSAYO}', 'Administrador de ensayo', 'admin', 'active', 'admin_territorios'),
  ('${HERMANO_DE_ENSAYO}', 'Hermano de ensayo', 'viewer', 'active', 'miembro')
on conflict (id) do update
  set full_name = excluded.full_name, role = excluded.role,
      access_status = excluded.access_status, system_role = excluded.system_role;
`)
  fs.rmSync(archivo, { force: true })
  return {
    territorios: datos.territorios.length,
    manzanas: datos.manzanas0.length,
    lados: datos.lados0.length,
    eventos: datos.eventos.filter((e) => lados.has(e.lado_id)).length,
    eventos_de_lados_retirados: datos.eventos.filter((e) => !lados.has(e.lado_id)).length,
  }
}

/**
 * Huella de TODAS las tablas de `public`: el texto de cada fila entera, en
 * orden. Dos huellas iguales quieren decir tablas iguales byte por byte.
 */
export function huellasDeTablas(cluster, base) {
  const tablas = json(cluster, base, `
    select coalesce(json_agg(c.relname order by c.relname), '[]'::json)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'`)
  const consulta = tablas.map((tabla) =>
    `select '${tabla}' as tabla, count(*) as filas, md5(coalesce(string_agg(fila::text, E'\\n' order by fila::text), '')) as huella from public."${tabla}" as fila`,
  ).join('\nunion all\n')
  const filas = json(cluster, base, `select json_agg(t) from (${consulta}) as t`)
  return new Map(filas.map((f) => [f.tabla, `${f.filas}:${f.huella}`]))
}

/** Tablas cuya huella cambió entre dos fotos. */
export function tablasDistintas(antes, despues) {
  const nombres = new Set([...antes.keys(), ...despues.keys()])
  return [...nombres].filter((tabla) => antes.get(tabla) !== despues.get(tabla)).sort()
}

/** Manzanas, lados y eventos como los devuelve la base (para medir y comparar). */
export function estadoDeLaBase(cluster, base) {
  return {
    manzanas: json(cluster, base, `select coalesce(json_agg(m order by m.id), '[]'::json) from public.territorio_manzanas m where m.vigente_hasta is null`),
    lados: json(cluster, base, `select coalesce(json_agg(l order by l.id), '[]'::json) from public.manzana_lados l where l.vigente_hasta is null`),
    eventos: json(cluster, base, `select coalesce(json_agg(e order by e.id), '[]'::json) from (select id, lado_id from public.cobertura_eventos) e`),
  }
}

/** Las filas de la base con la forma de GeoJSON que esperan medir.mjs y el tablero. */
export function comoGeoJSON(estado) {
  const fc = (filas) => ({
    type: 'FeatureCollection',
    features: filas.map(({ geometry_geojson, ...properties }) => ({ type: 'Feature', id: properties.id, geometry: geometry_geojson, properties })),
  })
  return { manzanasFC: fc(estado.manzanas), ladosFC: fc(estado.lados) }
}

/** Un respaldo con el formato de scripts/backup-supabase.mjs, sacado de la base local. */
export function respaldoDeEnsayo(cluster, base, directorio, { creado = new Date(), proyecto = PROYECTO } = {}) {
  fs.mkdirSync(path.join(directorio, 'public'), { recursive: true })
  const cuentas = {}, sumas = {}
  for (const tabla of ['territorio_manzanas', 'manzana_lados', 'cobertura_eventos', 'territorios']) {
    const filas = json(cluster, base, `select coalesce(json_agg(t order by t.id), '[]'::json) from public."${tabla}" t`)
    const texto = `${JSON.stringify(filas, null, 2)}\n`
    fs.writeFileSync(path.join(directorio, 'public', `${tabla}.json`), texto)
    cuentas[tabla] = filas.length
    sumas[path.join('public', `${tabla}.json`)] = createHash('sha256').update(texto).digest('hex')
  }
  fs.writeFileSync(path.join(directorio, 'manifest.json'), `${JSON.stringify({
    format: 'territorios-supabase-application-backup-v1',
    projectRef: proyecto,
    createdAt: creado.toISOString(),
    publicTables: cuentas,
    checksums: sumas,
  }, null, 2)}\n`)
  return directorio
}

/** Corre un guion de scripts/ajuste-manzanas/ y devuelve { codigo, salida, errores }. */
export function correrGuion(nombre, args, entorno = {}) {
  return new Promise((resolver) => {
    execFile(
      process.execPath,
      [path.join(RAIZ, 'scripts/ajuste-manzanas', nombre), ...args],
      { env: { ...process.env, ...entorno }, maxBuffer: 64 * 1024 * 1024, cwd: RAIZ },
      (error, salida, errores) => resolver({ codigo: error ? (error.code ?? 1) : 0, salida, errores }),
    )
  })
}

/** El entorno con el que los guiones hablan con el PostgREST local. */
export const entornoDeEnsayo = (url, archivoClave) => ({
  SUPABASE_PROJECT_REF: PROYECTO,
  SUPABASE_SERVICE_ROLE_KEY_FILE: archivoClave,
  AJUSTE_ENSAYO_URL: url,
})
