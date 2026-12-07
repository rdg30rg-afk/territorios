// Ensayo de scripts/limpieza/borrar-marcas-de-prueba-del-14.sql sobre la base
// local que deja armada scripts/test-restore-backup.mjs (se engancha con
// --despues). No se corre suelto: usar
// `node scripts/limpieza/ensayar-marcas-14.mjs <carpeta-de-la-copia>`.
//
// Comprueba, en este orden:
//   1. Casos que TIENEN que abortar sin borrar nada (cada uno en un clon de la
//      base): una marca real en el horario de la prueba, una marca real que
//      corrige a una de prueba, una marca de menos, un estado que cambiaría,
//      un disparador o una clave foránea desconocidos…
//   2. Que se puede correr después del otro guion de limpieza y con una de sus
//      dos partes ya hecha.
//   3. La corrida de verdad: foto de TODAS las tablas y vistas antes y después
//      (una huella por fila). Tienen que faltar exactamente las 166 filas
//      previstas; de las vistas de avance solo puede cambiar la fecha de la
//      última marca del territorio 14, y cada lado queda con el mismo estado.
//   4. Claves foráneas válidas y vistas que responden.
//   5. La segunda corrida: no cambia nada y lo dice.
//
// Solo imprime conteos, nombres de tablas y fechas.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const SQL = path.join(AQUI, 'borrar-marcas-de-prueba-del-14.sql')
const SQL_PRIMERA_PARTE = path.join(AQUI, 'borrar-datos-de-prueba.sql')

const TERRITORIO = '98912071-20bc-4459-b71b-fb76ae2c6a14'
const DESDE = '2026-12-05 23:00:00+00'
const MARCAS = 164
const ERRORES = 2
const TOTAL = MARCAS + ERRORES

// Los ids salen del propio guion: lo que se ensaya es lo que se va a pegar.
const textoDelGuion = fs.readFileSync(SQL, 'utf8')
const EVENTOS = [...textoDelGuion.split('c_eventos constant uuid[] := array[')[1].split(']::uuid[]')[0].matchAll(/'([0-9a-f-]{36})'/g)].map((m) => m[1])

const ident = (nombre) => `"${String(nombre).replaceAll('"', '""')}"`
const literal = (texto) => `'${String(texto).replaceAll("'", "''")}'`
const rel = ({ esquema, nombre }) => `${ident(esquema)}.${ident(nombre)}`
const clave = ({ esquema, nombre }) => `${esquema}.${nombre}`
const lista = (ids) => ids.map(literal).join(', ')

/** Casos que tienen que abortar. `sql` deja la base distinta de lo previsto. */
const CASOS_QUE_ABORTAN = [
  {
    caso: 'alguien marcó de verdad el territorio 14 en el horario de la prueba',
    sql: `insert into public.cobertura_eventos (id, lado_id, manzana_id, territory_id, estado, origen, informado_por, informado_at)
          select gen_random_uuid(), lado_id, manzana_id, territory_id, estado, origen, informado_por, '2026-12-06 01:00:00+00'
            from public.cobertura_eventos where id = ${literal(EVENTOS[0])};`,
  },
  {
    caso: 'una marca real posterior corrige a una de prueba',
    sql: `insert into public.cobertura_eventos (id, lado_id, manzana_id, territory_id, estado, origen, informado_por, informado_at, corrige_evento_id)
          select gen_random_uuid(), lado_id, manzana_id, territory_id, 'recorrido', 'correccion', informado_por, '2026-12-07 12:00:00+00', id
            from public.cobertura_eventos where id = ${literal(EVENTOS[10])};`,
  },
  {
    caso: 'falta una de las 164 marcas',
    sql: `delete from public.cobertura_eventos where id = ${literal(EVENTOS[163])};`,
  },
  {
    caso: 'una de las 164 marcas tiene una nota',
    sql: `update public.cobertura_eventos set nota = 'una nota' where id = ${literal(EVENTOS[20])};`,
  },
  {
    caso: 'sin las marcas de prueba un lado quedaría con otro estado',
    sql: `with lado as (
            select c.lado_id, c.estado from public.cobertura_lado_actual c
             where c.lado_id in (select lado_id from public.cobertura_eventos where id in (${lista(EVENTOS)}))
             order by c.lado_id limit 1
          ), anterior as (
            select e.id, lado.estado as estado_de_hoy
              from public.cobertura_eventos e join lado on lado.lado_id = e.lado_id
             where e.informado_at < ${literal(DESDE)}
             order by e.informado_at desc limit 1
          )
          update public.cobertura_eventos e
             set estado = case when anterior.estado_de_hoy = 'recorrido' then 'no_accesible' else 'recorrido' end
            from anterior where e.id = anterior.id;`,
  },
  {
    caso: 'apareció un disparador de borrado que el guion no conoce',
    sql: `create function public._ensayo_nada() returns trigger language plpgsql as $$ begin return old; end $$;
          create trigger _ensayo_borrado before delete on public.cobertura_eventos
            for each row execute function public._ensayo_nada();`,
  },
  {
    caso: 'apareció una clave foránea que el guion no conoce',
    sql: `create table public._ensayo_hija (id integer, error_id bigint references public.errores_cliente (id) on delete set null);`,
  },
  {
    caso: 'uno de los errores 8 y 9 es de otra ruta',
    sql: `update public.errores_cliente set ruta = '/mapas' where id = 9;`,
  },
]

