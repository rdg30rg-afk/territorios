// Ensayo de cargar-propuesta.sql sobre la base local que deja armada
// scripts/test-restore-backup.mjs (se engancha con --despues).
// No se corre suelto: usar `node scripts/puntos-encuentro/ensayar.mjs <copia>`.
//
// 0. Compara puntos_encuentro de la copia con el estado de hoy (PUNTOS_ESTADO_HOY).
//    Si no coincide, deja la tabla descartable como está hoy y lo avisa.
// 1. Candados: casos que tienen que cortar sin cambiar nada.
// 2. La corrida de verdad: la tabla queda igual a la propuesta y el resto de las
//    tablas de public no cambia (salidas incluidas).
// 3. La segunda corrida: no cambia nada y lo dice.
// 4. Cuántas salidas de hoy en adelante quedan apuntando a un punto inactivo.
//
// Solo imprime conteos, códigos y ids; ningún nombre.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const SQL = path.join(aqui, 'cargar-propuesta.sql')
const PLAN = JSON.parse(fs.readFileSync(path.join(aqui, 'plan-de-carga.json'), 'utf8'))
const HOY_JSON = process.env.PUNTOS_ESTADO_HOY || '/private/tmp/claude-501/s/624613051982/scratchpad/pe.json'
const DESDE = '2026-12-07'

const lit = (t) => `'${String(t).replaceAll("'", "''")}'`

