// Ensayo de borrar-prueba-informe.sql sobre la base local que deja armada
// scripts/test-restore-backup.mjs (se engancha con --despues).
// No se corre suelto: usar `node scripts/limpieza/ensayar-prueba-informe.mjs <copia-f>`.
//
// 1. Candados: casos que tienen que cortar sin borrar nada.
// 2. La corrida de verdad: faltan exactamente las 3 filas, las demás tablas de public
//    quedan idénticas fila por fila y la vista de avance del lado vuelve a mostrar
//    la marca que tenía antes de la prueba (se compara con la copia -e, anterior a la prueba).
// 3. La segunda corrida no cambia nada.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const SQL = path.join(aqui, 'borrar-prueba-informe.sql')
const COPIA_E = process.env.COPIA_ANTERIOR || '/Users/macm1pro16toponly/Documents/Territorios app/respaldos/2026-12-07-completo-e'

const EVENTO = '996f83bb-4d1c-484e-b73b-694a10e44e53'
const RESULTADO = '0de64fb5-1572-437c-be48-b3c9073d952e'
const SALIDA = '30c4e007-0019-414d-bba1-f93577dceb07'
const LADO = '8caf3476-3342-435e-9839-027415c5c8c2'
const lit = (t) => `'${String(t).replaceAll("'", "''")}'`

const CASOS = [
  { caso: 'el título de la salida cambió', sql: `update public.salidas set title = 'Salida del sábado' where id = ${lit(SALIDA)};` },
  { caso: 'las observaciones del resultado cambiaron', sql: `update public.salida_resultados set observaciones = 'Informe real' where id = ${lit(RESULTADO)};` },
  { caso: 'hay una segunda marca en la salida', sql: `insert into public.cobertura_eventos select (jsonb_populate_record(null::public.cobertura_eventos, to_jsonb(e) || jsonb_build_object('id', gen_random_uuid(), 'estado', 'sin_dato'))).* from public.cobertura_eventos e where e.id = ${lit(EVENTO)};` },
  { caso: 'hay un segundo resultado para la salida', sql: `insert into public.salida_resultados select (jsonb_populate_record(null::public.salida_resultados, to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'corrige_id', null, 'estado', 'realizada'))).* from public.salida_resultados r where r.id = ${lit(RESULTADO)};` },
  { caso: 'otra marca corrige a la marca de prueba', sql: `update public.cobertura_eventos set corrige_evento_id = ${lit(EVENTO)} where id = (select id from public.cobertura_eventos where id <> ${lit(EVENTO)} order by id limit 1);` },
  { caso: 'otro resultado corrige al resultado de prueba', sql: `update public.salida_resultados set corrige_id = ${lit(RESULTADO)} where id = (select id from public.salida_resultados where id <> ${lit(RESULTADO)} order by id limit 1);` },
  { caso: 'la marca de prueba es de otro origen', sql: `update public.cobertura_eventos set origen = 'app_hermano' where id = ${lit(EVENTO)};` },
  { caso: 'otra tabla apunta a la salida (salida_ediciones)', sql: `insert into public.salida_ediciones (salida_id, changed_fields, before_snapshot, after_snapshot) values (${lit(SALIDA)}, '[]'::jsonb, '{}'::jsonb, '{}'::jsonb);` },
  { caso: 'la salida es importada (origen «excel»)', sql: `update public.salidas set origen = 'excel' where id = ${lit(SALIDA)};` },
  { caso: 'apareció una clave foránea desconocida hacia la salida', sql: `create table public._ensayo_hija (id integer, salida_id uuid references public.salidas (id) on delete cascade); insert into public._ensayo_hija values (1, ${lit(SALIDA)});` },
  { caso: 'apareció un disparador de borrado', sql: `create function public._ensayo_nada() returns trigger language plpgsql as $$ begin return old; end $$; create trigger _ensayo_borrado before delete on public.salidas for each row execute function public._ensayo_nada();` },
  { caso: 'falta una de las tres filas (la marca ya no está)', sql: `delete from public.cobertura_eventos where id = ${lit(EVENTO)};` },
]

