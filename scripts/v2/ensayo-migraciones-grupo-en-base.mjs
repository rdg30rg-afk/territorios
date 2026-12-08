// Ensayo de 20261206020000_grupo_territorio.sql y 20261206030000_grupo_codigo_espera.sql
// sobre la base local restaurada de una copia de producción (sin esas dos migraciones).
// Se engancha con --despues desde ensayar-migraciones-grupo.mjs.
//
// Solo imprime conteos, nombres de funciones/tablas y resultados de las pruebas.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const MIG = path.join(aqui, '..', '..', 'supabase', 'migrations')
const M1 = path.join(MIG, '20261206020000_grupo_territorio.sql')
const M2 = path.join(MIG, '20261206030000_grupo_codigo_espera.sql')
const VUELTA = path.join(aqui, 'volver-atras-migraciones-grupo.sql')
const CATALOGO = process.env.CATALOGO_PRODUCCION || '/Users/macm1pro16toponly/Documents/Territorios app/respaldos/2026-12-06-completo/catalogo-y-auth.json'
const REEMPLAZADAS = ['informar_cobertura', 'unirme_a_grupo', 'confirmar_miembro', 'es_del_grupo_que_superviso']
const lit = (t) => `'${String(t).replaceAll("'", "''")}'`

export default async function ensayar({ pg, base }) {
  const fallas = []
  const comprobar = (ok, texto) => {
    console.log(`  ${ok ? '✓' : '✗'} ${texto}`)
    if (!ok) fallas.push(texto)
  }
  const titulo = (t) => console.log(`\n── Ensayo de las migraciones del grupo · ${t}`)
  const aplicar = (archivo, donde = base) => {
    try {
      pg.psql(donde, ['-q', '-v', 'ON_ERROR_STOP=1', '-f', archivo])
      return null
    } catch (e) {
      const l = String(e.message).split('\n')
      return (l.find((x) => /ERROR/.test(x)) ?? l[0]).slice(0, 240)
    }
  }
  const norm = (s) => s.replace(/\s+/g, ' ').trim()
  const md5js = (s) => pg.consulta(base, `select md5(${lit(norm(s))})`)

  const catalogo = () => ({
    funciones: pg.json(base, `select coalesce(json_object_agg(p.oid::regprocedure::text, md5(regexp_replace(pg_get_functiondef(p.oid), '\\s+', ' ', 'g'))), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'`),
    permisos: pg.json(base, `select coalesce(json_object_agg(p.oid::regprocedure::text, coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a), '')), '{}') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f'`),
    politicas: pg.json(base, `select coalesce(json_object_agg(tablename || '.' || policyname, md5(concat_ws('|', cmd, roles::text, qual, with_check))), '{}') from pg_policies where schemaname = 'public'`),
    disparadores: pg.json(base, `select coalesce(json_object_agg(c.relname || '.' || t.tgname, md5(pg_get_triggerdef(t.oid))), '{}') from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname = 'public'`),
    relaciones: pg.json(base, `select coalesce(json_object_agg(c.relname, c.relkind), '{}') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'v', 'm')`),
    columnas: pg.json(base, `select coalesce(json_agg(table_name || '.' || column_name order by table_name, column_name), '[]') from information_schema.columns where table_schema = 'public'`),
    indices: pg.json(base, `select coalesce(json_agg(indexname order by indexname), '[]') from pg_indexes where schemaname = 'public'`),
  })
  const ordenado = (o) => JSON.stringify(Array.isArray(o) ? o : Object.entries(o).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)))
  const diferencias = (a, b, clave) => {
    const nuevas = Object.keys(b[clave]).filter((k) => !(k in a[clave]))
    const cambiadas = Object.keys(b[clave]).filter((k) => k in a[clave] && a[clave][k] !== b[clave][k])
    const quitadas = Object.keys(a[clave]).filter((k) => !(k in b[clave]))
    return { nuevas, cambiadas, quitadas }
  }
  const tablas = pg.json(base, `select coalesce(json_agg(relname order by relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'`)
  const huellas = () => Object.fromEntries(tablas.map((t) => [t, pg.consulta(base, `select count(*) || ':' || md5(coalesce(string_agg(x::text, '~' order by x::text), '')) from public."${t}" x`)]))

  // ---- 0. La base de partida es como producción
  titulo('0. la base de partida (sin las dos migraciones) es como producción')
  const prod = JSON.parse(fs.readFileSync(CATALOGO, 'utf8'))[0].respaldo
  const defsProd = Object.fromEntries(prod.funciones.map((f) => [f.nombre, f]))
  for (const n of REEMPLAZADAS) {
    const local = pg.consulta(base, `select regexp_replace(pg_get_functiondef(p.oid), '\\s+', ' ', 'g') from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = ${lit(n)}`)
    comprobar(norm(local) === norm(defsProd[n].definicion), `${n}: la definición local es igual a la del catálogo de producción del 6/12`)
  }
  const nuevasEnProd = ['asignar_territorio_a_grupo', 'mi_pedido_de_grupo', 'territorios_de_grupo'].filter((n) => defsProd[n])
  comprobar(nuevasEnProd.length === 0, 'las funciones nuevas de las migraciones no existen en el catálogo de producción')

  // ---- sondas de informar_cobertura
  const fx = pg.json(base, `
    select json_build_object(
      'duenio', (select r.assigned_to from public.territorio_personal_reservas r join public.profiles p on p.id = r.assigned_to
                  where r.status = 'activa' and p.access_status = 'active' order by r.id limit 1),
      'territorio', (select r.territory_id from public.territorio_personal_reservas r join public.profiles p on p.id = r.assigned_to
                  where r.status = 'activa' and p.access_status = 'active' order by r.id limit 1),
      'admin', (select id from public.profiles where access_status = 'active' and system_role in ('admin_territorios', 'superadmin') order by id limit 1),
      'publicador', (select id from public.profiles where access_status = 'active' and driver_id is null and system_role not in ('admin_territorios', 'superadmin')
                       and not exists (select 1 from public.grupo_miembros m where m.profile_id = profiles.id and m.hasta is null and m.estado = 'confirmado' and m.rol_en_grupo in ('auxiliar', 'siervo', 'superintendente'))
                       and not exists (select 1 from public.territorio_personal_reservas r where r.assigned_to = profiles.id and r.status = 'activa') order by id limit 1))`)
  const ladoDe = (tid) => pg.json(base, `select json_build_object('id', l.id, 'gv', l.geometry_version) from public.manzana_lados l join public.territorio_manzanas m on m.id = l.manzana_id and m.vigente_hasta is null
      where l.territory_id = ${lit(tid)} and l.vigente_hasta is null order by l.id limit 1`)
  const ladoPropio = ladoDe(fx.territorio)
  const otroTerr = pg.consulta(base, `select t.id from public.territorios t where t.id <> ${lit(fx.territorio)} and exists (select 1 from public.manzana_lados l where l.territory_id = t.id and l.vigente_hasta is null)
      and not exists (select 1 from public.territorio_personal_reservas r where r.territory_id = t.id and r.status = 'activa' and r.assigned_to = ${lit(fx.duenio)}) order by t.id limit 1`)
  const ladoAjeno = ladoDe(otroTerr)
  const salida = pg.json(base, `select json_build_object('id', s.id, 'territorio', s.territory_id) from public.salidas s where s.territory_id is not null
      and exists (select 1 from public.manzana_lados l where l.territory_id = s.territory_id and l.vigente_hasta is null) order by s.scheduled_for desc limit 1`)
  const ladoSalida = ladoDe(salida.territorio)
  const E = (n) => `00000000-0000-4000-8000-00000000000${n}`
  const sondas = [
    ['P1 territorio personal, marca app_hermano', fx.duenio, `select public.informar_cobertura(${lit(E(1))}, ${lit(ladoPropio.id)}, 'recorrido', 'app_hermano', null, null, null, ${ladoPropio.gv})`],
    ['P2 la misma marca otra vez (mismo id)', fx.duenio, `select public.informar_cobertura(${lit(E(1))}, ${lit(ladoPropio.id)}, 'recorrido', 'app_hermano', null, null, null, ${ladoPropio.gv})`],
    ['P3 territorio ajeno, app_hermano', fx.duenio, `select public.informar_cobertura(${lit(E(3))}, ${lit(ladoAjeno.id)}, 'recorrido', 'app_hermano', null, null, null, ${ladoAjeno.gv})`],
    ['P4 app_hermano con salida', fx.duenio, `select public.informar_cobertura(${lit(E(4))}, ${lit(ladoPropio.id)}, 'recorrido', 'app_hermano', ${lit(salida.id)}, null, null, ${ladoPropio.gv})`],
    ['P5 cierre_salida de un administrador', fx.admin, `select public.informar_cobertura(${lit(E(5))}, ${lit(ladoSalida.id)}, 'recorrido', 'cierre_salida', ${lit(salida.id)}, null, null, ${ladoSalida.gv})`],
    ['P6 cierre_salida de un publicador', fx.publicador, `select public.informar_cobertura(${lit(E(6))}, ${lit(ladoSalida.id)}, 'recorrido', 'cierre_salida', ${lit(salida.id)}, null, null, ${ladoSalida.gv})`],
    ['P7 estado inválido', fx.duenio, `select public.informar_cobertura(${lit(E(7))}, ${lit(ladoPropio.id)}, 'xx', 'app_hermano', null, null, null, ${ladoPropio.gv})`],
  ]
  const correrSondas = () => {
    pg.consulta('postgres', `create database ensayo_sondas template "${base}"`)
    try {
      const resultado = {}
      for (const [nombre, uid, consulta] of sondas) {
        const sql = `begin;
create temp table _r (v text); grant all on _r to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', ${lit(uid)}, true), set_config('request.jwt.claim.role', 'authenticated', true), set_config('request.jwt.claims', ${lit(JSON.stringify({ sub: uid, role: 'authenticated' }))}, true);
do $$ begin
  ${nombre.startsWith('P2') ? `perform public.informar_cobertura(${lit(E(1))}, ${lit(ladoPropio.id)}, 'recorrido', 'app_hermano', null, null, null, ${ladoPropio.gv});` : ''}
  begin
    insert into _r select 'ok';
    perform (${consulta.replace(/^select /, '')});
  exception when others then
    delete from _r; insert into _r values (sqlstate || ' ' || sqlerrm);
  end;
end $$;
reset role;
select coalesce((select v from _r), '?') || '|' || coalesce((select concat_ws(',', e.estado, e.origen, e.origen_detalle::text, (e.informado_por = ${lit(uid)})::text, (e.salida_id is not null)::text) from public.cobertura_eventos e where e.id = ${lit(nombre.startsWith('P5') ? E(5) : nombre.startsWith('P6') ? E(6) : E(1))} and ${lit(nombre.slice(0, 2))} in ('P1', 'P2', 'P5', 'P6')), '');
rollback;`
        const texto = pg.psql('ensayo_sondas', ['-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', sql]).trim().split('\n').filter(Boolean).pop()
        resultado[nombre] = texto
      }
      return resultado
    } finally {
      pg.consulta('postgres', 'drop database ensayo_sondas')
    }
  }
  titulo('1. cómo responde informar_cobertura ANTES de aplicar')
  const antesSondas = correrSondas()
  for (const [k, v] of Object.entries(antesSondas)) console.log(`    ${k} → ${v.slice(0, 150)}`)
  comprobar(/^ok\|recorrido,app_hermano/.test(antesSondas['P1 territorio personal, marca app_hermano']), 'P1: el dueño de un territorio personal puede marcar (app_hermano)')
  comprobar(/^ok\|recorrido,cierre_salida/.test(antesSondas['P5 cierre_salida de un administrador']), 'P5: un cierre_salida válido se acepta')

  // ---- 2. Aplicar
  titulo('2. aplicar las dos migraciones, en orden')
  const catAntes = catalogo()
  const datosAntes = huellas()
  const e1 = aplicar(M1)
  comprobar(!e1, `20261206020000 aplica sin error${e1 ? ': ' + e1 : ''}`)
  const e2 = aplicar(M2)
  comprobar(!e2, `20261206030000 aplica sin error${e2 ? ': ' + e2 : ''}`)
  const catDespues = catalogo()
  const datosDespues = huellas()
  const cambiaronTablas = tablas.filter((t) => datosAntes[t] !== datosDespues[t])
  comprobar(cambiaronTablas.length === 0, `ninguna fila de datos de las ${tablas.length} tablas de public cambió${cambiaronTablas.length ? ' (cambiaron: ' + cambiaronTablas.join(', ') + ')' : ''}`)
  const fn = diferencias(catAntes, catDespues, 'funciones')
  const nom = (l) => l.map((x) => x.replace(/^public\./, '').replace(/\(.*$/, '')).join(', ')
  console.log(`  Funciones nuevas (${fn.nuevas.length}): ${nom(fn.nuevas)}`)
  console.log(`  Funciones reemplazadas (${fn.cambiadas.length}): ${nom(fn.cambiadas)}`)
  console.log(`  Funciones quitadas: ${fn.quitadas.length}`)
  const pol = diferencias(catAntes, catDespues, 'politicas'); const dis = diferencias(catAntes, catDespues, 'disparadores'); const rel = diferencias(catAntes, catDespues, 'relaciones')
  console.log(`  Políticas nuevas: ${pol.nuevas.join(', ') || '-'} · cambiadas: ${pol.cambiadas.join(', ') || '-'}`)
  console.log(`  Disparadores nuevos: ${dis.nuevas.join(', ') || '-'} · cambiados: ${dis.cambiadas.join(', ') || '-'}`)
  console.log(`  Tablas/vistas nuevas: ${Object.keys(rel.nuevas).length ? rel.nuevas.join(', ') : '-'} · quitadas: ${rel.quitadas.join(', ') || '-'}`)
  console.log(`  Columnas nuevas: ${catDespues.columnas.filter((c) => !catAntes.columnas.includes(c)).join(', ') || '-'}`)
  console.log(`  Índices nuevos: ${catDespues.indices.filter((c) => !catAntes.indices.includes(c)).join(', ') || '-'}`)
  const aclCambiadas = Object.keys(catDespues.permisos).filter((k) => k in catAntes.permisos && catAntes.permisos[k] !== catDespues.permisos[k])
  console.log(`  Funciones con permisos distintos: ${nom(aclCambiadas) || '-'}`)
  const esperadasReemplazadas = REEMPLAZADAS.filter((n) => fn.cambiadas.some((x) => x.replace(/^public\./, '').startsWith(`${n}(`)))
  comprobar(esperadasReemplazadas.length === fn.cambiadas.length, `solo se reemplazan las 4 funciones previstas (${fn.cambiadas.length})`)

  titulo('3. informar_cobertura DESPUÉS de aplicar')
  const despuesSondas = correrSondas()
  for (const [k] of sondas.map((s) => [s[0]])) comprobar(antesSondas[k] === despuesSondas[k], `${k}: igual que antes (${despuesSondas[k].slice(0, 70)})`)

  titulo('4. segunda aplicación')
  const catMedio = catalogo()
  const e3 = aplicar(M1); const e4 = aplicar(M2)
  comprobar(!e3 && !e4, `las dos se pueden aplicar otra vez sin error${e3 || e4 ? ': ' + (e3 || e4) : ''}`)
  const catSegunda = catalogo()
  const distintos = ['funciones', 'politicas', 'disparadores', 'relaciones', 'permisos', 'columnas', 'indices'].filter((k) => ordenado(catMedio[k]) !== ordenado(catSegunda[k]))
  for (const k of distintos.filter((x) => ['funciones', 'permisos'].includes(x))) console.log(`    ${k} que difieren: ${Object.keys(catSegunda[k]).filter((x) => catMedio[k][x] !== catSegunda[k][x]).map((x) => x.replace(/\(.*$/, '')).join(', ')}`)
  comprobar(distintos.length === 0, `el catálogo queda idéntico tras la segunda aplicación${distintos.length ? ' (distinto: ' + distintos.join(', ') + ')' : ''}`)
  const datosSegunda = huellas()
  comprobar(tablas.every((t) => datosDespues[t] === datosSegunda[t]), 'los datos tampoco cambian con la segunda aplicación')

  titulo('5. vuelta atrás')
  const ev = aplicar(VUELTA)
  comprobar(!ev, `volver-atras-migraciones-grupo.sql aplica sin error${ev ? ': ' + ev : ''}`)
  for (const n of REEMPLAZADAS) {
    const local = pg.consulta(base, `select regexp_replace(pg_get_functiondef(p.oid), '\\s+', ' ', 'g') from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = ${lit(n)}`)
    comprobar(norm(local) === norm(defsProd[n].definicion), `${n}: vuelve a ser igual a la del catálogo de producción`)
    const acl = pg.consulta(base, `select coalesce(p.proacl::text, '') from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname = ${lit(n)}`)
    const orden = (a) => a.replace(/[{}]/g, '').split(',').filter(Boolean).map((x) => x.replace(/\/.*$/, '')).sort().join(',')
    comprobar(orden(acl) === orden(defsProd[n].acl), `${n}: los permisos vuelven a ser los de producción (${orden(acl)})`)
  }
  const catVuelta = catalogo()
  const polV = diferencias(catAntes, catVuelta, 'politicas'); const disV = diferencias(catAntes, catVuelta, 'disparadores')
  comprobar(polV.nuevas.length === 0 && polV.cambiadas.length === 0 && disV.nuevas.length === 0 && disV.cambiadas.length === 0, 'políticas y disparadores: como antes de aplicar')
  const datosVuelta = huellas()
  comprobar(tablas.every((t) => datosAntes[t] === datosVuelta[t]), 'los datos siguen idénticos (no se borró nada)')
  const colsQuedan = ['grupo_territorio.devuelto_por', 'grupo_territorio.devuelto_at'].every((c) => catVuelta.columnas.includes(c))
  comprobar(colsQuedan, 'las dos columnas nuevas de grupo_territorio quedan (no se borran)')
  const despuesVuelta = correrSondas()
  for (const [k] of sondas.map((s) => [s[0]])) comprobar(antesSondas[k] === despuesVuelta[k], `${k}: igual que antes también tras la vuelta atrás`)
  const e5 = aplicar(VUELTA)
  comprobar(!e5, 'la vuelta atrás se puede correr dos veces')

  titulo(fallas.length ? `FALLÓ (${fallas.length})` : 'TODO BIEN')
  for (const f of fallas) console.log(`  ✗ ${f}`)
  if (fallas.length) throw new Error(`el ensayo falló: ${fallas.length} comprobaciones`)
}
