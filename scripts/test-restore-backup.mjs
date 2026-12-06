// Prueba de restauración de una copia hecha con scripts/backup-supabase.mjs.
//
// Responde una sola pregunta: «si mañana se pierde la base, ¿esta copia sirve?».
// Para eso:
//   1. Comprueba que cada archivo de la copia tenga la huella SHA-256 que dice
//      el manifiesto.
//   2. Levanta un Postgres local descartable (el mismo de los tests SQL).
//   3. Arma el esquema con schema.sql + las migraciones, en orden. Saltea las
//      que NO deben aplicarse y, si dos comparten versión, prueba los dos
//      órdenes y dice si dan lo mismo.
//   4. Compara ese esquema con el que describe la API de producción (guardado
//      en la copia). Las diferencias se LISTAN; no se fuerza nada.
//   5. Carga los datos y comprueba: mismas filas por tabla que en producción,
//      ida y vuelta idéntica fila por fila, claves foráneas válidas, las
//      vistas recalculadas contra las de producción y unas consultas con
//      sentido.
//
// Nunca toca la red ni Supabase: trabaja solo con la carpeta de la copia.
// El cluster temporal (que contiene datos personales) se borra al terminar.
//
// Uso:
//   node scripts/test-restore-backup.mjs /ruta/respaldos/AAAA-MM-DD-completo
//   (o SUPABASE_BACKUP_DIR=/ruta ...)
//   --esquema-del-repo   usa supabase/ del repo en vez de la copia del esquema
//                        guardada junto a los datos.
//   --omitir=PREFIJO     además, no aplica las migraciones que empiezan así.
//   --aplicar=PREFIJO    aplica una que por defecto se saltea por no estar en
//                        producción (ver MIGRACIONES_QUE_NO_SE_APLICAN).
//   --despues=MODULO     con la base ya restaurada y antes de borrarla, importa
//                        ese módulo y llama a su export default con
//                        { pg, base, cluster, local, resultado } (lo usa
//                        scripts/limpieza/ensayar.mjs para ensayar un SQL).
//   --sin-informe        no escribe el informe dentro de la carpeta de la copia.
//
// Termina con código 0 solo si todo lo copiado se restauró y coincide.
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { findPgBin, run, withCluster } from '../tests/helpers/postgres-local.mjs'

process.umask(0o077)

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argumentos = process.argv.slice(2)
const carpetaDada = argumentos.find((valor) => !valor.startsWith('--')) || process.env.SUPABASE_BACKUP_DIR
const esquemaDelRepo = argumentos.includes('--esquema-del-repo')
const sinInforme = argumentos.includes('--sin-informe')
const moduloDespues = argumentos.find((valor) => valor.startsWith('--despues='))?.slice('--despues='.length)
const puerto = process.env.RESTORE_POSTGRES_PORT || '55480'

// Migraciones que están en el repo pero NO en producción. La base no lleva
// registro de migraciones (se aplican a mano desde el editor SQL), así que la
// lista se mantiene acá y la comparación con la API la pone a prueba cada vez.
const prefijosDe = (opcion) =>
  argumentos
    .filter((valor) => valor.startsWith(`${opcion}=`))
    .flatMap((valor) => valor.slice(opcion.length + 1).split(','))
    .filter(Boolean)
const NUNCA_SE_APLICA = '20260906020000_'
const MIGRACIONES_QUE_NO_SE_APLICAN = new Map([
  [NUNCA_SE_APLICA, 'no debe aplicarse nunca: pisa funciones más nuevas (docs/QUE-FALTA.md)'],
  ['20260921010000_', 'escrita y sin aplicar en producción (lo dice su encabezado; comprobado contra la API el 6/12/2026)'],
])
for (const prefijo of prefijosDe('--omitir')) MIGRACIONES_QUE_NO_SE_APLICAN.set(prefijo, 'pedido con --omitir')
for (const prefijo of prefijosDe('--aplicar')) {
  if (prefijo !== NUNCA_SE_APLICA) MIGRACIONES_QUE_NO_SE_APLICAN.delete(prefijo)
}
const BASE = 'restauracion'
const BUFFER = { maxBuffer: 512 * 1024 * 1024 }

if (!carpetaDada) {
  console.error('Uso: node scripts/test-restore-backup.mjs /ruta/a/la/copia')
  process.exit(1)
}
const copia = path.resolve(carpetaDada)

const sha256 = (contenido) => createHash('sha256').update(contenido).digest('hex')
const ident = (nombre) => `"${String(nombre).replaceAll('"', '""')}"`
const literal = (texto) => `'${String(texto).replaceAll("'", "''")}'`
/** Igualdad de contenido: el orden de las claves de un objeto no cuenta. */
const canonico = (valor) =>
  Array.isArray(valor)
    ? valor.map(canonico)
    : valor && typeof valor === 'object'
      ? Object.fromEntries(Object.keys(valor).sort().map((clave) => [clave, canonico(valor[clave])]))
      : valor
const iguales = (a, b) => JSON.stringify(canonico(a)) === JSON.stringify(canonico(b))

function titulo(texto) {
  console.log(`\n── ${texto}`)
}

// ---------------------------------------------------------------------------
// 1. La copia: manifiesto y huellas
// ---------------------------------------------------------------------------

function leerCopia() {
  const manifiesto = JSON.parse(readFileSync(path.join(copia, 'manifest.json'), 'utf8'))
  if (!Array.isArray(manifiesto.tablas)) {
    throw new Error('El manifiesto no trae la lista de tablas: la copia es de un formato viejo. Hacé una copia nueva.')
  }
  const problemas = []
  if (manifiesto.completo !== true) problemas.push('el manifiesto dice que la copia quedó incompleta')

  for (const [archivo, huella] of Object.entries(manifiesto.checksums ?? {})) {
    const ruta = path.join(copia, archivo)
    if (!existsSync(ruta)) problemas.push(`falta ${archivo}`)
    else if (sha256(readFileSync(ruta)) !== huella) problemas.push(`${archivo} cambió desde que se copió (SHA-256 distinto)`)
  }
  for (const tabla of manifiesto.tablas) {
    if (manifiesto.checksums?.[tabla.archivo] !== tabla.sha256) problemas.push(`${tabla.tabla}: el manifiesto se contradice`)
  }
  return { manifiesto, problemas }
}