export default async function ensayar({ pg, base }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (t) => console.log(`\n── Ensayo de la carga de puntos · ${t}`)
  const hoy = JSON.parse(fs.readFileSync(HOY_JSON, 'utf8'))
  const hoyPorId = new Map(hoy.map((p) => [p.id, p]))

  const correr = (donde) => {
    try {
      const salida = pg.psql(donde, ['-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-f', SQL])
      const resumen = Object.fromEntries(salida.trim().split('\n').filter(Boolean).map((l) => l.split('|')))
      return { resumen }
    } catch (error) {
      const lineas = String(error.message).split('\n')
      const linea = lineas.find((l) => /CARGA ABORTADA|ERROR/.test(l)) ?? lineas[0]
      return { error: linea.replace(/^.*ERROR:\s*/, '').slice(0, 220) }
    }
  }
  const huellaPuntos = (donde) => pg.consulta(donde, `select md5(coalesce(string_agg(t::text, '~' order by id), '')) from public.puntos_encuentro t`)
  const huellasOtras = (donde) => {
    const tablas = pg.json(donde, `select coalesce(json_agg(relname order by relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'puntos_encuentro'`)
    const salida = {}
    for (const t of tablas) salida[t] = pg.consulta(donde, `select count(*) || ':' || md5(coalesce(string_agg(x::text, '~' order by x::text), '')) from public."${t}" x`)
    return salida
  }

  // -------------------------------------------------------------------------
  titulo('0. ¿la copia coincide con el estado de hoy?')
  const campos = ['id', 'codigo', 'orden', 'territory_id', 'activo', 'tipo', 'lat', 'lng', 'nombre']
  const copia = pg.json(base, `select coalesce(json_agg(json_build_object(${campos.map((c) => `'${c}', ${c}`).join(', ')})), '[]') from public.puntos_encuentro`)
  const num = (v) => (v === null || v === undefined ? null : Number(v))
  const igual = (a, b) =>
    a.codigo === b.codigo && num(a.orden) === num(b.orden) && a.territory_id === b.territory_id && a.activo === b.activo &&
    a.tipo === b.tipo && num(a.lat) === num(b.lat) && num(a.lng) === num(b.lng) && a.nombre === b.nombre
  const copiaPorId = new Map(copia.map((p) => [p.id, p]))
  const faltanEnCopia = hoy.filter((p) => !copiaPorId.has(p.id)).length
  const sobranEnCopia = copia.filter((p) => !hoyPorId.has(p.id)).length
  const distintas = hoy.filter((p) => copiaPorId.has(p.id) && !igual(copiaPorId.get(p.id), p)).length
  console.log(`  Copia: ${copia.length} puntos · hoy: ${hoy.length} · faltan en la copia: ${faltanEnCopia} · de más en la copia: ${sobranEnCopia} · con datos distintos: ${distintas}`)
  const coincide = faltanEnCopia === 0 && sobranEnCopia === 0 && distintas === 0
  console.log(`  ${coincide ? 'La copia COINCIDE con el estado de hoy.' : 'La copia NO coincide con hoy: se deja la tabla descartable como está hoy antes de seguir.'}`)
  if (!coincide) {
    const json = lit(JSON.stringify(hoy))
    pg.archivo(base, 'alinear.sql', `
      begin;
      update public.puntos_encuentro set codigo = null, orden = null where id in (select id from jsonb_populate_recordset(null::public.puntos_encuentro, ${json}::jsonb));
      update public.puntos_encuentro p set nombre = h.nombre, barrio = h.barrio, lat = h.lat, lng = h.lng, maps_url = h.maps_url,
             territory_id = h.territory_id, activo = h.activo, notas = h.notas, codigo = h.codigo, orden = h.orden,
             tipo = h.tipo, origen = h.origen, gps_origen = h.gps_origen
        from jsonb_populate_recordset(null::public.puntos_encuentro, ${json}::jsonb) h where h.id = p.id;
      insert into public.puntos_encuentro select * from jsonb_populate_recordset(null::public.puntos_encuentro, ${json}::jsonb) h
        where not exists (select 1 from public.puntos_encuentro p where p.id = h.id);
      commit;`)
    const despues = pg.json(base, `select coalesce(json_agg(json_build_object(${campos.map((c) => `'${c}', ${c}`).join(', ')})), '[]') from public.puntos_encuentro`)
    const dp = new Map(despues.map((p) => [p.id, p]))
    comprobar(hoy.every((p) => dp.has(p.id) && igual(dp.get(p.id), p)), `la tabla descartable quedó igual a hoy (${despues.length} filas; ${sobranEnCopia} de más en la copia se dejaron, no se borra nada)`)
  }
  const estadoInicial = new Map(
    pg.json(base, `select coalesce(json_agg(json_build_object(${campos.map((c) => `'${c}', ${c}`).join(', ')}, 'notas', notas)), '[]') from public.puntos_encuentro`).map((p) => [p.id, p]),
  )

  // -------------------------------------------------------------------------
  titulo('1. candados: tienen que cortar sin cambiar nada')
  const primero = (accion) => PLAN.find((x) => x.accion === accion)
  const CASOS = [
    { caso: 'un código viejo no coincide', sql: `update public.puntos_encuentro set codigo = 'ZZ.9' where id = ${lit(primero('queda').id)};` },
    { caso: 'un punto que se pasa ya cambió de territorio', sql: `update public.puntos_encuentro set orden = null, territory_id = (select id from public.territorios where id <> ${lit(primero('pasa').territory_viejo)} limit 1) where id = ${lit(primero('pasa').id)};` },
    { caso: 'un punto que se junta no existe más', sql: `delete from public.puntos_encuentro where id = ${lit(primero('une').id)};` },
    { caso: 'un código nuevo ya lo usa otro punto', sql: `insert into public.puntos_encuentro (nombre, codigo, tipo, origen) values ('x', ${lit(PLAN.find((x) => x.accion === 'nuevo' && !hoy.some((p) => p.codigo === x.codigo)).codigo)}, 'especial', 'app');` },
    { caso: 'un territorio con manzanas vigentes queda sin punto (se quita un nuevo del plan)', sql: null },
  ]
  for (const { caso, sql } of CASOS) {
    if (!sql) continue
    pg.consulta('postgres', `create database ensayo_candado template "${base}"`)
    try {
      pg.archivo('ensayo_candado', 'perturbar.sql', sql + '\n')
      const antes = huellaPuntos('ensayo_candado')
      const { error } = correr('ensayo_candado')
      const despues = huellaPuntos('ensayo_candado')
      comprobar(Boolean(error) && /CARGA ABORTADA/.test(error) && antes === despues, `${caso} → ${error ? `corta («${error.replace(/^.*CARGA ABORTADA, no se cambió nada:\s*/, '').slice(0, 80)}») y la tabla queda igual` : 'NO cortó'}`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_candado')
    }
  }

  // -------------------------------------------------------------------------
  titulo('2. la corrida de verdad')
  const otrasAntes = huellasOtras(base)
  const salidasAntes = pg.consulta(base, `select count(*) || ':' || md5(coalesce(string_agg(id || '/' || coalesce(meeting_point_id::text, '-'), ',' order by id), '')) from public.salidas`)
  const primera = correr(base)
  if (primera.error) {
    console.log('  ' + primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error('el ensayo de la carga falló')
  }
  console.log('  Resumen que devuelve el SQL: ' + JSON.stringify(primera.resumen))
  const R = primera.resumen
  const cuenta = (a) => PLAN.filter((x) => x.accion === a).length
  comprobar(R.estado === 'APLICADA', 'el SQL dice APLICADA')
  comprobar(Number(R.con_codigo_cambiado) === PLAN.filter((x) => ['queda', 'pasa'].includes(x.accion)).length, `filas con código cambiado: ${R.con_codigo_cambiado}`)
  comprobar(Number(R.pasadas_de_territorio) === cuenta('pasa'), `pasadas de territorio: ${R.pasadas_de_territorio} (plan: ${cuenta('pasa')})`)
  comprobar(Number(R.desactivadas) === cuenta('une') + cuenta('revisar'), `desactivadas: ${R.desactivadas} (${cuenta('une')} juntadas + ${cuenta('revisar')} a revisar)`)
  comprobar(Number(R.insertadas) === cuenta('nuevo'), `insertadas: ${R.insertadas}`)

  // La tabla igual a la propuesta, fila por fila.
  const ahora = pg.json(base, `select coalesce(json_agg(json_build_object(${campos.map((c) => `'${c}', ${c}`).join(', ')}, 'notas', notas)), '[]') from public.puntos_encuentro`)
  const ahoraPorId = new Map(ahora.map((p) => [p.id, p]))
  const malas = []
  for (const x of PLAN) {
    if (x.accion === 'nuevo') {
      const p = ahora.find((q) => q.codigo === x.codigo)
      if (!p || p.territory_id !== x.territory_id || num(p.orden) !== x.orden || !p.activo || p.tipo !== 'territorial' || !/^Propuesto el 2026-12-07/.test(p.notas ?? '')) malas.push(`nuevo ${x.codigo}`)
      continue
    }
    const p = ahoraPorId.get(x.id)
    const antes = estadoInicial.get(x.id)
    if (!p) { malas.push(`falta ${x.id}`); continue }
    if (x.accion === 'queda' || x.accion === 'pasa') {
      if (p.territory_id !== x.territory_id || p.codigo !== x.codigo || num(p.orden) !== x.orden || !p.activo || p.notas !== antes.notas) malas.push(`${x.accion} ${x.id}`)
    } else if (p.activo || p.codigo !== null || p.orden !== null || p.territory_id !== antes.territory_id || !(p.notas ?? '').includes(x.accion === 'une' ? `Unido al punto ${x.unido_a_codigo} el 2026-12-07 (misma esquina).` : 'Para revisar (2026-12-07):')) malas.push(`${x.accion} ${x.id}`)
  }
  comprobar(malas.length === 0, `la tabla coincide con la propuesta en las ${PLAN.length} filas del plan (territorio, código, orden, activo, notas)${malas.length ? ': ' + malas.slice(0, 5).join('; ') : ''}`)
  const idsPlan = new Set(PLAN.filter((x) => x.id).map((x) => x.id))
  const tocadasDeMas = [...estadoInicial.values()].filter((p) => !idsPlan.has(p.id) && !igual(p, ahoraPorId.get(p.id) ?? {})).length
  comprobar(tocadasDeMas === 0, `los demás puntos (especiales y de grupo: ${estadoInicial.size - idsPlan.size}) no cambiaron`)
  comprobar(ahora.length === estadoInicial.size + cuenta('nuevo'), `filas: ${estadoInicial.size} → ${ahora.length} (nada se borró)`)
  const dup = pg.consulta(base, `select count(*) from (select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d`)
  comprobar(dup === '0', `códigos repetidos en toda la tabla: ${dup}`)
  const sinPunto = pg.consulta(base, `select count(*) from public.territorios t where exists (select 1 from public.territorio_manzanas m where m.territory_id = t.id and m.vigente_hasta is null) and not exists (select 1 from public.puntos_encuentro p where p.territory_id = t.id and p.tipo = 'territorial' and p.activo and p.codigo is not null)`)
  comprobar(sinPunto === '0', `territorios con manzanas vigentes sin punto activo: ${sinPunto}`)

  const otrasDespues = huellasOtras(base)
  const cambiaron = Object.keys(otrasAntes).filter((t) => otrasAntes[t] !== otrasDespues[t])
  comprobar(cambiaron.length === 0, `las otras ${Object.keys(otrasAntes).length} tablas de public quedaron idénticas fila por fila${cambiaron.length ? ' (cambiaron: ' + cambiaron.join(', ') + ')' : ''}`)
  const salidasDespues = pg.consulta(base, `select count(*) || ':' || md5(coalesce(string_agg(id || '/' || coalesce(meeting_point_id::text, '-'), ',' order by id), '')) from public.salidas`)
  comprobar(salidasAntes === salidasDespues, `salidas: misma cantidad (${salidasAntes.split(':')[0]}) y mismos meeting_point_id`)

  // -------------------------------------------------------------------------
  titulo('3. segunda corrida')
  const antesSegunda = huellaPuntos(base)
  const segunda = correr(base)
  comprobar(!segunda.error && /^YA APLICADA/.test(segunda.resumen?.estado ?? ''), `la segunda corrida dice: ${segunda.error ?? segunda.resumen.estado}`)
  comprobar(huellaPuntos(base) === antesSegunda, 'la tabla no cambió con la segunda corrida')

  // -------------------------------------------------------------------------
  titulo('4. salidas de hoy en adelante')
  const q = (sql) => pg.consulta(base, sql)
  const futuras = `s.scheduled_for >= '${DESDE}'`
  console.log(`  Salidas desde ${DESDE}: ${q(`select count(*) from public.salidas s where ${futuras}`)} · con punto enlazado: ${q(`select count(*) from public.salidas s where ${futuras} and s.meeting_point_id is not null`)}`)
  console.log(`  A un punto que queda INACTIVO: ${q(`select count(*) from public.salidas s join public.puntos_encuentro p on p.id = s.meeting_point_id where ${futuras} and not p.activo`)}`)
  console.log(`  A un punto activo cuyo código cambió (el texto territorio_codigo de la salida queda con el código viejo): ${q(`select count(*) from public.salidas s join public.puntos_encuentro p on p.id = s.meeting_point_id where ${futuras} and p.activo and p.tipo = 'territorial' and replace(btrim(coalesce(s.territorio_codigo, '')), ',', '.') <> coalesce(p.codigo, '')`)}`)
  console.log(`  De esas, sin coordenadas propias y cuyo código viejo ahora nombra OTRO punto activo (el «cómo llegar» iría a otra esquina): ${q(`select count(*) from public.salidas s join public.puntos_encuentro p on p.id = s.meeting_point_id where ${futuras} and p.activo and p.tipo = 'territorial' and s.meeting_point_lat is null and replace(btrim(coalesce(s.territorio_codigo, '')), ',', '.') <> coalesce(p.codigo, '') and exists (select 1 from public.puntos_encuentro o where o.activo and o.codigo = replace(btrim(s.territorio_codigo), ',', '.') and o.id <> p.id)`)}`)

  titulo(fallas.length ? `FALLÓ (${fallas.length})` : 'TODO BIEN')
  for (const f of fallas) console.log(`  ✗ ${f}`)
  if (fallas.length) throw new Error(`el ensayo de la carga falló: ${fallas.length} comprobaciones`)
}
