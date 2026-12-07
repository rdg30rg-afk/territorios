// Ensayo de cargar-2-por-territorio.sql sobre la base local que deja armada
// scripts/test-restore-backup.mjs (se engancha con --despues).
// No se corre suelto: usar `node scripts/puntos-encuentro/ensayar-2.mjs <copia>`.
//
// 0. Compara puntos_encuentro de la copia con el estado de hoy (PUNTOS_ESTADO_HOY).
// 1. Candados: casos que tienen que cortar sin cambiar nada.
// 2. La corrida de verdad: 64 filas nuevas, las demás tablas idénticas (salidas incluidas).
// 3. La segunda corrida no cambia nada.
// Solo imprime conteos, códigos y ids; ningún nombre.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const SQL = path.join(aqui, 'cargar-2-por-territorio.sql')
const PLAN = JSON.parse(fs.readFileSync(path.join(aqui, 'plan-2-por-territorio.json'), 'utf8'))
const HOY_JSON = process.env.PUNTOS_ESTADO_HOY || '/private/tmp/claude-501/s/624613051982/scratchpad/pe3.json'
const lit = (t) => `'${String(t).replaceAll("'", "''")}'`
const num = (v) => (v === null || v === undefined ? null : Number(v))

export default async function ensayar({ pg, base }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (t) => console.log(`\n── Ensayo de la carga de 64 puntos · ${t}`)
  const hoy = JSON.parse(fs.readFileSync(HOY_JSON, 'utf8'))
  const campos = ['id', 'codigo', 'orden', 'territory_id', 'activo', 'tipo', 'lat', 'lng', 'nombre', 'notas']
  const listar = (donde) =>
    pg.json(donde, `select coalesce(json_agg(json_build_object(${campos.map((c) => `'${c}', ${c}`).join(', ')})), '[]') from public.puntos_encuentro`)
  const igual = (a, b) => campos.every((c) => (['orden', 'lat', 'lng'].includes(c) ? num(a[c]) === num(b[c]) : a[c] === b[c]))
  const correr = (donde) => {
    try {
      const salida = pg.psql(donde, ['-q', '-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-f', SQL])
      return { resumen: Object.fromEntries(salida.trim().split('\n').filter(Boolean).map((l) => l.split('|'))) }
    } catch (error) {
      const lineas = String(error.message).split('\n')
      return { error: (lineas.find((l) => /CARGA ABORTADA|ERROR/.test(l)) ?? lineas[0]).replace(/^.*ERROR:\s*/, '').slice(0, 220) }
    }
  }
  const huellaPuntos = (donde) => pg.consulta(donde, `select md5(coalesce(string_agg(t::text, '~' order by id), '')) from public.puntos_encuentro t`)
  const huellasOtras = (donde) => {
    const tablas = pg.json(donde, `select coalesce(json_agg(relname order by relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relname <> 'puntos_encuentro'`)
    return Object.fromEntries(tablas.map((t) => [t, pg.consulta(donde, `select count(*) || ':' || md5(coalesce(string_agg(x::text, '~' order by x::text), '')) from public."${t}" x`)]))
  }

  titulo('0. ¿la copia coincide con el estado de hoy?')
  const copia = listar(base)
  const cp = new Map(copia.map((p) => [p.id, p]))
  const falta = hoy.filter((p) => !cp.has(p.id)).length
  const sobra = copia.length - hoy.filter((p) => cp.has(p.id)).length
  const dist = hoy.filter((p) => cp.has(p.id) && !igual(cp.get(p.id), p)).length
  console.log(`  Copia: ${copia.length} puntos · hoy: ${hoy.length} · faltan en la copia: ${falta} · de más: ${sobra} · distintos: ${dist}`)
  comprobar(falta === 0 && sobra === 0 && dist === 0 && copia.length === 209, 'la copia es igual a hoy en puntos_encuentro (209 filas, campo por campo)')

  titulo('1. candados: tienen que cortar sin cambiar nada')
  const nuevo = PLAN[0]
  const ocupado = hoy.find((p) => p.orden !== null)
  const CASOS = [
    { caso: 'un código nuevo ya existe', sql: `insert into public.puntos_encuentro (nombre, codigo, tipo, origen) values ('x', ${lit(nuevo.codigo)}, 'especial', 'app');` },
    { caso: 'un (territorio, orden) ya está ocupado', sql: `insert into public.puntos_encuentro (nombre, territory_id, orden, tipo, origen) values ('x', ${lit(nuevo.territory_id)}, ${nuevo.orden}, 'territorial', 'app');` },
    { caso: 'un territorio del plan no existe', sql: `set session_replication_role = replica; update public.puntos_encuentro set territory_id = null where territory_id = ${lit(nuevo.territory_id)}; delete from public.territorios where id = ${lit(nuevo.territory_id)};` },
    { caso: 'la tabla no tiene 209 filas', sql: `insert into public.puntos_encuentro (nombre, tipo, origen) values ('x', 'especial', 'app');` },
  ]
  for (const { caso, sql } of CASOS) {
    pg.consulta('postgres', `create database ensayo_candado template "${base}"`)
    try {
      pg.archivo('ensayo_candado', 'perturbar.sql', sql + '\n')
      const antes = huellaPuntos('ensayo_candado')
      const { error } = correr('ensayo_candado')
      comprobar(Boolean(error) && /CARGA ABORTADA/.test(error) && antes === huellaPuntos('ensayo_candado'), `${caso} → ${error ? `corta («${error.replace(/^.*CARGA ABORTADA, no se cambió nada:\s*/, '').slice(0, 70)}») y la tabla queda igual` : 'NO cortó'}`)
    } catch (e) {
      comprobar(false, `${caso}: no se pudo preparar el caso (${String(e.message).split('\n')[0].slice(0, 100)})`)
    } finally {
      pg.consulta('postgres', 'drop database ensayo_candado')
    }
  }

  titulo('2. la corrida de verdad')
  const otrasAntes = huellasOtras(base)
  const salidasAntes = pg.consulta(base, `select count(*) || ':' || md5(coalesce(string_agg(s::text, '~' order by id), '')) from public.salidas s`)
  const primera = correr(base)
  if (primera.error) {
    console.log('  ' + primera.error)
    comprobar(false, 'la primera corrida terminó sin error')
    throw new Error('el ensayo de la carga falló')
  }
  console.log('  Resumen que devuelve el SQL: ' + JSON.stringify(primera.resumen))
  const R = primera.resumen
  comprobar(R.estado === 'APLICADA' && R.insertadas === '64' && R.filas_antes === '209' && R.filas_despues === '273', 'el SQL dice APLICADA: 64 insertadas, 209 → 273 filas')
  const ahora = listar(base)
  const ap = new Map(ahora.map((p) => [p.id, p]))
  comprobar(hoy.every((p) => ap.has(p.id) && igual(ap.get(p.id), p)), `las ${hoy.length} filas que ya había quedaron idénticas, campo por campo`)
  const nuevas = ahora.filter((p) => !hoy.some((h) => h.id === p.id))
  const malas = PLAN.filter((x) => {
    const p = nuevas.find((q) => q.codigo === x.codigo)
    const nota = x.fuente === 'dueño' ? 'Marcado por el dueño en la revisión del 2026-12-07. Sin comprobar en la calle.' : 'Propuesto el 2026-12-07 (punta del territorio, cerca del colectivo). Sin comprobar en la calle.'
    return !p || p.territory_id !== x.territory_id || num(p.orden) !== x.orden || num(p.lat) !== x.lat || num(p.lng) !== x.lng || p.nombre !== x.nombre || !p.activo || p.tipo !== 'territorial' || p.notas !== nota
  })
  comprobar(nuevas.length === 64 && malas.length === 0, `las 64 filas nuevas coinciden con el plan (territorio, código, orden, coordenadas, nombre, activo, tipo, notas)${malas.length ? ': ' + malas.slice(0, 3).map((m) => m.codigo).join(', ') : ''}`)
  const meta = pg.consulta(base, `select count(*) filter (where origen = 'app' and gps_origen = 'manual') from public.puntos_encuentro where id = any(array[${nuevas.map((n) => lit(n.id)).join(',')}]::uuid[])`)
  comprobar(meta === '64', 'origen «app» y gps_origen «manual» en las 64')
  const dup = pg.consulta(base, `select count(*) from (select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d`)
  comprobar(dup === '0', `códigos repetidos en toda la tabla: ${dup}`)
  const otrasDespues = huellasOtras(base)
  const cambiaron = Object.keys(otrasAntes).filter((t) => otrasAntes[t] !== otrasDespues[t])
  comprobar(cambiaron.length === 0, `las otras ${Object.keys(otrasAntes).length} tablas de public quedaron idénticas fila por fila${cambiaron.length ? ' (cambiaron: ' + cambiaron.join(', ') + ')' : ''}`)
  const salidasDespues = pg.consulta(base, `select count(*) || ':' || md5(coalesce(string_agg(s::text, '~' order by id), '')) from public.salidas s`)
  comprobar(salidasAntes === salidasDespues, `salidas idénticas antes y después (${salidasAntes.split(':')[0]} filas, fila por fila)`)

  titulo('3. segunda corrida')
  const antesSegunda = huellaPuntos(base)
  const segunda = correr(base)
  comprobar(!segunda.error && /^YA APLICADA/.test(segunda.resumen?.estado ?? ''), `la segunda corrida dice: ${segunda.error ?? segunda.resumen.estado}`)
  comprobar(huellaPuntos(base) === antesSegunda, 'la tabla no cambió con la segunda corrida')

  titulo(fallas.length ? `FALLÓ (${fallas.length})` : 'TODO BIEN')
  for (const f of fallas) console.log(`  ✗ ${f}`)
  if (fallas.length) throw new Error(`el ensayo de la carga falló: ${fallas.length} comprobaciones`)
}
