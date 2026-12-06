-- Borra los datos de prueba que quedaron en la base de producción.
-- Autorizado por el dueño el 6/12/2026. Preparado contra la copia del
-- 6/12/2026 05:08 UTC y ensayado en local con scripts/limpieza/ensayar.mjs.
--
-- Para pegar entero en el editor SQL de Supabase (corre como `postgres`).
--
-- QUÉ BORRA (24 filas, ni una más):
--   A. El territorio «QA DEV» (98fdf45a-a830-4d85-a63e-6e8a8cb35a2f) y lo que
--      cuelga de él:
--        cobertura_eventos    6   (los 6 del lado sintético del territorio)
--        salida_resultados    4   (resultados de 4 de sus salidas)
--        salidas              7   (4 del conductor QA de septiembre y 3
--                                  tituladas «PRUEBA…» del 13/11)
--        manzana_lados        1
--        territorio_manzanas  1
--        territorios          1
--   B. errores_cliente        4   (ids 4 a 7: «Cannot access 'id' before
--                                  initialization» en /predicacion, la prueba
--                                  de ubicación simulada del 5/12)
--
-- QUÉ NO TOCA: el territorio 14, los eventos de cobertura de territorios
-- reales, el conductor/perfil/usuario QA, ni programa_borrador (una fila vieja del borrador nombra al territorio en su JSON).
--
-- CÓMO SE CUIDA:
--   * Una sola transacción. Si algo no es EXACTAMENTE lo previsto (una fila
--     de más o de menos, otro nombre, una clave foránea o un disparador de
--     borrado que no conozco) aborta con «ABORTADO» y no borra nada.
--   * No desactiva ningún disparador ni usa session_replication_role.
--   * Las filas se borran por id, en el orden que piden las claves foráneas.
--   * Se puede correr dos veces: la segunda no borra nada y lo dice.
--   * Termina con un `select`: filas previstas y borradas por tabla.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

drop table if exists pg_temp._limpieza_resumen;
create temp table _limpieza_resumen (
  orden integer primary key,
  tabla text not null,
  previstas integer not null,
  borradas integer not null,
  nota text not null
);

-- Nadie escribe en estas tablas entre la comprobación y el borrado (dura
-- milisegundos; leer sigue permitido). Si no consigue el candado en 5 s, corta.
lock table
  public.territorios,
  public.territorio_manzanas,
  public.manzana_lados,
  public.cobertura_eventos,
  public.salidas,
  public.salida_resultados,
  public.errores_cliente
  in share row exclusive mode;