export default async function ensayar({ pg, base, local }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (texto) => console.log(`\n── Ensayo de las marcas del 14 · ${texto}`)

  comprobar(EVENTOS.length === MARCAS && new Set(EVENTOS).size === MARCAS, `el guion trae ${EVENTOS.length} ids de marcas distintos (se esperaban ${MARCAS})`)

  const relaciones = pg.json(
    base,
    `select coalesce(json_agg(json_build_object('esquema', n.nspname, 'nombre', c.relname, 'vista', c.relkind = 'v') order by n.nspname, c.relname), '[]')
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p', 'v')
        and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast', '_copia', '_ensayo')
        and n.nspname not like 'pg_temp%' and n.nspname not like 'pg_toast%'`,
  )
  const contarTablas = (donde) =>
    pg.consulta(donde, `select concat_ws(',', (select count(*) from public.cobertura_eventos), (select count(*) from public.errores_cliente), (select md5(string_agg(md5(e::text), '' order by e.id)) from public.cobertura_eventos e))`)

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
  /** Estado de cada lado del territorio 14 y sus cuentas, sin fechas ni autores. */
  const avanceDel14 = (donde) =>
    pg.json(
      donde,
      `select json_build_object(
         'lados', (select coalesce(json_object_agg(c.lado_id, c.estado), '{}') from public.cobertura_lado_actual c where c.territory_id = ${literal(TERRITORIO)}),
         'cuentas', (select to_jsonb(t) - 'ultima_marca' - 'name' - 'code_text' from public.cobertura_territorio t where t.territory_id = ${literal(TERRITORIO)}),
         'ultima', (select max(e.informado_at) from public.cobertura_eventos e where e.territory_id = ${literal(TERRITORIO)}),
         'marcas', (select count(*) from public.cobertura_eventos e where e.territory_id = ${literal(TERRITORIO)}))`,
    )
  /** Corre un SQL tal cual se va a pegar. Devuelve el resumen final o el error. */
  const correr = (donde, archivo = SQL) => {
    try {
      const salida = pg.psql(donde, ['-q', '-At', '-F', '|', '-f', archivo])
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
      comprobar(Boolean(error) && error.includes('ABORTADO') && antes === despues, `${caso} → ${error ? `aborta («${motivo.slice(0, 110)}…») y las marcas y los errores quedan igual` : 'NO abortó'}`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_aborta')
    }
  }

  // -------------------------------------------------------------------------
  titulo('2. con el otro guion ya corrido y con una parte ya hecha')
  pg.consulta('postgres', `create database ensayo_orden template ${ident(base)}`)
  try {
    const primera = correr('ensayo_orden', SQL_PRIMERA_PARTE)
    const segunda = correr('ensayo_orden')
    comprobar(
      !primera.error && !segunda.error && total(primera.filas)?.borradas === 24 && total(segunda.filas)?.borradas === TOTAL,
      `después de borrar-datos-de-prueba.sql (24 filas) este borra sus ${TOTAL} (${primera.error || segunda.error ? 'falló' : total(segunda.filas)?.nota})`,
    )
  } finally {
    pg.consulta('postgres', 'drop database ensayo_orden')
  }
  pg.consulta('postgres', `create database ensayo_parcial template ${ident(base)}`)
  try {
    pg.consulta('ensayo_parcial', 'delete from public.errores_cliente where id in (8, 9)')
    const { filas, error } = correr('ensayo_parcial')
    comprobar(!error && total(filas)?.borradas === MARCAS, `con los 2 errores ya borrados a mano: borra las ${MARCAS} marcas y lo dice (${error ? 'falló' : total(filas)?.nota})`)
  } finally {
    pg.consulta('postgres', 'drop database ensayo_parcial')
  }

  // -------------------------------------------------------------------------
  titulo('3. la corrida de verdad')
  const avanceAntes = avanceDel14(base)
  console.log(`  Territorio 14 antes: ${avanceAntes.marcas} marcas, última ${String(avanceAntes.ultima).slice(0, 16)}, cuentas ${JSON.stringify(avanceAntes.cuentas)}`)
  foto(base, 'antes')
  const primera = correr(base)
  if (primera.error) {
    console.log(primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error(`el ensayo de las marcas del 14 falló: ${fallas.length} comprobaciones`)
  }
  console.log('  Resumen que devuelve el SQL (tabla · previstas · borradas · nota):')
  for (const fila of primera.filas) console.log(`    ${fila.tabla} · ${fila.previstas} · ${fila.borradas} · ${fila.nota}`)
  comprobar(
    primera.filas.every((fila) => fila.previstas === fila.borradas) && total(primera.filas)?.borradas === TOTAL,
    `el resumen dice ${TOTAL} filas borradas, las previstas en cada tabla`,
  )
  foto(base, 'despues')
  const cambios = comparar(base, 'antes', 'despues')
  // Tablas: salen exactamente las filas previstas. Vistas de avance: la misma
  // cantidad de filas, y cambian (por la fecha) a lo sumo las del territorio 14.
  const TABLAS = { 'public.cobertura_eventos': MARCAS, 'public.errores_cliente': ERRORES }
  const VISTAS = { 'public.cobertura_lado_actual': 13, 'public.cobertura_manzana': 12, 'public.cobertura_territorio': 1 }
  console.log('  Tablas y vistas que cambiaron (relación · antes · después · filas que salieron · filas nuevas o cambiadas):')
  let relacionesIguales = 0
  for (const r of relaciones) {
    const nombre = clave(r)
    const cambio = cambios[nombre] ?? { antes: 0, despues: 0, salieron: 0, entraron: 0 }
    let bien
    if (nombre in TABLAS) bien = cambio.salieron === TABLAS[nombre] && cambio.entraron === 0 && cambio.antes - cambio.despues === TABLAS[nombre]
    else if (nombre in VISTAS) bien = cambio.antes === cambio.despues && cambio.salieron === cambio.entraron && cambio.salieron >= 1 && cambio.salieron <= VISTAS[nombre]
    else {
      bien = cambio.salieron === 0 && cambio.entraron === 0
      if (bien) {
        relacionesIguales += 1
        continue
      }
    }
    comprobar(bien, `${r.vista ? 'vista' : 'tabla'} ${nombre} · ${cambio.antes} · ${cambio.despues} · ${cambio.salieron} · ${cambio.entraron}${nombre in VISTAS ? ` (pueden cambiar hasta ${VISTAS[nombre]}: solo la fecha)` : ''}`)
  }
  comprobar(
    relacionesIguales === relaciones.length - Object.keys(TABLAS).length - Object.keys(VISTAS).length,
    `las otras ${relacionesIguales} tablas y vistas (de ${relaciones.length}, con auth) quedaron idénticas fila por fila`,
  )
  const avanceDespues = avanceDel14(base)
  const ladosAntes = Object.entries(avanceAntes.lados).sort()
  const ladosDespues = Object.entries(avanceDespues.lados).sort()
  const porEstado = (lados) => lados.reduce((cuenta, [, estado]) => ({ ...cuenta, [estado]: (cuenta[estado] ?? 0) + 1 }), {})
  comprobar(
    JSON.stringify(ladosAntes) === JSON.stringify(ladosDespues),
    `los ${ladosAntes.length} lados del territorio 14 quedan con el mismo estado, uno por uno (${JSON.stringify(porEstado(ladosDespues))})`,
  )
  comprobar(JSON.stringify(avanceAntes.cuentas) === JSON.stringify(avanceDespues.cuentas), `las cuentas del territorio 14 no cambian (${JSON.stringify(avanceDespues.cuentas)})`)
  comprobar(
    avanceDespues.marcas === avanceAntes.marcas - MARCAS && new Date(avanceDespues.ultima) < new Date(DESDE),
    `al territorio 14 le quedan ${avanceDespues.marcas} marcas y la última vuelve a ser la del ${String(avanceDespues.ultima).slice(0, 10)}`,
  )
  const quedan = Number(pg.consulta(base, `select count(*) from public.cobertura_eventos where id in (${lista(EVENTOS)}) or corrige_evento_id in (${lista(EVENTOS)})`))
  comprobar(quedan === 0, `no queda ninguna de las ${MARCAS} marcas ni nada que apunte a ellas`)

  // -------------------------------------------------------------------------
  titulo('4. claves foráneas y vistas')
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
  if (fallas.length) throw new Error(`el ensayo de las marcas del 14 falló: ${fallas.length} comprobaciones`)
}
