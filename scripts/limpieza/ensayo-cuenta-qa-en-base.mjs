// Ensayo de scripts/limpieza/borrar-cuenta-de-prueba-qa.sql sobre la base local
// que deja armada scripts/test-restore-backup.mjs (se engancha con --despues).
// No se corre suelto: usar
// `node scripts/limpieza/ensayar-cuenta-qa.mjs <carpeta-de-la-copia>`.
//
// La copia tiene que ser posterior a borrar-datos-de-prueba.sql: antes de ese
// guion las salidas de prueba todavía nombran al conductor y este aborta.
//
// Comprueba, en este orden:
//   1. Casos que TIENEN que abortar sin borrar nada (cada uno en un clon de la
//      base): algo que todavía nombra a la cuenta o al conductor, otro correo,
//      otro nombre de usuario, la cuenta a medias, un disparador de borrado o
//      una tabla interna que no se borra en cascada…
//   2. Que con filas internas de acceso colgando de la cuenta (identidad,
//      sesiones) las borra con ella y dice cuántas eran.
//   3. La corrida de verdad: foto de TODAS las tablas y vistas antes y después
//      (una huella por fila). Tienen que faltar exactamente la cuenta, su
//      perfil y su conductor, y no cambiar ninguna otra fila.
//   4. Que no queden menciones, claves foráneas válidas y vistas que responden.
//   5. La segunda corrida: no cambia nada y lo dice.
//
// Solo imprime conteos y nombres de tablas.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SQL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'borrar-cuenta-de-prueba-qa.sql')

const USUARIO = '5aeec4a5-8784-4ec4-84d7-df874df7c51c'
const CONDUCTOR = '907b45ca-193b-4de4-b90d-7895355911aa'
const FIXTURE = 'dff41e61-c1ac-49d9-88c5-340d40a3a357'
const PREVISTO = { 'auth.users': 1, 'public.profiles': 1, 'public.conductores': 1 }

const ident = (nombre) => `"${String(nombre).replaceAll('"', '""')}"`
const literal = (texto) => `'${String(texto).replaceAll("'", "''")}'`
const rel = ({ esquema, nombre }) => `${ident(esquema)}.${ident(nombre)}`
const clave = ({ esquema, nombre }) => `${esquema}.${nombre}`

/** Casos que tienen que abortar. `sql` deja la base distinta de lo previsto. */
const CASOS_QUE_ABORTAN = [
  {
    caso: 'un alias de conductor todavía apunta al conductor de prueba',
    sql: `update public.conductor_alias set conductor_id = ${literal(CONDUCTOR)}
           where id = (select id from public.conductor_alias order by id limit 1);`,
  },
  {
    caso: 'una marca figura informada por la cuenta de prueba',
    sql: `update public.cobertura_eventos set informado_por = ${literal(USUARIO)}
           where id = (select id from public.cobertura_eventos order by id limit 1);`,
  },
  // «Otro perfil usa ese conductor» no se puede armar: profiles_driver_id_unico_idx
  // impide que dos perfiles compartan conductor.
  {
    caso: 'el perfil tiene otro nombre de usuario',
    sql: `update public.profiles set username = 'otro-usuario' where id = ${literal(USUARIO)};`,
  },
  {
    caso: 'la cuenta tiene otro correo',
    sql: `update auth.users set email = 'otra@example.com' where id = ${literal(USUARIO)};`,
  },
  {
    caso: 'la cuenta está a medias (ya no está el conductor)',
    sql: `set session_replication_role = replica;
          delete from public.conductores where id = ${literal(CONDUCTOR)};`,
  },
  {
    caso: 'apareció un disparador de borrado que el guion no conoce',
    sql: `create function public._ensayo_nada() returns trigger language plpgsql as $$ begin return old; end $$;
          create trigger _ensayo_borrado before delete on public.profiles
            for each row execute function public._ensayo_nada();`,
  },
  {
    caso: 'una tabla interna cuelga de la cuenta y no se borra con ella',
    sql: `create table auth._ensayo_rara (id integer, user_id uuid references auth.users (id));
          insert into auth._ensayo_rara values (1, ${literal(USUARIO)});`,
  },
]