// ---------------------------------------------------------------------------
// 2 y 3. Postgres local y esquema
// ---------------------------------------------------------------------------

// Lo mínimo de Supabase que el esquema necesita para crearse fuera de Supabase.
const SUPABASE_MINIMO = `
do $$
begin
  -- Los roles son de todo el cluster: se crean una sola vez.
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
  end if;
end
$$;
create schema auth;
create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text,
  phone text,
  encrypted_password text,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  created_at timestamptz,
  updated_at timestamptz,
  banned_until timestamptz,
  is_anonymous boolean
);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

function fuenteDelEsquema() {
  const enLaCopia = path.join(copia, 'schema')
  const usarCopia = !esquemaDelRepo && existsSync(path.join(enLaCopia, 'schema.sql'))
  const raiz = usarCopia ? enLaCopia : path.join(repoRoot, 'supabase')
  const carpetaMigraciones = path.join(raiz, 'migrations')
  const todas = existsSync(carpetaMigraciones)
    ? readdirSync(carpetaMigraciones).filter((nombre) => nombre.endsWith('.sql')).sort()
    : []
  const motivoPara = (nombre) =>
    [...MIGRACIONES_QUE_NO_SE_APLICAN].find(([prefijo]) => nombre.startsWith(prefijo))?.[1]
  const omitidas = todas.filter(motivoPara).map((nombre) => ({ archivo: nombre, motivo: motivoPara(nombre) }))
  const migraciones = todas.filter((nombre) => !motivoPara(nombre))

  const porVersion = new Map()
  for (const nombre of migraciones) {
    const version = nombre.split('_')[0]
    porVersion.set(version, [...(porVersion.get(version) ?? []), nombre])
  }
  const repetidas = [...porVersion.entries()].filter(([, nombres]) => nombres.length > 1)

  return {
    origen: usarCopia ? 'copia guardada junto a los datos (schema/)' : 'repo (supabase/)',
    base: path.join(raiz, 'schema.sql'),
    carpetaMigraciones,
    migraciones,
    omitidas,
    repetidas,
  }
}

/** Mismo orden, pero con cada grupo de igual versión dado vuelta. */
function ordenAlternativo(fuente) {
  const alternativo = [...fuente.migraciones]
  for (const [, nombres] of fuente.repetidas) {
    const inicio = alternativo.indexOf(nombres[0])
    alternativo.splice(inicio, nombres.length, ...[...nombres].reverse())
  }
  return alternativo
}

function conexion(cluster) {
  const argumentosPara = (base, extra) =>
    cluster.psqlArgs(extra).map((valor, i, todos) => (todos[i - 1] === '-d' ? base : valor))
  return {
    psql: (base, extra) => run('psql', argumentosPara(base, extra), BUFFER),
    consulta: (base, sql) => run('psql', argumentosPara(base, ['-At', '-c', sql]), BUFFER).trim(),
    json: (base, sql) => JSON.parse(run('psql', argumentosPara(base, ['-At', '-c', sql]), BUFFER).trim() || 'null'),
    archivo(base, nombre, sql) {
      const ruta = path.join(cluster.directory, nombre)
      writeFileSync(ruta, sql, { mode: 0o600 })
      try {
        return run('psql', argumentosPara(base, ['-q', '-f', ruta]), BUFFER)
      } finally {
        rmSync(ruta, { force: true })
      }
    },
  }
}

function primerError(error) {
  const lineas = String(error.message).split('\n').filter((linea) => /ERROR|DETAIL|DETALLE/.test(linea))
  // El detalle de un error de Postgres puede citar valores de una fila: se corta.
  return (lineas[0] || String(error.message).split('\n')[0]).slice(0, 240)
}

function construirEsquema(pg, base, fuente, migraciones) {
  pg.consulta('postgres', `create database ${ident(base)}`)
  pg.consulta('postgres', `alter database ${ident(base)} set timezone = 'UTC'`)
  pg.archivo(base, 'supabase-minimo.sql', SUPABASE_MINIMO)
  const pasos = [fuente.base, ...migraciones.map((nombre) => path.join(fuente.carpetaMigraciones, nombre))]
  for (const paso of pasos) {
    try {
      pg.psql(base, ['-q', '-f', paso])
    } catch (error) {
      throw new Error(`El esquema no se pudo armar: falló ${path.basename(paso)}: ${primerError(error)}`)
    }
  }
  return pasos.length
}

// Una línea por objeto del esquema; dos bases con las mismas líneas son iguales.
const SQL_HUELLA = `
select coalesce(jsonb_agg(linea order by linea), '[]'::jsonb) from (
  select 'columna ' || c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
         || ' nn=' || a.attnotnull || ' gen=' || a.attgenerated::text || a.attidentity::text
         || ' def=' || md5(coalesce(pg_get_expr(d.adbin, d.adrelid), '')) as linea
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')
     and a.attnum > 0 and not a.attisdropped
  union all
  select 'relacion ' || c.relname || ' ' || c.relkind::text || ' rls=' || c.relrowsecurity || c.relforcerowsecurity
         || ' permisos=' || md5(coalesce(c.relacl::text, '')) || ' opciones=' || coalesce(c.reloptions::text, '')
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'S')
  union all
  select 'filas ' || c.relname || ' ' ||
         (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  union all
  select 'restriccion ' || k.conrelid::regclass || ' ' || k.conname || ' ' || md5(pg_get_constraintdef(k.oid))
    from pg_constraint k where k.connamespace = 'public'::regnamespace
  union all
  select 'indice ' || ic.relname || ' ' || md5(pg_get_indexdef(i.indexrelid))
    from pg_index i join pg_class c on c.oid = i.indrelid join pg_class ic on ic.oid = i.indexrelid
   where c.relnamespace = 'public'::regnamespace
  union all
  select 'vista ' || c.relname || ' ' || md5(pg_get_viewdef(c.oid, true))
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
  union all
  select 'funcion ' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') '
         || md5(pg_get_functiondef(p.oid)) || ' permisos=' || md5(coalesce(p.proacl::text, ''))
    from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
  union all
  select 'politica ' || tablename || ' ' || policyname || ' ' ||
         md5(permissive || roles::text || cmd || coalesce(qual, '') || '|' || coalesce(with_check, ''))
    from pg_policies where schemaname = 'public'
  union all
  select 'disparador ' || c.relnamespace::regnamespace || '.' || c.relname || ' ' || t.tgname || ' ' || md5(pg_get_triggerdef(t.oid))
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace)
) lineas`

// Lo que se puede comparar con la descripción de la API de producción.
const SQL_CATALOGO = `
select jsonb_build_object(
  'relaciones', (
    select coalesce(jsonb_object_agg(c.relname, jsonb_build_object(
      'tipo', case when c.relkind in ('r', 'p') then 'tabla' else 'vista' end,
      'columnas', (
        select jsonb_agg(jsonb_build_object(
                 'columna', a.attname,
                 'tipo', format_type(a.atttypid, null),
                 'obligatoria', a.attnotnull,
                 'generada', a.attgenerated <> '') order by a.attnum)
          from pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped),
      'clavePrimaria', (
        select coalesce(jsonb_agg(a.attname order by u.orden), '[]'::jsonb)
          from pg_constraint k
          cross join lateral unnest(k.conkey) with ordinality u(attnum, orden)
          join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.attnum
         where k.conrelid = c.oid and k.contype = 'p')
    )), '{}'::jsonb)
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm')),
  'clavesForaneas', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', k.conname,
      'tabla', hija.relname,
      'esquemaReferido', k_ns.nspname,
      'tablaReferida', madre.relname,
      'columnas', (select jsonb_agg(a.attname order by u.orden)
                     from unnest(k.conkey) with ordinality u(attnum, orden)
                     join pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.attnum),
      'columnasReferidas', (select jsonb_agg(a.attname order by u.orden)
                              from unnest(k.confkey) with ordinality u(attnum, orden)
                              join pg_attribute a on a.attrelid = k.confrelid and a.attnum = u.attnum)
    ) order by hija.relname, k.conname), '[]'::jsonb)
    from pg_constraint k
    join pg_class hija on hija.oid = k.conrelid
    join pg_class madre on madre.oid = k.confrelid
    join pg_namespace k_ns on k_ns.oid = madre.relnamespace
   where k.contype = 'f' and k.connamespace = 'public'::regnamespace),
  'funciones', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'nombre', p.proname,
      'argumentos', (
        select coalesce(jsonb_agg(x.nombre order by x.orden), '[]'::jsonb)
          from unnest(p.proargnames,
                      coalesce(p.proargmodes::text[],
                               array_fill('i'::text, array[coalesce(array_length(p.proargnames, 1), 0)])))
               with ordinality x(nombre, modo, orden)
         where x.modo in ('i', 'b', 'v')),
      'laEjecutaServiceRole', has_function_privilege('service_role', p.oid, 'execute')
    ) order by p.proname), '[]'::jsonb)
    from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
     and p.prorettype <> 'trigger'::regtype
     -- pgcrypto: acá queda en public, en Supabase vive en el esquema extensions.
     and not exists (select 1 from pg_depend e
                      where e.classid = 'pg_proc'::regclass and e.objid = p.oid and e.deptype = 'e')),
  'secuencias', (
    select coalesce(jsonb_agg(jsonb_build_object(
      'tabla', c.relname, 'columna', a.attname,
      'secuencia', pg_get_serial_sequence(format('public.%I', c.relname), a.attname))), '[]'::jsonb)
    from pg_attribute a join pg_class c on c.oid = a.attrelid
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attnum > 0
     and not a.attisdropped and pg_get_serial_sequence(format('public.%I', c.relname), a.attname) is not null),
  'servidor', current_setting('server_version')
)`

// ---------------------------------------------------------------------------
// 4. Esquema de producción (según la API) contra el de las migraciones
// ---------------------------------------------------------------------------

// La API informa los enteros con nombres de OpenAPI. `int32` vale tanto para
// integer como para smallint: por la API no se pueden distinguir.
const TIPOS_DE_LA_API = { int32: 'integer', int64: 'bigint' }
const mismoTipo = (deProduccion, local) =>
  deProduccion === local || (deProduccion === 'integer' && local === 'smallint')

function esquemaDeProduccion() {
  const ruta = path.join(copia, 'schema', 'openapi-public.json')
  if (!existsSync(ruta)) return null
  const openapi = JSON.parse(readFileSync(ruta, 'utf8'))
  const relaciones = {}
  for (const ruta of Object.keys(openapi.paths ?? {})) {
    if (ruta === '/' || ruta.startsWith('/rpc/')) continue
    const nombre = ruta.slice(1)
    const definicion = openapi.definitions?.[nombre] ?? {}
    const obligatorias = new Set(definicion.required ?? [])
    relaciones[nombre] = {
      columnas: Object.entries(definicion.properties ?? {}).map(([columna, detalle]) => ({
        columna,
        tipo: TIPOS_DE_LA_API[detalle.format] ?? detalle.format ?? detalle.type,
        obligatoria: obligatorias.has(columna),
        clavePrimaria: /<pk\/>/.test(detalle.description ?? ''),
        referencias: [...(detalle.description ?? '').matchAll(/<fk table='([^']+)' column='([^']+)'\/>/g)].map(
          ([, tabla, columnaReferida]) => `${tabla}.${columnaReferida}`,
        ),
      })),
    }
  }
  const funciones = {}
  for (const [ruta, detalle] of Object.entries(openapi.paths ?? {})) {
    if (!ruta.startsWith('/rpc/')) continue
    const cuerpo = (detalle.post?.parameters ?? []).find((parametro) => parametro.in === 'body')
    funciones[ruta.slice(5)] = Object.keys(cuerpo?.schema?.properties ?? {}).sort()
  }
  return { relaciones, funciones, postgrest: openapi.info?.version ?? null }
}

function compararEsquemas(produccion, local) {
  const d = {
    relacionesSoloEnProduccion: [],
    relacionesSoloEnMigraciones: [],
    columnasSoloEnProduccion: [],
    columnasSoloEnMigraciones: [],
    tiposDistintos: [],
    obligatoriedadDistinta: [],
    clavesPrimariasDistintas: [],
    clavesForaneasSoloEnProduccion: [],
    clavesForaneasSoloEnMigraciones: [],
    funcionesSoloEnProduccion: [],
    funcionesSoloEnMigraciones: [],
    funcionesConOtrosArgumentos: [],
  }

  for (const nombre of Object.keys(produccion.relaciones)) {
    if (!local.relaciones[nombre]) d.relacionesSoloEnProduccion.push(nombre)
  }
  for (const [nombre, relacion] of Object.entries(local.relaciones)) {
    if (!produccion.relaciones[nombre]) d.relacionesSoloEnMigraciones.push(`${nombre} (${relacion.tipo})`)
  }

  for (const [nombre, enProduccion] of Object.entries(produccion.relaciones)) {
    const enLocal = local.relaciones[nombre]
    if (!enLocal) continue
    const columnasLocales = new Map(enLocal.columnas.map((columna) => [columna.columna, columna]))
    const columnasDeProduccion = new Map(enProduccion.columnas.map((columna) => [columna.columna, columna]))
    for (const columna of enProduccion.columnas) {
      const otra = columnasLocales.get(columna.columna)
      if (!otra) {
        d.columnasSoloEnProduccion.push(`${nombre}.${columna.columna} (${columna.tipo})`)
        continue
      }
      if (!mismoTipo(columna.tipo, otra.tipo)) {
        d.tiposDistintos.push(`${nombre}.${columna.columna}: producción ${columna.tipo}, migraciones ${otra.tipo}`)
      }
      if (enLocal.tipo === 'tabla' && otra.obligatoria !== columna.obligatoria) {
        d.obligatoriedadDistinta.push(
          `${nombre}.${columna.columna}: producción ${columna.obligatoria ? 'NOT NULL' : 'acepta nulos'}, migraciones ${otra.obligatoria ? 'NOT NULL' : 'acepta nulos'}`,
        )
      }
    }
    for (const columna of enLocal.columnas) {
      if (!columnasDeProduccion.has(columna.columna)) d.columnasSoloEnMigraciones.push(`${nombre}.${columna.columna} (${columna.tipo})`)
    }
    if (enLocal.tipo === 'tabla') {
      const claveProduccion = enProduccion.columnas.filter((c) => c.clavePrimaria).map((c) => c.columna).sort()
      const claveLocal = [...enLocal.clavePrimaria].sort()
      if (!iguales(claveProduccion, claveLocal)) {
        d.clavesPrimariasDistintas.push(`${nombre}: producción (${claveProduccion}), migraciones (${claveLocal})`)
      }
    }
  }

  // Claves foráneas: la API solo muestra las que apuntan a tablas de public.
  const referenciasLocales = new Set()
  for (const clave of local.clavesForaneas) {
    if (clave.esquemaReferido !== 'public') continue
    clave.columnas.forEach((columna, i) =>
      referenciasLocales.add(`${clave.tabla}.${columna} → ${clave.tablaReferida}.${clave.columnasReferidas[i]}`),
    )
  }
  const referenciasDeProduccion = new Set()
  for (const [nombre, relacion] of Object.entries(produccion.relaciones)) {
    if (local.relaciones[nombre]?.tipo !== 'tabla') continue
    for (const columna of relacion.columnas) {
      for (const referencia of columna.referencias) referenciasDeProduccion.add(`${nombre}.${columna.columna} → ${referencia}`)
    }
  }
  for (const r of referenciasDeProduccion) if (!referenciasLocales.has(r)) d.clavesForaneasSoloEnProduccion.push(r)
  for (const r of referenciasLocales) {
    const tabla = r.split('.')[0]
    if (produccion.relaciones[tabla] && !referenciasDeProduccion.has(r)) d.clavesForaneasSoloEnMigraciones.push(r)
  }

  const funcionesLocales = new Map()
  for (const funcion of local.funciones) {
    funcionesLocales.set(funcion.nombre, [...(funcionesLocales.get(funcion.nombre) ?? []), funcion])
  }
  for (const [nombre, argumentos] of Object.entries(produccion.funciones)) {
    const versiones = funcionesLocales.get(nombre)
    if (!versiones) {
      d.funcionesSoloEnProduccion.push(`${nombre}(${argumentos.join(', ')})`)
    } else if (!versiones.some((version) => iguales([...version.argumentos].sort(), argumentos))) {
      d.funcionesConOtrosArgumentos.push(
        `${nombre}: producción (${argumentos.join(', ')}), migraciones (${versiones.map((v) => [...v.argumentos].sort().join(', ')).join(' | ')})`,
      )
    }
  }
  for (const [nombre, versiones] of funcionesLocales) {
    if (!(nombre in produccion.funciones) && versiones.some((version) => version.laEjecutaServiceRole)) {
      d.funcionesSoloEnMigraciones.push(nombre)
    }
  }

  for (const lista of Object.values(d)) lista.sort()
  return d
}

// ---------------------------------------------------------------------------
// 5. Carga y comprobaciones
// ---------------------------------------------------------------------------

function cargarEnSalaDeEspera(pg, nombre, contenido) {
  let etiqueta
  do etiqueta = `$copia_${randomBytes(8).toString('hex')}$`
  while (contenido.includes(etiqueta))
  pg.archivo(
    BASE,
    'sala-de-espera.sql',
    `\\set ON_ERROR_STOP on
