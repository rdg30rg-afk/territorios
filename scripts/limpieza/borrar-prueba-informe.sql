-- Borra la prueba del envío del informe hecha en producción el 7/12/2026
-- (con el sí del dueño). Exactamente TRES filas:
--   1. cobertura_eventos  996f83bb-4d1c-484e-b73b-694a10e44e53  (la marca «recorrido» del cierre de la salida)
--   2. salida_resultados  0de64fb5-1572-437c-be48-b3c9073d952e  (el resultado «parcial»)
--   3. salidas            30c4e007-0019-414d-bba1-f93577dceb07  («PRUEBA – borrar»)
--
-- Para pegar entero en el editor SQL de Supabase (corre como `postgres`).
-- Preparado contra la copia 2026-12-07-completo-f y ensayado en local con
-- scripts/limpieza/ensayar-prueba-informe.mjs.
--
-- CÓMO SE CUIDA:
--   * Una sola transacción. Si algo no es EXACTAMENTE lo previsto (ids, título,
--     observaciones, salida de cada fila, más de un resultado o más de una marca
--     para esa salida, algo que corrija a estas filas, cualquier otra tabla que
--     apunte a la salida, un disparador de borrado) aborta con «ABORTADO» y no
--     borra nada.
--   * Borra en orden marca → resultado → salida.
--   * Controles dentro de la transacción: 1 + 1 + 1 borradas; cada tabla queda
--     con una fila menos; el lado marcado conserva su estado y los demás lados
--     de la vista de avance no cambian.
--   * Si las tres filas ya no existen: «YA APLICADA: no se cambió nada».
--   * Termina con un `select` clave|valor.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

create temp table _res (k text, v text) on commit drop;

lock table public.cobertura_eventos, public.salida_resultados, public.salidas in share row exclusive mode;

do $limpieza$
declare
  c_evento constant uuid := '996f83bb-4d1c-484e-b73b-694a10e44e53';
  c_resultado constant uuid := '0de64fb5-1572-437c-be48-b3c9073d952e';
  c_salida constant uuid := '30c4e007-0019-414d-bba1-f93577dceb07';
  c_lado constant uuid := '8caf3476-3342-435e-9839-027415c5c8c2';
  c_titulo constant text := 'PRUEBA – borrar';
  c_obs constant text := 'Prueba del envío del informe. Se borra.';
  c_tablas constant text[] := array['cobertura_eventos', 'salida_resultados', 'salidas', 'cobertura_lado_actual'];

  v_n integer;
  v_existen integer;
  v_problemas text;
  fk record;
  v_ids uuid[];
  v_esperadas integer;
  v_reales integer;
  v_ev_antes bigint;
  v_re_antes bigint;
  v_sa_antes bigint;
  v_ev_despues bigint;
  v_re_despues bigint;
  v_sa_despues bigint;
  v_otros_antes text;
  v_otros_despues text;
  v_lado_antes text;
  v_lado_despues text;
  v_ultima timestamptz;
  v_ultimo_estado text;
  v_borr integer;
