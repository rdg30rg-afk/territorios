// Arma cargar-propuesta.sql desde plan-de-carga.json.
//
//   node scripts/puntos-encuentro/generar-sql.mjs
//
// El SQL no lleva nombres de personas (solo ids, códigos, calles de los nuevos
// y los motivos). Corre en una sola transacción, con candado al empezar y
// controles al final; si la carga ya está aplicada, no hace nada y lo dice.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = path.dirname(fileURLToPath(import.meta.url))
const plan = JSON.parse(fs.readFileSync(path.join(aqui, 'plan-de-carga.json'), 'utf8'))
const FECHA = '2026-12-07'

const lit = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`)
const uuid = (v) => (v ? `${lit(v)}::uuid` : 'null::uuid')

const filas = plan.map((x) => {
  const nota =
    x.accion === 'une'
      ? `Unido al punto ${x.unido_a_codigo} el ${FECHA} (misma esquina).`
      : x.accion === 'revisar'
        ? `Para revisar (${FECHA}): ${x.motivo}`
        : x.accion === 'nuevo'
          ? `Propuesto el ${FECHA} por cercanía a parada de colectivo. Sin comprobar en la calle.`
          : null
  return `    (${[
    lit(x.accion),
    uuid(x.id),
    uuid(x.territory_id),
    lit(x.codigo ?? null),
    x.orden == null ? 'null' : x.orden,
    lit(x.codigo_viejo ?? null),
    uuid(x.territory_viejo),
    lit(nota),
    lit(x.nombre ?? null),
    x.lat ?? 'null',
    x.lng ?? 'null',
  ].join(', ')})`
})

const cuenta = (a) => plan.filter((x) => x.accion === a).length
const cambian = plan.filter(
  (x) => ['queda', 'pasa'].includes(x.accion) && (x.codigo !== x.codigo_viejo || x.orden !== x.orden_viejo || x.territory_id !== x.territory_viejo),
).length
const pasan = plan.filter((x) => x.accion === 'pasa' && x.territory_id !== x.territory_viejo).length
const E = {
  total: plan.length,
  existentes: plan.length - cuenta('nuevo'),
  cambiadas: cambian,
  pasadas: pasan,
  desactivadas: cuenta('une') + cuenta('revisar'),
  insertadas: cuenta('nuevo'),
}

const sql = `-- Carga de la propuesta de puntos de encuentro (${FECHA}).
-- Generado por scripts/puntos-encuentro/generar-sql.mjs desde plan-de-carga.json. No editar a mano.
--
-- Nada se borra y las salidas no se tocan. Una sola transacción:
--   1. Candado: cada punto que se toca existe y tiene el código y el territorio viejos esperados.
--      Si la carga ya está aplicada, no hace nada y lo dice. Si está a medias, corta.
--   2. Se vacían codigo y orden de todo lo que cambia y después se ponen los definitivos.
--   3. Controles (cortan si fallan): ningún código repetido en TODA la tabla; cada territorio con
--      manzanas vigentes tiene al menos un punto territorial activo; cantidades esperadas.
-- Devuelve un resumen (clave|valor).

begin;

create temp table _plan (
  accion text not null, id uuid, territory_id uuid, codigo text, orden smallint,
  codigo_viejo text, territory_viejo uuid, nota text, nombre text, lat numeric, lng numeric
) on commit drop;

insert into _plan values
${filas.join(',\n')};

create temp table _res (k text, v text) on commit drop;

do $carga$
declare
  v_total int;
  v_ok int;
  v_malas int;
  v_cambiadas int;
  v_pasadas int;
  v_desactivadas int;
  v_insertadas int;
  v_dupes int;
  v_sin_punto int;
  v_filas_antes int;
  v_filas_despues int;