create table _copia.${ident(nombre)} (fila jsonb not null);
insert into _copia.${ident(nombre)} (fila) select jsonb_array_elements(${etiqueta}${contenido}${etiqueta}::jsonb);
`,
  )
}

/** Filas que no son idénticas entre lo restaurado y lo copiado (0 = ida y vuelta perfecta). */
function filasDistintas(pg, nombre, columnasQueProduccionNoTiene = []) {
  // Una columna que está en las migraciones y no en producción queda vacía al
  // restaurar: no es una fila distinta, es una diferencia de esquema (se lista aparte).
  const restaurada = columnasQueProduccionNoTiene.length
    ? `to_jsonb(t) - array[${columnasQueProduccionNoTiene.map(literal).join(', ')}]::text[]`
    : 'to_jsonb(t)'
  return Number(
    pg.consulta(
      BASE,
      `select count(*) from (
         (select ${restaurada} from public.${ident(nombre)} t except all select fila from _copia.${ident(nombre)})
         union all
         (select fila from _copia.${ident(nombre)} except all select ${restaurada} from public.${ident(nombre)} t)
       ) distintas`,
    ),
  )
}

function columnasSoloLocales(produccion, local, nombre) {
  const deProduccion = produccion?.relaciones[nombre]
  if (!deProduccion) return []
  const conocidas = new Set(deProduccion.columnas.map((columna) => columna.columna))
  return local.relaciones[nombre].columnas.map((columna) => columna.columna).filter((columna) => !conocidas.has(columna))
}

function restaurarUsuarios(pg, manifiesto, resultado) {
  const archivo = path.join(copia, 'auth', 'users.json')
  if (!existsSync(archivo)) {
    resultado.usuarios = { enCopia: null, restaurados: 0, coincide: false, error: 'la copia no trae auth/users.json' }
    return
  }
  cargarEnSalaDeEspera(pg, 'auth_users', readFileSync(archivo, 'utf8'))
  pg.archivo(
    BASE,
    'usuarios.sql',
    `\\set ON_ERROR_STOP on