export default async function ensayar({ pg, base, local }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (texto) => console.log(`\n── Ensayo de la cuenta de prueba · ${texto}`)

  const relaciones = pg.json(
    base,
    `select coalesce(json_agg(json_build_object('esquema', n.nspname, 'nombre', c.relname, 'vista', c.relkind = 'v') order by n.nspname, c.relname), '[]')
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v')
        and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', '_copia', '_ensayo')
        and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast%'`,
  )
  const contarTablas = (donde) =>
    pg.consulta(donde, `select concat_ws(',', (select count(*) from auth.users), (select count(*) from public.profiles), (select count(*) from public.conductores))`)

  /** Una huella por fila de cada tabla y vista. */
  const foto = (donde, momento) =>
    pg.archivo(
      donde,
      'foto.sql',
      `create schema if not exists _ensayo;
create table if not exists _ensayo.foto (momento text, rel text, h text);
${relaciones.map((r) => `insert into _ensayo.foto select ${literal(momento)}, ${literal(clave(r))}, md5(t::text) from ${rel(r)} t;`).join('\n')}
`,
    )
  const comparar = (donde, antes, despues) =>
    pg.json(
      donde,
      `select coalesce(json_object_agg(rel, json_build_object('antes', a, 'despues', d, 'salieron', salieron, 'entraron', entraron)), '{}')
         from (select rel, sum(a) as a, sum(d) as d, sum(greatest(a - d, 0)) as salieron, sum(greatest(d - a, 0)) as entraron
                 from (select rel, h,
                              count(*) filter (where momento = ${literal(antes)}) as a,
                              count(*) filter (where momento = ${literal(despues)}) as d
                         from _ensayo.foto where momento in (${literal(antes)}, ${literal(despues)})
                        group by rel, h) por_fila
                group by rel) por_rel`,
    )
  const patron = [USUARIO, CONDUCTOR, FIXTURE].join('|')
  const menciones = (donde) =>
    pg.json(
      donde,
      `select coalesce(json_object_agg(rel, n), '{}') from (
         ${relaciones.map((r) => `select ${literal(clave(r))} as rel, count(*) as n from ${rel(r)} t where t::text ~ ${literal(patron)}`).join('\n         union all ')}
       ) x where n > 0`,
    )
  const huerfanas = (donde) =>
    pg.json(
      donde,
      `select coalesce(json_agg(json_build_object('clave', clave, 'filas', n)), '[]') from (
         ${local.clavesForaneas
           .map((fk) => {
             const conValor = fk.columnas.map((c) => `h.${ident(c)} is not null`).join(' and ')
             const enlace = fk.columnas.map((c, i) => `m.${ident(fk.columnasReferidas[i])} = h.${ident(c)}`).join(' and ')
             return `select ${literal(`${fk.tabla}(${fk.columnas.join(', ')}) → ${fk.esquemaReferido}.${fk.tablaReferida}`)} as clave, count(*) as n
                       from public.${ident(fk.tabla)} h
                      where ${conValor} and not exists (select 1 from ${ident(fk.esquemaReferido)}.${ident(fk.tablaReferida)} m where ${enlace})`
           })
           .join('\n         union all ')}
       ) x where n > 0`,
    )
  /** Corre el SQL tal cual se va a pegar. Devuelve el resumen final o el error. */
  const correr = (donde) => {
    try {
      const salida = pg.psql(donde, ['-q', '-At', '-F', '|', '-f', SQL])
      const filas = salida
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((linea) => linea.split('|'))
        .map(([tabla, previstas, borradas, nota]) => ({ tabla, previstas: Number(previstas), borradas: Number(borradas), nota }))
      return { filas }
    } catch (error) {
      // El guion solo pone conteos y nombres de tablas en sus mensajes.
      const lineas = String(error.message).split('\n')
      const desde = lineas.findIndex((linea) => /ERROR/.test(linea))
      return { error: lineas.slice(desde < 0 ? 0 : desde).filter((linea) => !/^(CONTEXT|CONTEXTO|PL\/pgSQL)/.test(linea)).join('\n').slice(0, 1200) }
    }
  }
  const total = (filas) => filas?.find((fila) => fila.tabla === 'TOTAL')

  // -------------------------------------------------------------------------
  titulo('1. casos que tienen que abortar sin borrar nada')
  for (const { caso, sql } of CASOS_QUE_ABORTAN) {
    pg.consulta('postgres', `create database ensayo_aborta template ${ident(base)}`)
    try {
      pg.archivo('ensayo_aborta', 'perturbar.sql', `${sql}\n`)
      const antes = contarTablas('ensayo_aborta')
      const { error } = correr('ensayo_aborta')
      const despues = contarTablas('ensayo_aborta')
      const motivo = error ? (error.split('\n').find((linea) => linea.includes('ABORTADO')) ?? '').replace(/^.*ABORTADO, no se borró nada\.\s*/, '') : ''
      comprobar(Boolean(error) && error.includes('ABORTADO') && antes === despues, `${caso} → ${error ? `aborta («${motivo.slice(0, 120)}…») y cuentas, perfiles y conductores quedan igual` : 'NO abortó'}`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_aborta')
    }
  }

  // -------------------------------------------------------------------------
  titulo('2. con filas internas de acceso colgando de la cuenta')
  pg.consulta('postgres', `create database ensayo_internas template ${ident(base)}`)
  try {
    pg.archivo(
      'ensayo_internas',
      'internas.sql',
      `create table auth.identities (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade);
insert into auth.identities (user_id) select id from auth.users;
insert into auth.sessions (user_id) values (${literal(USUARIO)}), (${literal(USUARIO)});
`,
    )
    const identidadesAntes = Number(pg.consulta('ensayo_internas', 'select count(*) from auth.identities'))
    const { filas, error } = correr('ensayo_internas')
    const quedan = pg.consulta('ensayo_internas', `select concat_ws(',', (select count(*) from auth.identities), (select count(*) from auth.identities where user_id = ${literal(USUARIO)}), (select count(*) from auth.sessions))`)
    comprobar(
      !error && total(filas)?.borradas === 3 && /y 3 filas internas/.test(filas[0].nota) && quedan === `${identidadesAntes - 1},0,0`,
      `borra la cuenta con su identidad y sus 2 sesiones, y a las demás cuentas no les toca nada (${error ? error.slice(0, 200) : filas[0].nota})`,
    )
  } finally {
    pg.consulta('postgres', 'drop database ensayo_internas')
  }

  // -------------------------------------------------------------------------
  titulo('3. la corrida de verdad')
  const mencionesAntes = menciones(base)
  console.log(`  Menciones a la cuenta, al conductor o a su nombre antes: ${JSON.stringify(mencionesAntes)}`)
  foto(base, 'antes')
  const primera = correr(base)
  if (primera.error) {
    console.log(primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error(`el ensayo de la cuenta de prueba falló: ${fallas.length} comprobaciones`)
  }
  console.log('  Resumen que devuelve el SQL (tabla · previstas · borradas · nota):')
  for (const fila of primera.filas) console.log(`    ${fila.tabla} · ${fila.previstas} · ${fila.borradas} · ${fila.nota}`)
  comprobar(
    primera.filas.every((fila) => fila.previstas === fila.borradas) && total(primera.filas)?.borradas === 3,
    'el resumen dice 3 filas borradas, las previstas en cada tabla',
  )
  foto(base, 'despues')
  const cambios = comparar(base, 'antes', 'despues')
  console.log('  Tablas y vistas que cambiaron (relación · antes · después · filas que salieron · previstas):')
  let relacionesIguales = 0
  for (const r of relaciones) {
    const nombre = clave(r)
    const cambio = cambios[nombre] ?? { antes: 0, despues: 0, salieron: 0, entraron: 0 }
    const previsto = PREVISTO[nombre] ?? 0
    const bien = cambio.salieron === previsto && cambio.entraron === 0 && cambio.antes - cambio.despues === previsto
    if (previsto === 0 && bien) {
      relacionesIguales += 1
      continue
    }
    comprobar(bien, `${r.vista ? 'vista' : 'tabla'} ${nombre} · ${cambio.antes} · ${cambio.despues} · ${cambio.salieron} · ${previsto}${cambio.entraron ? ` · ${cambio.entraron} filas nuevas o cambiadas` : ''}`)
  }
  comprobar(
    relacionesIguales === relaciones.length - Object.keys(PREVISTO).length,
    `las otras ${relacionesIguales} tablas y vistas (de ${relaciones.length}, con auth) quedaron idénticas fila por fila`,
  )

  // -------------------------------------------------------------------------
  titulo('4. menciones, claves foráneas y vistas')
  const quedan = menciones(base)
  comprobar(Object.keys(quedan).length === 0, `menciones a la cuenta, al conductor o a su nombre que quedan: ${JSON.stringify(quedan)} (se esperaba ninguna)`)
  const rotas = huerfanas(base)
  comprobar(rotas.length === 0, `claves foráneas: ${local.clavesForaneas.length} comprobadas · con filas huérfanas: ${rotas.length}${rotas.length ? ` ${JSON.stringify(rotas)}` : ''}`)
  const vistas = relaciones.filter((r) => r.vista)
  let vistasQueResponden = 0
  for (const vista of vistas) {
    try {
      pg.consulta(base, `select count(*) from ${rel(vista)}`)
      vistasQueResponden += 1
    } catch {
      comprobar(false, `la vista ${clave(vista)} responde`)
    }
  }
  comprobar(vistasQueResponden === vistas.length, `las ${vistas.length} vistas responden después del borrado`)

  // -------------------------------------------------------------------------
  titulo('5. segunda corrida')
  const segunda = correr(base)
  if (segunda.error) {
    console.log(segunda.error)
    comprobar(false, 'la segunda corrida terminó sin error')
  } else {
    for (const fila of segunda.filas) console.log(`    ${fila.tabla} · ${fila.previstas} · ${fila.borradas} · ${fila.nota}`)
    comprobar(segunda.filas.every((fila) => fila.borradas === 0), 'el resumen dice 0 filas borradas en todas las tablas')
    foto(base, 'segunda')
    const otraVez = comparar(base, 'despues', 'segunda')
    const movidas = Object.entries(otraVez).filter(([, cambio]) => cambio.salieron !== 0 || cambio.entraron !== 0)
    comprobar(movidas.length === 0, `ninguna tabla ni vista cambió con la segunda corrida (${Object.keys(otraVez).length} con filas comparadas)`)
  }

  titulo(fallas.length ? `FALLÓ (${fallas.length})` : 'TODO BIEN')
  for (const falla of fallas) console.log(`  ✗ ${falla}`)
  if (fallas.length) throw new Error(`el ensayo de la cuenta de prueba falló: ${fallas.length} comprobaciones`)
}