export default async function ensayar({ pg, base }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (t) => console.log(`\n── Ensayo del borrado de la prueba del informe · ${t}`)
  const correr = (donde) => {
    try {
      const salida = pg.psql(donde, ['-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-f', SQL])
      return { resumen: Object.fromEntries(salida.trim().split('\n').filter(Boolean).map((l) => l.split('|'))) }
    } catch (error) {
      const lineas = String(error.message).split('\n')
      return { error: (lineas.find((l) => /ABORTADO|ERROR/.test(l)) ?? lineas[0]).replace(/^.*ERROR:\s*/, '').slice(0, 240) }
    }
  }
  const tablas = pg.json(base, `select coalesce(json_agg(relname order by relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`)
  const huella = (donde, t, donde_sql = 'true') => pg.consulta(donde, `select count(*) || ':' || md5(coalesce(string_agg(x::text, '~' order by x::text), '')) from public."${t}" x where ${donde_sql}`)
  const huellas = (donde) => Object.fromEntries(tablas.map((t) => [t, huella(donde, t)]))
  const tresTablas = (donde) => ({
    ev: pg.consulta(donde, `select count(*) from public.cobertura_eventos`),
    re: pg.consulta(donde, `select count(*) from public.salida_resultados`),
    sa: pg.consulta(donde, `select count(*) from public.salidas`),
  })

  titulo('0. la copia tiene la prueba')
  const t0 = tresTablas(base)
  const hay = pg.consulta(base, `select (select count(*) from public.cobertura_eventos where id = ${lit(EVENTO)}) || '/' || (select count(*) from public.salida_resultados where id = ${lit(RESULTADO)}) || '/' || (select count(*) from public.salidas where id = ${lit(SALIDA)})`)
  comprobar(hay === '1/1/1', `las tres filas existen en la copia (marcas ${t0.ev}, resultados ${t0.re}, salidas ${t0.sa})`)

  titulo('1. candados: tienen que cortar sin borrar nada')
  for (const { caso, sql } of CASOS) {
    pg.consulta('postgres', `create database ensayo_candado template "${base}"`)
    try {
      pg.archivo('ensayo_candado', 'perturbar.sql', sql + '\n')
      const antes = JSON.stringify(tresTablas('ensayo_candado'))
      const hAntes = huella('ensayo_candado', 'salidas')
      const { error } = correr('ensayo_candado')
      const quedoIgual = antes === JSON.stringify(tresTablas('ensayo_candado')) && hAntes === huella('ensayo_candado', 'salidas')
      comprobar(Boolean(error) && /ABORTADO/.test(error) && quedoIgual, `${caso} → ${error ? `aborta («${error.replace(/^.*ABORTADO, no se borró nada\.\s*/, '').slice(0, 85)}») y no borra nada` : 'NO abortó'}`)
    } catch (e) {
      comprobar(false, `${caso}: no se pudo preparar el caso (${String(e.message).split('\n')[0].slice(0, 120)})`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_candado')
    }
  }

  titulo('2. la corrida de verdad')
  const antes = huellas(base)
  const sinLasTres = {
    cobertura_eventos: huella(base, 'cobertura_eventos', `x.id <> ${lit(EVENTO)}`),
    salida_resultados: huella(base, 'salida_resultados', `x.id <> ${lit(RESULTADO)}`),
    salidas: huella(base, 'salidas', `x.id <> ${lit(SALIDA)}`),
  }
  const ladoAntes = pg.json(base, `select row_to_json(c) from public.cobertura_lado_actual c where lado_id = ${lit(LADO)}`)
  const otrosLadosAntes = pg.consulta(base, `select md5(coalesce(string_agg(c::text, '~' order by lado_id), '')) from public.cobertura_lado_actual c where lado_id <> ${lit(LADO)}`)
  const primera = correr(base)
  if (primera.error) {
    console.log('  ' + primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error('el ensayo del borrado falló')
  }
  console.log('  Resumen que devuelve el SQL: ' + JSON.stringify(primera.resumen))
  const R = primera.resumen
  comprobar(R.estado === 'APLICADA' && R.cobertura_eventos_borradas === '1' && R.salida_resultados_borradas === '1' && R.salidas_borradas === '1', 'el SQL dice APLICADA: 1 + 1 + 1 borradas')
  const t1 = tresTablas(base)
  comprobar(Number(t1.ev) === Number(t0.ev) - 1 && Number(t1.re) === Number(t0.re) - 1 && Number(t1.sa) === Number(t0.sa) - 1, `totales: marcas ${t0.ev} → ${t1.ev}, resultados ${t0.re} → ${t1.re}, salidas ${t0.sa} → ${t1.sa}`)
  const hay1 = pg.consulta(base, `select (select count(*) from public.cobertura_eventos where id = ${lit(EVENTO)}) + (select count(*) from public.salida_resultados where id = ${lit(RESULTADO)}) + (select count(*) from public.salidas where id = ${lit(SALIDA)})`)
  comprobar(hay1 === '0', 'las tres filas ya no existen')
  comprobar(
    huella(base, 'cobertura_eventos') === sinLasTres.cobertura_eventos && huella(base, 'salida_resultados') === sinLasTres.salida_resultados && huella(base, 'salidas') === sinLasTres.salidas,
    'en esas tres tablas, las demás filas quedaron idénticas campo por campo',
  )
  const despues = huellas(base)
  const cambiaron = tablas.filter((t) => !['cobertura_eventos', 'salida_resultados', 'salidas'].includes(t) && antes[t] !== despues[t])
  comprobar(cambiaron.length === 0, `las otras ${tablas.length - 3} tablas de public quedaron idénticas fila por fila${cambiaron.length ? ' (cambiaron: ' + cambiaron.join(', ') + ')' : ''}`)
  const otrosLadosDespues = pg.consulta(base, `select md5(coalesce(string_agg(c::text, '~' order by lado_id), '')) from public.cobertura_lado_actual c where lado_id <> ${lit(LADO)}`)
  comprobar(otrosLadosAntes === otrosLadosDespues, 'la vista de avance de los demás lados no cambió')
  const ladoDespues = pg.json(base, `select row_to_json(c) from public.cobertura_lado_actual c where lado_id = ${lit(LADO)}`)
  const ladoE = JSON.parse(fs.readFileSync(path.join(COPIA_E, 'public', 'cobertura_lado_actual.json'), 'utf8')).find((l) => l.lado_id === LADO)
  const mismo = ladoE && ['estado', 'informado_por', 'manzana_id', 'territory_id'].every((k) => ladoDespues[k] === ladoE[k]) && new Date(ladoDespues.informado_at).getTime() === new Date(ladoE.informado_at).getTime()
  console.log(`  El lado marcado: antes de borrar «${ladoAntes.estado}» el ${ladoAntes.informado_at}; después «${ladoDespues.estado}» el ${ladoDespues.informado_at}; en la copia -e (antes de la prueba) «${ladoE?.estado}» el ${ladoE?.informado_at}.`)
  comprobar(Boolean(mismo), 'la vista de avance del lado vuelve a mostrar la marca que tenía antes de la prueba (igual que en la copia -e)')

  titulo('3. segunda corrida')
  const huella2 = huellas(base)
  const segunda = correr(base)
  comprobar(!segunda.error && /^YA APLICADA/.test(segunda.resumen?.estado ?? ''), `la segunda corrida dice: ${segunda.error ?? segunda.resumen.estado}`)
  const huella3 = huellas(base)
  comprobar(tablas.every((t) => huella2[t] === huella3[t]), 'ninguna tabla cambió con la segunda corrida')

  titulo(fallas.length ? `FALLÓ (${fallas.length})` : 'TODO BIEN')
  for (const f of fallas) console.log(`  ✗ ${f}`)
  if (fallas.length) throw new Error(`el ensayo del borrado falló: ${fallas.length} comprobaciones`)
}
