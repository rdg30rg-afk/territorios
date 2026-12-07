// Arma cargar-2-por-territorio.sql desde plan-2-por-territorio.json.
//
//   node scripts/puntos-encuentro/generar-sql-2.mjs
//
// Solo INSERT en puntos_encuentro: no borra ni modifica ninguna fila existente
// y no toca salidas. Una sola transacción, con candados al empezar y controles
// al final. Si los códigos ya están cargados con esas coordenadas, no hace nada.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const plan = JSON.parse(fs.readFileSync(path.join(aqui, 'plan-2-por-territorio.json'), 'utf8'))
const FECHA = '2026-12-07'
const N = plan.length
const ANTES = 209

const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`)
const NOTAS = {
  dueño: `Marcado por el dueño en la revisión del ${FECHA}. Sin comprobar en la calle.`,
  criterio: `Propuesto el ${FECHA} (punta del territorio, cerca del colectivo). Sin comprobar en la calle.`,
}
for (const x of plan) {
  if (!NOTAS[x.fuente]) throw new Error(`fuente desconocida en ${x.codigo}: ${x.fuente}`)
  if (x.accion !== 'nuevo') throw new Error(`acción inesperada en ${x.codigo}: ${x.accion}`)
}
const filas = plan.map(
  (x) => `    (${[lit(x.territory_id) + '::uuid', lit(x.codigo), x.orden, lit(x.nombre), x.lat, x.lng, lit(NOTAS[x.fuente])].join(', ')})`,
)

const sql = `-- Carga de los ${N} puntos de encuentro de la propuesta 2 por territorio (${FECHA}).
-- Generado por scripts/puntos-encuentro/generar-sql-2.mjs desde plan-2-por-territorio.json. No editar a mano.
--
-- Solo INSERT: no borra ni modifica ninguna fila existente y no toca salidas. Una sola transacción:
--   1. Candados: cada territory_id existe; ningún código nuevo existe ya; ningún (territory_id, orden)
--      está ocupado; la tabla tiene ${ANTES} filas. Si los ${N} códigos ya están con esas coordenadas, no hace nada.
--   2. Controles al final (cortan si fallan): ${ANTES + N} filas, sin códigos repetidos, ${N} insertadas.
-- Devuelve un resumen (clave|valor).

begin;

create temp table _plan (
  territory_id uuid not null, codigo text not null, orden smallint not null,
  nombre text not null, lat numeric not null, lng numeric not null, nota text not null
) on commit drop;

insert into _plan values
${filas.join(',\n')};

create temp table _res (k text, v text) on commit drop;

do $carga$
declare
  v_total int;
  v_ya int;
  v_malas int;
  v_antes int;
  v_despues int;
  v_insertadas int;
  v_dupes int;
begin
  select count(*) into v_total from _plan;
  if v_total <> ${N} then
    raise exception 'CARGA ABORTADA: el plan trae % filas y se esperaban ${N}.', v_total;
  end if;

  -- ¿Ya aplicada?
  select count(*) into v_ya
    from _plan pl
    join public.puntos_encuentro p
      on p.codigo = pl.codigo and p.territory_id = pl.territory_id and p.orden = pl.orden
     and round(p.lat::numeric, 6) = round(pl.lat, 6) and round(p.lng::numeric, 6) = round(pl.lng, 6);
  if v_ya = v_total then
    insert into _res values ('estado', 'YA APLICADA: no se cambió nada');
    raise notice 'La carga ya estaba aplicada; no se cambió nada.';
    return;
  end if;

  -- Candados.
  select count(*) into v_malas from _plan pl
   where not exists (select 1 from public.territorios t where t.id = pl.territory_id);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % territorios del plan no existen.', v_malas;
  end if;

  select count(*) into v_malas from _plan pl
   where exists (select 1 from public.puntos_encuentro p where p.codigo = pl.codigo);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos nuevos ya existen en la tabla.', v_malas;
  end if;

  select count(*) into v_malas from _plan pl
   where exists (select 1 from public.puntos_encuentro p where p.territory_id = pl.territory_id and p.orden = pl.orden);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % pares (territorio, orden) ya están ocupados.', v_malas;
  end if;

  select count(*) into v_antes from public.puntos_encuentro;
  if v_antes <> ${ANTES} then
    raise exception 'CARGA ABORTADA, no se cambió nada: la tabla tiene % filas y se esperaban ${ANTES}.', v_antes;
  end if;

  insert into public.puntos_encuentro (nombre, lat, lng, territory_id, activo, notas, codigo, orden, tipo, origen, gps_origen)
    select pl.nombre, pl.lat, pl.lng, pl.territory_id, true, pl.nota, pl.codigo, pl.orden, 'territorial', 'app', 'manual'
      from _plan pl;
  get diagnostics v_insertadas = row_count;

  -- Controles.
  select count(*) into v_despues from public.puntos_encuentro;
  select count(*) into v_dupes from (
    select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d;
  if v_dupes > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos repetidos en la tabla.', v_dupes;
  end if;
  if v_insertadas <> ${N} or v_despues <> ${ANTES + N} then
    raise exception 'CARGA ABORTADA, no se cambió nada: insertadas % de ${N}, filas % de ${ANTES + N}.', v_insertadas, v_despues;
  end if;

  insert into _res values
    ('estado', 'APLICADA'),
    ('insertadas', v_insertadas::text),
    ('filas_antes', v_antes::text),
    ('filas_despues', v_despues::text);
end
$carga$;

select k || '|' || v from _res order by k;

commit;
`
fs.writeFileSync(path.join(aqui, 'cargar-2-por-territorio.sql'), sql)
console.log(`cargar-2-por-territorio.sql escrito: ${N} filas`)