begin
  select count(*) into v_total from _plan;
  if v_total <> ${E.total} then
    raise exception 'CARGA ABORTADA: el plan trae % filas y se esperaban ${E.total}.', v_total;
  end if;

  -- ¿Ya aplicada?
  select count(*) into v_ok
    from _plan pl
    join public.puntos_encuentro p on (
         (pl.accion in ('queda', 'pasa') and p.id = pl.id and p.codigo = pl.codigo and p.orden = pl.orden
            and p.territory_id = pl.territory_id and p.activo)
      or (pl.accion in ('une', 'revisar') and p.id = pl.id and not p.activo and p.codigo is null and p.orden is null)
      or (pl.accion = 'nuevo' and p.codigo = pl.codigo and p.orden = pl.orden and p.territory_id = pl.territory_id and p.activo)
    );
  if v_ok = v_total then
    insert into _res values ('estado', 'YA APLICADA: no se cambió nada');
    raise notice 'La carga ya estaba aplicada; no se cambió nada.';
    return;
  end if;

  -- Candado: lo que se va a tocar tiene que estar como se vio.
  select count(*) into v_malas
    from _plan pl
    where pl.accion <> 'nuevo'
      and not exists (
        select 1 from public.puntos_encuentro p
         where p.id = pl.id and p.codigo is not distinct from pl.codigo_viejo and p.territory_id is not distinct from pl.territory_viejo);
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % puntos no existen o ya no tienen el código y el territorio viejos esperados.', v_malas;
  end if;
  select count(*) into v_malas
    from _plan pl join public.puntos_encuentro p on p.codigo = pl.codigo
    where pl.accion = 'nuevo'
      and not exists (select 1 from _plan q where q.id = p.id and q.accion <> 'nuevo');  -- los que se vacían no cuentan
  if v_malas > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos nuevos ya los usa otro punto que no se toca.', v_malas;
  end if;

  select count(*) into v_filas_antes from public.puntos_encuentro;

  -- Cuántos cambian de verdad (antes de tocar nada).
  select count(*) filter (where p.codigo is distinct from pl.codigo or p.orden is distinct from pl.orden
                             or p.territory_id is distinct from pl.territory_id),
         count(*) filter (where p.territory_id is distinct from pl.territory_id)
    into v_cambiadas, v_pasadas
    from _plan pl join public.puntos_encuentro p on p.id = pl.id
   where pl.accion in ('queda', 'pasa');
  select count(*) into v_desactivadas
    from _plan pl join public.puntos_encuentro p on p.id = pl.id
   where pl.accion in ('une', 'revisar') and p.activo;

  -- 1. Primero se vacían codigo y orden de todo lo que cambia (el código es único).
  update public.puntos_encuentro p set codigo = null, orden = null
    from _plan pl where p.id = pl.id and pl.accion <> 'nuevo';

  -- 2. Los que quedan y los que se pasan.
  update public.puntos_encuentro p
     set territory_id = pl.territory_id, codigo = pl.codigo, orden = pl.orden
    from _plan pl where p.id = pl.id and pl.accion in ('queda', 'pasa');

  -- 3. Juntados: quedan inactivos y con la nota.
  update public.puntos_encuentro p
     set activo = false, notas = concat_ws(E'\\n', nullif(btrim(p.notas), ''), pl.nota)
    from _plan pl where p.id = pl.id and pl.accion = 'une';

  -- 4. Para revisar que ya existen.
  update public.puntos_encuentro p
     set activo = false, notas = concat_ws(E'\\n', nullif(btrim(p.notas), ''), pl.nota)
    from _plan pl where p.id = pl.id and pl.accion = 'revisar';

  -- 5. Nuevos.
  insert into public.puntos_encuentro (nombre, lat, lng, territory_id, activo, notas, codigo, orden, tipo, origen, gps_origen)
    select pl.nombre, pl.lat, pl.lng, pl.territory_id, true, pl.nota, pl.codigo, pl.orden, 'territorial', 'app', 'manual'
      from _plan pl where pl.accion = 'nuevo';
  get diagnostics v_insertadas = row_count;

  -- Controles.
  select count(*) into v_dupes from (
    select codigo from public.puntos_encuentro where codigo is not null group by codigo having count(*) > 1) d;
  if v_dupes > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % códigos repetidos en la tabla.', v_dupes;
  end if;

  select count(*) into v_sin_punto
    from public.territorios t
   where exists (select 1 from public.territorio_manzanas m where m.territory_id = t.id and m.vigente_hasta is null)
     and not exists (select 1 from public.puntos_encuentro p
                      where p.territory_id = t.id and p.tipo = 'territorial' and p.activo and p.codigo is not null);
  if v_sin_punto > 0 then
    raise exception 'CARGA ABORTADA, no se cambió nada: % territorios con manzanas vigentes quedarían sin punto activo.', v_sin_punto;
  end if;

  select count(*) into v_filas_despues from public.puntos_encuentro;
  if v_cambiadas <> ${E.cambiadas} or v_pasadas <> ${E.pasadas} or v_desactivadas <> ${E.desactivadas}
     or v_insertadas <> ${E.insertadas} or v_filas_despues <> v_filas_antes + ${E.insertadas} then
    raise exception 'CARGA ABORTADA, no se cambió nada: cantidades distintas de las previstas (cambiadas % de ${E.cambiadas}, pasadas % de ${E.pasadas}, desactivadas % de ${E.desactivadas}, insertadas % de ${E.insertadas}).',
      v_cambiadas, v_pasadas, v_desactivadas, v_insertadas;
  end if;

  insert into _res values
    ('estado', 'APLICADA'),
    ('con_codigo_cambiado', v_cambiadas::text),
    ('pasadas_de_territorio', v_pasadas::text),
    ('desactivadas', v_desactivadas::text),
    ('insertadas', v_insertadas::text),
    ('filas_antes', v_filas_antes::text),
    ('filas_despues', v_filas_despues::text);
end
$carga$;

select k || '|' || v from _res order by k;

commit;
`
fs.writeFileSync(path.join(aqui, 'cargar-propuesta.sql'), sql)
console.log(`cargar-propuesta.sql escrito: ${plan.length} filas del plan`, E)
