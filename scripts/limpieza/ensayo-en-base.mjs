// Ensayo de scripts/limpieza/borrar-datos-de-prueba.sql sobre la base local
// que deja armada scripts/test-restore-backup.mjs (se engancha con --despues).
// No se corre suelto: usar `node scripts/limpieza/ensayar.mjs <carpeta-de-la-copia>`.
//
// Comprueba, en este orden:
//   1. Casos que TIENEN que abortar sin borrar nada (cada uno en un clon de la
//      base): una fila de más, otro nombre, una salida importada, un disparador
//      o una clave foránea desconocidos…
//   2. La corrida de verdad: foto de TODAS las tablas y vistas antes y después
//      (una huella por fila). Tienen que faltar exactamente las filas previstas
//      y no cambiar ni aparecer ninguna otra.
//   3. Que no queden menciones a los ids borrados, que todas las claves
//      foráneas sigan válidas y que las vistas respondan.
//   4. La segunda corrida: no cambia nada y lo dice.
//
// Solo imprime conteos, nombres de tablas e ids de las filas de prueba.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SQL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'borrar-datos-de-prueba.sql')

const TERRITORIO = '98fdf45a-a830-4d85-a63e-6e8a8cb35a2f'
const MANZANA = '595dfcf8-f639-48b2-8b5d-c1e2cef51e03'
const LADO = '5d8a6b24-f39f-4445-8caf-3e8c27ff9469'
const SALIDAS = [
  'fc95f165-180e-4e21-9110-fcaf4d196f9d',
  '346dafa1-f021-4cc4-8280-0e598cc67637',
  '4e6f7a01-a780-4e4b-89c5-f0f7554911a7',
  '0d5677d7-502d-4ab6-9d05-5446e10c7215',
  '3d75debb-98a1-4909-a9d1-037a066a08e7',
  'bcc8b0a5-889b-480d-bd25-3d86d6e257b6',
  'ac98917d-fcfe-4f8c-9760-383005e47a26',
]
const RESULTADOS = [
  '6b50c92f-f205-43ea-9bee-6c4cac92b40d',
  '5376ee24-cf41-4a08-8b3f-45c31c61538d',
  '4f71b5a6-7c4d-4ce0-a2ac-f64d6574590f',
  '8604b2e9-5ebc-484c-a9dc-662e7749e193',
]
const EVENTOS = [
  'b77ff260-eb25-485d-a874-2b726cfd3b00',
  'a5746ec6-ef60-4419-ab6a-8a385e3bfc5c',
  '22f6d017-9857-4287-bb41-354e88f21dea',
  '4b6afb0e-a202-49f6-aff6-ad9eca8f5460',
  '069ba666-378e-4396-97dc-49a600ee4383',
  '6c3cd997-c845-48b9-ba89-2ace39a19d95',
]

/** Filas que tienen que desaparecer de cada tabla o vista. Lo que no figura: 0. */
const PREVISTO = {
  'public.cobertura_eventos': 6,
  'public.salida_resultados': 4,
  'public.salidas': 7,
  'public.manzana_lados': 1,
  'public.territorio_manzanas': 1,
  'public.territorios': 1,
  'public.errores_cliente': 4,
  // Vistas: se recalculan solas.
  'public.cobertura_territorio': 1,
  'public.cobertura_manzana': 1,
  'public.cobertura_lado_actual': 1,
  'public.salida_resultado_actual': 4,
}
/** Menciones a los ids borrados que se sabe que quedan (JSON sin clave foránea). */
const MENCIONES_QUE_QUEDAN = { 'public.programa_borrador': 1 }
const TABLAS_QUE_SE_BORRAN = Object.keys(PREVISTO).slice(0, 7)

const ident = (nombre) => `"${String(nombre).replaceAll('"', '""')}"`
const literal = (texto) => `'${String(texto).replaceAll("'", "''")}'`
const rel = ({ esquema, nombre }) => `${ident(esquema)}.${ident(nombre)}`
const clave = ({ esquema, nombre }) => `${esquema}.${nombre}`