do $limpieza$
declare
  c_territorio constant uuid := '98fdf45a-a830-4d85-a63e-6e8a8cb35a2f';
  c_nombre constant text := 'QA DEV dff41e61-c1ac-49d9-88c5-340d40a3a357';
  c_codigo constant text := 'QA-dff41e61-c1ac-49d9-88c5-340d40a3a357';
  c_descripcion constant text := 'Fixture sintético aislado para QA real de conductor';
  c_manzana constant uuid := '595dfcf8-f639-48b2-8b5d-c1e2cef51e03';
  c_lado constant uuid := '5d8a6b24-f39f-4445-8caf-3e8c27ff9469';
  c_conductor_qa constant uuid := '907b45ca-193b-4de4-b90d-7895355911aa';
  c_salidas constant uuid[] := array[
    'fc95f165-180e-4e21-9110-fcaf4d196f9d',  -- 06/09 conductor QA
    '346dafa1-f021-4cc4-8280-0e598cc67637',  -- 06/09 conductor QA
    '4e6f7a01-a780-4e4b-89c5-f0f7554911a7',  -- 06/09 conductor QA
    '0d5677d7-502d-4ab6-9d05-5446e10c7215',  -- 06/09 conductor QA
    '3d75debb-98a1-4909-a9d1-037a066a08e7',  -- 13/11 «PRUEBA…»
    'bcc8b0a5-889b-480d-bd25-3d86d6e257b6',  -- 13/11 «PRUEBA…»
    'ac98917d-fcfe-4f8c-9760-383005e47a26'   -- 13/11 «PRUEBA…»
  ]::uuid[];
  c_resultados constant uuid[] := array[
    '6b50c92f-f205-43ea-9bee-6c4cac92b40d',
    '5376ee24-cf41-4a08-8b3f-45c31c61538d',
    '4f71b5a6-7c4d-4ce0-a2ac-f64d6574590f',
    '8604b2e9-5ebc-484c-a9dc-662e7749e193'
  ]::uuid[];
  c_eventos constant uuid[] := array[
    'b77ff260-eb25-485d-a874-2b726cfd3b00',
    'a5746ec6-ef60-4419-ab6a-8a385e3bfc5c',
    '22f6d017-9857-4287-bb41-354e88f21dea',
    '4b6afb0e-a202-49f6-aff6-ad9eca8f5460',
    '069ba666-378e-4396-97dc-49a600ee4383',
    '6c3cd997-c845-48b9-ba89-2ace39a19d95'
  ]::uuid[];
  c_errores constant bigint[] := array[4, 5, 6, 7]::bigint[];
  -- El 5/12/2026 en hora de Argentina (UTC-3).
  c_errores_desde constant timestamptz := '2026-12-05 03:00:00+00';
  c_errores_hasta constant timestamptz := '2026-12-06 03:00:00+00';

  c_tablas_que_se_borran constant text[] := array[
    'territorios', 'territorio_manzanas', 'manzana_lados', 'cobertura_eventos',
    'salidas', 'salida_resultados', 'errores_cliente'
  ];
  c_tablas_que_se_miran constant text[] := array[
    'territorios', 'territorio_manzanas', 'manzana_lados', 'cobertura_eventos',
    'salidas', 'salida_resultados', 'errores_cliente', 'salida_ediciones',
    'salida_importacion_procedencia', 'salida_territorios', 'territorio_historial',
    'territory_unit_versions', 'puntos_encuentro', 'territorio_personal_reservas',
    'grupo_territorio'
  ];
  -- Todas las claves foráneas que apuntan a las tablas que se borran, tal como
  -- están en las migraciones al 6/12/2026: «hija.columna>madre».
  c_claves_conocidas constant text[] := array[
    'cobertura_eventos.corrige_evento_id>cobertura_eventos',
    'cobertura_eventos.lado_id>manzana_lados',
    'cobertura_eventos.manzana_id>territorio_manzanas',
    'cobertura_eventos.salida_id>salidas',
    'cobertura_eventos.territory_id>territorios',
    'grupo_territorio.territory_id>territorios',
    'manzana_lados.manzana_id>territorio_manzanas',
    'manzana_lados.territory_id>territorios',
    'puntos_encuentro.territory_id>territorios',
    'salida_ediciones.salida_id>salidas',
    'salida_importacion_procedencia.salida_id>salidas',
    'salida_resultados.corrige_id>salida_resultados',
    'salida_resultados.salida_id>salidas',
    'salida_territorios.salida_id>salidas',
    'salidas.territory_id>territorios',
    'territorio_historial.salida_id>salidas',
    'territorio_historial.territory_id>territorios',
    'territorio_manzanas.subterritorio_id>territorios',
    'territorio_manzanas.territory_id>territorios',
    'territorio_personal_reservas.territory_id>territorios',
    'territorios.parent_id>territorios',
    'territory_unit_versions.legacy_territory_id>territorios'
  ];

  r record;
  v_problemas text;
  v_n integer;
  v_total integer := 0;
  v_antes_territorio bigint;
  v_antes_manzana bigint;
  v_antes_lado bigint;
  v_antes_resultado bigint;
  v_errores_firma integer;
  v_errores_ids integer;
  v_errores_ambas integer;