set session_replication_role = replica;
insert into auth.users (id, aud, role, email, phone, email_confirmed_at, last_sign_in_at,
                        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, banned_until, is_anonymous)
select (fila->>'id')::uuid, fila->>'aud', fila->>'role', fila->>'email', nullif(fila->>'phone', ''),
       (fila->>'email_confirmed_at')::timestamptz, (fila->>'last_sign_in_at')::timestamptz,
       fila->'app_metadata', fila->'user_metadata',
       (fila->>'created_at')::timestamptz, (fila->>'updated_at')::timestamptz,
       (fila->>'banned_until')::timestamptz, (fila->>'is_anonymous')::boolean
  from _copia.auth_users;
`,
  )
  const restaurados = Number(pg.consulta(BASE, 'select count(*) from auth.users'))
  const enCopia = manifiesto.authUsers?.usuarios ?? null
  resultado.usuarios = {
    enCopia,
    restaurados,
    coincide: restaurados === enCopia,
    conContrasena: Number(pg.consulta(BASE, 'select count(*) from auth.users where encrypted_password is not null')),
  }
}

function restaurarTablas(pg, manifiesto, local, produccion, resultado) {
  const tablasLocales = Object.entries(local.relaciones).filter(([, relacion]) => relacion.tipo === 'tabla')

  // Las migraciones siembran algunas filas; la copia trae las de verdad.
  const sembradas = pg.json(
    BASE,
    `select coalesce(jsonb_object_agg(c.relname,
       (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', c.relname), false, true, '')))[1]::text::int), '{}'::jsonb)
       from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')`,
  )
  resultado.filasSembradasPorLasMigraciones = Object.fromEntries(Object.entries(sembradas).filter(([, filas]) => filas > 0))
  pg.archivo(
    BASE,
    'vaciar.sql',
    `set session_replication_role = replica;\ntruncate table ${tablasLocales.map(([nombre]) => `public.${ident(nombre)}`).join(', ')} cascade;\n`,
  )

  for (const entrada of manifiesto.tablas) {
    const relacion = local.relaciones[entrada.tabla]
    const fila = { tabla: entrada.tabla, tipo: relacion?.tipo ?? 'no existe en las migraciones', filasEnProduccion: entrada.filas }
    resultado.relaciones.push(fila)
    try {
      cargarEnSalaDeEspera(pg, entrada.tabla, readFileSync(path.join(copia, entrada.archivo), 'utf8'))
      fila.filasEnElArchivo = Number(pg.consulta(BASE, `select count(*) from _copia.${ident(entrada.tabla)}`))
    } catch (error) {
      fila.error = `el archivo no se pudo leer como JSON: ${primerError(error)}`
      continue
    }
    if (relacion?.tipo !== 'tabla') continue

    const columnas = relacion.columnas.filter((columna) => !columna.generada).map((columna) => ident(columna.columna))
    try {
      pg.archivo(
        BASE,
        'cargar.sql',
        `\\set ON_ERROR_STOP on
set session_replication_role = replica;
insert into public.${ident(entrada.tabla)} (${columnas.join(', ')}) overriding system value
select ${columnas.map((columna) => `r.${columna}`).join(', ')}
  from _copia.${ident(entrada.tabla)} s
 cross join lateral jsonb_populate_record(null::public.${ident(entrada.tabla)}, s.fila) r;
`,
      )
    } catch (error) {
      fila.error = `no se pudo cargar: ${primerError(error)}`
      continue
    }
    fila.filasRestauradas = Number(pg.consulta(BASE, `select count(*) from public.${ident(entrada.tabla)}`))
    fila.mismaCantidad = fila.filasRestauradas === entrada.filas && fila.filasEnElArchivo === entrada.filas
    fila.filasDistintas = filasDistintas(pg, entrada.tabla, columnasSoloLocales(produccion, local, entrada.tabla))
  }

  // Tablas de las migraciones que la copia no trae: quedarían vacías.
  const copiadas = new Set(manifiesto.tablas.map((entrada) => entrada.tabla))
  resultado.tablasSinCopia = tablasLocales.map(([nombre]) => nombre).filter((nombre) => !copiadas.has(nombre)).sort()

  // Una restauración de verdad tiene que dejar las secuencias después del último valor.
  for (const { tabla, columna, secuencia } of local.secuencias) {
    pg.consulta(
      BASE,
      `select setval(${literal(secuencia)}, greatest(coalesce(max(${ident(columna)}), 1), 1), max(${ident(columna)}) is not null) from public.${ident(tabla)}`,
    )
  }
  resultado.secuenciasAjustadas = local.secuencias.length
}

/** Las vistas no se cargan: se recalculan y se comparan con lo que devolvió producción. */
function compararVistas(pg, local, produccion, resultado) {
  for (const fila of resultado.relaciones) {
    if (fila.tipo !== 'vista' || fila.error) continue
    try {
      fila.filasRecalculadas = Number(pg.consulta(BASE, `select count(*) from public.${ident(fila.tabla)}`))
      fila.mismaCantidad = fila.filasRecalculadas === fila.filasEnProduccion
      fila.filasDistintas = filasDistintas(pg, fila.tabla, columnasSoloLocales(produccion, local, fila.tabla))
    } catch (error) {
      fila.error = `la vista no se pudo recalcular: ${primerError(error)}`
    }
  }
}

function comprobarClavesForaneas(pg, local, resultado) {
  const rotas = []
  for (const clave of local.clavesForaneas) {
    const hija = `public.${ident(clave.tabla)}`
    const madre = `${ident(clave.esquemaReferido)}.${ident(clave.tablaReferida)}`
    const conValor = clave.columnas.map((columna) => `h.${ident(columna)} is not null`).join(' and ')
    const enlace = clave.columnas.map((columna, i) => `m.${ident(clave.columnasReferidas[i])} = h.${ident(columna)}`).join(' and ')
    const huerfanas = Number(
      pg.consulta(BASE, `select count(*) from ${hija} h where ${conValor} and not exists (select 1 from ${madre} m where ${enlace})`),
    )
    if (huerfanas > 0) {
      rotas.push({
        clave: clave.nombre,
        de: `${clave.tabla}(${clave.columnas.join(', ')})`,
        a: `${clave.esquemaReferido}.${clave.tablaReferida}(${clave.columnasReferidas.join(', ')})`,
        filasHuerfanas: huerfanas,
      })
    }
  }
  resultado.clavesForaneas = { comprobadas: local.clavesForaneas.length, rotas }
}

/**
 * Consultas con sentido. Cada una se calcula dos veces por caminos que no se
 * tocan: en SQL sobre la base restaurada y en JavaScript sobre el archivo.
 */
function consultasConSentido(pg, manifiesto, local, resultado) {
  const filasDelArchivo = (tabla) => {
    const entrada = manifiesto.tablas.find((t) => t.tabla === tabla)
    return entrada ? JSON.parse(readFileSync(path.join(copia, entrada.archivo), 'utf8')) : null
  }
  const tiene = (tabla, ...columnas) =>
    local.relaciones[tabla]?.tipo === 'tabla' &&
    columnas.every((columna) => local.relaciones[tabla].columnas.some((c) => c.columna === columna))
  const consultas = []
  const anotar = (pregunta, enLaBase, enElArchivo, resumen) =>
    consultas.push({ pregunta, coincide: iguales(enLaBase, enElArchivo), ...resumen })

  for (const [tabla, nombre] of [['territorio_manzanas', 'manzanas'], ['manzana_lados', 'lados']]) {
    if (!tiene(tabla, 'vigente_hasta')) continue
    const filas = filasDelArchivo(tabla)
    if (!filas) continue
    const enLaBase = pg.json(
      BASE,
      `select jsonb_build_object('total', count(*), 'vigentes', count(*) filter (where vigente_hasta is null)) from public.${ident(tabla)}`,
    )
    const enElArchivo = { total: filas.length, vigentes: filas.filter((fila) => fila.vigente_hasta === null).length }
    anotar(`¿Cuántas ${nombre} hay y cuántas están vigentes?`, enLaBase, enElArchivo, { enLaBase, enElArchivo })
  }

  if (tiene('cobertura_eventos', 'territory_id')) {
    const filas = filasDelArchivo('cobertura_eventos')
    if (filas) {
      const enElArchivo = {}
      for (const fila of filas) enElArchivo[fila.territory_id] = (enElArchivo[fila.territory_id] ?? 0) + 1
      const enLaBase = pg.json(
        BASE,
        `select coalesce(jsonb_object_agg(territory_id, n), '{}'::jsonb) from (select territory_id, count(*) as n from public.cobertura_eventos group by 1) x`,
      )
      const ordenar = (objeto) => Object.fromEntries(Object.entries(objeto).sort(([a], [b]) => a.localeCompare(b)))
      const cantidades = Object.values(enLaBase)
      anotar('¿Cuántos eventos de cobertura tiene cada territorio?', ordenar(enLaBase), ordenar(enElArchivo), {
        eventos: cantidades.reduce((suma, n) => suma + n, 0),
        territoriosConEventos: cantidades.length,
        maximoEnUnTerritorio: cantidades.length ? Math.max(...cantidades) : 0,
      })
    }
  }

  if (tiene('salidas', 'scheduled_for')) {
    const filas = filasDelArchivo('salidas')
    if (filas) {
      const enElArchivo = {}
      for (const fila of filas) {
        const anio = new Date(fila.scheduled_for).getUTCFullYear()
        enElArchivo[anio] = (enElArchivo[anio] ?? 0) + 1
      }
      const enLaBase = pg.json(
        BASE,
        `select coalesce(jsonb_object_agg(anio, n), '{}'::jsonb) from (select extract(year from scheduled_for at time zone 'UTC')::int as anio, count(*) as n from public.salidas group by 1) x`,
      )
      anotar('¿Cuántas salidas hay por año?', enLaBase, enElArchivo, { porAnio: enLaBase })
    }
  }
  resultado.consultas = consultas
}

// ---------------------------------------------------------------------------

const empezo = new Date()
const { manifiesto, problemas } = leerCopia()
const fuente = fuenteDelEsquema()
const resultado = {
  prueba: 'restauración local de una copia por la API',
  empezo: empezo.toISOString(),
  copia: { carpeta: copia, creada: manifiesto.createdAt, proyecto: manifiesto.projectRef, formato: manifiesto.format },
  archivos: { comprobados: Object.keys(manifiesto.checksums ?? {}).length, problemas },
  esquema: {
    origen: fuente.origen,
    migracionesAplicadas: fuente.migraciones.length,
    migracionesOmitidas: fuente.omitidas,
    versionesRepetidas: [],
  },
  relaciones: [],
}

titulo(`Copia del ${manifiesto.createdAt} (${manifiesto.projectRef})`)
console.log(`Archivos con huella comprobada: ${resultado.archivos.comprobados} · problemas: ${problemas.length}`)
for (const problema of problemas) console.log(`  ✗ ${problema}`)

let errorFatal = null
if (problemas.length === 0) {
  try {
    await withCluster({ prefix: 'territorios-restauracion', port: puerto }, restaurar)
  } catch (error) {
    // Sin volcar la salida de psql: puede citar valores de una fila.
    errorFatal = primerError(error)
    console.error(`\nLa prueba se cortó: ${errorFatal}`)
  }
}

async function restaurar(cluster) {
  const pg = conexion(cluster)
  resultado.postgresLocal = `${pg.consulta('postgres', "select current_setting('server_version')")} (${findPgBin()})`

  titulo('Esquema')
  const pasos = construirEsquema(pg, BASE, fuente, fuente.migraciones)
  console.log(`Origen: ${fuente.origen}. Aplicados ${pasos} archivos (schema.sql + ${fuente.migraciones.length} migraciones).`)
  console.log(`Migraciones del repo que no se aplican: ${fuente.omitidas.length || 'ninguna'}`)
  for (const { archivo, motivo } of fuente.omitidas) console.log(`  · ${archivo}: ${motivo}`)

  if (fuente.repetidas.length > 0) {
    construirEsquema(pg, 'otro_orden', fuente, ordenAlternativo(fuente))
    const huella = pg.json(BASE, SQL_HUELLA)
    const otra = new Set(pg.json('otro_orden', SQL_HUELLA))
    const propias = new Set(huella)
    const distintas = [...huella.filter((linea) => !otra.has(linea)), ...[...otra].filter((linea) => !propias.has(linea))]
    pg.consulta('postgres', 'drop database otro_orden')
    for (const [version, nombres] of fuente.repetidas) {
      resultado.esquema.versionesRepetidas.push({
        version,
        archivos: nombres,
        ordenUsado: 'alfabético',
        elOrdenCambiaElResultado: distintas.length > 0,
        objetosQueCambian: [...new Set(distintas.map((linea) => linea.split(' ').slice(0, 2).join(' ')))].slice(0, 40),
      })
      console.log(
        `Versión repetida ${version}: ${nombres.join(' y ')}. ` +
          (distintas.length === 0
            ? `Probados los dos órdenes: el esquema queda idéntico (${huella.length} objetos comparados).`
            : `ATENCIÓN: el orden cambia el resultado (${distintas.length} objetos distintos).`),
      )
    }
  }

  const local = pg.json(BASE, SQL_CATALOGO)
  const produccion = esquemaDeProduccion()
  if (produccion) {
    resultado.esquema.diferenciasConProduccion = compararEsquemas(produccion, local)
    resultado.esquema.comparado = {
      relacionesEnProduccion: Object.keys(produccion.relaciones).length,
      relacionesEnMigraciones: Object.keys(local.relaciones).length,
      funcionesRpcEnProduccion: Object.keys(produccion.funciones).length,
      funcionesEnMigraciones: local.funciones.length,
      noSePuedeComparar:
        'El código de funciones, vistas, disparadores, políticas RLS, permisos, índices y restricciones CHECK/UNIQUE: la API no lo muestra. Tampoco distingue smallint de integer.',
    }
    const diferencias = Object.entries(resultado.esquema.diferenciasConProduccion).filter(([, lista]) => lista.length > 0)
    console.log(
      `Producción (API): ${resultado.esquema.comparado.relacionesEnProduccion} tablas/vistas y ${resultado.esquema.comparado.funcionesRpcEnProduccion} RPC · ` +
        `migraciones: ${resultado.esquema.comparado.relacionesEnMigraciones} tablas/vistas`,
    )
    if (diferencias.length === 0) console.log('Sin diferencias en tablas, columnas, tipos, claves ni firmas de RPC.')
    for (const [clase, lista] of diferencias) {
      console.log(`  ≠ ${clase} (${lista.length}):`)
      for (const item of lista) console.log(`      ${item}`)
    }
  } else {
    resultado.esquema.diferenciasConProduccion = null
    console.log('La copia no trae schema/openapi-public.json: no se puede comparar el esquema con producción.')
  }

  titulo('Datos')
  pg.consulta(BASE, 'create schema _copia')
  restaurarUsuarios(pg, manifiesto, resultado)
  restaurarTablas(pg, manifiesto, local, produccion, resultado)
  compararVistas(pg, local, produccion, resultado)
  comprobarClavesForaneas(pg, local, resultado)
  consultasConSentido(pg, manifiesto, local, resultado)

  if (moduloDespues) {
    const { default: despues } = await import(pathToFileURL(path.resolve(moduloDespues)).href)
    await despues({ pg, base: BASE, cluster, local, resultado })
  }
}

// ---------------------------------------------------------------------------
// Veredicto
// ---------------------------------------------------------------------------

const tablas = resultado.relaciones.filter((fila) => fila.tipo === 'tabla')
const vistas = resultado.relaciones.filter((fila) => fila.tipo === 'vista')
const sinLugar = resultado.relaciones.filter((fila) => fila.tipo !== 'tabla' && fila.tipo !== 'vista')
const tablasMal = tablas.filter((fila) => fila.error || !fila.mismaCantidad || fila.filasDistintas !== 0)
const vistasDistintas = vistas.filter((fila) => fila.error || !fila.mismaCantidad || fila.filasDistintas !== 0)
const diferenciasDeEsquema = Object.values(resultado.esquema.diferenciasConProduccion ?? {}).reduce((suma, lista) => suma + lista.length, 0)
const consultasMal = (resultado.consultas ?? []).filter((consulta) => !consulta.coincide)
const clavesRotas = resultado.clavesForaneas?.rotas ?? []

const fallas = []
if (problemas.length) fallas.push(`${problemas.length} archivos de la copia no coinciden con el manifiesto`)
if (errorFatal) fallas.push(`la prueba se cortó: ${errorFatal}`)
else if (!problemas.length && tablas.length === 0) fallas.push('no se restauró ninguna tabla')
if (tablasMal.length) fallas.push(`${tablasMal.length} tablas no quedaron iguales a producción: ${tablasMal.map((f) => f.tabla).join(', ')}`)
if (sinLugar.length) fallas.push(`${sinLugar.length} tablas de producción no existen en las migraciones: ${sinLugar.map((f) => f.tabla).join(', ')}`)
if (resultado.usuarios && !resultado.usuarios.coincide) fallas.push('los usuarios de autenticación no se restauraron completos')
if (clavesRotas.length) fallas.push(`${clavesRotas.length} claves foráneas con filas huérfanas`)
if (consultasMal.length) fallas.push(`${consultasMal.length} consultas de control no coinciden`)

resultado.resumen = {
  tablasRestauradas: tablas.length - tablasMal.length,
  tablasEnLaCopia: tablas.length + sinLugar.length,
  filasRestauradas: tablas.reduce((suma, fila) => suma + (fila.filasRestauradas ?? 0), 0),
  filasEnProduccion: [...tablas, ...sinLugar].reduce((suma, fila) => suma + fila.filasEnProduccion, 0),
  vistasIgualesAProduccion: vistas.length - vistasDistintas.length,
  vistasEnLaCopia: vistas.length,
  vistasDistintas: vistasDistintas.map((fila) => fila.tabla),
  usuarios: resultado.usuarios ?? null,
  clavesForaneasComprobadas: resultado.clavesForaneas?.comprobadas ?? 0,
  clavesForaneasRotas: clavesRotas.length,
  diferenciasDeEsquema,
  fallas,
}
resultado.veredicto = fallas.length ? 'FALLÓ' : diferenciasDeEsquema || vistasDistintas.length ? 'RESTAURA, CON DIFERENCIAS PARA REVISAR' : 'RESTAURA'
resultado.termino = new Date().toISOString()

if (resultado.relaciones.length && resultado.consultas) {
  console.log('tabla · en producción · restauradas · filas distintas')
  for (const fila of tablas) {
    const marca = fila.error || !fila.mismaCantidad || fila.filasDistintas !== 0 ? '✗' : '✓'
    console.log(`  ${marca} ${fila.tabla} · ${fila.filasEnProduccion} · ${fila.filasRestauradas ?? '—'} · ${fila.filasDistintas ?? '—'}${fila.error ? ` · ${fila.error}` : ''}`)
  }
  for (const fila of sinLugar) console.log(`  ✗ ${fila.tabla} · ${fila.filasEnProduccion} · no existe en las migraciones`)
  console.log('vista (se recalcula) · en producción · recalculadas · filas distintas')
  for (const fila of vistas) {
    const marca = fila.error || !fila.mismaCantidad || fila.filasDistintas !== 0 ? '≠' : '✓'
    console.log(`  ${marca} ${fila.tabla} · ${fila.filasEnProduccion} · ${fila.filasRecalculadas ?? '—'} · ${fila.filasDistintas ?? '—'}${fila.error ? ` · ${fila.error}` : ''}`)
  }
  if (resultado.tablasSinCopia?.length) console.log(`Tablas de las migraciones que la copia no trae: ${resultado.tablasSinCopia.join(', ')}`)

  titulo('Comprobaciones')
  console.log(`Usuarios de autenticación: ${resultado.usuarios?.restaurados} de ${resultado.usuarios?.enCopia} · con contraseña: ${resultado.usuarios?.conContrasena} (la API no entrega los hashes)`)
  console.log(`Claves foráneas: ${resultado.clavesForaneas.comprobadas} comprobadas · con filas huérfanas: ${clavesRotas.length}`)
  for (const rota of clavesRotas) console.log(`  ✗ ${rota.de} → ${rota.a}: ${rota.filasHuerfanas} filas`)
  for (const consulta of resultado.consultas) {
    const { pregunta, coincide, ...datos } = consulta
    console.log(`${coincide ? '✓' : '✗'} ${pregunta} ${JSON.stringify(datos.enLaBase ?? datos)}`)
  }
}

const carpetaInforme = path.join(copia, 'restauracion')
const informe = sinInforme
  ? '(no se escribió: --sin-informe)'
  : path.join(carpetaInforme, `resultado-${empezo.toISOString().replace(/[:.]/g, '-')}.json`)
if (!sinInforme) {
  await mkdir(carpetaInforme, { recursive: true, mode: 0o700 })
  await writeFile(informe, `${JSON.stringify(resultado, null, 2)}\n`, { mode: 0o600 })
}

titulo(`Veredicto: ${resultado.veredicto}`)
console.log(
  `Tablas ${resultado.resumen.tablasRestauradas}/${resultado.resumen.tablasEnLaCopia} · filas ${resultado.resumen.filasRestauradas}/${resultado.resumen.filasEnProduccion} · ` +
    `vistas iguales ${resultado.resumen.vistasIgualesAProduccion}/${resultado.resumen.vistasEnLaCopia} · diferencias de esquema ${diferenciasDeEsquema}`,
)
for (const falla of fallas) console.log(`  ✗ ${falla}`)
console.log(`Informe (solo conteos, sin datos personales): ${informe}`)
process.exitCode = fallas.length ? 1 : 0