/** Casos que tienen que abortar. `sql` deja la base distinta de lo previsto. */
const CASOS_QUE_ABORTAN = [
  {
    caso: 'una salida de más apunta al territorio QA',
    sql: `insert into public.salidas
          select (jsonb_populate_record(null::public.salidas, to_jsonb(s) || jsonb_build_object('id', gen_random_uuid()))).*
            from public.salidas s where s.id = ${literal(SALIDAS[4])};`,
  },
  {
    caso: 'un evento de un territorio real cuelga de una salida de prueba',
    sql: `update public.cobertura_eventos set salida_id = ${literal(SALIDAS[4])}
           where id = (select id from public.cobertura_eventos where territory_id <> ${literal(TERRITORIO)} order by id limit 1);`,
  },
  {
    caso: 'el territorio tiene otro nombre',
    sql: `update public.territorios set name = 'Territorio renombrado' where id = ${literal(TERRITORIO)};`,
  },
  {
    caso: 'una de las salidas figura como importada',
    sql: `set session_replication_role = replica;
          update public.salidas set origen = 'excel' where id = ${literal(SALIDAS[5])};`,
  },
  {
    caso: 'una de las salidas «PRUEBA» ya no se llama así',
    sql: `set session_replication_role = replica;
          update public.salidas set title = 'Salida del sábado' where id = ${literal(SALIDAS[6])};`,
  },
  {
    caso: 'un punto de encuentro real apunta al territorio QA',
    sql: `update public.puntos_encuentro set territory_id = ${literal(TERRITORIO)}
           where id = (select id from public.puntos_encuentro order by id limit 1);`,
  },
  {
    caso: 'hay un quinto error de cliente con el mismo mensaje y fecha',
    sql: `insert into public.errores_cliente (creado_at, reportado_por, version_app, ruta, rol, mensaje, pila, user_agent)
          select creado_at + interval '1 minute', reportado_por, version_app, ruta, rol, mensaje, pila, user_agent
            from public.errores_cliente where id = 7;`,
  },
  {
    caso: 'uno de los errores 4 a 7 es de otra ruta',
    sql: `update public.errores_cliente set ruta = '/mapas' where id = 5;`,
  },
  {
    caso: 'apareció un disparador de borrado que el guion no conoce',
    sql: `create function public._ensayo_nada() returns trigger language plpgsql as $$ begin return old; end $$;
          create trigger _ensayo_borrado before delete on public.cobertura_eventos
            for each row execute function public._ensayo_nada();`,
  },
  {
    caso: 'apareció una clave foránea que el guion no conoce',
    sql: `create table public._ensayo_hija (id integer, territory_id uuid references public.territorios (id) on delete set null);`,
  },
]

export default async function ensayar({ pg, base, local }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (texto) => console.log(`\n── Ensayo de la limpieza · ${texto}`)

  const relaciones = pg.json(
    base,
    `select coalesce(json_agg(json_build_object('esquema', n.nspname, 'nombre', c.relname, 'vista', c.relkind = 'v') order by n.nspname, c.relname), '[]')
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v')
        and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', '_copia', '_ensayo')
        and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast%'`,
  )
  const contarTablas = (donde) =>
    pg.consulta(donde, `select concat_ws(',', ${TABLAS_QUE_SE_BORRAN.map((t) => `(select count(*) from ${t})`).join(', ')})`)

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
  const patron = [TERRITORIO, MANZANA, LADO, ...SALIDAS, ...RESULTADOS, ...EVENTOS].join('|')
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
      comprobar(Boolean(error) && error.includes('ABORTADO') && antes === despues, `${caso} → ${error ? `aborta («${motivo.slice(0, 90)}…») y las 7 tablas quedan igual` : 'NO abortó'}`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_aborta')
    }
  }

  // Una parte ya hecha (los errores borrados antes) no impide hacer la otra.
  pg.consulta('postgres', `create database ensayo_parcial template ${ident(base)}`)
  try {
    pg.consulta('ensayo_parcial', 'delete from public.errores_cliente where id in (4, 5, 6, 7)')
    const { filas, error } = correr('ensayo_parcial')
    const total = filas?.find((fila) => fila.tabla === 'TOTAL')
    comprobar(!error && total?.borradas === 20, `con los 4 errores ya borrados a mano: borra las otras 20 y lo dice (${error ? 'falló' : total?.nota})`)
  } finally {
    pg.consulta('postgres', 'drop database ensayo_parcial')
  }

  // -------------------------------------------------------------------------
  titulo('2. la corrida de verdad')
  const mencionesAntes = menciones(base)
  console.log(`  Menciones a los ids de prueba antes: ${JSON.stringify(mencionesAntes)}`)
  foto(base, 'antes')
  const primera = correr(base)
  if (primera.error) {
    console.log(primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error(`el ensayo de la limpieza falló: ${fallas.length} comprobaciones`)
  }
  console.log('  Resumen que devuelve el SQL (tabla · previstas · borradas · nota):')
  for (const fila of primera.filas) console.log(`    ${fila.tabla} · ${fila.previstas} · ${fila.borradas} · ${fila.nota}`)
  comprobar(
    primera.filas.every((fila) => fila.previstas === fila.borradas) && primera.filas.find((fila) => fila.tabla === 'TOTAL')?.borradas === 24,
    'el resumen dice 24 filas borradas, las previstas en cada tabla',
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
  titulo('3. huérfanos, menciones y vistas')
  const quedan = menciones(base)
  comprobar(
    JSON.stringify(quedan) === JSON.stringify(MENCIONES_QUE_QUEDAN),
    `menciones a los ids borrados que quedan: ${JSON.stringify(quedan)} (se esperaba ${JSON.stringify(MENCIONES_QUE_QUEDAN)}: la fila del borrador del programa, JSON sin clave foránea)`,
  )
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
  titulo('4. segunda corrida')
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
  if (fallas.length) throw new Error(`el ensayo de la limpieza falló: ${fallas.length} comprobaciones`)
}