begin
  ---------------------------------------------------------------------------
  -- 0. Que la base sea la que conozco
  ---------------------------------------------------------------------------

  -- Quien corre tiene que ver todas las filas: si la seguridad por filas le
  -- escondiera algo, las cuentas de abajo no valdrían.
  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = any (c_tablas_que_se_miran)
     and c.relrowsecurity
     and (c.relforcerowsecurity or c.relowner <> (select oid from pg_roles where rolname = current_user));
  if v_n > 0 and not coalesce((select rolsuper or rolbypassrls from pg_roles where rolname = current_user), false) then
    raise exception 'ABORTADO, no se borró nada. El rol % no ve todas las filas de % tablas (seguridad por filas). Correlo como postgres.', current_user, v_n;
  end if;

  select count(*) into v_n
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname = any (c_tablas_que_se_miran);
  if v_n <> cardinality(c_tablas_que_se_miran) then
    raise exception 'ABORTADO, no se borró nada. Faltan tablas: encontré % de las % que esperaba en public.', v_n, cardinality(c_tablas_que_se_miran);
  end if;

  -- Claves foráneas hacia lo que se borra que este guion no conoce.
  select string_agg(format('%I.%I(%I) -> %I', n.nspname, c.relname, a.attname, p.relname), ', ')
    into v_problemas
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    join pg_class p on p.oid = k.confrelid
    join pg_namespace pn on pn.oid = p.relnamespace
    join pg_attribute a on a.attrelid = k.conrelid and a.attnum = any (k.conkey)
   where k.contype = 'f'
     and pn.nspname = 'public'
     and p.relname = any (c_tablas_que_se_borran)
     and not (n.nspname = 'public' and (c.relname || '.' || a.attname || '>' || p.relname) = any (c_claves_conocidas));
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay claves foráneas que este guion no contempla: %', v_problemas;
  end if;

  -- Disparadores de borrado y reglas que este guion no conoce. El único
  -- conocido es salidas_protect_imported_delete: frena el borrado de salidas
  -- importadas (origen excel o con registro_id); las 7 de acá son de la app.
  select string_agg(format('%I.%I', c.relname, t.tgname), ', ')
    into v_problemas
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
   where not t.tgisinternal
     and t.tgenabled <> 'D'
     and n.nspname = 'public'
     and c.relname = any (c_tablas_que_se_borran)
     and (t.tgtype & 8) <> 0
     and not (c.relname = 'salidas' and t.tgname = 'salidas_protect_imported_delete');
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay disparadores de borrado que este guion no contempla: %', v_problemas;
  end if;

  select string_agg(format('%I.%I', tablename, rulename), ', ')
    into v_problemas
    from pg_rules
   where schemaname = 'public' and tablename = any (c_tablas_que_se_borran);
  if v_problemas is not null then
    raise exception 'ABORTADO, no se borró nada. Hay reglas que este guion no contempla: %', v_problemas;
  end if;

  ---------------------------------------------------------------------------
  -- A. El territorio «QA DEV»
  ---------------------------------------------------------------------------

  if not exists (select 1 from public.territorios where id = c_territorio) then
    -- Segunda corrida: ya no está. No tiene que quedar nada de lo suyo.
    select (select count(*) from public.territorio_manzanas where id = c_manzana or territory_id = c_territorio or subterritorio_id = c_territorio)
         + (select count(*) from public.manzana_lados where id = c_lado or territory_id = c_territorio or manzana_id = c_manzana)
         + (select count(*) from public.cobertura_eventos where id = any (c_eventos) or territory_id = c_territorio)
         + (select count(*) from public.salidas where id = any (c_salidas) or territory_id = c_territorio)
         + (select count(*) from public.salida_resultados where id = any (c_resultados) or salida_id = any (c_salidas))
      into v_n;
    if v_n <> 0 then
      raise exception 'ABORTADO, no se borró nada. El territorio QA DEV ya no existe pero quedan % filas suyas: revisar a mano.', v_n;
    end if;
    insert into pg_temp._limpieza_resumen values
      (1, 'cobertura_eventos', 6, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada'),
      (2, 'salida_resultados', 4, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada'),
      (3, 'salidas', 7, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada'),
      (4, 'manzana_lados', 1, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada'),
      (5, 'territorio_manzanas', 1, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada'),
      (6, 'territorios', 1, 0, 'el territorio QA DEV ya estaba borrado: no se hizo nada');
    raise notice 'El territorio QA DEV ya estaba borrado: no se hizo nada.';
  else
    -- Comprobaciones: margen cero. Se juntan todas las que fallan.
    for r in
      select *
        from (values
          ('territorio con ese id, nombre, código, descripción y sin padre',
            (select count(*) from public.territorios t
              where t.id = c_territorio and t.name = c_nombre and t.code_text = c_codigo
                and t.description = c_descripcion and t.parent_id is null
                and t.created_at >= '2026-09-06 00:00:00+00' and t.created_at < '2026-09-07 00:00:00+00'), 1),
          ('territorios hijos del QA',
            (select count(*) from public.territorios where parent_id = c_territorio), 0),
          ('manzanas del territorio (o que lo usan de subterritorio)',
            (select count(*) from public.territorio_manzanas where territory_id = c_territorio or subterritorio_id = c_territorio or id = c_manzana), 1),
          ('la manzana prevista, en el territorio',
            (select count(*) from public.territorio_manzanas where id = c_manzana and territory_id = c_territorio), 1),
          ('lados del territorio o de su manzana',
            (select count(*) from public.manzana_lados where territory_id = c_territorio or manzana_id = c_manzana or id = c_lado), 1),
          ('el lado previsto, en el territorio y la manzana',
            (select count(*) from public.manzana_lados where id = c_lado and territory_id = c_territorio and manzana_id = c_manzana), 1),
          ('eventos de cobertura que tocan el territorio, su manzana, su lado o sus salidas',
            (select count(*) from public.cobertura_eventos
              where territory_id = c_territorio or manzana_id = c_manzana or lado_id = c_lado
                 or salida_id = any (c_salidas) or id = any (c_eventos)), 6),
          ('los 6 eventos previstos, todos del territorio QA y sin corregir a otro',
            (select count(*) from public.cobertura_eventos
              where id = any (c_eventos) and territory_id = c_territorio and manzana_id = c_manzana
                and lado_id = c_lado and corrige_evento_id is null), 6),
          ('eventos de otros territorios que corrigen a uno de estos',
            (select count(*) from public.cobertura_eventos where corrige_evento_id = any (c_eventos)), 0),
          ('salidas que apuntan al territorio (o con los ids previstos)',
            (select count(*) from public.salidas where territory_id = c_territorio or id = any (c_salidas)), 7),
          ('las 7 salidas previstas: del territorio, hechas en la app y sin registro de importación',
            (select count(*) from public.salidas
              where id = any (c_salidas) and territory_id = c_territorio and origen = 'app' and registro_id is null), 7),
          ('salidas de prueba del conductor QA (código QA-…)',
            (select count(*) from public.salidas
              where id = any (c_salidas) and driver_id = c_conductor_qa and territorio_codigo like 'QA-%'), 4),
          ('salidas de prueba tituladas «PRUEBA…» creadas el 14/11 (UTC)',
            (select count(*) from public.salidas
              where id = any (c_salidas) and driver_id is distinct from c_conductor_qa and title like 'PRUEBA %'
                and created_at >= '2026-11-14 00:00:00+00' and created_at < '2026-11-15 00:00:00+00'), 3),
          ('resultados de esas salidas (o con los ids previstos)',
            (select count(*) from public.salida_resultados where salida_id = any (c_salidas) or id = any (c_resultados)), 4),
          ('los 4 resultados previstos, de esas salidas, hechos en la app',
            (select count(*) from public.salida_resultados
              where id = any (c_resultados) and salida_id = any (c_salidas) and origen = 'app' and registro_id is null), 4),
          ('resultados de otras salidas que corrigen a uno de estos',
            (select count(*) from public.salida_resultados where corrige_id = any (c_resultados) and not (id = any (c_resultados))), 0),
          ('ediciones de esas salidas (historial que no se puede borrar)',
            (select count(*) from public.salida_ediciones where salida_id = any (c_salidas)), 0),
          ('procedencia de importación de esas salidas (no se puede borrar)',
            (select count(*) from public.salida_importacion_procedencia where salida_id = any (c_salidas)), 0),
          ('salida_territorios de esas salidas',
            (select count(*) from public.salida_territorios where salida_id = any (c_salidas)), 0),
          ('historial del territorio o de esas salidas',
            (select count(*) from public.territorio_historial where territory_id = c_territorio or salida_id = any (c_salidas)), 0),
          ('versiones de unidad territorial que apuntan al territorio',
            (select count(*) from public.territory_unit_versions where legacy_territory_id = c_territorio), 0),
          ('puntos de encuentro del territorio',
            (select count(*) from public.puntos_encuentro where territory_id = c_territorio), 0),
          ('reservas personales del territorio',
            (select count(*) from public.territorio_personal_reservas where territory_id = c_territorio), 0),
          ('asignaciones del territorio a grupos',
            (select count(*) from public.grupo_territorio where territory_id = c_territorio), 0)
        ) as v (que, hay, esperado)
    loop
      if r.hay <> r.esperado then
        v_problemas := concat_ws(E'\n', v_problemas, format('  - %s: hay %s, se esperaban %s', r.que, r.hay, r.esperado));
      end if;
    end loop;
    if v_problemas is not null then
      raise exception E'ABORTADO, no se borró nada. El territorio QA DEV no está como se previó:\n%', v_problemas;
    end if;

    select count(*) into v_antes_territorio from public.cobertura_territorio;
    select count(*) into v_antes_manzana from public.cobertura_manzana;
    select count(*) into v_antes_lado from public.cobertura_lado_actual;
    select count(*) into v_antes_resultado from public.salida_resultado_actual;

    -- Borrado, de las hojas a la raíz.
    delete from public.cobertura_eventos where id = any (c_eventos) and territory_id = c_territorio;
    get diagnostics v_n = row_count;
    if v_n <> 6 then raise exception 'ABORTADO, no se borró nada. cobertura_eventos: se borraban % filas y se esperaban 6.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (1, 'cobertura_eventos', 6, v_n, 'eventos del lado sintético del territorio QA DEV');

    delete from public.salida_resultados where id = any (c_resultados) and salida_id = any (c_salidas);
    get diagnostics v_n = row_count;
    if v_n <> 4 then raise exception 'ABORTADO, no se borró nada. salida_resultados: se borraban % filas y se esperaban 4.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (2, 'salida_resultados', 4, v_n, 'resultados de 4 de las 7 salidas de prueba');

    delete from public.salidas where id = any (c_salidas) and territory_id = c_territorio;
    get diagnostics v_n = row_count;
    if v_n <> 7 then raise exception 'ABORTADO, no se borró nada. salidas: se borraban % filas y se esperaban 7.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (3, 'salidas', 7, v_n, '4 del conductor QA (06/09) y 3 «PRUEBA…» (13/11)');

    delete from public.manzana_lados where id = c_lado and territory_id = c_territorio;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'ABORTADO, no se borró nada. manzana_lados: se borraban % filas y se esperaba 1.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (4, 'manzana_lados', 1, v_n, 'el lado sintético');

    delete from public.territorio_manzanas where id = c_manzana and territory_id = c_territorio;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'ABORTADO, no se borró nada. territorio_manzanas: se borraban % filas y se esperaba 1.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (5, 'territorio_manzanas', 1, v_n, 'la manzana sintética');

    delete from public.territorios where id = c_territorio and name = c_nombre;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'ABORTADO, no se borró nada. territorios: se borraban % filas y se esperaba 1.', v_n; end if;
    insert into pg_temp._limpieza_resumen values (6, 'territorios', 1, v_n, 'QA DEV');

    -- Lo derivado (vistas) tiene que quedar coherente: sin rastros del
    -- territorio y con exactamente las filas de menos que le correspondían.
    v_problemas := null;
    for r in
      select *
        from (values
          ('cobertura_territorio todavía muestra al territorio',
            (select count(*) from public.cobertura_territorio where territory_id = c_territorio), 0::bigint),
          ('cobertura_manzana todavía muestra al territorio',
            (select count(*) from public.cobertura_manzana where territory_id = c_territorio or manzana_id = c_manzana), 0::bigint),
          ('cobertura_lado_actual todavía muestra al territorio',
            (select count(*) from public.cobertura_lado_actual where territory_id = c_territorio or lado_id = c_lado), 0::bigint),
          ('salida_resultado_actual todavía muestra esas salidas',
            (select count(*) from public.salida_resultado_actual where salida_id = any (c_salidas)), 0::bigint),
          ('filas de menos en cobertura_territorio',
            v_antes_territorio - (select count(*) from public.cobertura_territorio), 1::bigint),
          ('filas de menos en cobertura_manzana',
            v_antes_manzana - (select count(*) from public.cobertura_manzana), 1::bigint),
          ('filas de menos en cobertura_lado_actual',
            v_antes_lado - (select count(*) from public.cobertura_lado_actual), 1::bigint),
          ('filas de menos en salida_resultado_actual',
            v_antes_resultado - (select count(*) from public.salida_resultado_actual), 4::bigint)
        ) as v (que, hay, esperado)
    loop
      if r.hay <> r.esperado then
        v_problemas := concat_ws(E'\n', v_problemas, format('  - %s: %s, se esperaba %s', r.que, r.hay, r.esperado));
      end if;
    end loop;
    if v_problemas is not null then
      raise exception E'ABORTADO, no se borró nada. Las vistas no quedaron como se previó:\n%', v_problemas;
    end if;
  end if;

  ---------------------------------------------------------------------------
  -- B. Los errores de cliente de la prueba de ubicación simulada del 5/12
  ---------------------------------------------------------------------------

  select count(*) filter (where firma), count(*) filter (where por_id), count(*) filter (where firma and por_id)
    into v_errores_firma, v_errores_ids, v_errores_ambas
    from (
      select e.id = any (c_errores) as por_id,
             (e.ruta = '/predicacion'
               and e.mensaje like 'Cannot access ''id''%'
               and e.creado_at >= c_errores_desde and e.creado_at < c_errores_hasta) as firma
        from public.errores_cliente e
    ) x;

  if v_errores_firma = 0 and v_errores_ids = 0 then
    insert into pg_temp._limpieza_resumen values
      (7, 'errores_cliente', 4, 0, 'los errores de la prueba del 5/12 ya estaban borrados: no se hizo nada');
    raise notice 'Los errores de cliente de la prueba del 5/12 ya estaban borrados: no se hizo nada.';
  elsif v_errores_firma = 4 and v_errores_ids = 4 and v_errores_ambas = 4 then
    delete from public.errores_cliente e
     where e.id = any (c_errores)
       and e.ruta = '/predicacion'
       and e.mensaje like 'Cannot access ''id''%'
       and e.creado_at >= c_errores_desde and e.creado_at < c_errores_hasta;
    get diagnostics v_n = row_count;
    if v_n <> 4 then raise exception 'ABORTADO, no se borró nada. errores_cliente: se borraban % filas y se esperaban 4.', v_n; end if;
    insert into pg_temp._limpieza_resumen values
      (7, 'errores_cliente', 4, v_n, 'ids 4 a 7: «Cannot access ''id''…» en /predicacion, 5/12');
  else
    raise exception 'ABORTADO, no se borró nada. errores_cliente no está como se previó: % filas con el mensaje y la fecha de la prueba, % con los ids 4 a 7, % con las dos cosas (se esperaban 4, 4 y 4, o 0 si ya se borraron).',
      v_errores_firma, v_errores_ids, v_errores_ambas;
  end if;

  select coalesce(sum(borradas), 0) into v_total from pg_temp._limpieza_resumen;
  insert into pg_temp._limpieza_resumen values
    (99, 'TOTAL', 24, v_total,
     case when v_total = 24 then 'limpieza hecha'
          when v_total = 0 then 'no había nada para borrar: ya se había corrido'
          else 'limpieza parcial: una de las dos partes ya estaba hecha' end);
  raise notice 'Limpieza de datos de prueba: % filas borradas de 24 previstas.', v_total;
end
$limpieza$;

commit;

select tabla, previstas, borradas, nota
  from pg_temp._limpieza_resumen
 order by orden;