begin
  ---------------------------------------------------------------------------
  -- 0. Que la base sea la que conozco
  ---------------------------------------------------------------------------
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p', 'v') and c.relname = any (c_tablas);
  if v_n <> cardinality(c_tablas) then
    raise exception 'ABORTADO, no se borró nada. Faltan tablas: encontré % de las % que esperaba.', v_n, cardinality(c_tablas);
  end if;

  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in ('cobertura_eventos', 'salida_resultados', 'salidas')
     and c.relrowsecurity
     and (c.relforcerowsecurity or c.relowner <> (select oid from pg_roles where rolname = current_user));
  if v_n > 0 and not coalesce((select rolsuper or rolbypassrls from pg_roles where rolname = current_user), false) then
    raise exception 'ABORTADO, no se borró nada. El rol % no ve todas las filas (seguridad por filas). Correlo como postgres.', current_user;
  end if;

  ---------------------------------------------------------------------------
  -- 1. ¿Ya aplicada?
  ---------------------------------------------------------------------------
  select (select count(*) from public.cobertura_eventos where id = c_evento)
       + (select count(*) from public.salida_resultados where id = c_resultado)
       + (select count(*) from public.salidas where id = c_salida)
    into v_existen;

  if v_existen = 0 then
    insert into _res values ('estado', 'YA APLICADA: no se cambió nada');
    raise notice 'Las tres filas ya no existen: no se cambió nada.';
    return;
  elsif v_existen <> 3 then
    raise exception 'ABORTADO, no se borró nada. Existen % de las 3 filas: la limpieza quedó a medias o la base cambió.', v_existen;
  end if;

  ---------------------------------------------------------------------------
  -- 2. Cada fila es exactamente la esperada
  ---------------------------------------------------------------------------
  if not exists (
    select 1 from public.salidas s where s.id = c_salida and s.title = c_titulo
       and s.origen = 'app' and s.registro_id is null
  ) then
    raise exception 'ABORTADO, no se borró nada. La salida no se llama «%», o es importada.', c_titulo;
  end if;

  if not exists (
    select 1 from public.salida_resultados r
     where r.id = c_resultado and r.salida_id = c_salida and r.estado = 'parcial'
       and r.observaciones = c_obs and r.corrige_id is null
  ) then
    raise exception 'ABORTADO, no se borró nada. El resultado no es el previsto (salida, estado «parcial», observaciones o corrección).';
  end if;

  if not exists (
    select 1 from public.cobertura_eventos e
     where e.id = c_evento and e.salida_id = c_salida and e.origen = 'cierre_salida'
       and e.estado = 'recorrido' and e.lado_id = c_lado and e.corrige_evento_id is null
  ) then
    raise exception 'ABORTADO, no se borró nada. La marca no es la prevista (salida, origen «cierre_salida», estado «recorrido», lado o corrección).';
  end if;

  select count(*) into v_n from public.salida_resultados where salida_id = c_salida;
  if v_n <> 1 then
    raise exception 'ABORTADO, no se borró nada. La salida tiene % resultados y tenía que tener 1.', v_n;
  end if;
  select count(*) into v_n from public.cobertura_eventos where salida_id = c_salida;
  if v_n <> 1 then
    raise exception 'ABORTADO, no se borró nada. La salida tiene % marcas y tenía que tener 1.', v_n;
  end if;

  -- Nada corrige a estas filas.
  select count(*) into v_n from public.cobertura_eventos where corrige_evento_id = c_evento;
  if v_n > 0 then
    raise exception 'ABORTADO, no se borró nada. % marcas corrigen a la marca de prueba.', v_n;
  end if;
  select count(*) into v_n from public.salida_resultados where corrige_id = c_resultado;
  if v_n > 0 then
    raise exception 'ABORTADO, no se borró nada. % resultados corrigen al resultado de prueba.', v_n;
  end if;

  -- Ninguna otra tabla (de ningún esquema) apunta a estas filas, salvo la marca y el resultado.
  for fk in
    select n.nspname as esquema, c.relname as hija, a.attname as columna, p.relname as madre, cardinality(k.conkey) as columnas
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_class p on p.oid = k.confrelid
      join pg_namespace pn on pn.oid = p.relnamespace
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f' and pn.nspname = 'public'
       and p.relname in ('salidas', 'salida_resultados', 'cobertura_eventos')
  loop
    if fk.columnas <> 1 then
      raise exception 'ABORTADO, no se borró nada. Hay una clave foránea de varias columnas (%.% -> %) que este guion no contempla.', fk.esquema, fk.hija, fk.madre;
    end if;
    v_ids := case fk.madre when 'salidas' then array[c_salida] when 'salida_resultados' then array[c_resultado] else array[c_evento] end;
    v_esperadas := case when fk.esquema = 'public' and fk.madre = 'salidas' and fk.hija in ('cobertura_eventos', 'salida_resultados') and fk.columna = 'salida_id' then 1 else 0 end;
    execute format('select count(*) from %I.%I where %I = any ($1)', fk.esquema, fk.hija, fk.columna) into v_reales using v_ids;
    if v_reales <> v_esperadas then
      raise exception 'ABORTADO, no se borró nada. %.%(%) apunta a % con % filas y se esperaban %.', fk.esquema, fk.hija, fk.columna, fk.madre, v_reales, v_esperadas;
    end if;
  end loop;

  -- Disparadores de borrado y reglas: hoy no hay ninguno.
  select string_agg(format('%I.%I', c.relname, t.tgname), ', ') into v_problemas
    from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal and t.tgenabled <> 'D' and n.nspname = 'public'
     and c.relname in ('cobertura_eventos', 'salida_resultados', 'salidas') and (t.tgtype & 8) <> 0
     -- El único que se conoce: impide borrar salidas importadas (origen «excel» o con registro).
     -- La de prueba es origen «app» y sin registro (se comprueba arriba), así que no la alcanza.
     and not (c.relname = 'salidas' and t.tgname = 'salidas_protect_imported_delete');
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay disparadores de borrado que este guion no contempla: %', v_problemas;
  end if;
  select string_agg(format('%I.%I', tablename, rulename), ', ') into v_problemas
    from pg_rules where schemaname = 'public' and tablename in ('cobertura_eventos', 'salida_resultados', 'salidas');
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay reglas que este guion no contempla: %', v_problemas;
  end if;

  ---------------------------------------------------------------------------
  -- 3. Foto, borrado (marca → resultado → salida) y comprobaciones
  ---------------------------------------------------------------------------
  select count(*) into v_ev_antes from public.cobertura_eventos;
  select count(*) into v_re_antes from public.salida_resultados;
  select count(*) into v_sa_antes from public.salidas;
  select md5(coalesce(string_agg(md5(c::text), '' order by c.lado_id), '')) into v_otros_antes
    from public.cobertura_lado_actual c where c.lado_id <> c_lado;
  select estado into v_lado_antes from public.cobertura_lado_actual where lado_id = c_lado;

  delete from public.cobertura_eventos where id = c_evento;
  get diagnostics v_borr = row_count;
  if v_borr <> 1 then raise exception 'ABORTADO, no se borró nada. cobertura_eventos: se borraban % filas y se esperaba 1.', v_borr; end if;

  delete from public.salida_resultados where id = c_resultado;
  get diagnostics v_borr = row_count;
  if v_borr <> 1 then raise exception 'ABORTADO, no se borró nada. salida_resultados: se borraban % filas y se esperaba 1.', v_borr; end if;

  delete from public.salidas where id = c_salida;
  get diagnostics v_borr = row_count;
  if v_borr <> 1 then raise exception 'ABORTADO, no se borró nada. salidas: se borraban % filas y se esperaba 1.', v_borr; end if;

  select count(*) into v_ev_despues from public.cobertura_eventos;
  select count(*) into v_re_despues from public.salida_resultados;
  select count(*) into v_sa_despues from public.salidas;
  if v_ev_despues <> v_ev_antes - 1 or v_re_despues <> v_re_antes - 1 or v_sa_despues <> v_sa_antes - 1 then
    raise exception 'ABORTADO, no se borró nada. Los totales no bajaron en 1 cada uno (marcas % → %, resultados % → %, salidas % → %).',
      v_ev_antes, v_ev_despues, v_re_antes, v_re_despues, v_sa_antes, v_sa_despues;
  end if;

  select md5(coalesce(string_agg(md5(c::text), '' order by c.lado_id), '')) into v_otros_despues
    from public.cobertura_lado_actual c where c.lado_id <> c_lado;
  select estado, informado_at into v_lado_despues, v_ultima from public.cobertura_lado_actual where lado_id = c_lado;
  if v_otros_despues is distinct from v_otros_antes then
    raise exception 'ABORTADO, no se borró nada. Al sacar la prueba cambiaría el avance de otros lados.';
  end if;
  if v_lado_despues is distinct from v_lado_antes then
    raise exception 'ABORTADO, no se borró nada. El lado marcado pasaría de «%» a «%».', v_lado_antes, v_lado_despues;
  end if;

  insert into _res values
    ('estado', 'APLICADA'),
    ('cobertura_eventos_borradas', '1'),
    ('salida_resultados_borradas', '1'),
    ('salidas_borradas', '1'),
    ('cobertura_eventos_total', v_ev_antes || ' -> ' || v_ev_despues),
    ('salida_resultados_total', v_re_antes || ' -> ' || v_re_despues),
    ('salidas_total', v_sa_antes || ' -> ' || v_sa_despues),
    ('lado_estado', v_lado_despues),
    ('lado_ultima_marca', to_char(v_ultima at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI'));
end
$limpieza$;

select k || '|' || v from _res order by k;

commit;
